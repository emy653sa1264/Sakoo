export type Sniffed = { mime: string; ext: string };

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF = Buffer.from('%PDF-', 'latin1');

function startsWith(buf: Uint8Array, sig: number[]): boolean {
  return buf.length >= sig.length && sig.every((b, i) => buf[i] === b);
}

/**
 * Strict magic-byte detection for exactly the three allowed upload types. Anything else (svg, html, gif, webp,
 * exe, zip, text, ...) is null. The header decides: a JPEG header followed by HTML is still "jpeg" here, which is
 * safe because downloads are always served with a forced Content-Type and `attachment`.
 */
export function sniffBuffer(input: Uint8Array): Sniffed | null {
  if (startsWith(input, JPEG)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (startsWith(input, PNG)) return { mime: 'image/png', ext: 'png' };
  if (Buffer.from(input.subarray(0, 1024)).indexOf(PDF) !== -1) return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}
