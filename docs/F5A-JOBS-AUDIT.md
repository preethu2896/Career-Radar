# F5A Jobs audit and design preparation

Audit checkpoint is production main 24c78ae33ceeb4c6c9783395bfec7a97a6c17147 and the reported deployment 9sxVUdCd6tJRELiHzuioCZcwKpCi. The owner visually accepted F4C and the complete landing page. Its design is frozen. Physical Safari verification, real-user p75 assessment and the accepted potential WCAG 2.2.2 manual-pause limitation remain separate.

## Method and limits

Read the production source, AGENTS.md, DESIGN.md and applicable installed Emil Kowalski guidance already used in this session. Open the actual hosted /jobs frontend in Chromium at 1920×1080, 1440×900, 1280×800, 430×932, 390×844, 375×812 and 320×568. Intercept all catalogue/API, Supabase, Turso and worker requests before transmission. Return only controlled blocked, pending or zero-row responses for state inspection. Static public suggestion assets are allowed. No job records were fabricated, no live database was queried, and no application code was edited.

Screenshots show real production frontend components under interception. They do not verify live catalogue availability, live record correctness, billing, signed-in entitlements or successful cursor pagination. Complete screenshots include the shared footer. Seven hosted shell checks recorded no application exceptions and no horizontal overflow.

Evidence gallery is the private Cloud /jobs-audit/ path. JSON files preserve intercepted request attempts, control dimensions and computed styles. Audit script files live outside Git in /workspace/marks. The local branch docs/f5a-jobs-audit contains documentation only. There is no push, merge or deployment.

## Architecture and inventory

- App.tsx owns route navigation, public SiteHeader/PublicFooter and lazy DiscoveryRoute.
- Discovery.tsx Jobs owns filters, URL serialization, loading/error state, revision retry, response/facet state and cursor accumulation.
- JobsBoard.tsx owns desktop sidebar, <=900px modal filters, result introduction, featured companies, sort, state rendering and Show more.
- BoardJobCard in JobsBoard.tsx renders company logo, title/company, up to five fact tags, primary location, last-checked date and internal detail links.
- SearchAutocomplete.tsx supplies combobox/searchbox semantics, arrow/Enter/Escape controls, grouped options and recent searches.
- SearchFeedback.tsx supplies a live result summary and literal query highlighting.
- publicCatalogueClient.ts routes anonymous public reads through /api/catalogue in production, maintains bounded response caching and a deduplicated facet request.
- careerCatalog.ts, directoryPolicy.ts, discovery.ts, jobCardTags.ts, jobUrls.ts and recentSearches.ts supply matching, normalization, local fallback filtering, tags, canonical routes and local history.
- searchCatalog.ts lazily fetches the static /data/company-search-options.json, with a shared in-flight promise and 120-second memory cache.
- CompanyLogo.tsx uses approved local mappings and a letter fallback after a missing/failed logo.
- JobDetails.tsx, JobApplyAccess and linkAccess.ts separate public description reading from authenticated link access.
- Existing jobsBoard.css, discovery.css, productTypography.css, siteHeader.css and shared styles overlap through multiple breakpoint overrides.

## Feature status

Status meanings are cumulative. IMPLEMENTED means the code exists. LOCALLY TESTED means an offline automated check ran in this audit. PRODUCTION VERIFIED below always means the hosted frontend with intercepted catalogue traffic, not a live successful catalogue result.

