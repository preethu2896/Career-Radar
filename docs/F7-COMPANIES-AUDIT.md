# F7 — Companies directory audit, approved design and implementation

> Sections A–K retain historical audit/preview evidence from 4be0ef46941dcfc79889802646e94d9871d8d12e. The approved production implementation record below supersedes earlier preview-only/pending-approval status.

## Scope, acceptance and checkpoint

The owner accepts F6 Job Details and the shared product navigation. Actual origin/main was fetched and verified as ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd, matching the reported production checkpoint. F6 final release notes remain retained separately on docs/f6-hosted-verification at db1ebbe14ffc538dbc2f1d84927f0d35e49dd1aa. F7 uses dedicated non-production branch docs/f7-companies-preview, directly from verified origin/main; no recovery branch or unrelated frontend code is merged.

This milestone is audit and isolated preview only. No production application, route, backend, authentication, entitlement, payment or database code changes. No production build/deployment or main merge. No live catalogue/database requests or recovery-budget consumption. Existing physical Safari, real-user performance and owner-accepted manual-motion WCAG 2.2.2 limitations remain distinct from visual acceptance. F8 is not started.

## A. Existing architecture and routes

- src/ui/App.tsx supplies the accepted shared SiteHeader and PublicFooter to product routes. The landing navbar is separate.
- DiscoveryRoute selects PublicCompanies for /companies when catalogueEnabled is configured; current production takes this branch. Existing profile routes are /companies/:id and canonical /jobs/:country/:city/:company via companyProfilePath/parseCompanyProfilePath. Profile design is outside F7.
- PublicCompanies owns query/city/industry/added/sort/cursor, URL restoration, a 400ms debounced public page request, separate facets load and append-only Show more.
- CompaniesBoard owns responsive presentation, native mobile dialog, suggestions, chips, client re-sort, company cards and states. Desktop filters/search live in a sidebar; mobile search is above results and filters use a bottom floating trigger.
- CompanyLogo, CompanyCardsSkeleton, SearchAutocomplete, SearchFeedback, directoryPolicy, recentSearches, searchCatalog, companyProfileUrls and publicCatalogueClient are shared utilities/components.
- The non-catalogue Companies branch in Discovery reads the static discovery-companies.json research file and filters locally; it is not the verified production catalogue branch. Do not enable legacy/raw fallback as a recovery workaround.

## B. Feature status

IMPLEMENTED means code exists; CONTROLLED HOSTED VERIFIED means actual deployed UI was exercised using intercepted responses, not live records. No live-data capability or current catalogue availability is claimed.

| Feature | Status / evidence |
|---|---|
| Shared product navbar, Companies active, account control/footer | Implemented; current route shell captured at all eight sizes. Proposed preview imports exact components. Real-user authentication is not re-tested. |
| Company name, internal profile navigation | Implemented; controlled hosted cards verified. Actual record navigation not live tested. |
| Company logo / initials | Implemented; local allowlisted logo mapping, fixed image dimensions, lazy/async image and failure fallback. Existing identity tests pass. |
| Industry | Optional API field; existing card and facet support implemented. Never infer a missing classification. |
| Locations | Optional cityAssociations/city/country displayed; city/location filter implemented. HQ is not currently card location fallback. Source associations can be research associations, not proof of an office. |
| Source description | Optional public record field supported by hot builder; directory cards currently do not display it. Proposed only when supplied. |
| Open-role count | Hot API provides liveJobCount from currently eligible job membership. Not declared in LocalCompanyRecord or displayed by directory cards. Snapshot response does not guarantee the field. Partial end-to-end support; omit absent/invalid counts. openingCounts research values are not interchangeable. |
| Search | Implemented for company name/industry, not general location/employee/size search. Hot model token-prefix matching, fallback substring matching. |
| Autocomplete/recent searches | Partially implemented: normalized client suggestions and up to five recents exist, but suggestionsMaxWidth=1024 hides company suggestions on large desktop. Controlled 1440px: no listbox/static options fetch; 390px: one listbox, one static options request. |
| Industry/location/Newly added filters | Implemented, query combined with AND; choices from company_facets. Newly added means addedAt exists, not a promised time window. No company-size/vacancy/rating filters. |
| Mobile Apply/Cancel | Partial: native dialog and close work, but choices commit immediately. Existing bottom results button only closes; no draft rollback/Cancel. Controlled selection made one request before close and URL retained industry. |
| Sort | Implemented: recent / name, with client re-sort over loaded rows. No vacancy-count sort. Controlled changing sort after Show more made one new first-page request. |
| Pagination | Implemented sequential Show more, deduplicated append; not numbered navigation. 24 page size, cursor contract below. Controlled 24→48 cards. |
| URL / history | q/city/industry/added/sort replaceState; popstate restores filters and resets cursor. Current page/cursor is not in URL; filters do not create distinct history entries; visited-page restoration absent. |
| Loading / empty / error | Implemented and separately captured. Skeleton on initial load, existing rows while updating; successful empty response distinct from HTTP503 failure. Known HTTP200 blocked payload defect below. |
| Company career access | Directory cards do not link to careers destinations; profile access uses existing private paid authorization. No change or live access check in F7. |
| Saved companies / employee size / revenue / rating | Not exposed by this directory design. No approved new functionality. |

