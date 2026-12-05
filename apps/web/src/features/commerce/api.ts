import type { OrderPartStatus, OrderStatus, PaymentPurpose, PaymentStatus, WalletEntryKind, WithdrawalStatus } from '@seko/shared';
import { api } from '@/lib/api';

/* ---------- DTOs (mirror apps/api to*Dto) ---------- */

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface WalletDto {
  balance: number;
  currency: 'IRT';
}

/** `amount` is signed: positive = credit, negative = debit. */
export interface WalletEntryDto {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: WalletEntryKind;
  description: string;
  ref?: { type: string; id: string };
  createdAt: string;
}

export interface WithdrawalDto {
  id: string;
  amount: number;
  sheba: string;
  accountHolder: string;
  status: WithdrawalStatus;
  adminNote?: string;
  bankRef?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface PaymentDto {
  id: string;
  purpose: PaymentPurpose;
  refId?: string;
  /** club_fee only: slug of the club being joined. */
  clubSlug?: string;
  amount: number;
  status: PaymentStatus;
  gateway: string;
  description: string;
  refNumber?: string;
  paidAt?: string;
  createdAt: string;
}

export interface ProductDto {
  id: string;
  title: string;
  slug: string;
  description: string;
  price: number;
  category: string;
  imageFileIds: string[];
  inStock: boolean;
  /** Store selling it; null = SEKO's own shop. */
  seller?: SellerRef | null;
}
export interface SellerRef {
  name: string;
  slug: string;
}
export interface AdminProductDto extends ProductDto {
  stock: number;
  active: boolean;
  /** Switched off by the admin: the seller cannot switch it back on. */
  adminDisabled?: boolean;
  /** Store owner's user id (seller products only). */
  sellerId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingDto {
  fullName: string;
  mobile: string;
  provinceId: string;
  cityId: string;
  address: string;
  postalCode: string;
}

export type PayWith = 'wallet' | 'gateway';

export interface OrderItemDto {
  productId: string;
  title: string;
  price: number;
  qty: number;
  lineTotal: number;
  /** Absent = SEKO's own item. */
  sellerId?: string;
}

/** One seller's share of a paid order (key = seller id, or `seko`). */
export interface OrderPartDto {
  key: string;
  sellerId: string | null;
  store: SellerRef | null;
  subtotal: number;
  status: OrderPartStatus;
  trackingCode?: string;
  cancelReason?: string;
  shippedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  /** Buyer reported a problem; no automatic payout until the admin resolves it. */
  disputed?: boolean;
  disputeReason?: string;
  /** Admin and seller views only. */
  settledAt?: string;
  payout?: number;
  commissionPercent?: number;
}

export interface OrderDto {
  id: string;
  number: number;
  items: OrderItemDto[];
  /** Empty until paid. */
  parts: OrderPartDto[];
  total: number;
  status: OrderStatus;
  payWith: PayWith;
  paymentId?: string;
  shipping: ShippingDto;
  history: { status: OrderStatus; at: string }[];
  paidAt?: string;
  createdAt: string;
}

export interface UserSummary {
  id: string;
  mobile: string;
  name?: string;
}

export interface PostSummaryDto {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverFileId?: string;
  category: string;
  tags: string[];
  publishedAt?: string;
}
export interface PostDto extends PostSummaryDto {
  body: string;
}
export interface AdminPostDto extends PostDto {
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

/* ---------- query keys ---------- */

export const commerceKeys = {
  wallet: ['wallet'] as const,
  transactions: (page: number) => ['wallet', 'transactions', page] as const,
  withdrawals: ['wallet', 'withdrawals'] as const,
  payment: (id: string) => ['payments', id] as const,
  products: (q: { q?: string; category?: string }) => ['shop', 'products', q] as const,
  product: (slug: string) => ['shop', 'product', slug] as const,
  orders: ['shop', 'orders'] as const,
  order: (id: string) => ['shop', 'orders', id] as const,
  posts: (q: { q?: string; category?: string; page?: number }) => ['blog', 'posts', q] as const,
  post: (slug: string) => ['blog', 'post', slug] as const,
};

/* ---------- user ---------- */

export const fetchWallet = () => api<WalletDto>('/wallet');
export const fetchTransactions = (page = 1, limit = 50) =>
  api<Page<WalletEntryDto>>('/wallet/transactions', { query: { page, limit } });
export const startTopup = (amount: number) =>
  api<{ paymentId: string; redirectUrl: string }>('/wallet/topup', { method: 'POST', body: { amount } });
export const fetchMyWithdrawals = () => api<Page<WithdrawalDto>>('/wallet/withdrawals', { query: { limit: 50 } });
export const requestWithdrawal = (body: { amount: number; sheba: string; accountHolder: string }) =>
  api<WithdrawalDto>('/wallet/withdrawals', { method: 'POST', body });

export const fetchPayment = (id: string) => api<PaymentDto>(`/payments/${encodeURIComponent(id)}`);

export const fetchProducts = (q: { q?: string; category?: string; page?: number }) =>
  api<Page<ProductDto> & { categories: string[] }>('/shop/products', { query: { ...q, limit: 48 } });
export const fetchProduct = (slug: string) => api<ProductDto>(`/shop/products/${encodeURIComponent(slug)}`);

export interface StoreDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  logoFileId?: string;
  provinceId: string;
  cityId: string;
  cityName?: string;
  active: boolean;
  createdAt: string;
}
export const fetchStore = (slug: string) =>
  api<Page<ProductDto> & { store: StoreDto }>(`/shop/stores/${encodeURIComponent(slug)}`, { query: { limit: 48 } });

export interface OrderInput {
  items: { productId: string; qty: number }[];
  payWith: PayWith;
  shipping: ShippingDto;
  ref?: string;
}
export type OrderResult = { order: OrderDto; redirectUrl?: string };
export const createOrder = (body: OrderInput) => api<OrderResult>('/shop/orders', { method: 'POST', body });
export const fetchMyOrders = () => api<Page<OrderDto>>('/shop/orders', { query: { limit: 50 } });
export const fetchOrder = (id: string) => api<OrderDto>(`/shop/orders/${encodeURIComponent(id)}`);
export const payOrder = (id: string, payWith: PayWith) =>
  api<OrderResult>(`/shop/orders/${encodeURIComponent(id)}/pay`, { method: 'POST', body: { payWith } });
export const cancelOrder = (id: string) => api<OrderDto>(`/shop/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
/** «گزارش مشکل» for one shipped part. */
export const disputePart = (id: string, key: string, reason: string) =>
  api<OrderDto>(`/shop/orders/${encodeURIComponent(id)}/parts/${encodeURIComponent(key)}/dispute`, { method: 'POST', body: { reason } });
/** «دریافت کردم» for one shipped part. */
export const confirmPart = (id: string, key: string) =>
  api<OrderDto>(`/shop/orders/${encodeURIComponent(id)}/parts/${encodeURIComponent(key)}/confirm`, { method: 'POST' });

export const fetchPosts = (q: { q?: string; category?: string; page?: number }) =>
  api<Page<PostSummaryDto> & { categories: string[] }>('/blog/posts', { query: q });
export const fetchPost = (slug: string) => api<PostDto>(`/blog/posts/${encodeURIComponent(slug)}`);

/* ---------- admin ---------- */

export type AdminWithdrawalDto = WithdrawalDto & { user?: UserSummary };
export interface AdminWalletRow {
  userId: string;
  mobile?: string;
  name?: string;
  balance: number;
  updatedAt: string;
}
export type AdminLedgerEntry = WalletEntryDto & { userId: string; user?: UserSummary };
export type AdminOrderDto = OrderDto & { user?: UserSummary };

export const adminCommerceKeys = {
  withdrawals: (status?: string) => ['admin', 'withdrawals', status ?? 'all'] as const,
  wallets: (q?: string, page = 1) => ['admin', 'wallets', q ?? '', page] as const,
  userLedger: (userId: string) => ['admin', 'wallets', 'ledger', userId] as const,
  ledger: (kind?: string, page = 1) => ['admin', 'wallet-transactions', kind ?? 'all', page] as const,
  products: (q?: string, seller?: string) => ['admin', 'shop', 'products', q ?? '', seller ?? ''] as const,
  stores: ['admin', 'shop', 'stores'] as const,
  orders: (status?: string) => ['admin', 'shop', 'orders', status ?? 'all'] as const,
  posts: (q?: string) => ['admin', 'blog', 'posts', q ?? ''] as const,
};

/** Rows per page of the admin lists that load more on demand. */
export const ADMIN_LIST_LIMIT = 50;

export const adminFetchWithdrawals = (status?: WithdrawalStatus, page = 1) =>
  api<Page<AdminWithdrawalDto>>('/admin/withdrawals', { query: { status, page, limit: ADMIN_LIST_LIMIT } });
export const adminApproveWithdrawal = (id: string, bankRef?: string) =>
  api<WithdrawalDto>(`/admin/withdrawals/${id}/approve`, { method: 'POST', body: bankRef ? { bankRef } : {} });
export const adminRejectWithdrawal = (id: string, reason: string) =>
  api<WithdrawalDto>(`/admin/withdrawals/${id}/reject`, { method: 'POST', body: { reason } });

export const adminFetchWallets = (q?: string, page = 1) =>
  api<Page<AdminWalletRow> & { totalBalance: number }>('/admin/wallets', { query: { q, page, limit: 20 } });
export const adminFetchUserLedger = (userId: string, page = 1) =>
  api<Page<WalletEntryDto> & { user?: UserSummary; balance: number }>(`/admin/wallets/${userId}/transactions`, {
    query: { page, limit: ADMIN_LIST_LIMIT },
  });
export const adminFetchLedger = (kind?: WalletEntryKind, page = 1) =>
  api<Page<AdminLedgerEntry>>('/admin/wallet-transactions', { query: { kind, page, limit: 30 } });

export interface ProductInput {
  title: string;
  slug: string;
  description: string;
  price: number;
  category: string;
  imageFileIds: string[];
  stock: number;
  active: boolean;
}
/** `seller`: a store owner's id, or `seko` for SEKO's own products. */
export const adminFetchProducts = (q?: string, page = 1, seller?: string) =>
  api<Page<AdminProductDto>>('/admin/shop/products', { query: { q, page, limit: ADMIN_LIST_LIMIT, seller } });

export interface StoreTerms {
  commissionPercent: number | null;
  contractNumber: string;
  contractDate: string;
  contractFileId: string | null;
}
export type AdminStoreDto = StoreDto & StoreTerms & { ownerId: string; owner?: UserSummary; productCount: number };
export const adminSetStoreTerms = (id: string, body: { commissionPercent: number | null; contractNumber: string; contractDate: string; contractFileId?: string }) =>
  api<AdminStoreDto>(`/admin/shop/stores/${id}`, { method: 'PATCH', body });
export const adminFetchStores = (page = 1) => api<Page<AdminStoreDto>>('/admin/shop/stores', { query: { page, limit: ADMIN_LIST_LIMIT } });
export const adminSetStoreActive = (id: string, active: boolean) => api<StoreDto>(`/admin/shop/stores/${id}`, { method: 'PATCH', body: { active } });
export const adminCreateProduct = (body: ProductInput) => api<AdminProductDto>('/admin/shop/products', { method: 'POST', body });
export const adminUpdateProduct = (id: string, body: Partial<ProductInput>) =>
  api<AdminProductDto>(`/admin/shop/products/${id}`, { method: 'PATCH', body });
export const adminDeleteProduct = (id: string) => api<void>(`/admin/shop/products/${id}`, { method: 'DELETE' });

export const adminFetchOrders = (status?: OrderStatus, page = 1) =>
  api<Page<AdminOrderDto>>('/admin/shop/orders', { query: { status, page, limit: ADMIN_LIST_LIMIT } });
/** Moves SEKO's part, or `sellerId`'s part, of a paid order; cancels an unpaid one. */
export const adminSetOrderStatus = (id: string, status: OrderStatus, sellerId?: string) =>
  api<OrderDto>(`/admin/shop/orders/${id}/status`, { method: 'PATCH', body: sellerId ? { status, sellerId } : { status } });

export interface PostInput {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  coverFileId?: string | null;
  category: string;
  tags: string[];
  published: boolean;
}
export const adminFetchPosts = (q?: string, page = 1) =>
  api<Page<AdminPostDto>>('/admin/blog/posts', { query: { q, page, limit: ADMIN_LIST_LIMIT } });
export const adminCreatePost = (body: PostInput) => api<AdminPostDto>('/admin/blog/posts', { method: 'POST', body });
export const adminUpdatePost = (id: string, body: Partial<PostInput>) =>
  api<AdminPostDto>(`/admin/blog/posts/${id}`, { method: 'PATCH', body });
export const adminDeletePost = (id: string) => api<void>(`/admin/blog/posts/${id}`, { method: 'DELETE' });
