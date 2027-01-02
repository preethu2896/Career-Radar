# Frontend integration checklist

- [x] Create frontend/production-landing directly from main 688a58b.
- [x] Select approved F1B foundations and F2 navigation UI changes only.
- [x] Integrate final approved C5 quick Glide source through React effect lifecycle.
- [x] Retain optimized artwork, posters, videos and font licences.
- [x] TypeScript, API build and Vite production build pass using Node 24.22.3.
- [x] All 649 isolated tests pass with loopback socket permissions.
- [x] Six Chromium viewport renders, zero horizontal overflow and runtime errors.
- [x] Motion pause and single-instance route remount checks.
- [x] Six direct-flight, foreground layer, constant-width checks and six video, motion pause, reduced-motion and mobile menu checks.
- [x] Cold/warm CDP transfer comparison, 10 Mbps down / 2 Mbps up, requested 80ms latency, Chromium, 10.5 second observation, no CPU throttling or simultaneous recording. Cold critical/total mobile 0.526/0.693 MB, desktop 0.830/1.180 MB. Warm totals 0.330/0.503 MB. LCP cold 2604/2508ms, CLS 0.0064/0.00014. Local loopback TTFB does not model hosted network latency fully.
- [x] Failed-video static poster fallback and primary CTA to /jobs.
- [x] Affected frontend tests 7/7 pass after transfer optimizations. Prior full suite 649/649 remains applicable.
- [x] Owner verified active Production Ready/Current deployment HZEreE2hnWUT1QxPbV8ZMyXu27Vv at 688a58b and retained rollback options. Owner can restore that specific deployment manually.
- [ ] Merge and production verification.
- [ ] Physical iPhone acceptance.
- [ ] F3A company marquee design approval.

Direct frontend/redesign merge would import backend recovery history. This isolated branch transfers reviewed frontend files and starts at production main. No backend, API client, package manifest, lockfile, configuration or security files are changed.

GitHub reports a successful Vercel status for main pointing to deployment HZEreE2hnWUT1QxPbV8ZMyXu27Vv. This is historical status evidence, not confirmation of the currently active deployment. The unauthenticated deployment page offers login and does not establish rollback access. The owner subsequently provided authenticated dashboard evidence and authorized proceeding without repeated dashboard checks. No rollback was executed.

The layered canvas rig retains the approved artwork and choreography. React mounts it once and cleans up frame scheduling, intervals, timers, observers, video, generated controls and event listeners on unmount. Below-fold hand artwork is deferred with IntersectionObserver. No new dependencies or paid services.

Known limitation: the inherited numeric canvas rig currently retains dynamic JavaScript types under a TypeScript nocheck directive. The surrounding application typecheck and browser lifecycle checks pass. Further type annotation can be undertaken without visual changes.

Final transfer investigation removed the obsolete hero landscape request and replaced repeated 604 KB logo downloads with a 192px, approximately 15 KB display derivative. Original logo master remains retained. No character artwork or layout change.

## F3A company marquee

- [x] Replaced the unsupported company count with a single mixed row and /companies link.
- [x] Static manifest, locally hosted SVG marks, no catalogue calls. Only the first list is announced. CSS moves exactly one list width, including its trailing gap. Hover, focus, pause control, visibility and intersection suspend movement. Reduced motion exposes a manually scrollable list.
- [x] Catalogue evidence in display order from employer_direct_FINAL_companies.csv (E- identifiers unless noted). Google 0180, Flipkart 0049, Microsoft 0179, Infosys 0039, Amazon 0181, Razorpay 0059, Apple 0183, PhonePe 0050, Meta 0182, TCS 0041, Netflix India (Mumbai audited CSV), Swiggy 0051, NVIDIA 0169, Zomato 0521, Adobe 0184, Meesho 0052, Samsung R&D India 0173, Zoho 0218, Uber 0248, Wipro 0040, Salesforce 0185, Paytm (One97 Communications in Visakhapatnam audited CSV), Atlassian 0250, Freshworks 0219. No substitutions. These snapshots do not certify current public profile paths or vacancies. No guessed profile links.
- [x] Sources below identify trademark owners' marks for editorial identification. Trademarks remain with owners. Follow individual brand guidelines and applicable file terms. No endorsement, new licence or partnership is asserted.
  - Google, Microsoft, Apple, Meta, Netflix, NVIDIA, Adobe, Samsung, Zoho, Salesforce and Atlassian via https://github.com/gilbarbara/logos/tree/main/logos using lowercase brand filenames.
  - Flipkart and Razorpay via Simple Icons 14.15.0 (CC0 paths with brand tint). Meesho and Freshworks from public/brand-logos/SOURCES.md. Zomato from logos/E-0521.svg. Uber via https://svgl.app/library/uber_light.svg.
  - Wikimedia originals under https://upload.wikimedia.org/wikipedia/ including commons/9/95/Infosys_logo.svg, commons/0/06/Amazon_2024.svg, commons/7/71/PhonePe_Logo.svg, en/b/b1/Tata_Consultancy_Services.svg, en/d/d4/Swiggy_Logo.svg, commons/8/89/Wipro_new_logo.svg and commons/2/24/Paytm_Logo_%28standalone%29.svg.