## C. API contracts, security and data availability

Public page call: action=companies, query, city, industry, added=1, sort=recent|name, cursor and limit=24. URL q maps to API query. company_facets returns total, added, industries and locations. A successful companies response supplies rows, total, nextCursor and optional generation/validity metadata; hot responses also include maxPages=20 and optional row liveJobCount. Reliable successful totals may be displayed, but are not proof of a usable cursor for every page.

Current hot model searches name + industry; location is a separate city/country membership query. Case/accent normalization and Bangalore→Bengaluru alias exist; snapshot behavior differs (substring vs token prefix). Existing UI includes Location suggestions in the company-query list, but selecting one sets query rather than city: not a safe promise of location search. Proposal limits primary suggestions to API-supported company/industry terms and keeps place selection in Filters. The isolated review demonstrates company-name suggestions only.

PublicCatalogueView recursively removes application/career/contact URLs, private email, source link fields and embedded links; company website is reduced to a safe ordinary origin and careers/ATS origins are withheld. Hot public records contain empty careerUrls/sourceRows/roles/openingCounts and preserve sanitized optional description/industry/place. Directory links resolve internally using profilePath, with canonical legacy path fallback. Existing LocalCompanyRecord legacy types can carry private link fields: types are not proof of a sanitized public payload. Preserve the production public path and sanitization; never enable legacy raw data to fill absent fields.

Private company access requires existing authenticated POST and server paid-entitlement authorization; no private request is necessary for directory rendering. Existing free job unlock rules, paid expiry, server ownership and disabled purchasing remain untouched. No authentication/session logic is simulated as enforcement in this preview; account presentation is explicitly controlled.

## D. Request behavior and read-efficiency audit

Measured with interception, not database reads:
- Eight cold current-route configurations each issued company_facets + companies (two public requests), rendered 24 controlled cards and had no horizontal overflow or observed JS exception.
- Controlled desktop/mobile rapid typing produced one debounced companies request; clearing/revisiting the same normalized query within the module cache lifetime produced zero additional public requests. A deliberately delayed query was aborted on replacement, with two attempted requests (old and replacement) and the replacement result authoritative. Frontend attempts are not database-read measurements. Autocomplete filters locally; mobile focus additionally fetched one static suggestions file. Desktop suggestions were gated off. No per-card metadata/count calls.
- Show more appended the next 24 controlled rows. Changing sort afterward made one first-page request, not an observed extra stale-cursor request. The effect resets cursor and aborts superseded work before its 400ms timer normally fires.
- Mobile filter selection made one request before the closing button: future draft/apply must batch selections.

publicCatalogueClient uses a bounded 4MB / 48-entry module response cache, normalized keys, success freshness capped at 30 seconds/validUntil, and a 20-second deadline. Companies page cleanup aborts the current page and clears the debounce timer. Facets lack a caller cancellation signal/active-result guard, swallow failures and re-run on revision. Static suggestion options have 120-second cache and a shared in-flight promise; they are research suggestions, not vacancy proof. The static research loader shares simultaneous work but intentionally fetches no-store on later visits. No general client in-flight coalescing for companies; frontend cache observations must not be reported as backend cache hits or billed read savings.

Hot directory/facet totals come from prepared eligible membership/order in the manifest, not new full-table COUNT queries; public page records are bounded to 24. Do not add N+1 company-profile/count requests, fetch full datasets to compute totals or auto-walk all pages. Current company_activity is optional bounded batch infrastructure, not needed by directory rendering because hot rows already include counts. Preserve the previously documented backend/proxy cache discrepancy for coordination; this audit does not repair or quantify live database behavior.

## E. Confirmed defects / limitations to fix only after approval

