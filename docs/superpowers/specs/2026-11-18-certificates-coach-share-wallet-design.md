# Certificate templates, coach revenue share, wallets for all roles (2026-11-18)

Approved by the user in chat («تایید»). Item 1 (registration «تأیید») shipped as 43ef993.

## Certificate templates (admin)
- Admin defines, per (pro club × discipline), a default template: theme preset (colours/layout/logo/text) + an editable list of indicators `{key,label,type:number|text|angle,unit?,order}`. Add/edit/delete in the admin panel.
- On issue, indicator values are captured (from the membership/video-review result or entered by the issuing reviewer) and snapshotted on the certificate; old certificates never change. No drag-and-drop designer: a few professional presets with admin-set colours/logo.
- Example «روپایی»: successful juggles count, camera angle.

## Coach revenue share
- Admin settings: per transaction kind (tuition, shop order, club fee) a rule `{enabled, mode: percent|fixed, value}`.
- Every student/parent purchase of that kind credits the buyer's coach(es) via the wallet ledger (kind `coach_share`), with a description naming the reason, the purchase title, the amount and the share. Idempotent per (purchase, coach). Several coaches split equally. Only future transactions. Funded from the platform's side (credit without a debit counterpart; tuition keeps its existing direct transfer and is not double-paid: its rule is the fee SEKO keeps).
- Rules are versioned by simply being read at purchase time; changing them is audited.

## Wallets for all roles
- Wallet page for every role including admin (own wallet); admin sees all wallets read-only with filters/export. No admin API mutates balances or entries (ledger is append-only).