- [x] Local Chromium 320, 390, 430, 1280, 1440 and 1920 widths. Single row at 126/166px height, no overflow. Keyboard, pause, resume, hover, reduced motion, directory navigation and logo decoding checked. Four tests, type check and production build pass.
- [x] Local cold transfers 0.672 MB mobile and 1.291 MB desktop (10 Mbps, requested 80 ms, 10.5 s). All 24 marks transferred 63.7 KB in a separate full decode check. Desktop also fetched a 139.7 KB existing image1 below the fold. No hero changes.

## F3B How It Works

- [x] Replace the scripted walkthrough at the existing anchor. Discover, Review and Apply reuse the hero card layers, bookmark, tassel and plane. Explore jobs leads to /jobs. No API calls, libraries or new assets.
- [x] Alternate desktop rows and stack below 721px. Section top padding 72px desktop and 44px mobile (20px less on phones). No hero or logo strip edits.
- [x] One-shot IntersectionObserver triggers with 980ms transform entrances. Decorative layers sit above copy and ignore pointers. Shared pause, hidden document and reduced motion settle the illustrations immediately.
- [x] TypeScript, production builds and five targeted tests passed. Verify physical devices separately.
- [x] Local Chromium 320/390/430/1280/1440/1920 showed ordered entry, one anchor, correct asset sizes, no overflow, exceptions or HTTP errors. Returning did not replay. Shared pause, simulated hidden document and reduced motion settled all three. Anchor navigation and /jobs verified.
- [x] Single cold runs on local Vite preview, requested 80ms latency, 10/2 Mbps, 10.5s, no recording. Mobile before/after bytes 671241/634891, requests 29/25, LCP 2792/1488ms, CLS 0/0. Desktop bytes 1290486/1114404, requests 34/29, LCP 2440/1044ms, CLS 0.00014/0.00769. JS transfer 107647/81088 bytes, total initial script time mobile 650/527ms and desktop 573/379ms. These observations do not isolate CSS compositor time.

### F3B continuity correction
- [x] Replace separate entrances with the three existing hero canvases. Keep copy stationary and measure reserved responsive slots on resize, font readiness and page restoration.
- [x] Begin Stack at 9% of scene height. End each smoothstep at its slot center minus 59% of scene height. Each next interval begins at the previous endpoint. Reverse on the same curve with scroll-linked card motion, tassel swing and banking. Use one frame scheduler.
- [x] Keep foreground artwork clear of controls. Paused/reduced travel resolves to hero or walkthrough slots at 66% of scene height. No new assets, libraries or catalogue calls.
- [x] Six focused tests, TypeScript and production builds. Physical Safari and owner review remain open.
- [x] Local cold Chromium 390px, 10/2 Mbps, 80ms: 634600 B, 25 requests, JS 81151 B, LCP 1124 ms, CLS 0.00000.
- [x] Local cold Chromium 1440px, 10/2 Mbps, 80ms: 1114113 B, 29 requests, JS 81151 B, LCP 1976 ms, CLS 0.00769.
- [x] All six Chromium sizes retained three canvases. All 18 stop/reversal checks matched. Direct hash navigation and same-page history reached the guide. Browser Back from jobs returned to the hero in the local run.

