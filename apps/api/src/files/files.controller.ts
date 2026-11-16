import {
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  NestInterceptor,
  Param,
  PayloadTooLargeException,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { diskStorage, memoryStorage } from 'multer';
import { tmpdir } from 'node:os';
import { z } from 'zod';
import { FilesService } from './files.service.js';
import type { FileKind } from './file.schema.js';
import { StoredFile, StoredFileSchema, toFileDto } from './file.schema.js';
import { LocalStorageAdapter, STORAGE } from './storage.adapter.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Public } from '../auth/public.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

const KindQuery = z.object({ kind: z.enum(['photo', 'document', 'video']) });

/** Multer receiver per kind: photos/documents are buffered with a 5 MB cap; videos stream to a temp file with their own cap. */
const receivers = new Map<FileKind, NestInterceptor>(
  (['photo', 'document', 'video'] as FileKind[]).map((kind) => {
    const [fileSize] = FilesService.limitFor(kind);
    const storage = kind === 'video' ? diskStorage({ destination: tmpdir() }) : memoryStorage();
    const Receiver = FileInterceptor('file', { storage, limits: { fileSize, files: 1 } });
    return [kind, new Receiver()];
  }),
);

/** Validates ?kind= before reading the body, then cuts the body off at that kind's size limit while receiving. */
@Injectable()
export class KindUploadInterceptor implements NestInterceptor {
  async intercept(ctx: ExecutionContext, next: CallHandler) {
    const { kind } = parse(KindQuery, ctx.switchToHttp().getRequest().query);
    try {
      return await receivers.get(kind)!.intercept(ctx, next);
    } catch (e) {
      if (e instanceof PayloadTooLargeException) throw new AppException('FILE_TOO_LARGE', FilesService.limitFor(kind)[1], 413);
      throw e;
    }
  }
}

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @UseInterceptors(KindUploadInterceptor)
  async upload(@CurrentUser() user: UserDocument, @Query() query: unknown, @UploadedFile() file?: Express.Multer.File) {
    const { kind } = parse(KindQuery, query);
    if (!file) throw new AppException('FILE_REQUIRED', 'فایلی انتخاب نشده است.', 400);
    // multer decodes the filename as latin1; restore UTF-8 so Persian names survive.
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const stored = file.path
      ? await this.files.uploadFromDisk(user, kind, file.path, file.size, name)
      : await this.files.upload(user, kind, file.buffer, name);
    return toFileDto(stored);
  }

  @Get(':id')
  async download(@CurrentUser() user: UserDocument, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const file = await this.files.findAccessible(id, user);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
    return new StreamableFile(await this.files.stream(file));
  }
}

/**
 * Token-free reads for <img> tags: only files flagged public (approved coaches' photos, product images, blog covers,
 * all published through FilesService.publishPhotos). Private, unknown and malformed ids are all 404.
 */
@Public()
@Controller('public/files')
export class PublicFilesController {
  constructor(private readonly files: FilesService) {}

  @Get(':id')
  async download(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const file = await this.files.findPublic(id);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Content-Disposition', 'inline');
    return new StreamableFile(await this.files.stream(file));
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: StoredFile.name, schema: StoredFileSchema }])],
  providers: [FilesService, { provide: STORAGE, useClass: LocalStorageAdapter }],
  controllers: [FilesController, PublicFilesController],
  exports: [FilesService],
})
export class FilesModule {}