| Feature | Status and evidence |
| --- | --- |
| Desktop layout and shared header/footer | IMPLEMENTED; PRODUCTION VERIFIED shell at three desktop sizes |
| Mobile layout and filter dialog | IMPLEMENTED; PRODUCTION VERIFIED shell at four phone sizes |
| Search text and URL updates | IMPLEMENTED; LOCALLY TESTED matching/client helpers; PRODUCTION VERIFIED with controlled responses |
| Main autocomplete | IMPLEMENTED; PRODUCTION VERIFIED at <=1024px; intentionally absent above 1024px in current code |
| Company autocomplete | IMPLEMENTED from facet names; wide-screen options require real facet data and were not verified |
| Job cards | IMPLEMENTED; LOCALLY TESTED tags and routes; populated browser appearance unavailable |
| Job/company names and logos | IMPLEMENTED; LOCALLY TESTED logo identity and route helpers; live records/logos not verified |
| Location | IMPLEMENTED; LOCALLY TESTED normalization; primary card location can suppress other countries in a multi-location posting |
| Remote/Hybrid/Onsite | IMPLEMENTED as metadata and a filter; matching tests cover helper behavior, actual data coverage not verified |
| Employment type | IMPLEMENTED as an optional fact tag; dedicated filter NOT IMPLEMENTED |
| Experience | IMPLEMENTED for explicit freshers and internship only; years/ranges NOT IMPLEMENTED as filter choices |
| Salary | PARTIALLY IMPLEMENTED; card/detail consumers support it, but the current public hot-model browse builder omits salary from its DTO |
| Posted date | PARTIALLY PRESENTED; filter/sort/detail support employer date, cards show Checked date instead |
| Filters and sorting | IMPLEMENTED; PRODUCTION VERIFIED controls and URL changes, result accuracy unverified |
| Pagination | IMPLEMENTED cursor Show more, 24 rows; successful page accumulation not production verified |
| Loading, error and empty states | IMPLEMENTED; PRODUCTION VERIFIED rendering under labelled intercepted scenarios |
| Saved jobs/tracker | NOT IMPLEMENTED in current Jobs UI; explicitly retired in existing engineering evidence |
| Job details navigation | IMPLEMENTED; LOCALLY TESTED route helpers; populated detail view unavailable |
| Protected application links | IMPLEMENTED source boundary; LOCALLY TESTED public sanitization; actual authenticated access not exercised |
| Three free unlocks / active paid access | IMPLEMENTED in entitlement source; not live verified in this audit |
| Purchases | Disabled; no change |
| Email job alerts | NOT IMPLEMENTED; existing button only reveals a coming-soon message |

## Current design

Desktop has a 268px filter sidebar at 1440px with the search inside it. Separate rounded off-white panels contain the introduction and results. Results use a single vertical card list. The header is the existing compact product navigation, with Jobs, Companies, Refer, Pricing and account controls.

At <=900px the sidebar becomes a modal bottom sheet, opened by a floating Filters button. The main search is inside this sheet, not directly visible in the initial mobile list. Sort and Job alerts stay above results. The shared global footer is the approved new footer.

Computed style evidence at 390px shows a 30px Instrument Serif main heading, 20px serif result heading, 10px sorting text and a 100×36px select. At 320px the select is 88×36px and Job alerts is an icon-only 32×36px button. The floating Filters control is 48px tall. The actual Search jobs input measured 14px on desktop and mobile. These small sort/alert targets need improvement in an approved next implementation. Small text in native controls also warrants physical Safari zoom/readability verification.

The cream body and forest-green colour are consistent with the landing identity. Existing white/off-white panel surfaces, nested containers and many borders create a more boxed appearance. Instrument Serif is used for both main and result headings, rather than the landing page's deliberate DM Sans/italic-serif hierarchy. The page's small controls and competing source-check versus posted-date hierarchy need review. The original logo and shared navigation/footer should be preserved.

## Search and filter behavior

Jobs URL keys are query, company, companyId, location, workMode, experience, posted and sort. A q parameter is not the Jobs query key. Unknown keys are discarded on initialization. Edits use history.replaceState, so typing does not create a history entry per edit. Popstate restores the current URL filters and resets the cursor. Cursor and loaded-page depth are not serialized.

The current public hot model indexes title, company, location and skills. It intersects prefix term sets, normalizes Bangalore/Bengaluru and Gurgaon/Gurugram, and supports C++/C#/.NET search aliases. Terms are bounded, and the frontend guards a single-character/symbol-only query without a jobs fetch. It is not fuzzy or semantic matching. Local fallback filtering uses substring matching and differs from the public model.

