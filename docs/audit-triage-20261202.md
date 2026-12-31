# Audit verification — 2 December 2026

The supplied audit identified the empty live jobs feed as the principal blocker.
Verify findings against the actual release rather than treating every recommendation
as an observed failure. No contact address, price or redesigned header was invented.

## Confirmed and addressed

One indexed source query (enabled sources, last_success_at descending, limit 5)
showed all newest successful checks dated 25 November. Those are outside the 72-hour
freshness rule. Turso access is restored; the freshness guard correctly excludes old
sources. Changing source timestamps without an employer fetch is not a restoration.

One existing small official Greenhouse board (10alabs) was fetched with the existing
collector, leased and written transactionally using the existing snapshot writer.
Limits: at most 100 fetched roles and 200 prior records. The employer returned 21
roles, all unchanged, with original IDs preserved. A company-scoped public API check
returned HTTP 200, total 21, three rows and no employer application destinations.
No scheduler was enabled, private account changed or free unlock consumed.
This is a canary restoration, not verification of the worldwide catalogue or billed
database usage. Wider source refresh and monitored scheduling remain launch blockers.

ProfileSettings unconditionally marked onboarding complete during ordinary profile
edits. Incomplete accounts without a PDF therefore hit the server's correct resume
gate while editing their name. Profile edits now preserve the latest stored completion
flag. Only the dedicated welcome flow marks completion. Fixture browser checks passed
on desktop and phone for both complete and incomplete accounts without a resume.
Reproduce with `node scripts/qa-profile-edits.mjs` (Chrome installed).

## Findings needing qualification

The live JS plans are Daily $1, Weekly $2.50 and Monthly $9, not the higher amounts in
the supplied audit. Checkout remains unavailable. No pricing change was made.
The Contact placeholder was explicitly requested until a real address is supplied.
It is a launch-readiness item, not a newly introduced code regression.
Remote MCP connection, revocation and reconnection were previously exercised in a
real Claude client. Generic app wording does not mean OAuth is missing. Remote job
search remains separately disabled; the canary refresh does not enable it.
An incomplete account should still enter mandatory resume onboarding. The audit does
not establish that the tested account's persisted onboarding_complete flag was true.
Do not bypass required onboarding or force a real user's completion flag to fix this.
Chrome's saved-login suggestions are browser-managed credentials, not a website account.

## Remaining work, in order

1. Measure actual Turso usage, check the read-model activation and refresh a bounded
   selection of verified official sources. Enable reliable updates only after budgets
   and monitoring are established. Recheck counts between lists and company details.
2. Run real two-account onboarding, PDF and three-free-unlock checks using the restored
   roles. Never submit employer applications during an audit.
3. Reproduce filter clipping, large industry choices, loading and empty-search behaviour
   on the current release; distinguish viewport evidence from fixture/mobile coverage.
4. Apply the agreed header/branding direction, improve MCP setup/Help, complete actual
   support contact and checkout prerequisites. Contacts remain private, saves/tracker retired.
5. Add crawlable public pages and acquisition measurement after source freshness and
   the browse-to-employer workflow are dependable.

## F5B engineering learnings and known limitations

- Owner explicitly approved the final Jobs heading, Jobs-specific navigation and removal of all preview/evidence copy. Keep production messages user-facing; use separate review media for engineering evidence.
- Do not reuse a cached first-page response after cursor expiry: it can contain the same expired next cursor. Explicit recovery now requests revalidation without adding backend parameters. Keep expiry visible until the user chooses recovery.
- A guarded short query is not a successful zero-match search: omit counts and the no-match mascot in guidance states.
- Condition-based browser assertions must wait for the target page rows rather than sampling a prior aria-busy=false frame immediately after a click.
- Numbered controls cover known/reachable cursors only. Fresh distant links and arbitrary unvisited jumps still need F5E backend coordination. No intermediate-page walks or fabricated totals.
- Preserve F5A's production proxy localCache discrepancy for backend coordination. Browser request counts and local hits do not prove database billing/cache behavior.
- Physical Safari and real-user performance remain unverified. Owner landing acceptance does not constitute comprehensive physical regression testing. The accepted manual-motion WCAG 2.2.2 limitation remains.
- Final hosted navigation validation caught a same-path router edge: clicking Jobs updated history without remounting the listing, leaving stale filter controls. The Jobs-only listener now adopts a completed same-route link destination after the shared router, with modifier/target/hash/origin guards and unmount cleanup. Active mobile Jobs selection closes its menu. The landing router and unrelated routes are unchanged. A corrective release is required; the first deployment remains an intermediate checkpoint.
