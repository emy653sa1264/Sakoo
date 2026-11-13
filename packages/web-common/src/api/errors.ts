export const MSG_NETWORK_OR_SERVER = 'خطا در ارتباط با سرور؛ لطفاً دوباره تلاش کنید';
export const MSG_OFFLINE = 'اتصال اینترنت برقرار نیست';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  /** From the Retry-After header (429/503), whole seconds, never negative. */
  readonly retryAfterSeconds?: number;

  constructor(status: number, code: string, message: string, details?: unknown, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
    if (retryAfterSeconds !== undefined) this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Retry-After: integer seconds or an HTTP-date; returns undefined when absent/unparseable. */
export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (/^\d+$/.test(v)) {
    const n = Number(v);
    return Number.isSafeInteger(n) ? n : undefined;
  }
  const t = Date.parse(v);
  if (Number.isNaN(t)) return undefined;
  const secs = Math.max(0, Math.ceil((t - Date.now()) / 1000));
  return Number.isSafeInteger(secs) ? secs : undefined;
}

/** Builds an ApiError from a failed response; never throws, never leaks the raw Response. */
export async function errorFromResponse(res: Response): Promise<ApiError> {
  const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
  try {
    const body: unknown = await res.clone().json();
    if (body && typeof body === 'object') {
      const b = body as { code?: unknown; message?: unknown; details?: unknown };
      if (typeof b.code === 'string' && typeof b.message === 'string') {
        return new ApiError(res.status, b.code, b.message, b.details, retryAfter);
      }
    }
  } catch {
    // non-JSON body: fall through
  }
  return new ApiError(res.status, 'NETWORK_OR_SERVER_ERROR', MSG_NETWORK_OR_SERVER, undefined, retryAfter);
}
