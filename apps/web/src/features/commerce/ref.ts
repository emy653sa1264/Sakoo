/** A coach's «store link» (`?ref=<coach code>`) is remembered for a week and sent with the order. */
const KEY = 'seko.storeRef';
const TTL = 7 * 86_400_000;

export function captureStoreRef(search = window.location.search, now = Date.now()) {
  const code = new URLSearchParams(search).get('ref');
  if (code && /^\d{4}$/.test(code)) localStorage.setItem(KEY, JSON.stringify({ code, until: now + TTL }));
}

export function storeRef(now = Date.now()): string | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code: string; until: number } | null;
    return v && v.until > now ? v.code : undefined;
  } catch {
    return undefined;
  }
}
