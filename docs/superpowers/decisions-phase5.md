# Phase 5 (training spaces) - decisions log

**Phase 0 defaults (spaces settings, platform settings document)**
- `commissionPercent` 10 (integer 0-50), `commissionBasis` `final_price`, `allowCouponStacking` false.
- `holdMinutes` 15 (5-120), `freeCancelHours` 24 (0-720), `ownerConfirmation` false.
- `features.competitions` defaults to false.
- A partial `spaces` or `features` patch merges per key; unknown keys and out-of-range values return 400 and store nothing.
- Audit entries record only keys whose value changed (dotted path with before/after); a rejected patch writes no entry.

**Phase 1 (training spaces)**
- Owner kind: an approved club manager (needs a club profile, else 403) creates club spaces; any other approved coach creates personal spaces. A user holding both roles is treated as a club manager.
- Space images are the owner's own `photo` files; they are published (public file flag) when the space is saved so the token-free `/public/files/:id` route can serve them. Side effect: a pending space's image URLs are reachable by anyone who knows the file id.
- Admin edit leaves images untouched unless changed; new images must belong to the space owner (admin cannot attach own uploads).
- Admin edits never send a published space back to `pending`; owner edits of moderated fields do.
- Approve/reject only from `pending` (409 otherwise); activate only from `inactive`, deactivate only from `published` (409 otherwise).
- Public search: `q` is regex-escaped and matched case-insensitively against normalized name + club (or owner) name; `day` matches any weekly window on that day; sort newest published first.
- Owner notified on approve and reject (type `space_status_changed`).

**Phase 7 (competitions placeholder)**
- `/competitions` is public (inside the public layout); signed-in role menus link to the same page, including admin.
- The «به‌زودی» pill appears only in the public header (the sidebars have no badge slot); the page's heading is «به‌زودی», with «مسابقات» as a subtitle above the card.
- `/competitions/*` sub-paths fall through to the not-found page.

**Phase 2 (bookings)**
- Slots: hourly spaces give 60-minute slots from each window start (a trailing partial hour is not bookable); one booking covers 1-4 contiguous hours inside one window; session spaces give one booking per window. A booking occupies the whole space (capacity is not shared).
- Price = `basePrice x units` (session: `basePrice`), stored with the breakdown `{ originalPrice, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable }`.
- Horizon today ... +60 days (Asia/Tehran); slots starting in less than 30 minutes are not bookable and are listed as `past`.
- Hold: `holdMinutes` from settings. An expired unswept hold never blocks the next customer (the create path releases expired holds of that space/date and retries once). Paying an expired hold is 409 `HOLD_EXPIRED` and releases only that booking's own keys.
- Customer cancellation (pending or confirmed, before start): full wallet refund if `now <= start - freeCancelHours`, otherwise no refund (booking stays `paid`, `refundAmount` 0). An unpaid hold just frees the slot.
- Owner reject (pending or confirmed, paid, before start) and admin cancel (pending or confirmed) always refund in full. Owners see only paid or refunded bookings (not unpaid holds).
- A gateway payment that arrives after the hold was released or the booking cancelled is credited to the wallet (`space_refund`), never lost.
- Extra: paid bookings still `pending` (owner confirmation) when the start passes are cancelled by the job with a full refund. Failed or expired gateway payments mark the released hold `failed`.
- New wallet entry kinds `space_booking` and `space_refund`; notification types `booking_created|confirmed|rejected|cancelled|completed`.
- No payout to owners and no commission in this phase (Phase 5). The checkout shows the price from the server's availability slots; the free-cancel and hold durations are described generically in the UI because the settings are admin-only.
