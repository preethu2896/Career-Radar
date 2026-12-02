# Saving and tracking retired — 2 December 2026

The launch workflow is browse jobs/companies, review a role, sign in and finish
resume onboarding, unlock an eligible application link, then apply on the employer site.
No save, follow-company, watchlist, application-stage or notes feature is offered.

Job/company pages no longer query candidate_applications or candidate_saved_companies.
The former dashboard and tracker routes redirect to Jobs. Old saved-only company
parameters are ignored/removed by the directory. Account menus retain Profile,
Settings and Subscription. Public/private apply-link entitlement checks are unchanged.

Migration 202612020001_retire_saved_tracker.sql revokes browser table privileges
and adds restrictive deny policies. It does not delete rows or drop tables. Retained
records remain private; the service-role account-deletion backend can still remove
them when a user deletes their account. Historical migrations remain for provenance.

Existing tracker/service tests are retired with their implementation. Name/date
formatting coverage is retained. Retirement permission tests verify all browser
operations fail while stored rows and administrative account cleanup remain intact.

Responsive fixture verification: `node scripts/qa-no-saving.mjs` (Chrome installed).
It tests the actual app with isolated service fixtures at 1440, 768 and 390 pixels;
no real accounts, applications, private data or Turso reads are involved.
