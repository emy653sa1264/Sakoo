import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, type Model, Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { normalizePersianText, slugSchema } from '@seko/shared';
import { FilesModule } from '../files/files.controller.js';
import { FilesService } from '../files/files.service.js';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

@Schema({ collection: 'posts', timestamps: true })
export class BlogPost {
  @Prop({ required: true }) title: string;
  @Prop({ required: true, unique: true }) slug: string;
  @Prop({ default: '' }) excerpt: string;
  /** Article body (Markdown). */
  @Prop({ required: true }) body: string;
  @Prop({ type: Types.ObjectId }) coverFileId?: Types.ObjectId;
  @Prop({ required: true, index: true }) category: string;
  @Prop({ type: [String], default: [], index: true }) tags: string[];
  @Prop({ required: true, default: false }) published: boolean;
  /** Set the first time the post is published; kept if it is unpublished and republished. */
  @Prop() publishedAt?: Date;
  @Prop({ type: Types.ObjectId, required: true }) authorId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export type PostDocument = HydratedDocument<BlogPost>;
export const PostSchema = SchemaFactory.createForClass(BlogPost);
PostSchema.index({ published: 1, publishedAt: -1 });

const summary = (p: PostDocument) => ({
  id: p.id,
  title: p.title,
  slug: p.slug,
  excerpt: p.excerpt,
  coverFileId: p.coverFileId ? String(p.coverFileId) : undefined,
  category: p.category,
  tags: p.tags,
  publishedAt: p.publishedAt,
});
const full = (p: PostDocument) => ({ ...summary(p), body: p.body });
const adminDto = (p: PostDocument) => ({ ...full(p), published: p.published, createdAt: p.createdAt, updatedAt: p.updatedAt });

const text = (min: number, max: number) => z.string().transform(normalizePersianText).pipe(z.string().min(min).max(max));
const fields = {
  title: text(3, 160),
  slug: slugSchema,
  excerpt: z.string().max(400),
  body: z.string().min(1, 'متن مقاله را وارد کنید.').max(100_000),
  coverFileId: z.string().nullable(),
  category: text(1, 40),
  tags: z.array(text(1, 30)).max(10),
  published: z.boolean(),
};
const PostBody = z.object({
  ...fields,
  excerpt: fields.excerpt.default(''),
  coverFileId: fields.coverFileId.optional(),
  tags: fields.tags.default([]),
  published: fields.published.default(false),
});
const PostPatch = z.object(fields).partial();
type PostInput = z.infer<typeof PostPatch>;
const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
const PublicQuery = PageQuery.extend({ q: z.string().max(60).optional(), category: z.string().max(40).optional(), tag: z.string().max(30).optional() });

const notFound = () => new AppException('POST_NOT_FOUND', 'مطلب یافت نشد.', 404);
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class BlogService {
  constructor(
    @InjectModel(BlogPost.name) private readonly posts: Model<BlogPost>,
    private readonly files: FilesService,
  ) {}

  private async toDoc(admin: UserDocument, input: PostInput) {
    const set: Record<string, unknown> = { ...input };
    if (input.coverFileId) {
      await this.files.assertOwned([input.coverFileId], admin._id);
      await this.files.publishPhotos([input.coverFileId]);
      set.coverFileId = new Types.ObjectId(input.coverFileId);
    }
    return set;
  }

  async create(admin: UserDocument, input: PostInput) {
    const doc = await this.toDoc(admin, input);
    if (doc.coverFileId === null) delete doc.coverFileId;
    try {
      return await this.posts.create({ ...doc, authorId: admin._id, ...(input.published ? { publishedAt: new Date() } : {}) });
    } catch (e) {
      throw isDup(e) ? new AppException('SLUG_TAKEN', 'این نامک قبلاً استفاده شده است.', 409) : e;
    }
  }

  async update(admin: UserDocument, id: string, input: PostInput) {
    const existing = isValidObjectId(id) ? await this.posts.findById(id) : null;
    if (!existing) throw notFound();
    const set = await this.toDoc(admin, input);
    const unset: Record<string, 1> = {};
    if (set.coverFileId === null) {
      delete set.coverFileId;
      unset.coverFileId = 1;
    }
    if (input.published && !existing.publishedAt) set.publishedAt = new Date();
    try {
      const p = await this.posts.findByIdAndUpdate(id, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { returnDocument: 'after' });
      if (!p) throw notFound();
      return p;
    } catch (e) {
      throw isDup(e) ? new AppException('SLUG_TAKEN', 'این نامک قبلاً استفاده شده است.', 409) : e;
    }
  }

  async remove(id: string) {
    const r = isValidObjectId(id) ? await this.posts.deleteOne({ _id: id }) : { deletedCount: 0 };
    if (!r.deletedCount) throw notFound();
  }

  async byId(id: string) {
    const p = isValidObjectId(id) ? await this.posts.findById(id) : null;
    if (!p) throw notFound();
    return p;
  }

  async bySlug(slug: string) {
    const p = await this.posts.findOne({ slug, published: true });
    if (!p) throw notFound();
    return p;
  }

  async list(opts: { q?: string; category?: string; tag?: string; page: number; limit: number; publishedOnly: boolean }) {
    const filter: Record<string, unknown> = {};
    if (opts.publishedOnly) filter.published = true;
    if (opts.category) filter.category = normalizePersianText(opts.category);
    if (opts.tag) filter.tags = normalizePersianText(opts.tag);
    if (opts.q?.trim()) filter.title = { $regex: escapeRegex(normalizePersianText(opts.q)), $options: 'i' };
    const sort = opts.publishedOnly ? { publishedAt: -1 as const, _id: -1 as const } : { updatedAt: -1 as const, _id: -1 as const };
    const [items, total] = await Promise.all([
      this.posts.find(filter).sort(sort).skip((opts.page - 1) * opts.limit).limit(opts.limit),
      this.posts.countDocuments(filter),
    ]);
    return { items, total, page: opts.page, limit: opts.limit };
  }

  categories(): Promise<string[]> {
    return this.posts.distinct('category', { published: true });
  }
}

@Public()
@Controller('blog/posts')
export class BlogController {
  constructor(private readonly blog: BlogService) {}

  @Get()
  async list(@Query() query: unknown) {
    const q = parse(PublicQuery, query);
    const [r, categories] = await Promise.all([this.blog.list({ ...q, publishedOnly: true }), this.blog.categories()]);
    return { ...r, items: r.items.map(summary), categories };
  }

  @Get(':slug')
  async get(@Param('slug') slug: string) {
    return full(await this.blog.bySlug(slug));
  }
}

@Controller('admin/blog/posts')
@Roles('super_admin')
export class AdminBlogController {
  constructor(private readonly blog: BlogService) {}

  @Get()
  async list(@Query() query: unknown) {
    const q = parse(PublicQuery, query);
    const r = await this.blog.list({ ...q, publishedOnly: false });
    return { ...r, items: r.items.map(adminDto) };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    return adminDto(await this.blog.byId(id));
  }

  @Post()
  async create(@CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return adminDto(await this.blog.create(admin, parse(PostBody, body)));
  }

  @Patch(':id')
  async update(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return adminDto(await this.blog.update(admin, id, parse(PostPatch, body)));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.blog.remove(id);
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: BlogPost.name, schema: PostSchema }]), FilesModule],
  providers: [BlogService],
  controllers: [BlogController, AdminBlogController],
})
export class BlogModule {}
