export const MSG_NETWORK_OR_SERVER = 'خطا در ارتباط با سرور؛ لطفاً دوباره تلاش کنید';
export const MSG_OFFLINE = 'اتصال اینترنت برقرار نیست';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

/** Builds an ApiError from a failed response; never throws, never leaks the raw Response. */
export async function errorFromResponse(res: Response): Promise<ApiError> {
  try {
    const body: unknown = await res.clone().json();
    if (body && typeof body === 'object') {
      const b = body as { code?: unknown; message?: unknown; details?: unknown };
      if (typeof b.code === 'string' && typeof b.message === 'string') {
        return new ApiError(res.status, b.code, b.message, b.details);
      }
    }
  } catch {
    // non-JSON body: fall through
  }
  return new ApiError(res.status, 'NETWORK_OR_SERVER_ERROR', MSG_NETWORK_OR_SERVER);
}