### F3B mobile meadow height
- [x] Replace full-height portrait scene with normal-flow copy plus max(62vw, 26svh) below the CTA. Keep original small-viewport copy offsets and 565px floor. Align poster and video with cover at 50% 80%. Reuse the existing scene ResizeObserver and three canvas anchors.
- [x] Chromium 390×844 scene 844 → 718.70px, CTA bottom 476.91px unchanged. At 390×664 scene 664 → 624.17px, CTA bottom 382.38px unchanged. Checked 620 and 700px heights too. Upper rectangles and canvas dimensions unchanged at all ten test sizes.
- [ ] Physical iPhone 13 Safari toolbar transitions and owner review.
- [x] Six focused tests, type checking, production build, 30 stopped/reversed positions and ten resize checks. Local cold transfers +97 bytes, unchanged request counts.

### F3C Company Signals
- [x] Replace the illustrative notification panel directly after How It Works. Retain the adjacent CTA. Use CompanyProfile and CareersAccess categories, a restricted-access notice and one directory link. No new data request.
- [x] Alternate copy and profile across two columns above 800px. On smaller screens place the CTA after the preview. Measure the three reserved seats on resize and align the textile edges to the border.
- [x] Extend the original reversible paths after Apply settles. Use staggered smoothstep interpolation and short gaze, card, tassel and banking reactions in the existing visible-frame scheduler. Shared pause and reduced motion resolve to static positions.
- [x] Eight Chromium sizes from 320×568 to 1920×1080 including 390×664. Three persistent canvases, rounded contact gaps and reversal drift zero, 24 logos, no overflow. Eight focused tests, TypeScript and production builds passed.
- [ ] Owner visual acceptance and physical Safari check. F3D remains separate.
- [x] Cold Chromium, 10/2 Mbps and 80ms. Mobile transfer 634697 → 635636 B (25 requests), three-run median LCP 2440 → 2352ms, including one 6288ms video LCP. Desktop 1114210 → 1115149 B (29 requests), LCP 2588 → 1324ms in one pair.

### F3C final mascot correction (supersedes the reunion requirement)
- [x] End the reversible shared journey at Discover, Review and Apply. Keep a separate three-canvas group in the existing profile seats. Reuse decoded layers and a single frame scheduler. Suppress drawing offscreen and in hidden tabs, skip quiet seat frames and clean up on unmount.
- [x] Correct mobile washout reproduced in Chromium. The copy's blurred cream pseudo-element at stacking level 3 covered level 2 artwork despite opacity 1. Use level 4 at rest and 5 during entry. Keep original CSS dimensions. Select existing dense main textures where necessary, retaining compact secondary layers. Allocate at measured maximum travel size × DPR, capped at source height.
- [x] Remove the Glide gaze exclusion. Retain fine-pointer gating, banking and cooldown, add a short blink. No touch hover.
- [x] Eleven tests, local browser regression script, TypeScript, build safety and frontend build. Eight viewport sizes plus 1×, 2× and 3× at 390×844. No measured changes to hero or canvas rectangles. Profile contact within one CSS pixel.
- [ ] Physical Safari verification and owner review. F3D remains paused.
- [x] Local Chromium cold transfer at 10/2 Mbps, 80ms: 390×844 1× 635636 → 636303 B, 3× 635636 → 752109 B, desktop 1115149 → 1115816 B. At 3× the six RGBA surfaces total about 4.41 MB versus 1.22 MB for three. No new requests. Mobile three-run median LCP 1× 1.652 → 5.772s, 3× 5.084 → 5.104s. The late meadow video was the final candidate in two new 1× runs versus one before. Video timing and source are unchanged. Mobile median CLS zero. No physical Safari, battery or GPU claims.

### F3D · Landing FAQ

