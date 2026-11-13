/**
 * Post-login redirect target. Only same-origin relative paths: a single leading "/", no "//",
 * no backslashes, no control characters, no scheme. Anything else falls back to the default.
 */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (typeof next !== 'string' || next === '') return fallback;
  if (!next.startsWith('/') || next.startsWith('//')) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  if (/%2f|%5c/i.test(next)) return fallback; // encoded slash/backslash can be decoded into // later
  try {
    const u = new URL(next, 'http://same.invalid');
    if (u.origin !== 'http://same.invalid') return fallback;
  } catch {
    return fallback;
  }
  return next;
}