1. Desktop autocomplete hidden above 1024px (controlled reproduction).
2. Mobile filter controls commit immediately; dismiss does not undo them (controlled reproduction).
3. HTTP200 {rows:[],total:0,code:CATALOGUE_READS_BLOCKED} is presented as no matching companies. Reject blocked/malformed payloads before cache/state/count publication; do not diagnose this as an empty catalogue.
4. Page/history restoration and numbered reachable-page UI absent. Row append is unbounded by visited cache size; old loaded rows are retained.
5. Initial page/facet stale-zero/failure handling needs a validated response model. Facet errors are swallowed; Retry does not explicitly bypass the public-client cached HTTP200 malformed result.
6. Desktop search is inside sidebar, while mobile search and a floating filter control are split. Current input typography inherits older product sizing; proposed search is explicitly 16px with 44px controls.
7. Role counts/source descriptions are not currently integrated despite optional hot support. Fallback count parity is not guaranteed. Do not synthesize zero or convert research openingCounts into live counts.
8. Snapshot pagination can return cursorReset with first-page data; current Companies UI does not inspect that flag. A numbered implementation must recover explicitly rather than label page-one data as a later page.
9. Existing two-column card/white surfaces, compact sans intro and several legacy text/control styles differ from the accepted cream/editorial Jobs system. Audit only: no production styling changed.

## F. Cursor / numbered pagination feasibility

The existing contract is sequential: 24 maximum rows/page, nonzero offsets rejected, query/generation-bound returned cursors and at most 20 reachable pages. The browser may show pages already visited/recorded, plus Next when the response actually supplies a valid nextCursor. A bounded query-specific cursor/response cache can provide Previous and visited-page jumps with no additional fetch on cache hit. Do not use total to invent functional arbitrary pages, fetch intermediate pages for distant jumps or silently fall back to page one.

Filters/sort reset query history. Cursor expiry, cursorReset, direct URLs with missing history, Back/Forward and backend generation changes need explicit recovery. The isolated preview reveals page 2 only after Next over fixture data; it does not implement real cursors or claim production history support. Backend coordination is required for arbitrary unvisited jumps and consistent fallback/count semantics. No backend change is made here.

## G. Proposed design / specification

Proposed copy, subject to owner review: “Look beyond the familiar.” with “the familiar.” in olive italic Instrument Serif. Supporting copy: “Explore companies, understand what they do and follow the opportunities that fit.” No intro mascot or promotional section.

Use approved cream #F4F1E8, forest #15372F, olive #50682C, surface #FAF9F4, coral #CD5634 focus and lime #C8F269 selection accents. Existing DM Sans/Instrument Serif only; original logo, exact ProductNavigation and PublicFooter imported unchanged. Compact 1120px content width, 48px desktop / 36px mobile serif intro, 18px / 17px DM Sans card names, 14px body/control, 13px metadata. Search is one 56px pill with 16px text and 44px circular forest arrow. No unnecessary animation or canvas.

Wide screens: three-column card grid, 12px gaps; two columns through 1000px; one column through 600px. Compact horizontal Filters / Newly added controls avoid a sidebar consuming card width. Results heading and supported sort share one row. Desktop filter dialog and mobile bottom sheet share native focus containment, scrollable content, current-state draft initialization, Clear, Cancel, close and single Apply. This is a proposed improvement, not existing production draft behavior.

Cards: local logo or original initials fallback, name, optional source industry/description/location and valid optional liveJobCount, one View company action. Keep descriptions to a short three-line source excerpt with full content on the existing future profile route. No placeholders/fake zeros in the future production card. Missing fields are omitted; aligned row height is not filled with invented content. Current preview is intentionally marked controlled and neutral. The Atlan name/logo is reused only as an existing local identity sample with no claimed industry/location/description/vacancy data.

## H. Deferred mobile Jobs heading alternatives

All three retain exactly “Your next move” / “is on the radar.”, forest regular first line and olive italic second line. All preserve existing supporting wording and a structural search context; no production Jobs file or desktop heading changes.

- A: 36px, line-height 1.12, letter-spacing −0.015em. Keep the familiar scale with calmer leading.
- B: 34px, line-height 1.16, letter-spacing −0.01em. Balanced compact option; recommended for owner review, not selected on the owner's behalf.
- C: 32px, line-height 1.20, normal tracking. Quiet compact alternative.

All preview sizes, including 320px, retain two unbroken lines with no horizontal overflow. Selection/implementation remains pending explicit owner approval.

