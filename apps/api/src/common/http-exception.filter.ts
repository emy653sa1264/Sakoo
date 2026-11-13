import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from './errors';
import { messages, type ErrorCode } from './messages.fa';

const BY_STATUS: Record<number, ErrorCode> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
};

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof AppError) {
      ({ status, code, details } = exception);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = BY_STATUS[status] ?? 'INTERNAL_ERROR';
    } else {
      // Log only the message: never the stack, request body or anything user-supplied.
      this.logger.error(exception instanceof Error ? exception.message : 'unknown error');
    }

    const body: { code: ErrorCode; message: string; details?: Record<string, unknown> } = {
      code,
      message: messages[code],
    };
    if (details) body.details = details;
    res.status(status).json(body);
  }
}
