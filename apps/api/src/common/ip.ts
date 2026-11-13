import { isIP } from 'node:net';

const UNKNOWN = 'unknown';

/** Expands a validated IPv6 literal (no zone) to its eight 16-bit groups. */
function groupsOf(ip: string): number[] {
  let s = ip;
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (v4) {
    const p = v4[1].split('.').map(Number);
    s = `${s.slice(0, -v4[1].length)}${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = s.split('::');
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  return [...head, ...Array<string>(fill).fill('0'), ...tail].map((g) => parseInt(g, 16));
}

/**
 * Rate-limit bucket for a client address. IPv4-mapped IPv6 collapses to the IPv4 form, other IPv6 is
 * bucketed by its /64 (one subscriber owns a whole /64), anything missing or unparseable shares the
 * single `unknown` bucket so a limit is never skipped for lack of an address.
 */
export function ipBucket(raw: unknown): string {
  if (typeof raw !== 'string') return UNKNOWN;
  let ip = raw.trim();
  const zone = ip.indexOf('%');
  if (zone >= 0) ip = ip.slice(0, zone);
  const dotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (dotted) ip = dotted[1];
  const family = isIP(ip);
  if (family === 4) return ip;
  if (family !== 6) return UNKNOWN;
  const g = groupsOf(ip.toLowerCase());
  if (g.length !== 8 || g.some((x) => !Number.isInteger(x))) return UNKNOWN;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  }
  return `v6:${g.slice(0, 4).map((x) => x.toString(16)).join(':')}`;
}
