# F6 Job Details · isolated owner review

Audit and design preview only. No production route imports these files. No backend, authentication, entitlement or payment implementation is changed. Do not merge this checkpoint to main as production implementation.

Use the repository's existing Node 24.x tooling; no packages need installing for this review when the repository dependencies are available:

```sh
F6_PREVIEW_OUTPUT=/workspace/shared/F0/f6-job-details/preview \
  node_modules/.bin/vite build --config review/f6-job-details/vite.config.mjs
python review/f6-job-details/tools/verify-preview.py
```

The underlying static server serves `/workspace/shared/F0` on configured port 3000. Its managed restart policy already exists and is reused. The authenticated owner preview is `/f6-job-details/`; the interactive page is `/f6-job-details/preview/?state=free`. Set F6_PREVIEW_OUTPUT for another output directory and mount it at the same preview base. Default build output is the ignored local `dist` folder. Do not add this preview to application routes, production imports or production build configuration.

Shared SiteHeader (approved Jobs product presentation), PublicFooter and their existing styles/artwork are reused without modifying their source. Build-time asset-path mapping serves identical existing logo, four fonts and three static mobile footer images inside the isolated preview. Public footer rendering and dimensions are unchanged by source. No new artwork, fonts, icon library, runtime dependency, canvas or animation loop. The preview bundle includes existing header authentication dependencies; its size is not a proposed production bundle delta.

Every company/title/content value is a neutral structural slot. No fake employer descriptions, statistics, vacancy counts or real application destinations. Grey lines represent the original source paragraphs, not loading content in the default preview. The separate loading case reserves skeleton areas. Every access button only announces the review-only boundary; it cannot sign in, unlock, activate an entitlement or begin a payment. Header and footer product links are intercepted locally for review rather than navigating into application routes. The signed-out header frame is deliberately shared across access-card scenarios; these are not authenticated sessions.

State selector: signed-out, setup, free, exhausted, unlocked, paid, expired, access-error, checking, long, missing, related, related-error, related-empty, loading, error, unavailable. The setup state expresses the owner's required product behavior, not a verified server-enforced state: the audited access RPC has no onboarding-completion predicate. Report and coordinate this gap before production implementation. Company overview text should reuse the existing separated description content; no new company query is needed.

No real job content/URLs or credentials belong in fixtures. Production public descriptions must continue through existing sanitization and source-preserving formatting. The preview disables API provider configuration at build time and uses a connect-src 'none' policy. Browser tests assert zero API/auth/payment requests, no external application hrefs, no canvases and no asset/JS errors.

`tools/audit-existing.py` inspects the existing deployed shell with all catalogue/auth API and outside-service requests intercepted; a held browser fetch captures the genuine loading branch. It never invokes access/consume, live databases, migrations or recovery endpoints. Tests use source-labelled placeholders, not verified live catalogue records. `tools/verify-preview.py` captures the isolated page at all eight requested sizes plus state/close-up evidence. Review screenshots, generated bundles and logs remain outside Git/application loading paths.

See docs/F6-JOB-DETAILS-AUDIT.md for current support, gaps, request measurements and permanent future-page scope. Owner design approval is still required before implementation. No production deployment or main merge; no F7.
