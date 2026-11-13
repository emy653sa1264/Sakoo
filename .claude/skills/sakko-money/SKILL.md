---
name: sakko-money
description: Use when implementing or reviewing anything involving money in SAKKO - prices, wallets, payments, ledger, revenue split, referral commission, referee (judge) payouts, refunds, or admin finance settings.
---
# SAKKO money rules

Source: `docs/01-product-and-business.md` section 4, `docs/06-store.md`, `docs/10-database.md`.

- **Integer toman only.** Fields end in `_toman`; no floats, no rial/toman mixing. Format only for display (see `sakko-rtl-ui`).
- **Ledger is append-only.** Never update or delete an entry; fix mistakes with a reversing entry. Balances are derived from, or checked against, the ledger. Multi-entry writes happen in one Mongo transaction.
- **Idempotency keys** on every payment, verify-callback, payout and refund operation; a replay returns the original result and creates no new entries. Verify payments server-side with the gateway, never from client claims.
- **Default split of a certification fee:** 50% platform, 15% referring coach, 35% referees split in equal thirds. Example 100,000 toman: 50,000 / 15,000 / 35,000.
- **Remainders:** integer rounding leftovers (35,000 / 3 is not whole) are assigned by one documented deterministic rule so the parts always sum exactly to the total.
- **No referring coach (unclaimed referral):** the 15% goes to the platform by default.
- **Configurable:** percentages, the unclaimed-referral policy and fee amounts live in admin settings (validated to total 100%), never hard-coded; every change is audit-logged and applies only to new transactions.
- **Tests required:** split sums to total for odd amounts, unclaimed referral, duplicate idempotency key, ledger rejects update/delete. Have `finance-auditor` review before the feature is called done.
