# F7 controlled browser verification

Use existing Python Playwright / Chromium. No dependency installation or live data is required.

```
python tests/browser/f7_companies.py http://localhost:5273 local
python tests/browser/f7_heading_navigation.py http://localhost:5273 local
```

The same commands accept `https://career-radar-eta.vercel.app hosted` after verified deployment. Both harnesses intercept catalogue/Supabase traffic and supply explicitly controlled public records. They must never be used to claim live vacancies, billed database reads, real-user account authentication or physical iPhone Safari testing. No protected application/career URL is in the fixtures.

The Companies suite covers the eight requested viewports plus 768px tablet, supplied/missing fields and counts, logo fallback, desktop/mobile suggestions, keyboard selection, typed multiword searches, recents, Enter/arrow duplicate prevention, staged filters, Apply/Cancel/focus, sorting, URL/history, known cursor caching, expiry/reset/missing history, blocked/malformed/HTTP failure and refreshed retry. Only existing supported query parameters are sent; no intermediate cursor walk, OFFSET or per-card metadata request.

The heading/navigation suite checks Option B (34px/1.16/forest regular/olive italic) on phones, original desktop size, fitting two-line bounds, internal existing company-profile navigation and guest account disclosure. Account implementation remains unchanged; no fake sign-in/sign-out is installed.

Screenshots/JSON are written outside Git and the production loading path to `/workspace/shared/F0/f7-implementation`. The production build must not import either harness or any fixture record. Reduced-motion, landing lifecycle and existing Jobs/Job Details regression evidence are additionally retained in that review gallery.
