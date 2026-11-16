import { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';

export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.enableCors({ origin: env().WEB_ORIGIN, credentials: true });
}
