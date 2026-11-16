import type { ReactNode } from 'react';
import { lazyPage } from '@/pages/clubs/routes';

/** Seller pages under /seller (each its own chunk); wallet and notifications come from the shared role pages. */
export const SELLER_PAGES: Record<string, ReactNode> = {
  '': lazyPage(() => import('./SellerHomePage')),
  products: lazyPage(() => import('./SellerProductsPage')),
  orders: lazyPage(() => import('./SellerOrdersPage')),
  store: lazyPage(() => import('./SellerStorePage')),
};
