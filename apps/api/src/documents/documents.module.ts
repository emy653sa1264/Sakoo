import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SettingsModule } from '../settings/settings.module';
import { SmsModule } from '../sms/sms.module';
import { UsersModule } from '../users/users.module';
import { User, UserSchema } from '../users/user.schema';
import { DocumentRecord, DocumentRecordSchema } from './document.schema';
import { DocumentsController } from './documents.controller';
import { DocumentsSweeper } from './documents.sweeper';
import { DocumentsService } from './documents.service';

// StorageService, AuditService and RateLimiter come from their @Global modules.
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DocumentRecord.name, schema: DocumentRecordSchema },
      { name: User.name, schema: UserSchema },
    ]),
    SettingsModule,
    SmsModule, // binds ACCOUNT_EVENTS (SMS-03 / SMS-04)
    UsersModule,
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentsSweeper],
  exports: [DocumentsService],
})
export class DocumentsModule {}
