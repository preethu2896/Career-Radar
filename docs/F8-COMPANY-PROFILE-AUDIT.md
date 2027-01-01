# F8 — Company profile audit and isolated design preview

## Status and checkpoints

F7 Companies and mobile Jobs Option B are owner accepted. Verified remote production main: `a0f7088c15d836f2a99e32cbe425225ec90fee8d`. F8 branch: `docs/f8-company-profile-preview`, based directly on that main. Accepted application designs remain frozen. This is audit and isolated review only: no production implementation, main merge or production deployment. F9 has not begun.

Private owner gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f8-company-profile/
Interactive: same path plus `interactive/`. Review controls and all company/role text are explicitly controlled structural fixtures, not verified employer records. The existing Atlan logo is reused solely to demonstrate supplied-logo placement; it makes no claim about the placeholder company. No protected destination appears in fixtures or markup.

## Existing route and components

`src/ui/CompanyProfile.tsx` and `companyProfile.css` implement the current profile. `DiscoveryRoute` supports `/companies/:id` and canonical `/jobs/:country/:city/:company` profile paths. `companyProfileUrls` handles parsing/navigation. Public catalogue configuration selects the public API path; legacy static research matching is separate and must not be enabled as a recovery workaround. Existing ProductNavigation and PublicFooter are shared. Companies is active on profiles.

Current desktop: breadcrumbs, identity and count, a founders/contacts coming-soon aside, compact inline job rows, overview below jobs and related local companies. Mobile stacks these areas. The existing overview collapses long source prose. Header Checked dates and the non-operational contacts promotion are inconsistent with the approved direction; F8 reports these without changing production.

## Feature inventory: code support versus verification

| Feature | Current support / evidence |
|---|---|
| Name, logo/fallback | Implemented; controlled hosted desktop/mobile inspection |
| Description | Optional source company description; fallback extracts company text from one source job; controlled request path verified |
| Industry/location | Optional industry/headquarters/city/country; legacy location heuristics are not proof of offices |
| Ordinary website | Sanitized ordinary origin, optional; distinct from protected careers |
| Protected careers | Implemented paid-only server check; source audited, not live-authorized in F8 |
| Jobs | Company-pinned public action, 15 per page; first page and Show more controlled verified |
| Vacancy count | Uses response total or loaded-row fallback; count fallback can mislead; liveJobCount exists in public company contract but is not used here |
| Company metadata | Only supplied optional source fields; no verified employees, ratings, revenue, founders/contact access or founding dates |
| Related companies | Existing nearby directory query, max 6 after filtering; not independently verified business relationships |
| Search/filter/sort | Not implemented on current profile UI; generic companyId-pinned jobs contract supports query/location/workMode/posted/experience and checked/posted/company sorting |
| Numbered pagination | Not implemented on current profile; sequential Show more only |
| Loading/error | Implemented skeleton/retry; blocked HTTP-200 envelope misclassified in controlled hosted checks |
| Zero jobs | Controlled valid empty response supported in UI; hot company eligibility may return null when no current jobs, so stable zero-job profile is not guaranteed |
| Auth/entitlements | Existing frontend and server authorization source audited; no real-user/private access test |
| Responsive | Current 1440/390 controlled screenshots; proposed design all nine requested sizes |

## API, request counts and cancellation

Public actions use `/api/catalogue` proxy / configured public catalogue client. Company lookup uses id or canonical path. On cold mount the current profile requests (1) company, then concurrently (2) companies with city and limit 7 and (3) jobs with companyId, sort posted and limit 15. Controlled hosted captures measured exactly **3 requests** at both 1440 and 390. Missing company.description triggers **one extra job-detail request** for source overview: **4 total**. Show more adds **1 jobs request** with the returned cursor and limit 15. No per-card detail/count fetch occurs in this path. These are frontend intercepted request counts, not actual billed database reads.

Company lookup does not propagate the caller AbortSignal/refresh option. Initial jobs and related queries receive cancellation; active guards suppress stale initial state. Fallback detail does not receive the route signal. Load-more lacks equivalent cancellation/active guard and may race route changes. Its expiry recovery reloads the whole chain. Retry also reloads company/related unnecessarily and does not force cache refresh. Preserve deadlines and caching while addressing these only in a future approved implementation.

