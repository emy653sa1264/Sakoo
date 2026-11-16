import { z } from 'zod';
import { AppException } from './errors.js';

/** Parse a request body/query with zod; throws 400 VALIDATION_ERROR with the first Persian message. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0];
    const field = issue.path.join('.');
    throw new AppException('VALIDATION_ERROR', field ? `${field}: ${issue.message}` : issue.message, 400);
  }
  return r.data;
}
