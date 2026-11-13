import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { createS3Client, S3_CLIENT, StorageService } from './storage.service';

// The client is created lazily by the SDK (no network on boot); the bucket is ensured on first use.
@Global()
@Module({
  providers: [{ provide: S3_CLIENT, inject: [ENV], useFactory: (env: Env) => createS3Client(env) }, StorageService],
  exports: [StorageService],
})
export class StorageModule {}
