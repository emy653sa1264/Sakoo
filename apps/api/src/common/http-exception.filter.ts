import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from './errors';
import { messages, type ErrorCode } from './messages.fa';

const BY_STATUS: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'RATE_LIMITED',
};

function codeForStatus(status: number): ErrorCode {
  if (BY_STATUS[status]) return BY_STATUS[status];
  return status >= 400 && status < 500 ? 'BAD_REQUEST' : 'INTERNAL_ERROR';
}

function retryAfterOf(source: unknown): number | undefined {
  const v = (source as { retryAfterSeconds?: unknown } | null | undefined)?.retryAfterSeconds;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.ceil(v) : undefined;
}

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    let status = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let details: Record<string, unknown> | undefined;
    let retryAfter: number | undefined;

    if (exception instanceof AppError) {
      ({ status, code, details } = exception);
      retryAfter = retryAfterOf(details);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = codeForStatus(status);
      retryAfter = retryAfterOf(exception.getResponse());
    } else {
      // Errors raised by express/body-parser carry a numeric status and a type (e.g. entity.too.large).
      const e = exception as { status?: unknown; statusCode?: unknown; type?: unknown } | null;
      const s = e?.status ?? e?.statusCode;
      if (typeof s === 'number' && s >= 400 && s < 500 && typeof e?.type === 'string') {
        status = s;
        code = status === 400 ? 'BAD_REQUEST' : codeForStatus(status);
      }
    }

    if (status === 429 && retryAfter) {
      details = { ...details, retryAfterSeconds: retryAfter };
      res.setHeader('Retry-After', String(retryAfter));
    }
    if (status >= 500) this.logScrubbed(exception, status, req);

    const body: { code: ErrorCode; message: string; details?: Record<string, unknown> } = {
      code,
      message: messages[code],
    };
    if (details) body.details = details;
    // Controllers may have set a public Cache-Control before throwing; an error must never be cached.
    res.removeHeader('Cache-Control');
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json(body);
  }

  /** Never logs message/stack: they can embed national IDs, mobiles or tokens (e.g. Mongo E11000). */
  private logScrubbed(exception: unknown, status: number, req: Request): void {
    const name = exception instanceof Error ? exception.constructor.name : typeof exception;
    const raw = (exception as { code?: unknown } | null)?.code;
    const appCode = exception instanceof AppError ? exception.code : typeof raw === 'string' ? raw : undefined;
    const path = (req?.originalUrl ?? req?.url ?? '').split('?')[0];
    this.logger.error(
      `${name}${appCode ? ` code=${appCode}` : ''} status=${status} ${req?.method ?? '-'} ${path}`,
    );
  }
}