Autocomplete combines static role names, locations, current result titles, facet companies and the static company-name catalogue. Main and location suggestions are restricted to <=1024px. It shows up to eight suggestions with company/role/location labels and up to five stored recent searches. Static company suggestions do not imply currently available jobs. The first Software suggestion observed on phones was a company name, ahead of Software Engineer. Helper-specific ROLE_TITLES synonym behavior does not automatically apply when a derived choices array is passed.

Filters combine with AND:
- Employer posted date, Any time / 24h / 7d / 30d.
- Company text and supported companyId URL.
- Workplace, Remote / Hybrid / Onsite.
- Location text.
- Explicit freshers / internships.

No dedicated salary, seniority-range, employment-type, skill or category filter is present. Do not add them without a verified data contract. Salary presentation also follows tag truncation: it is appended after skills and can be dropped by the five-tag cap even if supplied.

Sorting is Recently checked, Newest posted or Company name. On phones labels become Last checked, Newest and Company. There is no relevance, salary or distance sort.

## Request efficiency and observed checks

Initial catalogue-enabled listing has one facets request and one debounced Jobs request. Facets cache for 60 seconds and share an in-flight promise. Public response cache is bounded to 4MB/48 entries and generally capped at 30 seconds in the client. Static company suggestions cache for 120 seconds. Public proxy/source layers have CDN caching and in-flight coalescing; these were not measured against live services. An important documentation discrepancy exists: server/catalogueProxy.ts only reads its local response cache when options.localCache or test mode enables it, while the production export calls createCatalogueProxy() without that option. The compiled API agrees. Older warm-process cache claims in catalogue-read-efficiency.md therefore need reconciliation with the backend owner. Do not assume every repeated production request is a local-cache hit.

The Jobs effect uses 400ms debounce, cancels its timer and aborts the previous listing request, and has a 20-second request deadline. Sorting, filter edits and pagination also pass through this timer. No listing polling or automatic infinite scroll was found. Retry is explicit.

Controlled hosted checks passed:
- Six fast keystrokes generated one Jobs request.
- Replacing a pending python request cancelled it with net::ERR_ABORTED.
- A one-character query showed the client guard without another Jobs request.
- Revisiting java within the cache window reused its response.
- Sort serialized to the URL.
- Browser Back after visiting another route restored the last query.

Request count is not a database-read count. Slow typing with >400ms gaps and each separate filter/sort change can still issue requests. The mobile Show results button closes the sheet; it does not batch changes, so requests can start while editing. Failed responses are not cached as successes, and retry can repeat listing/facet work. Public listing requests lack frontend in-flight coalescing beyond facets; proxy coalescing helps but is per warm process.

The legacy Supabase fallback can load 1000-row batches up to 10000 rows with four-way concurrency. It is not a safe substitute for the current public API: the protected-access migration revokes browser SELECT on the raw opportunities table. Do not enable it as a recovery workaround.

Details load the selected public job plus up to six related company jobs. Signed-in detail access also checks protected links. Do not add protected-link prefetching to every card.

## Pagination

The public route requests 24 records and uses nextCursor for Show more. It appends unique IDs and disables the button while loading. Filter edits reset the cursor; cursor expiry clears the list and restarts the first page. Local fallback uses a display limit increasing by 24.

There are no numbered pages, URL page/cursor state or persistence of the loaded list depth. The reader advertises a 20-page cap, which the UI does not explain. Successful cursor behavior and recovery remain unverified in the hosted browser because no real job rows were accessed.

## Access boundaries

Card titles and Apply links both navigate to internal job details, not directly to an employer URL. Public catalogue sanitization removes direct and nested application/career/contact URLs and strips embedded URLs from public text. A focused offline sanitization test passed.

JobApplyAccess retrieves private links only for an authenticated user and only displays a safe URL after the server returns access.unlocked. The server checks identity, source freshness and entitlement, then returns private non-cacheable data. The stored three-job allowance is total, and the same user/job pair is not charged twice. Company career access requires paid access. Purchasing remains false.