## I. Evidence and verification

Interactive: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f7-companies/interactive/
Gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f7-companies/
Headings: interactive/?view=headings . States: ?state=loading|empty|error|missing|long . Account: ?account=signed-in . A collapsed review-only toolbar exposes state/account controls and keeps fixtures identifiable; it is not proposed production UI.

Current deployed UI audit captures all eight requested sizes with controlled intercepted catalogue responses, plus search, card, mobile filters, loading/empty/HTTP503 error and HTTP200 blocked-state evidence. No live company records or database were queried. Preview gallery includes complete pages, cards/search/autocomplete/filters/reachable pagination, optional/missing/broken-logo/long-name states, account disclosures and Jobs alternatives. Account preview switches local presentation; it is not live authentication verification. Link clicks identify existing route destinations and remain inside the isolated review; Company Profile design is reserved for F8.

Existing focused tests: 32 passed across 8 files (public hot model, public sanitization, directory normalization, profile paths, logo identity, response cache, recent searches and discovery static refresh). Isolated preview has 276 browser assertions covering eight requested sizes, DPR2/3 phones, draft/apply/cancel/focus, optional count omission, supported sort, bounded reachable pagination, account presentation and exact heading wording. Preview TypeScript and isolated Vite build pass; no production build/deploy is needed for an audit. A supplemental 768px tablet check verified the two-column breakpoint; review gallery browser readback and non-loopback service HTTP200 passed. Final evidence logs and layout observations are linked in the gallery. No WebKit browser binary is installed; no installation or physical Safari claim.

## J. Performance and release limitations

Preview build reuses existing fonts/icons/assets/components, adds no dependencies and makes no catalogue/auth/API requests. Exactly zero canvases/new continuous animation loops. Local images reserve dimensions, lazy load and use existing allowlist/fallback logic. Existing static footer art remains unchanged.

The isolated review build size is not a production bundle delta: it includes reused navigation/auth modules through imports but does not invoke auth hooks. No change to production transfer, database reads or request count is shipped. Cold preview layout observations use sequential Chromium runs at 1440×900 DPR1 and 390×844 DPR3, 1.6Mbps down / 750kbps up / 150ms, cache disabled. Existing font preloads are reused from the production HTML; no new font or changed typography. Preload reuse reduced measured CLS from 0.002271 to 0.000046 at 1440px and from 0.036312 to 0.000074 at 390px DPR3, with the same nine observed resources and zero canvases. Font-discovery shifts and before/after recordings are recorded in the gallery; these are lab preview observations, not real-user p75 or current production scores.

IMPLEMENTED in isolated review only, LOCALLY TESTED, and served by the owner-authenticated Cloud preview; NOT IMPLEMENTED in production, NOT MERGED, NOT PRODUCTION DEPLOYED/VERIFIED as a new F7 design, NOT PHYSICALLY VERIFIED. Unauthenticated portal requests require owner sign-in; service readback and non-loopback response are verified separately. Final responsive/type/layout logs and remote SHA are recorded after completion.

Pending: owner Companies layout/copy and Jobs-heading choice, final frontend implementation authorization, response validation/error fixes, desktop suggestions, batched filters, bounded real cursor/history navigation, fallback count parity/arbitrary-page backend coordination, physical Safari and live-data verification. Preserve backend onboarding gate coordination, disabled payments and accepted manual-control limitation. Additional infrastructure cost Rs.0 / $0.

## K. Remote retention / delivery

Audit and isolated preview implementation checkpoint feb8dae4b1a9f0e08c8bf801f14885a15a023a69 was pushed to docs/f7-companies-preview; exact remote retention was verified. Final documentation retention notes are committed afterward on that same non-production branch. origin/main remains ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd. Complete diff contains only DESIGN/documentation and review/f7 source; zero changes under production src, public, API, server, backend, database, package or production build configuration paths. No credentials, private records, build output or review media committed. Working tree is clean after checkpointing.

Interactive and gallery service returned HTTP200 through browser and non-loopback readback on configured managed port 3000. The owner-authenticated Cloud portal is the delivery link; no unauthenticated public access claim. The final formatted build matched all eight previously verified geometry/overflow captures. Supplemental 768px tablet verified two columns. No main merge or production deployment was performed. Await owner layout/copy and mobile Jobs-heading selection; no F8.

## L. Owner-approved production implementation (F7)

