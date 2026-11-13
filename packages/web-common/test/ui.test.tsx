import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EmptyState, ErrorState, Forbidden } from '../src/ui';

describe('UI states', () => {
  it('EmptyState renders title, description and action', () => {
    const onAction = vi.fn();
    render(<EmptyState title="خالی" description="چیزی نیست" actionLabel="افزودن" onAction={onAction} />);
    expect(screen.getByText('خالی')).toBeInTheDocument();
    expect(screen.getByText('چیزی نیست')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'افزودن' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
  it('EmptyState without action has no button', () => {
    render(<EmptyState title="خالی" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('ErrorState retries', () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
  it('Forbidden shows Persian copy', () => {
    render(<Forbidden />);
    expect(screen.getByText('دسترسی ندارید')).toBeInTheDocument();
  });
});

describe('RTL / token discipline', () => {
  const PHYSICAL = /(?<![\w-])(ml-|mr-|pl-|pr-|left-|right-|text-left|text-right|rounded-l(?![a-z])|rounded-r(?![a-z])|border-l(?![a-z])|border-r(?![a-z]))/;
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : /\.(tsx?|css)$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : [],
    );
  const roots = [join(import.meta.dirname, '../src'), join(import.meta.dirname, '../../../apps/admin/src')];

  it.each(roots.map((r) => [r.replace(/\\/g, '/').split('/').slice(-3).join('/'), r] as const))(
    'no physical-direction Tailwind classes under %s',
    (_n, root) => {
      const files = walk(root);
      expect(files.length).toBeGreaterThan(0);
      const hits = files.flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .flatMap((line, i) => (PHYSICAL.test(line) ? [`${f}:${i + 1}: ${line.trim()}`] : [])),
      );
      expect(hits).toEqual([]);
    },
  );

  it('web-common UI uses no hard-coded colours or muted-foreground', () => {
    const src = walk(join(import.meta.dirname, '../src/ui')).map((f) => readFileSync(f, 'utf8')).join('\n');
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|text-muted-foreground|\b(?:bg|text|border)-(?:red|blue|gray|green|white|black)\b/);
  });
});
