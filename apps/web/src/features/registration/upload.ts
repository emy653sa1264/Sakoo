import { MSG_OFFLINE } from '@sakko/web-common';

export class UploadError extends Error {
  readonly offline: boolean;
  constructor(message: string, offline = false) {
    super(message);
    this.offline = offline;
  }
}

export interface PresignedTarget {
  url: string;
  fields: Record<string, string>;
}

export const UPLOAD_TIMEOUT_MS = 120_000;
const MSG_UPLOAD_FAILED = 'بارگذاری فایل ناموفق بود؛ لطفاً دوباره تلاش کنید';

/**
 * POSTs the file to the presigned storage target as multipart/form-data. XHR (not fetch) for upload progress.
 * Cross-origin: no cookies (withCredentials=false), no Authorization header. Presigned fields go first and
 * `file` MUST be the last part. Progress is reported as an integer 0..100.
 */
export function uploadToPresigned(target: PresignedTarget, file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadError('بارگذاری لغو شد'));
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    for (const [k, v] of Object.entries(target.fields)) form.append(k, v);
    form.append('file', file);

    xhr.open('POST', target.url);
    xhr.withCredentials = false;
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new UploadError(MSG_UPLOAD_FAILED)));
    xhr.onerror = () => reject(new UploadError(navigator.onLine === false ? MSG_OFFLINE : MSG_UPLOAD_FAILED, navigator.onLine === false));
    xhr.ontimeout = () => reject(new UploadError(MSG_UPLOAD_FAILED));
    xhr.onabort = () => reject(new UploadError('بارگذاری لغو شد'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}
