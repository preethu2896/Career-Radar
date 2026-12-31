# CareerRadar frontend status

F3D FAQ visually accepted by the owner. Comprehensive physical Safari verification remains pending.

F4 shares a static pricing configuration and two cards between the homepage and /pricing. The dedicated route adds five pricing questions. Account settings keep purchasingEnabled false. No payment processing or entitlement changes. See PROJECT-REQUIREMENTS.md for pricing and future payment gates and DEVELOPMENT-CHECKLIST.md for release evidence.

Pending owner review, footer work, final landing acceptance, deferred meadow video LCP investigation and payment implementation.

F4C performance work preserves the owner-frozen landing design. The current investigation and measurement method are recorded in DEVELOPMENT-CHECKLIST.md. Trace evidence identifies delayed video discovery and redundant Google font loading. No authentication, API, entitlement or payment changes. The owner-accepted WCAG 2.2.2 manual-pause limitation remains. Physical Safari acceptance and real-user performance assessment are pending.

F5B approved Jobs implementation is on frontend/f5b-jobs. Owner accepted F4C/landing and F5B preview; landing is frozen. Final corrections use “Your next move is on the radar.”, a `/jobs`-only product navbar and no review-only text. Supported search/filters and bounded reachable-cursor numbered pagination are implemented; arbitrary unvisited jumps remain F5E. Verification uses intercepted browser fixtures, not live catalogue reads. See F5B-JOBS-IMPLEMENTATION.md for checkpoints, measured lab comparison, limitations and release gates. Final owner acceptance, physical Safari, backend cache discrepancy and real-data verification remain separate. No payment/auth/entitlement/backend changes; cost zero.

F5B hosted release verified: feature 06562c43aec5a3c26bed83a8122462f168fabdae; main merge 0fa89a3278920b8073d7e83974b658d4bd6d352b; successful Vercel production 7c67yFQm82G53Lkt2NHDKGDyS4NL. Actual hosted Jobs rendering passed 137 controlled assertions plus 14 route-shell and 18 deep-pagination assertions. Eight hosted landing geometries matched original main (0px maximum difference); normal animation/suspension/cleanup and fixed-clock travel comparisons passed. All catalogue requests were intercepted; live data, signed-in unlocks and physical Safari remain unverified. Final owner acceptance remains pending. Detailed release evidence is retained on docs/f5b-hosted-verification, not merged solely to trigger a second production deployment. No F6 or backend work started; cost zero.
