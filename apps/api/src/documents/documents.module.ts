import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { User, UserSchema } from '../users/user.schema';
import { ACCOUNT_EVENTS, NoopAccountEvents } from './account-events';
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
    UsersModule,
  ],
  controllers: [DocumentsController],
  // Task 16 replaces the no-op with the SMS-backed implementation (SMS-03 / SMS-04).
  providers: [DocumentsService, DocumentsSweeper, { provide: ACCOUNT_EVENTS, useClass: NoopAccountEvents }],
  exports: [DocumentsService],
})
export class DocumentsModule {}