Public client cache is bounded to 48 entries / 4MB with at most 30s validity (also validUntil), normalization and 20s request timeout. Generic HTTP-200 response caching does not itself validate usable profile envelopes. Related city lookup adds an avoidable request if omitted from the proposed default design. Source-description fallback adds a detail request only once, not N+1. Legacy static full-dataset loads are not the selected production contract. Existing proxy/cache discrepancy remains backend coordination; no assumed database cache hits.

Sequential cursors are query/generation-bound, max 24 records per request and 20 cursor pages. Nonzero offsets are rejected. Proposed reachable numbering keeps the current profile size 15, records returned cursors and exposes only known pages. No total-page invention, distant-page walking, OFFSET or full-table count. Arbitrary unvisited jumps remain backend coordination. Preview pages are local controlled demonstrations, not production cursor integration.

## Security and access states

`LinkAccess.tsx`, `linkAccess`, `catalogueAccess`, `publicCatalogueView` and hot model were source audited. Public sanitization removes application/career/contact/source destinations and email data; website is reduced to a safe ordinary origin with protected ATS/career origins omitted. Existing protected links are returned only through authenticated private authorized no-store responses. Preserve this boundary; F8 does not exercise private endpoints.

Company access is paid-only: free job unlocks do not unlock company careers. The server resolves candidate ownership and uses the existing entitlement RPC; company allowed follows paid status. Three distinct free application unlocks/reopening semantics remain job-only and unchanged. No verified server-side onboarding-completion gate exists; pending backend coordination. Purchasing remains disabled. No new unlock rules or auth logic are proposed.

| Preview state | Existing evidence / limitation |
|---|---|
| Signed out | Existing sign-in redirect, no private guest call |
| Free | Existing Pro restriction; no company free-unlock allowance |
| Paid | Existing authorized private destination rendering; preview button disabled and no protected URL loaded |
| Expired | Existing paid=false restriction; distinct expiry copy is proposed because response does not expose expiry reason |
| Checking | Existing loading; preview presents a disabled busy control |
| Failure | Existing error/retry; preview never treats failure as empty |
| Unavailable | Proposed explicit state: current authorized empty-URL response can render no control |

Private access controller deduplicates in-flight checks and guards owner/version changes; the SDK access request has no explicit caller cancellation/deadline in its helper. Do not conflate it with the public client 20s deadline. No authorization enforcement is simulated by preview controls.

## Proposed desktop design

Reuse #F4F1E8 cream, #15372F forest, #50682C olive, #FAF9F4 surface, existing coral/lime, Instrument Serif and DM Sans. Existing navbar/account/footer remain unchanged. Compact Back to companies and company identity with optional supplied metadata and reliable count. 1120px content width, 48px serif identity, editorial overview and prominent approved-style role cards left, 312px career access/details right, restrained divider and one paper access surface. Omit unsupported founders promotion and default related query; optional related illustration is separately available for review. No new mascots or banners.

## Proposed mobile/tablet design

36px company title (tablet 40px), compact identity, overview, one access card, then open roles and footer. One access rendering instance is reordered by responsive layout. No sticky CTA: this protected career-site workflow does not justify another persistent obstruction. Optional missing overview/details are omitted rather than empty panels. Company name wraps; body remains readable, controls at least 44px and inputs 16px. Existing source logo/fallback and safe ordinary website remain optional.

Scoped role search/workplace/sort are proposed use of the existing pinned jobs contract, not currently implemented company-profile controls. No redundant company filter. Dates use existing posted-only validation; missing/invalid/future dates omitted, no Checked labels. Source prose is not AI summarized; long-description read more preserves the complete supplied text. Optional job metadata only appears when supplied. All View role links are internal.

## Controlled verification and evidence

`review/f8/audit.py` captures the current hosted application with all catalogue calls intercepted; auth calls blocked. Eight captures cover desktop/mobile normal, missing overview, empty, jobs HTTP error, blocked company, blocked jobs and loading. Blocked company became Not found; blocked jobs became empty. This reproduces source-level response validation concerns, not live catalogue availability.

