import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

const DEFAULTS: Record<number, [string, string]> = {
  400: ['BAD_REQUEST', 'درخواست نامعتبر است.'],
  401: ['UNAUTHORIZED', 'لطفاً دوباره وارد شوید.'],
  403: ['FORBIDDEN', 'به این بخش دسترسی ندارید.'],
  404: ['NOT_FOUND', 'موردی یافت نشد.'],
  413: ['FILE_TOO_LARGE', 'حجم فایل حداکثر ۵ مگابایت است.'],
  429: ['TOO_MANY_REQUESTS', 'تعداد درخواست‌ها زیاد است. کمی بعد تلاش کنید.'],
  500: ['INTERNAL_ERROR', 'خطای غیرمنتظره رخ داد. دوباره تلاش کنید.'],
};

/** Normalizes every error to `{ statusCode, code, message }` with a Persian message. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const body = exception instanceof HttpException ? exception.getResponse() : undefined;
    if (body && typeof body === 'object' && 'code' in body) {
      res.status(status).json(body);
      return;
    }
    if (status >= 500) this.log.error(exception);
    const [code, message] = DEFAULTS[status] ?? DEFAULTS[status >= 500 ? 500 : 400];
    res.status(status).json({ statusCode: status, code, message });
  }
}
