# CareerRadar frontend status

F3D FAQ visually accepted by the owner. Comprehensive physical Safari verification remains pending.

F4 shares a static pricing configuration and two cards between the homepage and /pricing. The dedicated route adds five pricing questions. Account settings keep purchasingEnabled false. No payment processing or entitlement changes. See PROJECT-REQUIREMENTS.md for pricing and future payment gates and DEVELOPMENT-CHECKLIST.md for release evidence.

Pending owner review, footer work, final landing acceptance, deferred meadow video LCP investigation and payment implementation.

F4C performance work preserves the owner-frozen landing design. The current investigation and measurement method are recorded in DEVELOPMENT-CHECKLIST.md. Trace evidence identifies delayed video discovery and redundant Google font loading. No authentication, API, entitlement or payment changes. The owner-accepted WCAG 2.2.2 manual-pause limitation remains. Physical Safari acceptance and real-user performance assessment are pending.

F5B approved Jobs implementation is on frontend/f5b-jobs. Owner accepted F4C/landing and F5B preview; landing is frozen. Final corrections use “Your next move is on the radar.”, a `/jobs`-only product navbar and no review-only text. Supported search/filters and bounded reachable-cursor numbered pagination are implemented; arbitrary unvisited jumps remain F5E. Verification uses intercepted browser fixtures, not live catalogue reads. See F5B-JOBS-IMPLEMENTATION.md for checkpoints, measured lab comparison, limitations and release gates. Final owner acceptance, physical Safari, backend cache discrepancy and real-data verification remain separate. No payment/auth/entitlement/backend changes; cost zero.

F5B compact-search correction: frontend/f5b-compact-search removes Jobs-introduction Stack, replaces the split search with one pill, adds supported Remote/24h quick filters and compacts the results toolbar. Landing, product navbar, job cards, pagination and global footer are frozen. Controlled eight-size measurements and request/error checks are recorded in F5B-COMPACT-SEARCH.md. Production merge/hosted verification are not yet claimed. No live catalogue/database access, backend changes, payments, dependencies or additional cost.

Final F5B correction in progress on frontend/f5b-heading-posted-date: exact two-line mobile heading, unchanged desktop layout, posted-only relative card dates and no checked labels. Existing checked timestamps and sorting remain internal and unchanged. No landing/navbar/search/filter/pagination/footer/backend changes. Controlled verification only; release evidence to follow after merge and hosted checks.

F6 preview 3f3cf8456112fe46156f603c3f5bf3f82fde4144 is owner accepted and implementation is on frontend/f6-job-details, from production 00abb2396f17b19d3b13bf81070bdef40752b840. Editorial details, right-aligned posted metadata, restored source company prose, one-controller mobile application CTA and shared direct product navigation are implemented and locally tested. Profile/Settings/Subscription/Pricing routes and real frontend auth handlers verified with controlled transport; no page-body redesign. F5B Jobs body/heading and landing geometry are unchanged. Setup gate remains backend coordination, purchases disabled. Remote release/hosted verification pending; see F6-JOB-DETAILS-AUDIT.md for the historical audit and current release record. Do not start F7.

F7 owner accepts the Companies review and mobile Jobs Option B at preview checkpoint 4be0ef46941dcfc79889802646e94d9871d8d12e. Implementation on frontend/f7-companies starts from verified production ea6d6578ecdeb8b7a36a6519d06b4376c469d0fd. Approved directory, validated source metadata, staged filters and bounded reachable cursor/history navigation are implemented; mobile Jobs uses 34px / 1.16 with unchanged desktop/body. Local suites: 107 focused tests, 272 Companies + 151 Jobs + 283 details + 50 targeted heading/navigation checks. Landing geometry/animation lifecycle preserved. Merge, hosted verification and final release measurements pending; this status does not claim live records or physical Safari. Existing navbar/footer, Company Profiles, backend/auth/entitlements/payments unchanged. Do not start F8.

F8 owner selects original preview 209c7a1 and declines competitor refinement. Implementation on frontend/f8-company-profile starts directly from verified main a0f7088; original identity/overview/career-card-before-roles mobile order and 312px desktop aside implemented. Public request validation/cancellation and reachable history added, unused related request removed and outdated abortSignal mocks corrected. Historical previews retained; SEO findings deferred. Final local/hosted release gates pending; no live catalogue/database testing, backend/auth/entitlement/payment changes. No F9.

F8 local verification complete: 118 tests in 19 files, 253 profile and 14 cancellation browser checks; Companies/Jobs/details and landing/animation regressions pass. No live catalogue data or physical Safari claims. Production release/hosted evidence follows the implementation checkpoint.

## F9 approved authentication integration

The owner approved F9C. Branch frontend/f9-clerk-auth starts at 9c7e9ff, rollback deployment 8Jfcjd8qPPD39rqqnTtBXafWAYqW. Local Chromium loaded the connected development SDK without submitting credentials. Release evidence is tracked separately. No change to account services, backend onboarding enforcement or purchase configuration.

## F9D
Owner accepted deployed F9 and requested removal of all authentication meadow controls. Keep the F9 evidence branch ceef961 separate. Rollback is 986206f, deployment CCv7GLE7VrQ2QSLgKGYfG8ZpmPrq.

## Combined milestone
F9D main 1e98e16baffd599b1ec03697946c8d89cfe1cb90, feature 1f2c693369269a7d3d67b307978c4766bc7b2f2d. GitHub confirmed Vercel AZHyv2cbShFpoWUCZHwdM4HCXapY. Rollback 986206f133fa671d45fe0bd8aaa00db2bb4d80f3 and CCv7GLE7VrQ2QSLgKGYfG8ZpmPrq. F10/F11 source audit and simulation only on docs/f10-f11-account-review. No merge. Review service /account/ and /f9d/production.json on Cloud port 3000.

## F10A / F11A
Review only on frontend/f10-f11-resume-meadow-review from 8fff40e. Production baseline 1e98e16 unchanged. See review/meadow/README.md and evidence/gallery.html. Actual local PDF reading, controlled session-only data, no connected account operations. F12 has not started.

## Two-step account review
Review branch only, based on 7497108. /story2/gallery.html contains both recordings and synthetic extraction evidence. Live storage, Jobs catalogue and authenticated writes remain disconnected. Await visual acceptance. No F12.