- [x] Owner visually accepted the F3C mascot refinement. Preserve both groups.
- [x] Replace the previous FAQ and retain #signals after Company Signals. CareerFaqSection holds the approved answers on discovery, free browsing and unlocks, employer sources, external applications, differentiation and availability. Answer four includes the employer's recruitment portal in line with InformationPages.
- [x] Verify single-open and all-closed states, keyboard focus, accessible panel relationships, touch, shared pause and reduced motion. Run scripts/qa-landing-faq.mjs against the production preview on port 5240. Chromium passed at 1920×1080, 1440×900, 1280×800, 430×932, 390×844, 390×664, 375×812 and 320×568. Twelve focused tests passed across FAQ, How It Works, header and marquee. TypeScript, build safety checks and frontend production build passed.
- [ ] Owner F3D visual review and comprehensive physical Safari regression testing.
- [ ] Keep deferred meadow video LCP variability for final optimization.
- [x] Direct /#signals load clears the floating header by reserving an 84px scroll margin. Existing section heights matched at 390 and 1440px.
- [x] Local cold Chromium at 10/2 Mbps and 80ms latency, 10.5s observation. Mobile 390×844 transfer 636303 → 635710 bytes, 25 requests, LCP 2308 → 2260ms, CLS 0 → 0. Desktop 1440×900 transfer 1115816 → 1115223 bytes, 29 requests, LCP 2432 → 2404ms, CLS 0.015 → 0 rounded. Single samples with browser QA running during final sampling, no speed claim. An intermediate mobile sample selected video at 7100ms.
- [x] GitHub retained frontend/f3d-faq implementation 8fcfaa802fba7c7cbd205a58f55a9208f7069bd0. Main merge 0d4699772e74bb5aca2d17e0951c1e08f33cb36a received Vercel success GFDW2K7sNaKAA3pdRkRHwQPQaSZ9. Prior rollback checkpoint AHA943S8QVxfM8AX47yj2B5wbWFT at aefef30b5ff97fb65b000a15cffe721fc312e5ea.
- [x] Hosted https://career-radar-eta.vercel.app/#signals checked in Chromium at 1440×900, 390×844 and 320×568. One FAQ, six working buttons, all-closed state, Space/Enter, no horizontal overflow or observed page/HTTP errors. Both mascot groups and 24 logos present. Production screenshots and desktop/mobile interaction recordings in private Cloud gallery /faq/ outside Git.

### F4 · Pricing presentation

- [x] Owner accepted F3D visually. Comprehensive physical Safari checks remain open.
- [x] Share Free and planned Pro pricing across landing and /pricing with fixed USD/INR amounts and 7/30/90-day options. Add the five pricing questions only on /pricing.
- [x] Test both views in Chromium at 1920×1080, 1440×900, 1280×800, 430×932, 390×844, 390×664, 375×812 and 320×568. Run scripts/qa-pricing.mjs against port 5240. All 16 passed including keyboard, reduced motion, disabled purchase and no selector fetches. Seven focused tests, TypeScript, frontend build and build safety checks passed.
- [ ] Owner F4 acceptance, comprehensive physical Safari testing, footer, final optimization and landing acceptance. All payment work remains pending.
- [x] Mobile menu and desktop Pricing links opened /pricing. Start exploring opened /jobs with API traffic blocked. Local Chromium cold runs at 10/2 Mbps and 80ms over 10.5s. At 390×844 transfer 635710 → 636492 bytes, 25 requests, LCP 1.120 → 5.904s (video), CLS 0 → 0. At 1440×900 transfer 1115223 → 1116005 bytes, 29 requests, LCP 1.272 → 1.152s, CLS 0.008 → 0.012. Encoded entry JS 81452 → 82080 bytes. Second sample pair also showed mobile video LCP (2.252 → 6.004s), desktop 2.292 → 2.908s. Timing is variable. Video investigation remains deferred.

### F4B · Global footer

