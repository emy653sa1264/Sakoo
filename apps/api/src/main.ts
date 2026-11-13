import 'reflect-metadata';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { Request, Response } from 'express';

async function bootstrap() {
  try {
    process.loadEnvFile(resolve(__dirname, '../../../.env'));
  } catch {
    // no .env file; rely on the process environment
  }
  const { AppModule } = await import('./app.module');
  const { createOpenApiDocument } = await import('./openapi');
  const { loadEnv } = await import('./config/env');
  const env = loadEnv(process.env);

  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const doc = createOpenApiDocument(app);
  app
    .getHttpAdapter()
    .get('/openapi.json', (_req: Request, res: Response) => res.json(doc));
  await app.listen(env.PORT);
}

bootstrap().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
