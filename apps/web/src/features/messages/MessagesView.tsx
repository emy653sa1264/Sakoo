import { type InfiniteData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Loader2, MessagesSquare, SendHorizontal, UserPlus } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Initials, PageTitle, QueryGate } from '@/features/family/ui';
import { faDate, faInt, faNum, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fetchThread, fetchThreads, messageKeys, sendMessage, type Message, type Side, type Thread, type ThreadPage } from './api';
import { notificationKeys } from '@/features/notifications/api';

const MAX = 1000;

interface SideConfig {
  base: string;
  /** Query parameter that selects the open thread. */
  param: string;
  subtitle: string;
  /** Peer role line under the name, from the connecting children. */
  relation: (children: string) => string;
  empty: { title: string; description: string; action?: { to: string; label: string } };
}

const firstNames = (children: { name: string }[]) => children.map((c) => c.name.split(' ')[0]).join(' و ');

const SIDES: Record<Side, SideConfig> = {
  parent: {
    base: '/parent/messages',
    param: 'coach',
    subtitle: 'گفت‌وگو با مربی فرزندتان',
    relation: (c) => `مربی ${c}`,
    empty: {
      title: 'هنوز گفت‌وگویی نیست',
      description: 'وقتی فرزندتان را به حساب خود متصل کنید، می‌توانید با مربی‌اش پیام بدهید.',
      action: { to: '/parent/link', label: 'افزودن فرزند' },
    },
  },
  coach: {
    base: '/coach/messages',
    param: 'parent',
    subtitle: 'گفت‌وگو با والدین شاگردان',
    relation: (c) => `والد ${c}`,
    empty: { title: 'هنوز گفت‌وگویی نیست', description: 'وقتی والدین حساب فرزندشان را متصل کنند، اینجا دیده می‌شوند.' },
  },
};

const tehranDay = (d: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date(d));
const stamp = (d: string) => (tehranDay(d) === tehranDay(new Date()) ? faTime(d) : faDate(d));

/* ---------- thread list ---------- */

