import 'reflect-metadata';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';

async function bootstrap() {
  try {
    process.loadEnvFile(resolve(__dirname, '../../../.env'));
  } catch {
    // no .env file; rely on the process environment
  }
  const { AppModule } = await import('./app.module');
  const { configureApp } = await import('./configure-app');
  const { loadEnv } = await import('./config/env');
  const env = loadEnv(process.env);

  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  configureApp(app, env);
  await app.listen(env.PORT);
}

bootstrap().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