The owner accepts the Companies design and mobile Jobs Option B. Implementation starts on frontend/f7-companies directly from verified origin/main ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd. Rollback deployment 7C2FB262NYatF2pQg17hffmjrHGM is confirmed successful for that exact commit. No preview/recovery branch merge. Historical audit findings above remain evidence; this section supersedes preview-only status.

PublicCompanies now controls the approved CompaniesDirectory: compact editorial intro, 56px search pill, source-only optional cards in a three/two/one-column grid, native staged filter dialog/bottom sheet, chips, recent/name sorting and internal profile navigation. ProductNavigation, public footer and Company Profile code are unchanged. No review selectors, structural notices, synthetic records or protected destination URLs are included in the application. Source descriptions are plain React text; no untrusted HTML injection. Only valid supplied liveJobCount is shown; absent/invalid counts are omitted and research openingCounts are never substituted.

Raw input edits preserve spaces/casing; normalized keys apply to request/cache identity only. Enter and arrow both retain recent searches without duplicate requests. The directory accepts existing company-name/industry query semantics and precise city/industry/added filters. Desktop suggestions are no longer gated at 1024px. Existing SearchAutocomplete supplies normalized matching, keyboard behavior and up to five recents; names/industries come from the existing bounded static-options loader and current public rows/facets, with no misleading Location query suggestions. A 400ms scheduled request, idempotent Enter/arrow, AbortController and existing 20s deadline/public cache are preserved. Suggestions do not query the catalogue per keystroke. Static option promise completion is guarded on unmount.

Draft location/industry/added selections make no catalogue request; Apply commits together, Cancel/close/Escape discard them and restore focus. Native suggestion popovers overlay the sheet: the initial integration revealed a layout shift when static suggestions closed on pointer-down and moved Cancel before pointer-up; absolute overlay positioning fixes the cause. No global styles, focus control replacement or new animation loops.

companiesPageState provides four public query chains, at most twenty cursors each and 4MB retained response-text estimate (not a physical memory measurement), five-minute chain expiry, 30-second response freshness and validUntil checks. Case/alias query/location normalization is preserved; industry keys remain distinct across exact-match fallback contracts. Only returned cursors create reachable page buttons. URL q/city/industry/added/sort/page, Back/Forward, cached Previous/Next and query resets are implemented. Missing/expired/cursorReset responses offer explicit first-page recovery and refreshed retry. No OFFSET, count API, fabricated page count, intermediate page walking or arbitrary unvisited jump. Backend coordination remains required for arbitrary jumps/fallback count parity.

A validated page envelope is required before publication. Blocked/error flags, invalid rows and malformed empty envelopes become failures; only rows=[] with confirmed total=0 and no next cursor becomes empty. Missing/inconsistent totals are not converted into zero. Explicit Retry bypasses cached rejected HTTP200 data. Auxiliary facet failures expose Retry options without erasing valid company results. Public sanitization, private company paid access, free job unlocks, authentication, server authorization and disabled purchasing are unchanged. Existing backend onboarding-completion/cache coordination remains separate; no frontend pretend gate.

Jobs changes are exclusively the <=600px heading rule: 34px Instrument Serif, line-height 1.16, Option B tracking −0.01em, forest regular first line and olive italic second line. Existing nowrap two-line markup is retained; desktop/body/search/filter/card/pagination source is unchanged.

Local verification: 107 tests /18 files, final TypeScript, frontend production build and existing API bundle-safety checks passed. Companies browser suite 272 assertions; existing Jobs 151; Job Details 283; targeted heading/company-profile/account navigation 50. All eight requested viewports plus 768px tablet passed. Company profile navigation uses the existing route; account tests verify guest presentation, not a real signed-in production user. Controlled interception only, zero live catalogue/database/recovery-budget reads. Eight landing geometry comparisons matched baseline exactly. Three normal animation cycles passed six canvases, video, offscreen/hidden-document suspension, reduced motion and route cleanup. No physical Safari/WebKit claim.

Measured frontend requests: cold directory two (facets + page), no N+1/per-card count calls. Rapid typing one debounced page request; settled Enter+arrow zero duplicates; editing filter drafts zero; one Apply one page request; cached Back/Forward zero; superseded old request aborted and one replacement issued. Static suggestion options are a separate existing asset request, cached/shared, never a live vacancy claim. These are browser request counts, not billed DB reads.

One paired cold-cache local sample per configuration/route, sequential Chromium, 10Mbps down/2Mbps up/80ms, no CPU throttle, eight-second observation, intercepted catalogue. Lab samples, not real-user p75 or a production guarantee.

