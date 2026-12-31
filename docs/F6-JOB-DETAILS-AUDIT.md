> Historical audit and accepted preview retained from 3f3cf8456112fe46156f603c3f5bf3f82fde4144. The owner subsequently authorized F6 production implementation and shared product navigation. The implementation and release section at the end supersedes the former preview-only delivery status.

# F6 · Job Details audit and isolated design review

## Status and checkpoint

Owner accepted F5B. The Jobs page is frozen; any further mobile-heading refinement is deferred to the Companies redesign phase. Current verified origin/main: `00abb2396f17b19d3b13bf81070bdef40752b840`. Prior successful production deployment: `EAi6CLk7scs8hXQ3nTkDLX2s9JJD`. No main reset/merge or production deployment in F6. Dedicated non-production checkpoint: `docs/f6-job-details-preview`. Existing frontend documentation, preview and parallel recovery branches retained.

This task distinguishes: existing source implementation; controlled local tests; existing deployed-shell inspection under interception; isolated design preview build and hosted review verification. No live records, authenticated entitlements, physical Safari or new production design are verified. No protected application destinations occur in the preview fixtures or markup.

## A · Existing architecture and route

- App.tsx → DiscoveryRoute in Discovery.tsx → its existing Jobs loader → JobDetails.tsx. `/jobs` uses the accepted JobsPage separately and is not changed.
- Canonical details: `/jobs/:company-slug/:role-slug`. Legacy `/jobs/:UUID` lookup remains; a returned record with slugs replaces that URL with its canonical path. `jobUrls.ts` validates route syntax; back/navigation uses the existing router and history.
- Main components: JobDetails, JobApplyAccess/useLinks, BoardJobCard, CompanyLogo, StructuredDescription, LoadingSkeleton, SiteHeader and PublicFooter. Existing global header is used on details; the `/jobs`-only product header currently does not apply there.
- Data/formatting: candidateWorkspace.ts, publicCatalogueClient.ts, jobDescription.ts, roleContent.ts, descriptionBlocks.ts, jobUrls.ts and companyProfileUrls.ts. Private access uses linkAccess.ts, the catalogue access handler and its existing service-only RPC.
- Current desktop: white rounded/shadowed source-summary/description/requirements cards, 320px sticky application sidebar; old global navigation; same-company cards and an additional browse-by-role/location link area below. Current mobile: header, application card, description and requirements in one column; no sticky application bar. Default title is 30px desktop / 24px mobile via the existing product-type override.

## B · Feature and field support

| Feature | Actual repository behavior | Verification/status |
|---|---|---|
| Details route, title, company/logo fallback | Slug and UUID paths; CompanyLogo with local fallback | IMPLEMENTED; route tests and controlled deployed shell verified |
| Company profile navigation | Uses supplied company_profile_path, otherwise existing URL builder | IMPLEMENTED; rendered link inspected; real destination/data not verified |
| Location, workplace, employment | Optional source strings; omitted from facts when absent | IMPLEMENTED; controlled present/missing states inspected |
| Posted date | published_at only for Posted fact, but current UI ALSO shows Last checked and checked-on intro | IMPLEMENTED with owner-design inconsistency; captured, not corrected in production |
| Experience, education, graduation, marks, skills | statedRequirements includes only supplied meaningful fields | IMPLEMENTED formatter and locally tested; hot public builder explicitly supplies experience/skills, not all other typed fields |
| Salary | Optional Opportunity field, rendered only if supplied | PARTIALLY SUPPORTED: schema/type/UI capacity, no guarantee in current hot projection; no live salary evidence |
| Full description | Public details returns expanded description separately from compact lists; source formatter renders escaped headings, paragraphs and lists | IMPLEMENTED and locally tested; live content not verified |
| Responsibilities/requirements | Recognizes source headings/content, never a separate inferred job capability | IMPLEMENTED parser; no synthesized duties or qualifications |
| Company source text | splitJobDescription separates companyText, but JobDetails renders only roleText | GAP: controlled source-company overview disappeared from current UI; preserve it in future layout |
| Application instructions | Typed field exists, but no dedicated JobDetails section renders it | PARTIAL; prose may already appear within description; do not invent instructions |
| Related roles | Existing companyId (or company-name) jobs query, exclude current id, limit 6 | IMPLEMENTED; controlled deployed related list/error inspected; not semantic recommendations |
| Other discovery links | Skill/location/internship/freshers links are existing `/jobs` filters | IMPLEMENTED navigation, not generated related-job recommendations |
| Related-card action/date | BoardJobCard says Apply but opens INTERNAL details, and displays Checked | Existing inconsistency; proposed related cards use internal View-role semantics and posted-only dates |
| Profile context | Local role/skill/city/workplace comparison when profile snapshot exists | IMPLEMENTED code; not AI; no signed-in/live-profile verification |
| Hiring contact | Branch exists, but public sanitizer strips contact fields/URLs | Normally unavailable on this public payload; no new contact feature previewed |
| Loading/unavailable/error/retry | Actual skeleton, null-job unavailable state, request-error Retry | IMPLEMENTED; deployed branches captured with intercepted responses |
| Closed/expired job | Public reader normally returns job:null for absent/expired records; stale returned job also disables application via isRecentOpening | IMPLEMENTED guard; no guaranteed dedicated closure reason or expired record payload |
| Mobile sticky CTA | Not in current details | PREVIEWED ONLY, not implemented in production |
| Saved jobs/job alerts/salary estimates | Not added or assumed | NOT IN F6 SCOPE |