The existing static public company-index and discovery-company assets were also checked locally: careerUrls were empty and no nonempty URL/contact fields or career-like website paths were found in the reviewed index. This is local asset evidence, not a live private-data test. No signed-in account, live unlock or real private URL was requested during this audit. Deployed server behavior and migrations were not reverified live. The raw fallback still requests URL columns in source, so its migration revoke is important and must not be weakened.

## Known issues and missing functionality

- Successful data, cards, counts, cursor pagination and signed-in unlock behavior remain unverified under the recovery-budget restriction.
- Mobile search is hidden inside Filters.
- Desktop main autocomplete disappears above 1024px.
- Sort/alert controls fall below 44px touch sizing; sorting text reaches 10px.
- Job alerts points to View planned alerts on /pricing, but alerts are not an approved Pro benefit.
- Salary does not propagate through the current public browse builder.
- Five-tag truncation can hide salary or other useful facts.
- Cards emphasize Checked date without a separate Posted date.
- Multiple locations collapse to one preferred location.
- Empty-state copy can imply a catalogue-building state when zero rows have a different cause; blocked/error must remain distinct.
- Filter changes replace the current history entry rather than creating a reversible filter history.
- Recognized URL values are forwarded without enum validation in the frontend initializer; invalid values can reach server validation.
- Source edge case, not exercised against live data: swallowed facet failure plus a zero filtered total can select global-empty copy instead of no-match copy.
- Loaded pagination depth is not restored by URL/Back.
- Saved jobs and email delivery are retired/not implemented.
- The existing Refer navigation is explicitly a coming-soon route; it is not a completed referral feature.

## Recommended F5B scope, subject to owner references and approval

Desktop: retain shared navigation/footer. Put a visible labelled search above the result list, with a compact result summary and supported sort. Keep a restrained filter sidebar beside a readable one-column card list. Avoid introducing an extra detail pane until the owner selects that direction.

Tablet: let the list remain wide enough to read. At the existing narrow breakpoint, use an accessible filter dialog while keeping primary search visible.

Mobile: put search in the page flow, followed by a 44px-or-larger Filters/Sort row, removable active-filter chips and a single-column list. Preserve natural vertical scrolling, keyboard focus, native dialog behavior and input text of at least 16px where feasible for Safari.

Cards: make title and employer the primary hierarchy. Use authentic logo/fallback, honest location/workplace and only supplied metadata. Clearly distinguish Posted from Checked. Display salary only if the contract supplies it. Keep one clear internal View role action and the existing protected access boundary.

Keep cursor-based Show more with explicit loading/retry/end states and optional loaded count. Avoid automatic infinite requests or numbered-page promises unsupported by the API. Define browser-back and scroll restoration behavior before implementation.

Data efficiency: retain debounce, cancellation, short-query guard, static autocomplete, cache boundaries and private-link separation. Consider staged mobile filter changes with one Apply action, subject to owner approval. Do not add an API call per autocomplete keystroke or a private access check per card.

Frontend-only work can improve hierarchy, search placement, sizing, accessibility, feedback, labels and URL/scroll behavior. Salary propagation, new filter/sort categories, data availability, successful cursors and live entitlement validation depend on backend contracts or controlled authorized integration evidence. Keep those outside an unapproved frontend redesign.

No F5B implementation has started. Await owner references and layout approval.

## Verification and retained limitations

34 tests passed across eight existing focused test files: careerCatalog, publicCatalogueClient, jobAuditFixes, jobCardTags, jobUrls, recentSearches, catalogueVisibility and companyLogoIdentity. Tests use static data and mocked client requests. No live database or migration was used.

No application code, dependencies, authentication, entitlements, payment settings or production configuration changed. This audit creates no runtime database/API reads. Browser interception prevented the attempted catalogue requests from reaching upstream. Physical iPhone/Safari verification is pending. Cost is Rs.0 / $0.
