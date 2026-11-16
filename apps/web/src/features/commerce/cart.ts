import { useSyncExternalStore } from 'react';
import type { ProductDto } from './api';

export interface CartLine {
  productId: string;
  slug: string;
  title: string;
  price: number;
  category: string;
  imageFileId?: string;
  qty: number;
}

const KEY = 'seko.cart.v1';
export const MAX_QTY = 20;
const listeners = new Set<() => void>();
let lines: CartLine[] = load();

function load(): CartLine[] {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as CartLine[]) : [];
    return Array.isArray(v) ? v.filter((l) => l && typeof l.productId === 'string' && l.qty > 0) : [];
  } catch {
    return [];
  }
}

function set(next: CartLine[]) {
  lines = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: cart lives in memory only */
  }
  for (const l of listeners) l();
}

/** Per-viewer cart (a browser convenience; the order on the server is the source of truth). */
export const cart = {
  get: () => lines,
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  add(p: ProductDto, qty = 1) {
    const cur = lines.find((l) => l.productId === p.id);
    if (cur) return cart.setQty(p.id, cur.qty + qty);
    set([...lines, { productId: p.id, slug: p.slug, title: p.title, price: p.price, category: p.category, imageFileId: p.imageFileIds[0], qty: Math.min(qty, MAX_QTY) }]);
  },
  setQty(productId: string, qty: number) {
    set(qty <= 0 ? lines.filter((l) => l.productId !== productId) : lines.map((l) => (l.productId === productId ? { ...l, qty: Math.min(qty, MAX_QTY) } : l)));
  },
  remove: (productId: string) => set(lines.filter((l) => l.productId !== productId)),
  clear: () => set([]),
  /** Test hook: re-read storage. */
  reload: () => set(load()),
};

export function useCart() {
  const items = useSyncExternalStore(cart.subscribe, cart.get, cart.get);
  const count = items.reduce((a, l) => a + l.qty, 0);
  const total = items.reduce((a, l) => a + l.qty * l.price, 0);
  return { items, count, total };
}