An Opportunity TypeScript field is not evidence that a current feed populates it. The hot public record includes identifiers/slugs, company/profile/logo, title, location/work_mode/employment_type/experience, skills, published_at/first_seen_at/last_checked_at and public source/freshness flags. Salary, education, graduation, marks and separate application instructions are not guaranteed by that projection. Descriptions may contain those details as source prose. No inferred values, invented company statistics, job totals or vacancy data.

## C · API, access and security boundaries

Public detail request: `action=job` with id OR company+role. It returns `{job, validUntil}` or `{job:null}`. The reader uses bounded record/detail lookups and source-expiry checks; actual statement/billed-read costs were not measured against live databases. Existing legacy raw-table fallback code remains in candidateWorkspace but raw access is revoked by the existing access migration. It must not be enabled to work around catalogue recovery.

Public catalogue responses go through `publicCatalogueView` in the endpoint: recursive apply/source/careers/contact URL removal, text URL/email scrubbing, local logo validation and safe public company origins. StructuredDescription renders React text nodes, not raw HTML. Keep existing sanitization and source words; no generated summaries or fabricated descriptions. Current cleanRoleDescription removes presentation headings/duplicates; source-company text must not silently disappear in a future layout. No parser or sanitizer change in this task.

Private application checks: existing session-bound `requestLinkAccess` invokes the authenticated catalogue access action, never the public browse API. Server validates identity, role availability/source freshness and destination availability, then calls service-only `check_candidate_link_access`. Response is private/no-store. Public records have no application destination. The existing AUTHORIZED access component holds a granted destination only after server authorization; it is not public catalogue state. Preview scenarios contain no destinations at all and cannot call this action.

The RPC keeps a per-user distinct-job ledger: first three free jobs, repeated free-unlocked job consumes no additional allowance; no daily/monthly reset. Paid access is server `paid_until > now()`, not a frontend switch. Existing test confirms active paid access, expiry, repeat unlocks, distinct users and service-only access. Freshness/availability checks still apply before exposing an already-unlocked or paid destination. Purchases remain disabled (`purchasingEnabled:false` in account-settings); no checkout/payment/entitlement activation here.

Important gap: the inspected access dispatch, catalogueAccess handler, identity-to-candidate mapping and link-access RPC do NOT check profile.onboarding_complete. Required-profile/resume triggers validate completion when a profile is marked complete, but do not themselves gate this access RPC. JobApplyAccess has no explicit onboarding-required branch. Owner's “3 unlocks after required setup” is therefore a requirement to coordinate before production enforcement, NOT verified live behavior. F6 preview includes the desired setup state without changing authentication or backend rules. Do not solve this with frontend-only trust.

Application state designs:

