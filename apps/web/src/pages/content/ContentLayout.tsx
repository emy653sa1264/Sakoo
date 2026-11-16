import type { ReactNode } from 'react';
import { Link } from 'react-router';

export interface ContentSection {
  id: string;
  title: string;
  body: ReactNode;
}

/** Shared layout for the static content pages (terms, privacy, about): title, intro, contents list, sections. */
export function ContentLayout({
  title,
  intro,
  updated,
  sections,
  footer,
}: {
  title: string;
  intro: ReactNode;
  updated?: string;
  sections: ContentSection[];
  footer?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14">
      <header className="max-w-3xl">
        <h1 className="text-[28px] leading-tight font-extrabold text-ink sm:text-h1">{title}</h1>
        <div className="mt-4 text-[15px] leading-8 text-ink-2">{intro}</div>
        {updated && <p className="mt-3 text-[13px] text-ink-2">آخرین به‌روزرسانی: {updated}</p>}
      </header>
      <div className="mt-8 grid gap-8 lg:grid-cols-[240px_1fr]">
        <nav aria-label="فهرست مطالب" className="h-max rounded-card border border-line/70 bg-white p-4 lg:sticky lg:top-24">
          <p className="mb-2 text-sm font-bold text-ink">فهرست</p>
          <ol className="space-y-1.5 text-sm">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-ink-2 hover:text-primary">
                  {`${(i + 1).toLocaleString('fa-IR')}. ${s.title}`}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="min-w-0 space-y-4">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24 rounded-card border border-line/70 bg-white p-5 sm:p-7">
              <h2 id={`${s.id}-h`} className="text-lg font-extrabold text-ink sm:text-xl">
                {`${(i + 1).toLocaleString('fa-IR')}. ${s.title}`}
              </h2>
              <div className="content-prose mt-3">{s.body}</div>
            </section>
          ))}
          {footer}
        </div>
      </div>
    </div>
  );
}

/** Paragraph and list styles for content bodies (kept here so pages stay plain JSX). */
export function P({ children }: { children: ReactNode }) {
  return <p className="text-[15px] leading-8 text-ink-2 [&+p]:mt-3">{children}</p>;
}

export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-2 list-disc space-y-1.5 ps-5 text-[15px] leading-8 text-ink-2 marker:text-primary">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export function A({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="font-bold text-primary hover:underline">
      {children}
    </Link>
  );
}