- [x] Share PublicFooter across the homepage and public content routes. Keep the existing account footer on private screens. Remove TrustAndAudienceSections and the final promotional CTA with its hand image loader. Retain the original logo, use three static WebP illustrations and calculate the copyright year.
- [x] Verify local public shells, policies, pricing, contact, help, guide and approach anchors. Catalogue API requests were blocked on listings and synthetic detail routes. No live record verification.
- [ ] Refer a friend remains omitted because /refer only announces future functionality.
- [x] Owner approved a collapsed Accessibility disclosure for the existing homepage motion control. Preserve the keyboard shortcut, reduced motion and offscreen suspension.
- [x] 20 focused tests passed. TypeScript, bundle safety checks and production build passed. Chromium at 1920×1080, 1440×900, 1280×800, 430×932, 390×844, 390×664, 375×812 and 320×568 checked native disclosure, keyboard or touch pause/resume, reduced motion, footer links, image decoding and overflow.
- [x] Local cold home transfer, 10/2 Mbps, 80ms latency, 10.5s capture. Mobile 636216 → 636407 bytes (25 requests), LCP 2384 → 2136ms, CLS 0 → 0. Desktop 1115729 → 1115920 bytes (29 requests), LCP 2196 → 2920ms, CLS 0.01182 → 0 rounded. Encoded JS 81875 → 81614 bytes. Single runs with concurrent browser checks, variable LCP remains for F4C.

F4B final correction is in progress on frontend/f4b-footer-polish. Manual controls removed by owner authorization. Seventeen focused tests, TypeScript and production build passed. Hosted release verification remains pending. Do not claim full WCAG 2.2.2 compliance without a manual pause mechanism.

F4B final verification
- Owner accepts removal of all manual motion controls and the potential WCAG 2.2.2 limitation. Automatic reduced motion and rendering suspension retained.
- Footer artwork is 135% of original, with Glide clearance up to 7px on narrow screens.
- Seventeen focused tests, TypeScript, production build and build safety checks passed. Browser group regression passed, including gaze, offscreen suspension, reduced motion and route cleanup.
- Original footer and wordmark dimensions verified against saved production measurements on homepage and /pricing. Production evidence pending release.

### F4C · Landing performance

- [x] Verify main 0847b10bc868174b22d14db058d03657d0a8a5fe and Vercel success 12su7UNZi2vZVZjMe4WdHhtG4kC5 before changes.
- [x] Five sequential cold production runs per primary configuration, Chromium without CPU throttling, 10 Mbps download, 2 Mbps upload, 80ms latency, 15 seconds per run. Mobile 390×844 DPR3 and desktop 1440×900 DPR1. No concurrent benchmark runs or recordings.
- [x] Trace and LCP candidates locate a font/mascot dependency followed by a 3300ms timer before video request. The mobile video sometimes replaces the poster as LCP at 5–8 seconds. Remove that delay, reuse the approved still as video poster, preload the responsive still and three local fonts, and remove the redundant Google font import. Authentication is unchanged.
- [x] 21 focused tests, TypeScript, production build and build safety checks passed. Eight old/new geometry comparisons matched within 0.1px. Both DPR2 and DPR3 mobile configurations checked. Native menu, FAQ and pricing checks passed.
- [x] Mascot group browser regression passed. Three repeated route cycles verified active/offscreen groups, simulated hidden-document suspension, reduced motion and canvas cleanup. Exactly six landing mascot canvases remain.
- [ ] Final hosted performance measurements and evidence.
- [ ] Owner acceptance and physical iPhone Safari testing. WebKit is unavailable locally.

- Intermediate production desktop LCP regressed to median 3908ms because early fonts painted within the initial ancestor route fade. Preserve that measurement in intermediate run files. Disable only the first homepage wrapper fade so initial content is immediately visible; later route changes retain their original fade. Browser navigation check and the 21 focused tests, TypeScript and build checks passed again.

### F5B · Approved Jobs implementation

- [x] F5A and F5B review accepted; documentation and isolated source checkpoints pushed and remote hashes verified before implementation.
- [x] Clean frontend/f5b-jobs branch from verified origin/main; preserve recovery branches and frozen landing.
- [x] New approved heading/description, Jobs-only product navbar, static original mascots and shared footer.
- [x] Remove all structural/review notices and placeholders; actual response cards only; separate loading, short-search, no-match, failure/retry and end states.
- [x] Visible desktop/mobile search; unrestricted-width autocomplete; staged supported filters; accessible mobile Apply/Cancel; supported sort; no Job alerts.
- [x] 24-row cursor pages, bounded known-page cache, URL/Back/Forward restoration and explicit missing/expired-page recovery. Arbitrary unvisited jumps remain pending F5E.
- [x] 71 frontend/security tests across 17 files, TypeScript, production build and existing API bundle safety checks passed. 151 controlled Jobs browser assertions passed; interception protects catalogue budgets.
- [x] All eight responsive sizes; landing geometry unchanged; existing automatic motion, reduced motion, suspension and route cleanup retained. No full WCAG compliance claim.
- [ ] Verify remote implementation checkpoint, frontend-only merge, automatic production deployment and hosted results; record final evidence in docs/f5b-hosted-verification.
- [ ] Owner final acceptance of revised Jobs navbar and production Jobs page.
- [ ] F5E arbitrary-page/backend cache-generation coordination; live-data integration only with separate authorization. Physical Safari remains pending.