| State | Proposed presentation | Current support |
|---|---|---|
| Signed out | Sign in to unlock; total three-distinct allowance disclosure | Existing guest UI; deployed shell inspected |
| Setup required | Complete account setup; description still free | PREVIEW ONLY; enforcement gap above |
| Free available | Unlock application link; remaining allowance and consumption explanation | RPC/source + isolated test verified |
| Exhausted | Free reading continues; View Pro; purchases unavailable | Existing UI/source; mocked design only |
| Previously unlocked | Apply on employer site; reopening uses no extra free unlock | RPC isolated test verified; no URL in preview |
| Active paid | Apply on employer site; active entitlement explanation | RPC isolated test verified; no paid session used |
| Expired/stale | Disabled application; truthful unavailable/fresh-check wording | Existing guards; public null-job distinction limited |
| Access failed | Retry access check; reading unaffected | Existing error branch; visual mock only |
| Checking | Disabled checking state; no exposed link | Existing loading branch; visual mock only |

Freshness remains internal: isRecentOpening permits feed-board records within 3 days (with its existing clock tolerance), and a legacy non-feed branch uses 14 days; private access requires an OPEN role on an enabled source with a successful source check within 72 hours. Current hot records carry the feed-board/source identifier. Do not relax these checks or enable legacy fallback to make an expired role look open.

No real sessions, user IDs, payment records or protected destinations were used for state screenshots. No claim of live server deployment/schema correctness from repository tests alone.

## D · Requests and caching audit

Controlled deployed-shell observations at 1440×900:

| Operation | Frontend public requests observed |
|---|---|
| Cold details navigation | 3: facets, job, same-company jobs(limit 6) |
| Full document reload | 3 again: module memory cache resets |
| Return to details in same context within cache lifetime | 0 additional public requests |

The details wrapper eagerly requests facets even though its details rendering branch does not use them. JobDetails eagerly requests same-company openings before the related section is visible. Both are potential avoidable reads for later approved implementation; no optimization or backend changes here. Counts and no-match statements must only follow successful responses.

Existing public client: bounded 4MB/48-entry module cache, success freshness capped at 30 seconds and by source/validUntil expiry, 20-second request deadline, errors not cached as successful catalogue data. No explicit client in-flight coalescing. The details loader creates an AbortController but does not pass its signal into loadOpportunityByPath; related loading similarly uses only an active-result guard. Old results are ignored after cleanup, but those requests may continue until completion/deadline. Retrying parent details also re-runs facets; related Retry triggers its own query. Distinguish frontend cache observations from backend CDN/proxy cache hits, billed database reads or recovery-budget savings. The prior production-proxy local-cache discrepancy remains backend coordination; it is not repaired in F6.

All audit catalogue/auth APIs and external-service traffic were intercepted or blocked. No live catalogue/database query, collection, migration, recovery operation, payment or secret access. Existing unavailable catalogue access was never represented as a confirmed empty catalogue.

## E · Proposed desktop and mobile design

Desktop >800px: 1120px content width; main reading column + 312px sidebar separated by 64px. Original branding and accepted compact Jobs-product header presentation reused for review; current details route still uses its old global header in production. Back-to-jobs row; 44px company logo fallback and company profile link; 48px Instrument Serif title; restrained metadata/posted line. Description and source sections flow on cream, separated by thin dividers rather than nested white cards. One paper application surface with a soft border; company source overview/profile navigation beneath it. Same-company roles only, no invented totals/relevance scores. Existing global footer and static original trio reused.

Mobile ≤800px: 36px title, essential metadata early, single column, compact inline access card, description, supplied additional information, supported same-company roles, company overview and unchanged shared footer. Header company name links to profile. Omit missing metadata instead of adding “unknown” badges. Sidebar company-profile link is hidden only on mobile where the header already provides the same navigation. No new body mascots, canvas, animation loops, live search or paid feature.

Experimental compact bottom application CTA: appears only after the inline access card has been seen and leaves view; hides while that card or footer is visible. Safe-area padding and 44px button; 320px uses two compact rows. Native scrolling remains untouched. IntersectionObserver cleans up on state change/unmount; no permanent RAF loop. This is a preview proposal, not a production change or owner acceptance. Original navigation/account logic, real access controls and purchases are not wired into preview actions.

## F · Evidence and verification

Private hosted gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f6-job-details/
Interactive preview: same base + `preview/?state=free`. State selector contains all eight required access scenarios plus checking, long/missing content, related success/error/empty, page loading/error and unavailable.

