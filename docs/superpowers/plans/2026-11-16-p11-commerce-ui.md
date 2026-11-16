# P11 — Commerce UI (wallet, payments result, shop, blog; user + admin)

Branch `p11-commerce-ui`. Web only (`apps/web`); the API from p7 is used as-is.

## API used (read from controllers)
- Wallet: `GET /wallet`, `GET /wallet/transactions`, `POST /wallet/topup {amount}` → `{redirectUrl}`, `GET|POST /wallet/withdrawals`.
- Payments: `GET /payments/:id`; the callback redirects to `/payments/result?paymentId&status&purpose`.
- Shop: `GET /shop/products?q&category` (+`categories`), `GET /shop/products/:slug`, `POST /shop/orders`, `GET /shop/orders`, `GET /shop/orders/:id`, `POST /shop/orders/:id/pay|cancel`.
- Blog: `GET /blog/posts?q&category`, `GET /blog/posts/:slug`.
- Admin: `GET /admin/withdrawals?status`, `POST /admin/withdrawals/:id/approve|reject`, `GET /admin/wallets?q`, `GET /admin/wallets/:userId/transactions`, `GET /admin/wallet-transactions?kind`, `/admin/shop/products` CRUD, `/admin/shop/orders` + `PATCH :id/status`, `/admin/blog/posts` CRUD.

## Tasks (TDD: test first, watch it fail, implement)
1. `features/commerce/money.ts` — `parseToman` (Persian/Arabic digits, `٬ ,` separators), `groupDigits`; `MoneyInput` component; Sheba check reuses shared `isValidSheba` (same mod-97 as server).
2. `features/commerce/api.ts` — DTO types and fetchers; `ProductArt` placeholder + `FileImage` (blob with bearer when signed in).
3. Wallet page (`<role>/wallet` for the 5 dashboard roles via `ROLE_PAGES`): balance, top-up presets → gateway redirect, ledger with Jalali dates and filters, withdrawal form, my withdrawals.
4. `/payments/result` (RequireAuth): verifies with `GET /payments/:id`, invalidates wallet/order queries, links onward.
5. Shop: `/shop`, `/shop/:slug`, `/shop/cart` (checkout: shipping with province/city selects, wallet or gateway), `/shop/orders`, `/shop/orders/:id` (status timeline, pay/cancel). Cart is a localStorage store.
6. Blog: `/blog`, `/blog/:slug` (safe tiny Markdown renderer, no HTML injection).
7. Admin: `/admin/withdrawals` (tabs: requests / wallets / ledger), `/admin/shop` (products CRUD with image upload, orders with status transitions), `/admin/blog` (CRUD, publish toggle, cover upload).
8. Router wiring (lazy pages), screenshots at 1440 / 390 / 360, final test + build.