`review/f8/verify.py`: **295 checks passed**, zero catalogue/auth requests, no JavaScript errors or horizontal overflow. Sizes: 1920x1080, 1440x900, 1280x800, 768x1024, 430x932, 390x844, 390x664, 375x812, 320x568; mobile DPR 2/3. Checks include single career surface, internal role navigation, posted-only labels, 15-row paging and known end, search/workplace demonstrations, seven access states, long names/descriptions, missing logos/metadata, zero/unknown counts, failures, loading and unchanged account destinations/Escape dismissal. Gallery includes full pages, component closeups and state captures (152 PNGs). These are Chromium lab checks, not physical Safari or real-user verification. WebKit was not exercised.

Isolated TypeScript and Vite build passed. Bundle: JS 205.94kB (63.95kB gzip), CSS 25.80kB (5.42kB gzip); these include existing shared navigation/footer/React and are review output, not production bundle increases. Existing focused source suites: **26 passed / 4 failed across 7 files**. All four failures are in unchanged companyOpenings mocks missing `.abortSignal()` after an existing query change. No tests weakened or production code altered. Logs retained with gallery. No full production build necessary: production source/config/package files unchanged. Existing model/security tests passing are source-unit evidence, not proof of live authorization.

## Performance, boundaries and pending work

No new dependencies, artwork, fonts, canvas loops or API/DB requests in preview. Existing shared local assets reused. Footer remains static. No live catalogue/database reads or writes; all functional records are controlled and outside production loading paths. No production deploy/merge. No physical Safari test, real-company content verification or private paid-access verification claimed. Existing owner-accepted WCAG 2.2.2 manual-motion limitation remains unchanged; no full compliance claim.

Next task: owner reviews/approves F8 layout and proposed state/interaction details, then separately authorizes production implementation with envelope validation, cancellation and reachable cursor integration. Backend coordination remains necessary for onboarding enforcement, stable zero-job company contracts, explicit career availability/expiry reasons and arbitrary unvisited pagination. F9 remains stopped. Additional cost Rs.0 / $0.

## Remote retention and delivery verification

Implementation/audit commit `ef481ec` and gallery correction `086b29e79342daf8cf0c9c4f9ac6eb2afb27fad8` were pushed to `origin/docs/f8-company-profile-preview`; `git ls-remote` verified that checkpoint. Remote main remains exactly `a0f7088c15d836f2a99e32cbe425225ec90fee8d`. No merge or deployment. The gallery's 152 screenshot links and all linked evidence returned HTTP200 in Chromium. The service also returned HTTP200 on the machine's non-loopback address with proxy bypass; the managed owner-authenticated HTTP portal was confirmed by Cloud environment status. The owner browser session itself is not claimed verified. Production application/config/package diff is empty; worktree is clean after checkpointing. Source and evidence are isolated from production loading paths.

## F8 final implementation — original design selected

This section supersedes preview-only delivery status above. Owner accepts original preview checkpoint 209c7a174c840a738c04650ae351691efec1ee14 and declines competitor-inspired revision. Both historical branches remain retained. Implementation branch frontend/f8-company-profile is based directly on verified main a0f7088c15d836f2a99e32cbe425225ec90fee8d. Rollback is that commit and its successful Vercel deployment 6H5irqm84916UyqS95Rgyaxz6xhW (GitHub Vercel status verified). No recovery branch merge or backend changes.

### Implemented behavior

Original identity, editorial overview, 312px desktop aside, role cards, workplace/sort selects, navbar/account/footer and original mobile order (overview → career card → roles) are implemented. Scoped CSS prevents accepted-page changes. No revised anchor navigation/workplace chips, sticky CTA, new mascots, contacts promotion or preview controls. Ordinary source website remains separate from protected careers. Optional metadata is omitted. Genuine posted dates only; internal freshness preserved. Source description is retained through StructuredDescription and full expansion, with one cancellable source-role fallback when needed. No generated employer summary.