Eight complete-page and initial-viewport captures: 1920×1080, 1440×900, 1280×800, 430×932, 390×844, 390×664, 375×812, 320×568. Mobile DPR2/3. Additional header/metadata, every access card, long source-layout placeholders, missing optional data, related roles, expired/unavailable/loading/error and sticky CTA close-ups. Existing deployed-shell audit captures (13) are labelled separately and use intercepted structural records, never real listings.

Locally tested / hosted isolated preview: 237 browser checks passed, zero API/auth/payment requests, zero canvas instances, exactly three original static footer images, no horizontal overflow, no asset HTTP failures or JavaScript exceptions. Checks cover 44px content targets, selected preview states, no external application href, safe no-op actions, keyboard focus, reduced motion, sticky visibility/320px fit/footer clearance. Header remains the shared signed-out frame even when a paid/free card scenario is selected; those are design scenarios, not authenticated accounts.

Existing-code verification: 35 focused tests across 7 files passed (description split/blocks, role fields, application access in isolated PGlite, public sanitization, catalogue client and job routes). Required Node 24.22.3; TypeScript passed; isolated production-mode preview build passed. No live migrations: the access test uses only a temporary in-process database. Main application's source, route configuration and backend are untouched. No comprehensive physical iPhone/Safari, real-user performance or live entitlement claim.

## G · Performance and remaining coordination

No production bundle change because preview code is not imported by any application route. Preview-only build approximately 430.27KB JS / 121.77KB Vite gzip estimate and 132.20KB CSS / 26.79KB gzip, including shared header/auth/style dependencies. These are build artifacts, not real-user transfer/LCP measurements or a proposed production delta. Eight original assets are reused byte-for-byte (four fonts, logo, three footer images). No added artwork, runtime dependencies, image service or extra canvas allocations. No additional API, DB, payment or infrastructure cost.

Future implementation should reuse the existing detail/description/access helpers with proper cancellation, avoid unused facets, consider visible/lazy company openings and preserve bounded caching/deadlines. Any backend setup-gate, paid eligibility, catalogue-cache recovery or access-redirect architecture work requires separate coordination. Do not infer salary/education from missing fields. No similarity engine, fabricated company information, automatic applications or new purchase capability.

Owner review pending: column balance/type scale, structural source-section layout, access-state copy and mobile sticky CTA. Production implementation remains NOT STARTED. Existing production design is unchanged. Existing owner-accepted manual-motion WCAG 2.2.2 limitation stays documented; no full-compliance claim. No physical Safari acceptance from Chromium. No F7.

Permanent future frontend scope: all user-facing pages must eventually follow the approved cream/forest/olive CareerRadar system, existing fonts and original branding. Includes Companies, Company Profile, Sign In, Sign Up, Onboarding, User Profile, Resume, Settings, Subscription, Billing, Application Access, Information and Legal pages. Audit exact route availability in each relevant future phase; do not invent standalone routes or implement these pages now. Existing /settings subscription section and /profile resume surfaces are not evidence of separate approved /billing or /resume routes.

Checkpoint SHA/remote retention and final evidence indexes are recorded after the final verification gate. No main merge or production deployment is authorized by this audit task. Additional infrastructure cost Rs.0 / $0.

## H · Retained checkpoint and final handoff

Audit and isolated preview source committed and pushed: `6b1a6483b73ba6f6b8cc1e9bc96e30d2ea8b335b` on `docs/f6-job-details-preview`; exact remote SHA verified. Final retention/checklist record follows on the same non-production branch. No merge to main, force-push, branch deletion or production deployment. Final remote main remains `00abb2396f17b19d3b13bf81070bdef40752b840`; production application/backend/authentication/payment sources have zero diff from it.

Gallery read-back checked 102 linked files plus interactive navigation and non-loopback HTTP responses; no HTTP failures. Eight reused original font/logo/footer files are byte-identical. Main preview verification records 237 passed checks; existing deployed-shell audit 13 controlled captures; existing-code tests 35/7 files, TypeScript and isolated build pass. Review media, generated bundles and logs stay outside Git and application loading paths. Remaining owner decision: approve the proposed F6 desktop/mobile layout and mobile application CTA. Coordinate the existing setup-enforcement gap before a separately authorized production implementation. Do not begin F7.