function ThreadList({ side, threads, selected }: { side: Side; threads: Thread[]; selected?: string }) {
  const cfg = SIDES[side];
  return (
    <ul aria-label="گفت‌وگوها" className="divide-y divide-line overflow-hidden rounded-card border border-line/70 bg-white">
      {threads.map((t) => {
        const on = t.peerId === selected;
        return (
          <li key={t.peerId}>
            <Link
              to={`${cfg.base}?${cfg.param}=${encodeURIComponent(t.peerId)}`}
              aria-current={on ? 'true' : undefined}
              className={cn('flex items-center gap-3 px-4 py-3.5 hover:bg-surface', on && 'bg-primary-50 hover:bg-primary-50')}
            >
              <Initials name={t.peerName} size={44} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-[15px] font-bold text-ink">{t.peerName}</span>
                  {t.lastMessage && <span className="shrink-0 text-[11px] text-ink-2">{stamp(t.lastMessage.createdAt)}</span>}
                </span>
                <span className="block truncate text-caption font-normal text-ink-2">{cfg.relation(firstNames(t.children))}</span>
                <span className="mt-0.5 flex items-center justify-between gap-2">
                  <span className={cn('min-w-0 truncate text-sm', t.unread ? 'font-bold text-ink' : 'text-ink-2')}>
                    {t.lastMessage ? `${t.lastMessage.fromMe ? 'شما: ' : ''}${t.lastMessage.body}` : 'هنوز پیامی نیست'}
                  </span>
                  {t.unread > 0 && (
                    <span
                      aria-label={`${faInt(t.unread)} پیام خوانده‌نشده`}
                      className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-white"
                    >
                      {faInt(t.unread)}
                    </span>
                  )}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- thread ---------- */

function Bubble({ m }: { m: Message }) {
  return (
    <li className={cn('flex', m.fromMe ? 'justify-start' : 'justify-end')}>
      <div
        className={cn(
          'max-w-[82%] rounded-[18px] px-3.5 py-2 text-sm leading-6 whitespace-pre-wrap break-words',
          m.fromMe ? 'rounded-ss-[6px] bg-primary text-white' : 'rounded-se-[6px] border border-line/70 bg-white text-ink',
        )}
      >
        {m.body}
        <div className={cn('mt-0.5 text-[11px]', m.fromMe ? 'text-white/75' : 'text-ink-2')}>{stamp(m.createdAt)}</div>
      </div>
    </li>
  );
}

function Composer({ onSend, pending, error }: { onSend: (body: string) => Promise<unknown>; pending: boolean; error?: string }) {
  const [text, setText] = useState('');
  const body = text.trim();
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!body || pending || body.length > MAX) return;
    try {
      await onSend(body);
      setText('');
    } catch {
      /* error shown above the box */
    }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
  };
  return (
    <form onSubmit={submit} className="border-t border-line bg-white p-3">
      {error && <FormAlert className="mb-2">{error}</FormAlert>}
      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor="message-body">
          متن پیام
        </label>
        <textarea
          id="message-body"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          rows={1}
          maxLength={MAX + 50}
          placeholder="پیام خود را بنویسید…"
          className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-control border border-line bg-surface px-3.5 py-2.5 text-base text-ink outline-none placeholder:text-ink-2/70 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 md:text-sm"
        />
        <Button type="submit" size="icon" className="size-11 shrink-0 rounded-full" disabled={!body || pending || body.length > MAX} aria-label="ارسال">
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <SendHorizontal className="-scale-x-100" aria-hidden="true" />}
        </Button>
      </div>
      {body.length > MAX - 100 && (
        <p className={cn('mt-1 text-[11px]', body.length > MAX ? 'text-danger' : 'text-ink-2')}>
          {faNum(body.length)} از {faNum(MAX)} نویسه
        </p>
      )}
    </form>
  );
}

function ThreadView({ side, peerId, fallback }: { side: Side; peerId: string; fallback?: Thread }) {
  const cfg = SIDES[side];
  const qc = useQueryClient();
  const key = messageKeys.thread(side, peerId);
  const q = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => fetchThread(side, peerId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.items[0]?.id : undefined),
    refetchInterval: 30_000,
  });
  // Opening the thread marks incoming messages (and their bell notifications) read on the server:
  // refresh the list, the badge and the bell.
  useEffect(() => {
    if (q.dataUpdatedAt) {
      void qc.invalidateQueries({ queryKey: messageKeys.threads(side) });
      void qc.invalidateQueries({ queryKey: messageKeys.unread });
      void qc.invalidateQueries({ queryKey: notificationKeys.all });
    }
  }, [q.dataUpdatedAt, qc, side]);

  const send = useMutation({
    mutationFn: (body: string) => sendMessage(side, peerId, body),
    onSuccess: (m) => {
      qc.setQueryData<InfiniteData<ThreadPage, string | undefined>>(key, (d) =>
        d ? { ...d, pages: d.pages.map((p, i) => (i === 0 ? { ...p, items: [...p.items, m] } : p)) } : d,
      );
      void qc.invalidateQueries({ queryKey: messageKeys.threads(side) });
      void qc.invalidateQueries({ queryKey: messageKeys.unread });
      void qc.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });

  // Pages are newest-first; show oldest → newest.
  const items = q.data ? [...q.data.pages].reverse().flatMap((p) => p.items) : [];
  const peer = q.data?.pages[0]?.peer ?? (fallback ? { id: fallback.peerId, name: fallback.peerName, children: fallback.children } : undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const lastId = items.at(-1)?.id;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  return (
    <section
      aria-label={peer?.name ?? 'گفت‌وگو'}
      className="flex h-[calc(100dvh-13rem)] min-h-[420px] flex-col overflow-hidden rounded-card border border-line/70 bg-surface lg:h-[calc(100dvh-12rem)]"
    >
      <header className="flex items-center gap-3 border-b border-line bg-white px-3 py-2.5">
        <Link to={cfg.base} aria-label="بازگشت به گفت‌وگوها" className="grid size-9 shrink-0 place-items-center rounded-control text-ink hover:bg-surface lg:hidden">
          <ChevronRight className="size-5" aria-hidden="true" />
        </Link>
        {peer && <Initials name={peer.name} size={40} />}
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-bold text-ink">{peer?.name ?? '…'}</h2>
          {peer && <p className="truncate text-caption font-normal text-ink-2">{cfg.relation(firstNames(peer.children))}</p>}
        </div>
      </header>
      <div ref={scroller} role="log" aria-label={peer ? `گفت‌وگو با ${peer.name}` : 'پیام‌ها'} className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
        <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
          {q.hasNextPage && (
            <div className="mb-3 text-center">
              <Button variant="outline" size="sm" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
                {q.isFetchingNextPage && <Loader2 className="animate-spin" aria-hidden="true" />}
                پیام‌های قبلی
              </Button>
            </div>
          )}
          {items.length ? (
            <ol className="space-y-2">
              {items.map((m) => (
                <Bubble key={m.id} m={m} />
              ))}
            </ol>
          ) : (
            q.data && <p className="py-10 text-center text-sm text-ink-2">اولین پیام را بفرستید.</p>
          )}
        </QueryGate>
      </div>
      <Composer onSend={(b) => send.mutateAsync(b)} pending={send.isPending} error={send.error?.message} />
    </section>
  );
}

/* ---------- page ---------- */

/**
 * Parent ↔ coach inbox (board 05 look). Phones show the list or the open thread; desktop shows both.
 * The open thread lives in `?coach=` (parent) or `?parent=` (coach) so notification links can open it.
 */
export function MessagesView({ side }: { side: Side }) {
  const cfg = SIDES[side];
  const [params] = useSearchParams();
  const selected = params.get(cfg.param) ?? undefined;
  const q = useQuery({ queryKey: messageKeys.threads(side), queryFn: () => fetchThreads(side), refetchInterval: 60_000 });
  const threads = q.data ?? [];

  return (
    <div className="space-y-4 lg:space-y-5">
      <div className={cn(selected && 'hidden lg:block')}>
        <PageTitle title="پیام‌ها" subtitle={cfg.subtitle} />
      </div>
      <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
        {threads.length || selected ? (
          <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-5">
            <div className={cn('min-w-0', selected && 'hidden lg:block')}>
              <ThreadList side={side} threads={threads} selected={selected} />
            </div>
            {selected ? (
              <ThreadView key={selected} side={side} peerId={selected} fallback={threads.find((t) => t.peerId === selected)} />
            ) : (
              <div className="hidden lg:block">
                <EmptyState className="h-full justify-center bg-white" icon={MessagesSquare} title="یک گفت‌وگو را انتخاب کنید" />
              </div>
            )}
          </div>
        ) : (
          <EmptyState
            className="bg-white"
            icon={side === 'parent' ? UserPlus : MessagesSquare}
            title={cfg.empty.title}
            description={cfg.empty.description}
            action={
              cfg.empty.action && (
                <Button asChild>
                  <Link to={cfg.empty.action.to}>{cfg.empty.action.label}</Link>
                </Button>
              )
            }
          />
        )}
      </QueryGate>
    </div>
  );
}