The selected public profile controller validates company and jobs envelopes, including blocked HTTP200, malformed optional fields, invalid rows and ambiguous empty responses. Unknown/inconsistent counts are omitted; valid total=0 distinguishes confirmed zero. Short-query guidance is not represented as no matching jobs. No fallback to raw tables. Unused related-company fetching is removed because the approved default layout has no related-company section. The existing non-catalogue legacy route implementation is retained separately for compatibility, not enabled as a workaround.

Company, role-page and overview requests receive cancellation and stale-result guards. Role controls are 400ms debounced with idempotent Enter/arrow submission. Only company-pinned supported query/workMode/sort and limit=15 are sent. A public-only in-memory cache holds four query chains, at most twenty cursor pages each and at most 4MB, with 30s page freshness, validUntil and five-minute cursor-chain expiry. History restores only recorded reachable pages. Missing/expired/reset cursors offer explicit first-page recovery without fetching intermediate pages. Retry bypasses invalid frontend response cache; jobs retry does not reload company/related data. Optional overview fallback is independently bounded/cached. Existing public request deadline remains 20s.

Company career presentation reuses existing private company access controller, owner/session guards and server authorization. Paid-only access; no free job-unlock consumption. Guest sign-in, checking, generic free/expired restriction, retry failure, authorized destination and authorized-no-safe-URL unavailable state are implemented. No distinct expiry reason is fabricated. Private URLs appear only after actual authorized private access. Purchases remain disabled. Existing private SDK request behavior is retained; stale identity guards remain, and no new server onboarding gate is claimed.

### Failed-test resolution

All four companyOpenings failures were verified as outdated mocks returning a result from limit(), while the actual production query awaits abortSignal() after limit(). Mocks now return the chain at limit and resolve the response at abortSignal. Original exact-count and failure assertions remain. A new test asserts the caller signal and six-row bound. New profile tests cover cancellation propagation, blocked/malformed data, unknown versus zero counts, source fallback, bounded cursor history, URL state and inconsistent/short-query counts. No tests removed, skipped or weakened.

### Local verification

- 118 focused tests passed across 19 files; zero failures.
- TypeScript and production frontend build passed.
- Existing npm run build catalogue/assistant build-safety checks passed (controlled bundle checks; no live backend access).
- 253 profile browser checks passed at all nine requested sizes, including 768px tablet and mobile DPR2/3. Original mobile order, desktop width, long/missing content, overview fallback, valid zero/unknown counts, controls, reachable history, expired/missing cursors, refreshed retry and private career states verified with controlled responses.
- 14 cancellation browser checks passed: company/overview abort on soft route exit, superseded search abort, latest-only result and stable access surface.
- Existing regressions: 272 Companies checks, 151 Jobs checks, 283 Job Details checks; eight before/after landing geometry comparisons identical; six canvases, reduced motion and three navigation/hidden-tab/offscreen animation cycles passed.
- Browser harness issues (string predicate under CSP, missing cached ffmpeg path, a transient navigate during rebuild and pending intercepted test-route cleanup) were corrected/retried without changing application security policy or weakening assertions. Final relevant checks passed.

### Performance and cost evidence

Comparable controlled builds use identical public dummy environment settings: initial entry JS 492999 bytes before/after; initial CSS 148371 bytes before/after. Discovery JS 117584 → 133227 bytes (+15643 raw, gzip 35091 → 39023); Discovery CSS 111469 → 122146 (+10677 raw, gzip 18675 → 20226). Functional profile controls/cache/validation and scoped original-design CSS explain the route-chunk increase; no new dependency, font, artwork, animation loop or API asset request. No real-user LCP claim.

Controlled current-profile request comparison: ordinary cold load 3 → 2; missing overview 4 → 3; additional cursor page 1 → 1; cached previous page 0 new requests. Rapid typing produces one request after debounce; Enter plus arrow adds zero duplicate requests; workplace/sort commit one request each. Existing profile had no scoped control/numbered-history equivalent, so do not fabricate before values for those operations. No per-card metadata/count calls. These are intercepted frontend request counts, not actual billed database reads or verified backend cache hits. No live catalogue/database traffic or recovery-budget consumption during verification. Additional cost Rs.0 / $0.