## I · Owner-approved F6 implementation and product navigation

The owner accepted preview 3f3cf8456112fe46156f603c3f5bf3f82fde4144 and authorized implementation, safe merge and deployment after verification. Feature branch: frontend/f6-job-details, directly from verified main 00abb2396f17b19d3b13bf81070bdef40752b840. Rollback deployment EAi6CLk7scs8hXQ3nTkDLX2s9JJD; exact Vercel success association must be rechecked before merge. No preview/recovery branch merged.

Implemented source-driven editorial layout with 48px desktop/36px mobile serif title, a 312px desktop application sidebar, single mobile column, original footer and supported same-company roles. Genuine posted date is part of the metadata flex row, right aligned on desktop, naturally wrapping on mobile. Missing/invalid/future posted dates are omitted on both details and related cards; checked timestamps remain internal. Source company description is restored using the already separated companyText, without a company API request. Existing source-formatting/sanitization and supplied profile context are preserved. No structural labels, selector controls or fixture content are present in the production implementation.

One private controller supplies inline and body-portalled mobile application actions, so scroll visibility does not recheck or consume access. The bar is below navigation/modals, uses safe-area padding, hides at the inline card/footer and cleans up on unmount. Identity/job-generation binding prevents stale private URLs crossing users/jobs; a synchronous in-flight guard prevents duplicate action requests. Three distinct free unlocks, already-unlocked reopening, active paid/expired restrictions, fresh-source checks and server authorization remain authoritative. No frontend setup gate was fabricated; the existing backend onboarding-completion requirement remains separate coordination. Purchases stay disabled.

