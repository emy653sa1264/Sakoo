import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { DocumentRecord, DocumentRecordSchema } from './document.schema';
import { DocumentsController } from './documents.controller';
import { DocumentsSweeper } from './documents.sweeper';
import { DocumentsService } from './documents.service';

// StorageService, AuditService and RateLimiter come from their @Global modules.
@Module({
  imports: [MongooseModule.forFeature([{ name: DocumentRecord.name, schema: DocumentRecordSchema }]), SettingsModule, UsersModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentsSweeper],
  exports: [DocumentsService],
})
export class DocumentsModule {}
