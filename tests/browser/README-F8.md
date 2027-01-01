# F8 original company profile controlled verification

Use existing Python Playwright/Chromium. Build with a controlled catalogue URL; to test signed-in local states use VITE_SUPABASE_URL=https://controlled-auth.supabase.co and VITE_SUPABASE_ANON_KEY=controlled-public-key (dummy values, never live credentials). Serve the production dist at a local port. No dependencies or records are installed in the application.

```
python tests/browser/f8_profile.py http://localhost:5278 local
python tests/browser/f8_cancellation.py http://localhost:5278 local
```

The same scripts accept the production origin and label `hosted` after deployment; they intercept catalogue/auth calls before navigation and do not consume live catalogue budgets. Local signed-in tests use the existing controlled Supabase fixture transport. Hosted verification does not assert real-user login or paid entitlements. Source/unit security tests and controlled local access states are separate evidence.

Nine sizes, original mobile order/312px aside, source metadata, long/missing content, genuine dates, scoped controls, 400ms debounce, duplicate prevention, reachable pages/history/cache, unknown/expired cursors, valid zero versus blocked/malformed envelopes, refreshed retries, guest/private access and request cleanup are covered. Output screenshots/JSON go to /workspace/shared/F0/f8-implementation, outside Git and production loading paths. No fixture may be imported by production.

Hosted follow-up fixes the fixture-prefix loader context (__file__) and updates the F7 directory regression replay with the original F7 assertions, explicit Apply request traces and additional debounced-render settlement. Neither changes production application behavior. Full hosted logs distinguish transient harness timing failures from final verified results.
