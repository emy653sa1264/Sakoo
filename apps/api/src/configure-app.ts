import { ValidationPipe, type INestApplication, type ValidationError } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { Request, Response } from 'express';
import { AppError } from './common/errors';
import { AppExceptionFilter } from './common/http-exception.filter';
import type { Env } from './config/env';
import { createOpenApiDocument } from './openapi';

function fieldPaths(errors: ValidationError[], prefix = ''): string[] {
  return errors.flatMap((e) => {
    const path = prefix ? `${prefix}.${e.property}` : e.property;
    const nested = e.children?.length ? fieldPaths(e.children, path) : [];
    return e.constraints ? [path, ...nested] : nested;
  });
}

/** Shared by main.ts, the contract generator and every e2e/integration test. */
export function configureApp(app: INestApplication, env: Env): void {
  const http = app as NestExpressApplication;
  http.set('trust proxy', 1);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new AppError('VALIDATION_FAILED', 400, { fields: [...new Set(fieldPaths(errors))] }),
    }),
  );
  app.useGlobalFilters(new AppExceptionFilter());

  if (env.NODE_ENV !== 'production') {
    let doc: ReturnType<typeof createOpenApiDocument> | undefined;
    app.getHttpAdapter().get('/api/openapi.json', (_req: Request, res: Response) => {
      doc ??= createOpenApiDocument(app);
      res.json(doc);
    });
  }
}