- [x] Correct same-path Jobs navigation after additional hosted validation: active Jobs and footer Jobs synchronize URL/controls, Back restores prior filters/page and mobile Jobs selection closes its menu. Shared landing router untouched.

### F5B · Compact Jobs search and mobile correction

- [x] Verified origin/main 65680629ef22f97f3eb0471a1baf4b05bdc33cfb and successful rollback deployment FK7FXJJetghCCUnpfhgjj7ABQqxr; clean frontend/f5b-compact-search branch. Existing docs/f5b-hosted-verification checkpoint d9e7b47 retained.
- [x] Remove Jobs-introduction Stack, container allocation and image rules. One combined search pill on desktop/mobile, precise location retained in Filters, Remote and Last 24h quick toggles synchronized with panel/chips/URL.
- [x] All eight before/after layouts measured under identical controlled responses. 16px input and 44px controls retained; no horizontal overflow. First card moves up 210.78px at 390px and 137.78px at 320px. Card widths unchanged.
- [x] Isolated existing API contract verifies title/company/city/skills, Bangalore/Bengaluru alias and existing Remote/24h filters. No backend implementation changes or live reads.
- [x] Controlled reproduction identifies contradictory-zero and HTTP-200 blocked-payload display paths; reject blocked payloads and omit unreliable counts. Actual owner screenshot response remains unavailable, not diagnosed as an empty catalogue.
- [x] 151 controlled Jobs regression assertions; eight exact landing geometry comparisons; three normal animation cycles with reduced-motion, offscreen/hidden-document suspension and route cleanup passed.
- [x] 94 compact-specific browser assertions passed (27 intercepted Jobs requests), in addition to the 151 existing assertions. 75 focused tests across 16 files plus one isolated API-contract test passed; TypeScript, production frontend build, API build safety and Git diff checks passed on Node 24.22.3.
- [ ] Remote implementation retention, merge and hosted verification. Release evidence will be recorded at docs/f5b-compact-hosted-verification after deployment.
- [ ] Owner acceptance; physical Safari/live-data verification remain separate. Arbitrary unvisited page jumps remain F5E. Preserve owner-accepted WCAG 2.2.2 manual-control limitation; do not start F6.

### F5B · Final mobile heading / posted-only date correction

- [x] Clean frontend/f5b-heading-posted-date from verified origin/main 34e036e07920e670269c2c7a789a0f4c216b33fd. Rollback deployment G9eWJjHieuYM5CyrQTfqbRe45UeW verified successful.
- [x] Mobile heading exactly two lines, desktop inline preserved; 36px/48px typography retained. All eight controlled viewports passed heading geometry and overflow checks.
- [x] Relative published_at only; no Checked labels. Missing/invalid/future dates omitted; internal checked values unchanged. Controlled today/2-hour/3-day and missing-date records verified.
- [x] 78 focused tests across 17 files, TypeScript, production frontend build and existing API bundle safety passed. Tests updated only for the owner-revised heading markup and checked-label removal.
- [x] Complete Jobs browser regression: 151 assertions passed, 39 intercepted Jobs requests; no live catalogue access.
- [ ] Remote checkpoint, safe merge, automatic deployment and hosted verification.
- [ ] Owner visual acceptance and physical Safari verification remain pending. No live catalogue/database reads; no F6 or backend work.

### F6 · Approved production implementation and product navigation

