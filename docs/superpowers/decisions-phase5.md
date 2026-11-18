# Phase 5 (training spaces) - decisions log

**Phase 0 defaults (spaces settings, platform settings document)**
- `commissionPercent` 10 (integer 0-50), `commissionBasis` `final_price`, `allowCouponStacking` false.
- `holdMinutes` 15 (5-120), `freeCancelHours` 24 (0-720), `ownerConfirmation` false.
- `features.competitions` defaults to false.
- A partial `spaces` or `features` patch merges per key; unknown keys and out-of-range values return 400 and store nothing.
- Audit entries record only keys whose value changed (dotted path with before/after); a rejected patch writes no entry.
