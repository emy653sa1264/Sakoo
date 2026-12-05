import { Body, Controller, Get, Module, Param, Patch, Put } from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type Connection, type HydratedDocument, type Model, Types, isValidObjectId } from 'mongoose';
import { CoachAdInput, CoachAdModeration, type CoachAdDto } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

/** One advertisement box per coach. */
@Schema({ collection: 'coach_ads', timestamps: true })
export class CoachAd {
  @Prop({ type: Types.ObjectId, required: true, unique: true }) coachId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ default: '' }) body: string;
  @Prop({ default: '' }) linkUrl: string;
  @Prop({ default: true }) active: boolean;
  @Prop({ default: false }) blocked: boolean;
}
const CoachAdSchema = SchemaFactory.createForClass(CoachAd);

@Controller()
export class CoachAdsController {
  constructor(
    @InjectModel(CoachAd.name) private readonly ads: Model<CoachAd>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private async dtos(rows: HydratedDocument<CoachAd>[]): Promise<CoachAdDto[]> {
    const users = await this.connection.collection('users').find({ _id: { $in: rows.map((r) => r.coachId) } }, { projection: { firstName: 1, lastName: 1 } }).toArray();
    return rows.map((r) => {
      const u = users.find((x) => r.coachId.equals(x._id as Types.ObjectId));
      return { id: r.id as string, coachName: [u?.firstName, u?.lastName].filter(Boolean).join(' '), title: r.title, body: r.body, linkUrl: r.linkUrl, active: r.active, blocked: r.blocked };
    });
  }

  @Get('coach/ad')
  @Roles('coach')
  async mine(@CurrentUser() user: UserDocument) {
    const row = await this.ads.findOne({ coachId: user._id });
    return { ad: row ? (await this.dtos([row]))[0] : null };
  }

  @Put('coach/ad')
  @Roles('coach')
  async save(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const row = await this.ads.findOneAndUpdate({ coachId: user._id }, { $set: parse(CoachAdInput, body) }, { upsert: true, returnDocument: 'after' });
    return { ad: (await this.dtos([row]))[0] };
  }

  /** Visible ads of the coaches of the signed-in student, or of a parent's children. */
  @Get('ads/my-coaches')
  async forMe(@CurrentUser() user: UserDocument) {
    const children = await this.connection.collection('parent_links').find({ parentId: user._id }).toArray();
    const studentIds = [user._id, ...children.map((c) => c.studentId as Types.ObjectId)];
    const links = await this.connection.collection('coach_links').find({ studentId: { $in: studentIds }, status: 'active' }).toArray();
    const approved = await this.connection
      .collection('users')
      .find({ _id: { $in: links.map((l) => l.coachId as Types.ObjectId) }, roles: { $elemMatch: { role: 'coach', status: 'approved' } } }, { projection: { _id: 1 } })
      .toArray();
    const rows = await this.ads.find({ coachId: { $in: approved.map((u) => u._id) }, active: true, blocked: false }).limit(20);
    return { items: await this.dtos(rows) };
  }

  @Get('admin/coach-ads')
  @Roles('super_admin')
  async all() {
    return { items: await this.dtos(await this.ads.find().sort({ updatedAt: -1 }).limit(200)) };
  }

  @Patch('admin/coach-ads/:id')
  @Roles('super_admin')
  async moderate(@Param('id') id: string, @Body() body: unknown) {
    const row = isValidObjectId(id) ? await this.ads.findByIdAndUpdate(id, { $set: parse(CoachAdModeration, body) }, { returnDocument: 'after' }) : null;
    if (!row) throw new AppException('NOT_FOUND', 'تبلیغ پیدا نشد.', 404);
    return (await this.dtos([row]))[0];
  }
}

@Module({ imports: [MongooseModule.forFeature([{ name: CoachAd.name, schema: CoachAdSchema }])], controllers: [CoachAdsController] })
export class CoachAdsModule {}
