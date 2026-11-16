import { HttpException } from '@nestjs/common';

/** Error with a stable English code and a Persian user-facing message. */
export class AppException extends HttpException {
  constructor(public readonly code: string, message: string, status: number) {
    super({ statusCode: status, code, message }, status);
  }
}
