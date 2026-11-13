import { AppError } from './errors';

const OUTAGE_ERRORS = new Set([
  'MongooseServerSelectionError',
  'MongoServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoNotConnectedError',
]);
const READ_TIMEOUT_MS = 2000;

export function isOutage(err: unknown): boolean {
  const e = err as { name?: string; message?: string } | null;
  if (!e || typeof e.name !== 'string') return false;
  return OUTAGE_ERRORS.has(e.name) || (e.name === 'MongooseError' && /buffering timed out/i.test(String(e.message)));
}

/** Time-boxed (~2 s) read that turns "database unreachable" into a fast 503 instead of a 10 s buffered hang / 500. */
export async function guardedRead<T>(read: PromiseLike<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AppError('SERVICE_UNAVAILABLE', 503)), READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([Promise.resolve(read), timeout]);
  } catch (err) {
    if (isOutage(err)) throw new AppError('SERVICE_UNAVAILABLE', 503);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
