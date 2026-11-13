---
name: sakko-phase-report
description: Use at the end of every SAKKO development phase, or when asked for a status, phase or handoff report, to produce the mandatory report required by the final directive in docs/CLAUDE.md.
---
# SAKKO phase report

Produce this in English from evidence (real command output), not memory. Do not start high-risk next-phase work until the current phase is verified.

```
# Phase <N> report: <name>

## Completed features
- ...
## Changed files and modules
- path: what changed
## Database changes
- collections/indexes/migrations (or "none"); backup and rollback notes for destructive ones
## Tests run
- exact commands
## Results
- pass/fail counts per command; paste failures
## Remaining problems
- known gaps, risks, deviations from the docs
## Dependencies for the next phase
- what must be true or decided before Phase <N+1>
```

Rules: a feature without a passing test is listed under Remaining problems, not Completed. Reference the plan in `docs/superpowers/plans/` and the phase list in `docs/13-development-phases.md`.
