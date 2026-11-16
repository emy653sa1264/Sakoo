import { Controller, Get, Module, Param, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { FilesService, MAX_VIDEO_BYTES } from './files.service.js';
import { StoredFile, StoredFileSchema, toFileDto } from './file.schema.js';
import { LocalStorageAdapter, STORAGE } from './storage.adapter.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

const KindQuery = z.object({ kind: z.enum(['photo', 'document', 'video']) });

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_VIDEO_BYTES, files: 1 } }))
  async upload(@CurrentUser() user: UserDocument, @Query() query: unknown, @UploadedFile() file?: Express.Multer.File) {
    const { kind } = parse(KindQuery, query);
    if (!file) throw new AppException('FILE_REQUIRED', 'فایلی انتخاب نشده است.', 400);
    // multer decodes the filename as latin1; restore UTF-8 so Persian names survive.
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    return toFileDto(await this.files.upload(user, kind, file.buffer, name));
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

@Module({
  imports: [MongooseModule.forFeature([{ name: StoredFile.name, schema: StoredFileSchema }])],
  providers: [FilesService, { provide: STORAGE, useClass: LocalStorageAdapter }],
  controllers: [FilesController],
  exports: [FilesService],
})
export class FilesModule {}