- [x] Owner accepts F5B and F6 preview 3f3cf8456112fe46156f603c3f5bf3f82fde4144. Verify remote main 00abb2396f17b19d3b13bf81070bdef40752b840; clean frontend/f6-job-details branch. Preserve recovery/preview checkpoints.
- [x] Implement source-driven editorial details, company overview restoration, posted-only metadata/related dates, supported related roles and shared-controller mobile CTA. No production preview controls/records.
- [x] Product navbar: direct Jobs/Companies, no hamburger/main Pricing; existing Profile/Settings/Subscription/Pricing/Sign out and guest Sign in/Pricing. Controlled account routes, sign-in/out, keyboard dismissal/focus verified. Landing navbar unchanged.
- [x] Remove unused detail facets; propagate cancellation, preserve deadlines/cache and explicit retry. Two public cold detail requests instead of three; cached return zero. Sticky visibility makes no access request. No new DB query or API contract.
- [x] 128 focused tests across 27 files; TypeScript, frontend build and existing API build-safety checks passed. 283 details + 151 Jobs + 153 controlled-auth browser assertions passed. All eight responsive sizes. No live catalogue reads.
- [x] All eight landing and Jobs-body geometries match baseline. Landing navbar styles/dimensions unchanged. Three normal animation cycles passed reduced motion/offscreen/hidden-tab/route cleanup. Jobs heading untouched; correction deferred F7.
- [x] Existing server three-unlock/reopen/paid/expiry enforcement preserved. No frontend pretend onboarding gate; server setup requirement remains separately coordinated. Purchasing disabled, no payments/backend/recovery changes.
- [x] Paired local cold-cache sample recorded: transfer +880B, request counts unchanged, equal CLS at desktop/mobile; no material loading regression observed in these individual lab samples.
- [ ] Frontend-only feature checkpoint/remote retention, safe merge and automatic production deployment.
- [ ] Actual hosted regression and owner evidence. Physical Safari and real signed-in production accounts remain distinct from controlled verification; accepted manual-motion WCAG 2.2.2 limitation retained.
- [ ] Stop after F6 hosted verification; do not begin F7, account/Companies redesign or payments.

### F7 · Approved production implementation

- [x] Owner accepts Companies preview 4be0ef46941dcfc79889802646e94d9871d8d12e and Jobs Option B. Verify origin/main ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd; clean frontend/f7-companies worktree. Preserve preview/recovery checkpoints. Confirm rollback Vercel 7C2FB262NYatF2pQg17hffmjrHGM succeeds for the exact starting commit.
- [x] Implement approved Companies intro/search, 3/2/1 grid, optional source metadata/counts, local logos/fallbacks, supported filters/sorts and single internal profile action. Exact existing navbar/footer retained. No preview records/UI shipped.
- [x] Desktop/mobile suggestions and recents; 400ms debounce, idempotent Enter/arrow, typed multiword spaces/recents, cancellation/deadline and bounded cache preserved. Native filter draft/Apply/Cancel/close/focus, chips and URL state implemented; suggestion overlay prevents dialog target movement.
- [x] Query-specific reachable cursor pages: 24 rows, four chains, 20 cursors/chain, 4MB retained-text estimate and bounded freshness; URL/Back/Forward, explicit missing/expired/reset recovery. No intermediate walks, OFFSET/count queries or arbitrary page-count claims.
- [x] Reject blocked/error/malformed page envelopes before publication; confirmed empty only, optional totals/counts omitted when unreliable. Explicit retry refreshes rejected cached HTTP200 data. No N+1 count/company requests.
- [x] Mobile Jobs Option B: exact words, 34px / 1.16, regular forest and italic olive, desktop preserved. 50 targeted heading/profile/account checks passed, including 320px fit and company-profile navigation.
- [x] 107 focused tests / 18 files, final TypeScript/frontend build and existing API build safety passed. Controlled local Companies suite 272, Jobs 151 and Job Details 283 assertions passed. Eight requested sizes plus 768px tablet; no live catalogue reads.
- [x] Eight landing geometry comparisons identical; six original canvases, reduced motion and three animation lifecycle/offscreen/hidden-document/cleanup cycles passed. No frozen page/navbar/footer/auth/backend/payment implementation changes.
- [x] Paired sequential cold-cache lab measurements and actual controlled request counts recorded in F7-COMPANIES-AUDIT.md. No material loading regression observed; Companies route transfer/code grows for approved functionality, catalogue calls remain two.
- [ ] Final frontend-only implementation commit and remote retention.
- [ ] Safely merge current main, verify automatic Vercel deployment/commit association and actual hosted regressions; retain production review gallery and rollback evidence.
- [ ] Final owner implementation review, physical Safari/live-data/real-user checks remain separate. Arbitrary unvisited jumps/fallback count parity and existing backend onboarding/cache coordination remain pending; purchases disabled. No F8; cost Rs.0 / $0.

