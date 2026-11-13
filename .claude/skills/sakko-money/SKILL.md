---
name: sakko-money
description: Use when implementing or reviewing anything involving money in SAKKO - prices, wallets, payments, ledger, revenue split, referral commission, referee (judge) payouts, refunds, or admin finance settings.
---
# SAKKO money rules

Source: `docs/01-product-and-business.md` section 4, `docs/06-store.md`, `docs/10-database.md`.

- **Integer toman only.** Fields end in `_toman`; no floats, no rial/toman mixing. Format only for display (see `sakko-rtl-ui`).
- **Ledger is append-only.** Never update or delete an entry; fix mistakes with a reversing entry. Balances are derived from, or checked against, the ledger. Multi-entry writes happen in one Mongo transaction.
- **Idempotency keys** on every payment, verify-callback, payout and refund operation; a replay returns the original result and creates no new entries. Verify payments server-side with the gateway, never from client claims.
- **Default split of a certification fee:** 50% platform, 15% referring coach, 35% referees split in equal thirds. Example 100,000 toman base fee: 50,000 / 15,000 / 35,000.
- **Remainders** (SAKKO design default, chosen by the project lead's assistant, not stated in docs/01; the finance owner may change it before the finance phase): `base = floor(total / n)`; `r = total - base * n`; the first `r` referees in ascending assignment-id order get +1 toman. Example: 35,000 across 3 referees -> 11,667 / 11,667 / 11,666. Binding invariant: parts are integers and always sum exactly to the total.
- **No referring coach (unclaimed referral):** the 15% goes to the platform by default.
- **Configurable:** all amounts and percentages, including the unclaimed-referral policy, are set in admin settings, never hard-coded (docs/01 section 4).
- **SAKKO design rules** (derived from docs/01 section 4 "all shares must be recorded" and docs/08 section 38 "important actions are audit-logged"; not quotes from the docs): percentages are validated to total 100%; every settings change is audit-logged; a change applies only to new transactions.
- **Tests required:** split sums to total for odd amounts, unclaimed referral, duplicate idempotency key, ledger rejects update/delete. Have `finance-auditor` review before the feature is called done.
