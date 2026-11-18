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

**Phase 3 (pricing and offers, Tasks 1-4)**
- Stacking off with both a club offer and a coupon: the coupon is computed on the original price and wins only if strictly larger; on a tie the club offer wins. The losing discount is zeroed (`clubDiscount` 0 when the coupon wins) and `couponSkippedReason` is `stacking_disabled`. A coupon that discounts 0 reports `no_effect`.
- Percentage coupons: floor, then cap by `maxDiscount`; every coupon is clamped to the price it applies to. Invalid input (negative, NaN, fractional money, percent outside 0-100) throws `RangeError`.
- Offer `OfferInput` is `.strict()`: a client-sent `originalPrice`/`finalPrice` gets 400. The original price is always space `basePrice x units`; it is recomputed on percent edits and on activate, so a changed base price is picked up when an offer is re-activated.
- Slot model for offers follows the Phase 2 plan: hourly = 60-minute slots aligned to the window start, 1-4 contiguous slots inside one window; session = exactly the whole window, units 1. Dates are Tehran calendar days, slot start is Tehran time (+03:30).
- Duplicate rule is stricter than "exact range": any overlap with an `active`/`paused` (unexpired) or `booked` offer of the same space and date gives 409 `OFFER_EXISTS`. Not race-proof (no unique index); two simultaneous creates could both pass.
- Offers need a `published` space owned by the caller (other owner -> 404, unpublished -> 409). Expiry must be in the future and before the slot start.
- Public list: `active`, `expiresAt > now`, space `published`; sorted by soonest expiry. Expiry job also expires `paused` offers and offers whose slot already started.
- Owner UI: expiry is picked as «N ساعت دیگر» (1, 2, 6, 12, 24, 48) instead of a clock time; start times are generated from the space schedule for the chosen day.
