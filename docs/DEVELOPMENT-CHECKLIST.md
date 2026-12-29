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
