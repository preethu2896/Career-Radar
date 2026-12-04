# Approved Day 1 manual run

Only the three IDs in `catalogue/day1-approval.json` may run. Day 2 and scheduling are not approved. The legacy runner and hosted automatic worker fail closed.

Run `node --import tsx scripts/day1-manual.mts --execute-approved-day1` only once using the reviewed private preflight and local rehearsal files. It requires the operator's ignored local environment files. Never commit those files or the private SQL trace.

The runner refetches complete boards, checks exact IDs and full coverage, reserves each statement's conservative cost before sending it, and accounts for the already-used 815 preflight reads. Shared finalization and warming costs are allocated by full-board job counts. Prep reserves emergency space for rollback and kill-switch persistence. Unknown usage or an unexpected statement cost aborts; reconcile provider usage before any retry.

The first import uses one outer transaction. It creates and restores a private hot backup locally, uploads and checksum-verifies it in R2 before commit, then purges and warms the public cache. Failure turns the manual kill switch on and sends an operational alert. Failure after commit is reported as committed; it is never represented as a rollback.

The runner leaves the manual kill switch on after success, writes a private local/R2 run log and records measured database usage in the private ledger. Public warming reports its own usage; it is not counted twice in the ledger.

No scheduled path may bootstrap. Steady-cycle read ceiling remains 5,000. Do not install a schedule or add sources until the owner reviews and approves the first result.
