import type { OrderPartStatus } from '@seko/shared';
import { api } from '@/lib/api';
import type { AdminProductDto, OrderItemDto, OrderPartDto, Page, ProductInput, ShippingDto, StoreDto } from '@/features/commerce/api';

/** A seller's view of an order: only their items and part, plus where to ship it. */
export interface SellerOrderDto {
  id: string;
  number: string;
  items: OrderItemDto[];
  part: OrderPartDto;
  shipping: ShippingDto;
  paidAt?: string;
  createdAt: string;
}

export interface SellerDashboardDto {
  salesThisMonth: number;
  toShip: number;
  settledIncome: number;
  /** Shipped, waiting for the buyer's confirmation (or the 10-day auto-settlement). */
  awaitingDelivery: number;
  productCount: number;
}

export interface StorePatch {
  name?: string;
  description?: string;
  logoFileId?: string;
  provinceId?: string;
  cityId?: string;
}

export const sellerKeys = {
  store: ['seller', 'store'] as const,
  dashboard: ['seller', 'dashboard'] as const,
  products: (q?: string) => ['seller', 'products', q ?? ''] as const,
  orders: (status?: string) => ['seller', 'orders', status ?? 'all'] as const,
};

export const fetchSellerStore = () => api<StoreDto>('/seller/store');
export const updateSellerStore = (body: StorePatch) => api<StoreDto>('/seller/store', { method: 'PATCH', body });
export const fetchSellerDashboard = () => api<SellerDashboardDto>('/seller/dashboard');

export const fetchSellerProducts = (q?: string, page = 1) =>
  api<Page<AdminProductDto>>('/seller/products', { query: { q, page, limit: 50 } });
export const sellerCreateProduct = (body: ProductInput) => api<AdminProductDto>('/seller/products', { method: 'POST', body });
export const sellerUpdateProduct = (id: string, body: Partial<ProductInput>) =>
  api<AdminProductDto>(`/seller/products/${encodeURIComponent(id)}`, { method: 'PATCH', body });

export const fetchSellerOrders = (status?: OrderPartStatus, page = 1) =>
  api<Page<SellerOrderDto>>('/seller/orders', { query: { status, page, limit: 30 } });
export const sellerProcess = (id: string) => api<SellerOrderDto>(`/seller/orders/${encodeURIComponent(id)}/process`, { method: 'POST' });
export const sellerShip = (id: string, trackingCode: string) =>
  api<SellerOrderDto>(`/seller/orders/${encodeURIComponent(id)}/ship`, { method: 'POST', body: { trackingCode } });
export const sellerCancel = (id: string, reason: string) =>
  api<SellerOrderDto>(`/seller/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: { reason } });
