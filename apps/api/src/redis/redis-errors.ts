import type { Logger } from '@nestjs/common';

/**
 * Error classes that mean "our command/script is wrong" (Lua error, WRONGTYPE, bad arguments, parser bug)
 * rather than "Redis cannot be reached". Both fail closed with 503, but they need different alerts.
 */
const PROGRAMMING_ERRORS = new Set(['ReplyError', 'ParserError', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError']);

/**
 * Logs ONE line with the error class name only (messages can embed URLs, credentials or key names).
 * `redis script error` = programming/script problem; `redis unavailable` = connectivity.
 */
export function logRedisFailure(logger: Pick<Logger, 'error'>, err: unknown): void {
  const name = err instanceof Error ? err.name : typeof err;
  const kind = PROGRAMMING_ERRORS.has(name) ? 'redis script error' : 'redis unavailable';
  logger.error(`${kind}: ${name}`);
}
