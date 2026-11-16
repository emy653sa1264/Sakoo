import { Loader2 } from 'lucide-react';
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import { FullPageLoader, RequireAuth } from './guards';

/** Lazy route entry (own chunk), same pattern as the auth/register routes. */
const page = (path: string, load: () => Promise<{ default: ComponentType }>): RouteObject => ({
  path,
  lazy: async () => ({ Component: (await load()).default }),
  HydrateFallback: FullPageLoader,
});

/** Public shop + blog pages, mounted inside PublicLayout. */
export const commercePublicRoutes: RouteObject[] = [
  page('/shop', () => import('@/pages/shop/ShopPage')),
  page('/shop/cart', () => import('@/pages/shop/CartPage')),
  page('/shop/store/:slug', () => import('@/pages/shop/StorePage')),
  page('/shop/:slug', () => import('@/pages/shop/ProductPage')),
  page('/blog', () => import('@/pages/blog/BlogPage')),
  page('/blog/:slug', () => import('@/pages/blog/PostPage')),
  {
    element: <RequireAuth />,
    children: [page('/shop/orders', () => import('@/pages/shop/OrdersPage')), page('/shop/orders/:id', () => import('@/pages/shop/OrderPage'))],
  },
];

/** Standalone signed-in routes (no site header). */
export const commerceStandaloneRoutes: RouteObject[] = [
  { element: <RequireAuth />, children: [page('/payments/result', () => import('@/pages/payments/PaymentResultPage'))] },
];

const InlineLoader = () => (
  <div className="grid min-h-[50vh] place-items-center text-primary" role="status" aria-label="در حال بارگذاری">
    <Loader2 className="size-7 animate-spin" aria-hidden="true" />
  </div>
);
const suspended = (C: ComponentType): ReactNode => (
  <Suspense fallback={<InlineLoader />}>
    <C />
  </Suspense>
);

const WalletPage = lazy(() => import('@/pages/wallet/WalletPage'));

/** `<role>/wallet` for every dashboard role (nav already lists «کیف پول»). */
export const walletRolePage = (): Record<string, ReactNode> => ({ wallet: suspended(WalletPage) });
