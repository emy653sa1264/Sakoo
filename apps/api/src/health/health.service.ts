import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type Redis from 'ioredis';
import type { HealthResponse } from './health.dto';

export const REDIS = Symbol('REDIS');
const TIMEOUT_MS = 2000;

export async function safe(probe: () => Promise<unknown>): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class HealthService implements OnModuleDestroy {
  constructor(
    @InjectConnection() private readonly mongo: Connection,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  async check(): Promise<HealthResponse> {
    const [mongo, redis] = await Promise.all([
      safe(() => this.mongo.db!.admin().ping()),
      safe(() => this.redis.ping()),
    ]);
    return { status: mongo && redis ? 'ok' : 'degraded', mongo, redis };
  }
}
