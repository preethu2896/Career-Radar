# F7 Companies audit / isolated design review

Non-production work only. `src/`, router, backend, auth and entitlements are unchanged.

## Preview

Use existing dependencies; do not install another package or add this entry to the production build.
From repository root:

```
npm exec vite build -- --config review/f7/vite.config.ts
python review/f7/verify.py
```

The configured output is `/workspace/shared/F0/f7-companies/interactive/`, served by the existing private Cloud review service on port 3000. Existing `/hero/` fonts/logo/static footer artwork and `/company-logos/` assets must be available from that review server's root. No new artwork, fonts, icons or runtime dependencies are introduced. Output/media are not committed.

The entry imports the exact accepted ProductNavigation, PublicFooter, CompanyLogo and SearchAutocomplete components. It passes controlled account presentation to ProductNavigation; no real session/auth hook is called. Account sign-out switches preview presentation only. Links are contained in the review and name their existing production destination. Individual Company Profile previews belong to F8 and are not implemented here.

The review toolbar and controlled-data notices are outside the proposed production page. They are intentionally visible so no example is mistaken for actual catalogue evidence. All company rows are structural examples except the existing Atlan name/logo identity, which has no fabricated metadata or vacancy claims. No protected career/application URL exists in the fixtures. Open-role numbers are controlled examples of an optional API field, not live vacancies. Missing values are omitted.

Filters and search operate on isolated fixtures. Draft, Cancel, Apply and removable chips demonstrate proposed interaction. Preview debounce is 400ms with timer cleanup. The existing SearchAutocomplete supplies keyboard selection, normalized matching and five recent queries under a preview-only storage key. This entry does not call an API, implement production cache/cancellation or claim final history restoration. Reachable page 2 is revealed by Next only; arbitrary page jumps and full cursor/history logic remain implementation/backend coordination.

## States and evidence

`?state=loading|empty|error|missing|long`, `?account=signed-in`, `?view=headings`.
Three heading alternatives preserve the accepted words; they are mobile-only proposals, not a change to desktop/production Jobs.

`verify.py` captures all eight requested sizes, edge states, filters, autocomplete, pagination, account presentation and heading options. It blocks catalogue/auth routes and asserts zero such requests. Browser emulation is not physical Safari verification.

Audit: `docs/F7-COMPANIES-AUDIT.md`. Current-production audit browser harness and audit-requests.py use intercepted responses only; it does not establish live catalogue availability.