## F8 · Original company profile implementation

- [x] Owner accepts original F8 209c7a1 and declines competitor-inspired revision; both historical branches retained.
- [x] Implement original editorial identity/overview, 312px career aside and original select-based role controls/cards; preserve mobile overview → career access → roles order.
- [x] Preserve paid-only career authorization, ordinary website distinction, genuine posted dates and disabled purchasing.
- [x] Add cancellation/active guards, validated company/jobs envelopes, truthful unknown/zero/error states and bounded reachable cursor/history cache.
- [x] Remove unused related-company request; preserve one optional source-overview detail fallback with cancellation/cache.
- [x] Correct outdated companyOpenings abortSignal mocks without weakening assertions; add focused failure/cancellation coverage.
- [x] Final local verification: 118 tests/19 files; 253 profile + 14 cancellation browser checks; 272 Companies / 151 Jobs / 283 details checks; eight landing comparisons and three animation lifecycle cycles passed.
- [x] TypeScript, production frontend build and existing catalogue/assistant build-safety passed.
- [ ] Complete remote retention, merge, deployment association and hosted evidence before claiming release.
- [ ] Backend coordination remains: zero-eligible-job company retention, server onboarding gate, explicit expiry reason, arbitrary unvisited pagination.
- [ ] Physical Safari, real-user/live-catalogue assessment, SEO architecture and F9 remain pending/out of scope.

## F9 approved authentication integration

- [x] Record F9C acceptance and integrate the approved forms with existing Clerk adapters.
- [x] Check dynamic local greetings, injection fallback, password focus, suspension and narrow-screen exclusion.
- [x] Reconcile F8 test harness changes and verify local regression, type and build checks.
- [ ] Confirm hosted commit and anonymous Clerk boot after release.
- [ ] Verify consented account flows, Google return, verification, recovery, session restoration, sign-out and physical Safari.

- [x] F9D owner-approved removal of authentication scene controls. Preserve automatic suspension.
- [ ] Pre-launch Clerk production readiness, real-account regression and physical Safari review.

- [x] F9D production verification and rollback recorded. 784 automated tests and 219 browser checks each locally and hosted.
- [x] F10 active route, consent, preferences and PDF completion contract audited and simulated.
- [x] F11 identity, editing, file ownership and management audit and isolated review.
- [x] Verify nine sizes, phone viewers, recording and gallery.
- [ ] Owner approval for F10 and F11 before production implementation.
- [ ] Pre-launch live tenant, real-account, storage-policy and physical-device verification.

## F10A / F11A review
- [x] Pin external helpers, preserve MIT notice and inventory future leads.
- [x] Benchmark synthetic local PDF extraction and failure cases.
- [x] Preview full meadow, mobile review, optional preferences and finite completion.
- [x] Preview professional editing, selective replacement and independent PDF removal.
- [x] Exercise draft ownership, validation, stale revision, cascade and rollback in PGlite.
- [x] Check nine Chromium sizes, gallery links, phone viewers and browser recordings.
- [ ] Owner review, physical Safari picker, keyboard and assistive technology tests.
- [ ] Verify deployed schema, functions, grants, server onboarding check and dependencies.
- [ ] Authorize schema separately, integrate atomic reviewed writes and verify real storage and accounts.

## Two-step F10/F11 revision
- [x] Replace five onboarding stages with résumé and optional preferences.
- [x] Populate Profile automatically and protect edits on replacement.
- [x] Check direct Jobs navigation, Back, fallback and mobile scene exclusion.
- [x] Test typed supplemental records, ownership and revision guards locally.
- [x] Run nine sizes, regression, builds, bundle safety and advisory review.
- [ ] Owner acceptance and physical Safari review.
- [ ] Resolve dependencies and verify production schema, ownership and atomic writes before rollout.
