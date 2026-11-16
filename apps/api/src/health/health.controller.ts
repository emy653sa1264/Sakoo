import { Controller, Get, Inject } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { Public } from '../auth/public.decorator.js';

@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly mongo: Connection, @Inject(REDIS) private readonly redis: Redis) {}

  @Public()
  @Get()
  async check() {
    const mongo = await this.mongo.db?.admin().ping().then(() => 'up').catch(() => 'down');
    const redis = await this.redis.ping().then((r: string) => (r === 'PONG' ? 'up' : 'down')).catch(() => 'down');
    return { mongo: mongo ?? 'down', redis };
  }
}
