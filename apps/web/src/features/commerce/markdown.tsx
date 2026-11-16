import type { ReactNode } from 'react';

/** Inline: **bold**, *italic*, [text](https://…). Everything else is plain text (React escapes it). */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1] !== undefined) out.push(<strong key={k}>{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(<em key={k}>{m[2]}</em>);
    else
      out.push(
        <a key={k} href={m[4]} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-4">
          {m[3]}
        </a>,
      );
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * A deliberately small Markdown subset for blog bodies: `#`–`###` headings, paragraphs, `-`/`1.` lists,
 * `>` quotes, bold/italic and http(s) links. Raw HTML is shown as text, never injected.
 */
export function Markdown({ source, className }: { source: string; className?: string }) {
  const blocks = source.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const nodes: ReactNode[] = [];
  blocks.forEach((raw, b) => {
    const block = raw.trim();
    if (!block) return;
    const key = `b${b}`;
    const h = /^(#{1,3})\s+(.*)$/.exec(block);
    const lines = block.split('\n');
    if (h && lines.length === 1) {
      const level = h[1].length;
      const cls = level === 1 ? 'text-2xl font-extrabold' : level === 2 ? 'text-xl font-extrabold' : 'text-lg font-bold';
      // h1 is the page title, so body headings start at h2.
      const Tag = (['h2', 'h2', 'h3'] as const)[level - 1];
      nodes.push(
        <Tag key={key} className={`mt-8 text-ink ${cls}`}>
          {inline(h[2], key)}
        </Tag>,
      );
    } else if (lines.every((l) => /^[-*]\s+/.test(l))) {
      nodes.push(
        <ul key={key} className="mt-4 list-disc space-y-1.5 ps-6">
          {lines.map((l, i) => (
            <li key={i}>{inline(l.replace(/^[-*]\s+/, ''), `${key}-${i}`)}</li>
          ))}
        </ul>,
      );
    } else if (lines.every((l) => /^\d+[.)]\s+/.test(l))) {
      nodes.push(
        <ol key={key} className="mt-4 list-decimal space-y-1.5 ps-6">
          {lines.map((l, i) => (
            <li key={i}>{inline(l.replace(/^\d+[.)]\s+/, ''), `${key}-${i}`)}</li>
          ))}
        </ol>,
      );
    } else if (lines.every((l) => l.startsWith('>'))) {
      nodes.push(
        <blockquote key={key} className="mt-5 border-s-4 border-saffron bg-saffron-50 px-4 py-3 text-ink">
          {inline(lines.map((l) => l.replace(/^>\s?/, '')).join(' '), key)}
        </blockquote>,
      );
    } else {
      nodes.push(
        <p key={key} className="mt-4">
          {lines.flatMap((l, i) => (i ? [<br key={`br${i}`} />, ...inline(l, `${key}-${i}`)] : inline(l, `${key}-${i}`)))}
        </p>,
      );
    }
  });
  return <div className={`text-body text-ink-2 ${className ?? ''}`}>{nodes}</div>;
}

/** ~200 words a minute, at least 1. */
export function readingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
