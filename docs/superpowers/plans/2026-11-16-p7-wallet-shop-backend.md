# SEKO Plan 7 — Wallet, Payments, Shop, Blog (backend)

**Goal:** Backend for the wallet (کیف پول, design doc §7), gateway payments (Zibal adapter, mock), the shop and the blog.
**Scope:** `apps/api` + `packages/shared` only. Branch `p7-wallet-shop-backend`.
**Tests:** e2e (Vitest + supertest) per module, run with `TEST_MONGO_DB=seko_test_wallet TEST_REDIS_DB=13 pnpm --filter api test`.

## Key design

- **Ledger is the source of truth.** Collection `wallet_entries`: `{userId, seq, amount (signed Toman int), balanceAfter, kind, description, ref, idempotencyKey}`.
  Unique indexes `{userId, seq}` and `{idempotencyKey}`. Appending = read last entry, compute `balanceAfter`, refuse if `< 0`,
  insert `seq+1`. A concurrent append collides on `{userId, seq}` and retries; a duplicate key returns the existing entry
  (idempotent). One insert is atomic, so ledger and balance can never disagree and no balance is ever mutated in place
  (standalone Mongo has no transactions). `wallets` holds a cached `{balance, seq}` updated monotonically, for admin listing.
- **Transfers** (tuition: payer → coach/club manager) = debit `key:debit` then credit `key:credit`; retrying with the same key completes a half-done transfer.
- **Payments:** `PaymentGateway` port (`request`, `verify`) with `MockZibalGateway` (state in Redis; Toman → Rial ×10 inside the adapter).
  `payments` collection with unique `trackId`. Callback verifies with the gateway, flips `pending → paid` with a conditional update
  (only one winner), then runs the purpose handler (idempotent). Purpose handlers are registered by modules (`wallet_topup` by wallet, `shop_order` by shop); other tracks (tuition invoices, club fees) register their own.
- **Withdrawals:** amount is debited (held) at request time; admin approve finalizes, reject refunds (`withdrawal-refund:<id>`). Sheba validated in shared (`IR` + 24 digits, ISO 13616 mod-97).
- **Shop:** products (admin CRUD), orders without a cart: items snapshot title/price, total computed server side, stock reserved atomically at order time, released on cancel. Pay by wallet (`order:<id>`) or gateway.
- **Blog:** posts with unique slug (Persian letters allowed), `published` flag, `publishedAt` set on first publish; public list/detail show published only.

## Tasks

1. **Shared** — `packages/shared/src/wallet.ts`: `isValidSheba`, `shebaSchema`, `tomanSchema`, enums (`WalletEntryKind`, `WithdrawalStatus`, `PaymentStatus`, `PaymentPurpose`, `OrderStatus`), labels; `slugSchema`. Unit tests in `shared.test.ts`.
2. **Wallet core** — `apps/api/src/wallet/{wallet.schema.ts,wallet.service.ts}`: `balance`, `credit`, `debit`, `transfer`, `history`. Tests: `wallet.e2e-spec.ts` incl. 10 parallel debits cannot overdraw, idempotent keys.
3. **Payments** — `apps/api/src/payments/{payment.schema.ts,gateway.ts,payments.service.ts,payments.controller.ts,payments.module.ts}`. Tests: `payments.e2e-spec.ts` incl. double/parallel callback credits once, failed payment, amount bounds.
4. **Wallet endpoints + withdrawals + tuition** — `wallet.controller.ts`, `withdrawal.schema.ts`, `admin-wallet.controller.ts`. Tests incl. authz, Sheba checksum, reject refunds, concurrent approve/reject.
5. **Shop** — `apps/api/src/shop/*`. Tests: `shop.e2e-spec.ts` (admin CRUD authz, public list, wallet order, gateway order, insufficient balance restock, stock race, cancel/refund).
6. **Blog** — `apps/api/src/blog/*`. Tests: `blog.e2e-spec.ts`.
7. **Seed** — wallets with top-ups and a tuition payment, a pending withdrawal, products, posts. Idempotent.

## Endpoints (prefix `/api/v1`)

| Method | Path | Roles |
|---|---|---|
| GET | /wallet | any signed-in |
| GET | /wallet/transactions | any signed-in |
| POST | /wallet/topup | any signed-in |
| POST | /wallet/tuition | approved student / parent → payee approved coach / club_manager |
| GET, POST | /wallet/withdrawals | any signed-in |
| GET | /payments/:id | owner |
| GET | /payments/zibal/callback | public |
| POST | /payments/mock-gateway/:trackId | public, non-production only |
| GET | /admin/wallets, /admin/wallets/:userId/transactions, /admin/wallet-transactions | super_admin |
| GET | /admin/withdrawals | super_admin |
| POST | /admin/withdrawals/:id/approve, /admin/withdrawals/:id/reject | super_admin |
| GET | /shop/products, /shop/products/:slug | public |
| POST | /shop/orders; GET /shop/orders, /shop/orders/:id; POST /shop/orders/:id/pay, /shop/orders/:id/cancel | signed-in (owner) |
| GET, POST | /admin/shop/products; PATCH, DELETE /admin/shop/products/:id | super_admin |
| GET | /admin/shop/orders; PATCH /admin/shop/orders/:id/status | super_admin |
| GET | /blog/posts, /blog/posts/:slug | public |
| GET, POST | /admin/blog/posts; GET, PATCH, DELETE /admin/blog/posts/:id | super_admin |