Shared product header now has Jobs and Companies directly visible at every tested width, no hamburger or primary Pricing item. Signed-in account disclosure has Profile (/profile), Settings (/settings), Subscription (/settings#settings-subscription), Pricing (/pricing), Sign out; guests have Sign in (/login) and Pricing only. Existing routes, session snapshots and sign-out functions are reused. Native disclosure, Arrow/Home/End keys, Escape, outside click, Tab and focus restoration work. No requested account destination is missing; no separate Billing route is invented. Header scope includes existing public/product route shells only; the accepted landing navbar and account/Companies bodies are untouched.

Unused details facets request removed. Signals propagate through detail and related loaders, including legacy SDK cancellation without enabling raw fallback. Existing 20s public deadline, bounded cache and API parameters are preserved; explicit retries revalidate, blocked/malformed success-shaped responses become errors instead of unavailable/empty results. Public cold details requests drop from three to two; same-context cached return zero, related Retry one. Private checks remain one per mounted eligible signed-in view, scroll zero, explicit free unlock one consuming request, access Retry one non-consuming request. Frontend counts are not billed database reads.

Local verification: 128 focused tests across 27 files; TypeScript, production frontend build and existing API bundle safety checks passed on Node 24.22.3. 283 details + 151 existing Jobs + 153 controlled-auth browser assertions passed. All eight sizes tested, including long titles/prose, missing/invalid dates, unavailable/error/related states, account routes, sign-in/out, cache/cancellation, sticky/footer clearance and safe public markup. Signed-in transport fixtures use an isolated localhost build; no real accounts or production credentials. Existing Clerk sign-out has a focused mocked-runtime check. No claim of live-provider end-to-end authentication.

Eight before/after landing and Jobs-body geometry comparisons matched exactly. Landing navbar dimensions/styles matched; three normal animation cycles verified six original canvases, reduced motion, offscreen/hidden-tab suspension and route cleanup. Jobs heading/content files, landing, Companies/account bodies, shared footer, all mascot implementations, backend/auth/entitlement/payment code and dependencies remain unchanged. Deferred Jobs heading correction belongs to F7; do not start it now. Existing owner-accepted WCAG 2.2.2 manual-pause limitation remains; physical Safari is not verified.

One paired local cold-cache sample per primary configuration, no concurrent benchmark runs: Chromium, 10Mbps down/2Mbps up, 80ms latency, no CPU throttle, 8-second observation, catalogue intercepted. This is not real-user p75 or a production LCP guarantee.

| Configuration | Transfer before/after | Requests | LCP before/after | CLS before/after |
|---|---:|---:|---:|---:|
| 1440×900 DPR1 | 1,154,510 / 1,155,390 B | 28 / 28 | 552 / 508 ms (H1) | 0.011195 / 0.011195 |
| 390×844 DPR3 | 787,352 / 788,232 B | 24 / 24 | 508 / 464 ms (hero section) | 0 / 0 |

Transfer grows 880B in both samples; entry JS 257,478→259,930B raw, Python gzip 81,333→82,110B (+777B). No new asset or request; timing deltas are individual samples, not attributed improvements. No meadow optimization performed. No new dependencies, animation loops, API contracts, database queries, paid services or infrastructure. Additional cost Rs.0 / $0.

Remote retention, frontend-only merge, automatic deployment and actual hosted verification remain required before declaring delivery complete. Final hosted release records will be retained on a non-production docs/f6-hosted-verification branch, avoiding a second production deployment solely for documentation.

Evidence gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f6-implementation/ . Controlled-auth media is clearly labelled; all other hosted captures use actual deployed UI with public catalogue interception, never verified live listings. Media stays outside application loading paths. Owner design approval already granted; final implemented production experience remains for owner review. Do not begin F7.

### J. Hosted release verification

Implementation checkpoint: origin/frontend/f6-job-details at 1214ab64afe59063c00e51e772c52a2dd03f7c54. Safe two-parent merge: origin/main at ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd, parents 00abb2396f17b19d3b13bf81070bdef40752b840 and the implementation checkpoint. GitHub's Vercel status for that exact merge is successful, deployment 7C2FB262NYatF2pQg17hffmjrHGM. Actual production URL https://career-radar-eta.vercel.app serves the new details and shared product navigation. No manual duplicate deployment, history rewrite or unrelated branch merge.

Hosted Chromium verification: 283 Job Details assertions and 151 Jobs assertions passed. All eight requested viewports were tested, including DPR2/3 mobile. Posted-date alignment/omission, no checked labels, same-company roles, restored company prose, error/unavailable/long/missing states, request retries/cancellation/cache, sticky CTA clearance, keyboard account disclosure and direct product navigation passed. These are actual deployed UI tests using controlled intercepted catalogue responses, not verified live listings. No production fixture content is shipped. Anonymous production auth bootstrap resolves to Sign in. Real-user sign-in/sign-out and signed-in entitlement states are not claimed; those passed 153 isolated localhost controlled-auth checks plus a mocked existing Clerk sign-out runtime unit test.

All eight hosted landing geometry maps exactly equal the pre-change/local verified baseline. Three hosted normal animation lifecycle cycles passed: original six canvases, automatic video playback, offscreen and hidden-document suspension, reduced-motion stop and route cleanup. The frozen landing/navbar, Jobs content/heading and footer remain unchanged. No new backend queries, dependencies, animation loops, asset downloads, paid services or payments. The paired lab performance figures above remain local samples, not hosted real-user Core Web Vitals.

Evidence gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f6-implementation/ . Hosted complete desktop: hosted-page-1440x900.png; mobile: hosted-page-390x844.png; narrow: hosted-page-320x568.png. Eight viewport captures, metadata close-ups, guest menus, long/missing/error/sticky states, local controlled-auth account states/routes, landing before/after and Jobs regression media, JSON and logs are linked. Gallery browser readback HTTP200 verified through the environment service; public Cloud portal requires owner authentication (unauthenticated HTTP401 is expected). Media is outside the production application loading path.

Rollback checkpoint preserved: commit 00abb2396f17b19d3b13bf81070bdef40752b840, deployment EAi6CLk7scs8hXQ3nTkDLX2s9JJD. No rollback was needed or exercised; authenticated Vercel rollback access is not claimed. Final documentation is retained separately on docs/f6-hosted-verification to avoid another production build only for release notes.

IMPLEMENTED, LOCALLY TESTED, GITHUB RETAINED, MERGED, PRODUCTION DEPLOYED and HOSTED VERIFIED. Not PHYSICALLY VERIFIED. Final owner implementation acceptance pending; no full WCAG compliance claim, existing accepted 2.2.2 manual-control limitation unchanged. Backend setup-completion gate remains coordination, arbitrary unvisited Jobs pages remain F5E, mobile Jobs heading deferred F7, account/Companies design phases separate. Stop F6. Additional infrastructure cost Rs.0 / $0.
