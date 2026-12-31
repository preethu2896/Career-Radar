# F6 controlled browser verification

No fixture data is imported by the production application. Existing dependencies only. Public catalogue traffic is intercepted; the auth suite requires a separate localhost test build and refuses a hosted/live origin. Never use real credentials or live catalogue records.

- `python tests/browser/f6_details.py http://localhost:5270 local`: actual frontend details, responsive/state/navigation/cancellation/cache checks.
- Build the isolated authentication variant with `VITE_AUTH_PROVIDER=supabase`, `VITE_SUPABASE_URL=https://controlled-auth.supabase.co`, `VITE_SUPABASE_ANON_KEY=controlled-public-key`, the controlled catalogue URL, and a separate output directory. Serve that directory on localhost:5272, then `python tests/browser/f6_controlled_auth.py http://localhost:5272`.
- Test sessions are opaque non-live placeholders; every authentication/profile/access transport is intercepted. The existing real frontend form, auth SDK function, account routes and application controller execute against these responses. No real provider or database is used. The current Clerk sign-out path also has a focused mocked-runtime unit test; no live Clerk login is claimed.
- Python Playwright and Chromium are already available in the task environment. Evidence is written outside the production loading path to /workspace/shared/F0/f6-implementation. Do not commit media, build output or environment files.

Hosted `f6_details.py` uses the actual deployed public UI with catalogue responses intercepted. Signed-in scenarios remain explicitly labelled isolated controlled-auth evidence, not real-user production sessions.