| Route / viewport | Bytes before → after | Requests before → after | LCP ms before → after | CLS before → after |
|---|---:|---:|---:|---:|
| Landing 1440×900 DPR1 | 1,155,390 → 1,155,391 | 28 → 28 | 588 → 504 | 0.011195 → 0.000664 |
| Landing 390×844 DPR3 | 788,232 → 788,233 | 24 → 24 | 456 → 448 | 0.000000 → 0.000000 |
| Companies 1440×900 DPR1 | 477,734 → 482,554 | 23 → 23 | 1064 → 680 | 0.000044 → 0.000044 |
| Companies 390×844 DPR3 | 446,789 → 451,788 | 22 → 23 | 1020 → 628 | 0.000000 → 0.000074 |

Final release-candidate local lab samples above replace the earlier pre-input-correction observations retained in gallery candidate JSON. Total Companies resource requests are 23→23 desktop and 22→23 mobile in these samples; catalogue calls remain two and no new API endpoints, services, artwork, fonts, dependencies or loops are introduced. Discovery JS gzip 30825→34022B; CSS gzip 17124→18675B. Landing entry gzip 82110→82111B; transfer +1B in both samples, with unchanged 28/24 request counts. Individual timing/CLS variation is not attributed improvement or real-user p75. No material loading regression observed in these samples. Media stays outside production loading paths; cost Rs.0 / $0.

Release gates pending: exact implementation commit/remote retention, current-main scope recheck, safe merge, automatic Vercel deployment association and hosted regression. Evidence gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f7-implementation/ . Final release notes will be retained separately on docs/f7-hosted-verification to avoid a second production deployment solely for documentation. Stop after F7 hosted verification; do not begin F8.

## M. Final hosted release verification

IMPLEMENTED, LOCALLY TESTED, GITHUB RETAINED, MERGED, PRODUCTION DEPLOYED and HOSTED VERIFIED using controlled intercepted catalogue responses. Not REAL-USER / LIVE-DATA VERIFIED and not PHYSICALLY VERIFIED.

- Implementation 62581c1377051b8aeb51f881ce3790442989a475; final typed-input/recents checkpoint 2c261c6a752d18624d8c53d49ef72bdd306ab98e retained on origin/frontend/f7-companies.
- Main merge a0f7088c15d836f2a99e32cbe425225ec90fee8d retained on origin/main, with parents ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd and the final feature checkpoint. Exactly 15 authorized frontend, test and documentation paths; no unrelated branch merge, force push or history rewrite.
- Successful automatic Vercel production deployment 6H5irqm84916UyqS95Rgyaxz6xhW is associated with that exact merge through GitHub's Vercel status. Actual deployed https://career-radar-eta.vercel.app/companies and /jobs serve the approved directory and Option B. No manual duplicate production deployment.
- Hosted suites passed 272 Companies +151 Jobs +283 Job Details +50 heading/profile/account navigation assertions (756). All eight requested sizes plus 768px tablet, DPR2/3 mobile. Controlled API interception, never actual company records or live database reads. No unexpected JS errors in checked UI states; failure-response and broken-logo cases are intentional fixtures. No synthetic fixture record or review controls in application entry assets.
- Eight hosted landing geometry maps exactly match the verified baseline. Three hosted animation lifecycle cycles passed original six canvases, video playback, offscreen/hidden-document suspension, reduced motion and route cleanup. Four local desktop/tablet Jobs heading geometry/style comparisons remain identical; only approved mobile heading changes. No Company Profile, account, navbar, footer, backend, auth, payment or entitlement source changes.
- Evidence gallery https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f7-implementation/ includes hosted full/viewport screenshots at all nine sizes, cards, autocomplete, filter sheets, pagination, missing/error/empty/loading states, Jobs headings, preserved Job Details/landing, machine-readable tests/performance and release.json. This is the owner-authenticated Cloud preview, not a public production media route.
- Preserved rollback commit ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd and deployment 7C2FB262NYatF2pQg17hffmjrHGM. No rollback needed or exercised; authenticated rollback operation is not claimed.

Final release documentation is retained on docs/f7-hosted-verification to avoid another production deployment solely for release notes. Source implementation has stopped; final owner visual acceptance, physical Safari and live-user/data verification remain pending. Arbitrary unvisited jumps, fallback count parity and existing backend cache/onboarding-gate coordination remain separate. Existing owner-accepted WCAG 2.2.2 manual-motion limitation remains; no full WCAG-compliance claim. No F8. Additional infrastructure cost Rs.0 / $0.
