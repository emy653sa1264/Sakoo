import 'reflect-metadata';

try {
  process.loadEnvFile();
} catch {
  /* no .env file: rely on the real environment */
}
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './main.config.js';
import { env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(env().PORT);
}
bootstrap();
