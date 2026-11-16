import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Mirrors apps/api/src/messages (p15). A thread is parent × coach; `side` is the caller's side. */
export type Side = 'parent' | 'coach';

export interface Message {
  id: string;
  body: string;
  fromMe: boolean;
  createdAt: string;
  readAt?: string;
}

export interface Thread {
  peerId: string;
  peerName: string;
  children: { id: string; name: string }[];
  unread: number;
  lastMessage: Message | null;
}

export interface ThreadPage {
  peer: { id: string; name: string; children: { id: string; name: string }[] };
  /** Oldest → newest. */
  items: Message[];
  hasMore: boolean;
}

export const messageKeys = {
  all: ['messages'] as const,
  threads: (side: Side) => ['messages', side, 'threads'] as const,
  thread: (side: Side, peerId: string) => ['messages', side, 'thread', peerId] as const,
  unread: ['messages', 'unread'] as const,
};

const base = (side: Side) => `/${side}/messages/threads`;

export const fetchThreads = (side: Side) => api<Thread[]>(base(side));
export const fetchThread = (side: Side, peerId: string, before?: string) =>
  api<ThreadPage>(`${base(side)}/${encodeURIComponent(peerId)}`, { query: before ? { before } : undefined });
export const sendMessage = (side: Side, peerId: string, body: string) =>
  api<Message>(`${base(side)}/${encodeURIComponent(peerId)}`, { method: 'POST', body: { body } });
export const fetchUnreadMessages = () => api<{ count: number }>('/messages/unread-count');

/** Nav badge count (`unreadMessages`). */
export const useUnreadMessages = () =>
  useQuery({ queryKey: messageKeys.unread, queryFn: fetchUnreadMessages, refetchInterval: 60_000, staleTime: 30_000, select: (r) => r.count });