### Release gates and limitations

Source diff is frontend components/services, tests and documentation only. No api/supabase/database/auth/entitlement/payment/package/public-asset changes; no fixtures imported by production. Original/revised preview branches retained. Feature push/remote retention, safe merge, Vercel association and hosted checks follow after this local checkpoint; final evidence will be retained on a non-production hosted-verification documentation branch to avoid a second production deployment solely for documentation.

Remaining backend coordination: API company eligibility can return null for no current jobs; a stable zero-job profile is possible only when existing API returns a company plus valid zero jobs, not guaranteed by frontend. Server onboarding gate, explicit expiry reason, arbitrary unvisited jumps and backend cache discrepancy remain pending. Existing private authorization behavior and SDK access lifecycle unchanged. SEO findings are deferred to a dedicated SEO phase. Physical Safari, live company/paid-user data and real-user performance remain unverified. Existing owner-accepted WCAG 2.2.2 manual-motion limitation remains unchanged. No F9 work.

## Hosted release — original design production delivery

- Implementation feature checkpoint: `8e5bb54b0d1cc81fd930d0c49b895a1cfe1b0c66`, remotely retained on `frontend/f8-company-profile`.
- Safe no-fast-forward merge / remote production main: `9c7e9ff95a27432308d5c018657bf859c4b6506b`. Pre-merge origin/main was still a0f7088; no unexpected concurrent changes or forbidden-scope files. Recovery branches were not merged/modified.
- Vercel automatic production deployment: `8Jfcjd8qPPD39rqqnTtBXafWAYqW`, GitHub Vercel status success associated with that exact main SHA. Actual production origin https://career-radar-eta.vercel.app serves the original profile renderer and scoped assets, with original desktop/mobile order verified under controlled interception. No manual duplicate production deployment.
- Rollback retained: commit `a0f7088c15d836f2a99e32cbe425225ec90fee8d`, successful deployment `6H5irqm84916UyqS95Rgyaxz6xhW`. No rollback required or exercised; authenticated rollback capability is not claimed.
- Hosted profile: 241 checks passed across all nine sizes; 14 hosted cancellation checks passed. Local private states remain separately verified with controlled authorization (plus 22 final local smoke checks); no real-user private entitlement test or live catalogue claim.
- Hosted Jobs 151 checks, Job Details 283 checks and Pricing 54 checks passed. Hosted landing geometry/overflow/six canvases/reduced-motion checks and three animation lifecycle/hidden-tab/offscreen cycles passed. Hosted Companies replay passed all 272 checks with unchanged assertions, including exact one-request Apply traces at all nine sizes; final evidence log retained.
- The initial hosted Companies harness used fixed 500ms settlement after 400ms debounced actions and hit timing assertions under concurrent browser load. The repeated harness keeps all original assertions, logs exact one-request Apply traces and allows additional settlement time; no production directory code changed. A test-only relative fixture-loader __file__ error was corrected in the hosted-verification checkpoint; public cancellation behavior itself passed locally and hosted. These are verification-harness corrections, not hidden application failures or skipped tests.
- Production screenshot/evidence gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f8-implementation/ . Captures explicitly use controlled catalogue fixtures in the actual hosted application; no synthetic data is imported by production. Existing original and competitor preview branches remain unchanged for history.

Final hosted documentation and test-harness corrections are retained on `docs/f8-hosted-verification` to avoid a second production deployment solely for review evidence. Implementation is locally tested and hosted production-render verified; live company records, real-user authorization, physical Safari and real-user performance are not verified. Owner visual acceptance of the implemented production experience remains pending. Existing accepted manual-motion WCAG limitation, backend zero-profile/onboarding/cache/expiry coordination and future SEO work remain documented. F9 not started. Additional infrastructure cost Rs.0 / $0.

The final recorded hosted Companies suite passed 272 checks. Test-only harness corrections are retained in the non-production hosted-verification branch and should be reconciled in a future normal documentation/test update, without redeploying unchanged application code for this task. Original committed cancellation replay requires that follow-up fixture-loader context fix; the actual implementation cancellation checks passed locally and hosted. No pending application/security regression was observed.
