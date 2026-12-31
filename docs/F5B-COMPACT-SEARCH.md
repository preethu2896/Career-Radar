# F5B · Compact Jobs search correction

Owner-authorized scope: one search pill, Remote/Last24h controls, compact toolbar and removal of Stack from Jobs introduction. Preserve the approved heading/copy, navbar, cards, known-cursor pagination, Mark/Glide states, footer and frozen landing. No new functionality beyond existing supported contracts.

## Checkpoints

Starting verified origin/main and rollback: `65680629ef22f97f3eb0471a1baf4b05bdc33cfb` / successful Vercel `FK7FXJJetghCCUnpfhgjj7ABQqxr`. Feature: `frontend/f5b-compact-search`. Previous hosted documentation checkpoint `docs/f5b-hosted-verification` / `d9e7b47d8abf5ea404f48b2a4c23921000b135e9` retained without importing unrelated code. No recovery branches merged or rewritten.

## Implementation and engineering learning

Keep the whole typed query in the existing API’s query field; do not split city words into invented backend combinations. Existing reader supports indexed title/company/location/skill tokens and Bangalore/Bengaluru normalization. Verified with the existing in-memory SQLite fixture, not a live database. City autocomplete uses existing canonical location suggestions. Precise Location remains a staged filter. Shared autocomplete gains an opt-out for its internal submit presentation; all other consumers retain the existing default. Enter and the outer arrow use the same pending 400ms search rather than starting duplicate requests. Existing cancellation, deadlines, bounded caches, recent searches and browser history remain.

Quick toggles use existing workMode=Remote and posted=1. They commit atomically, reset page one and synchronize draft/panel/chips/history. Draft changes make no request until Apply; cancellation discards them. Desktop Filters focuses the always-visible sidebar, mobile opens the native modal. The results toolbar stays in one row at 390px, wrapping sorting at 320px for readability.

HTTP status is not enough to establish success: the previous code accepted HTTP-200 blocked objects with rows=[]/total=0 and showed Mark/zero. A contradictory rows-present/total=0 response also showed numeric zero. Both paths were reproduced under interception. The correction rejects blocked/malformed responses before the page cache, refreshes on explicit retry, and displays only positive consistent counts associated with the current query/page. Confirmed successful empty still shows Mark with reset guidance, without a misleading numeric-zero toolbar. Actual owner screenshot response is unavailable; its originating cause is not confirmed. Backend recovery and availability are not altered.

## Comparable layout measurements

Chromium, same controlled 24-row response, fonts settled, top scroll, DPR1 desktop/DPR2 or3 mobile. Search area means the search-form top to results-toolbar top, including quick controls/spacing. These document coordinates are CSS pixels, not physical-device Safari measurements.

| Viewport | Search area before/after | Toolbar Y before/after | First card Y before/after | Saved |
|---|---:|---:|---:|---:|
| 1920×1080 | 112.89 / 116.00 | 320.89 / 318.33 | 386.47 / 374.33 | 12.14px |
| 1440×900 | 112.89 / 116.00 | 320.89 / 318.33 | 386.47 / 374.33 | 12.14px |
| 1280×800 | 112.89 / 116.00 | 320.89 / 318.33 | 386.47 / 374.33 | 12.14px |
| 430×932 | 253.78 / 124.00 | 488.53 / 358.75 | 607.72 / 417.94 | 189.78px |
| 390×844 | 253.78 / 124.00 | 509.53 / 358.75 | 628.72 / 417.94 | 210.78px |
| 390×664 | 253.78 / 124.00 | 509.53 / 358.75 | 628.72 / 417.94 | 210.78px |
| 375×812 | 253.78 / 124.00 | 509.53 / 358.75 | 628.72 / 417.94 | 210.78px |
| 320×568 | 253.78 / 124.00 | 509.53 / 379.75 | 628.72 / 490.94 | 137.78px |

The raw form shrinks 80.89→56px on desktop and 229.78→56px on mobile. Full-width introduction after removal of Stack further reduces mobile wrapping. Existing first-card widths are identical before/after. No horizontal overflow at any measured size. Input remains 16px and controls at least 44px. Screenshots label fixture records explicitly and never ship as catalogue content.

## Verification and limitations

151 existing controlled browser assertions passed, with 39 intercepted Jobs requests across scenarios. Eight frozen-landing geometry comparisons were identical; six mascot canvases retained. Three normal animation/navigation cycles passed reduced-motion, offscreen, simulated hidden-document suspension and cleanup. Owner-accepted manual-pause WCAG 2.2.2 limitation remains; no full-compliance claim. Focused existing API reader test passed for title/company/city/skills and Remote/24h contracts. 94 additional compact-specific assertions passed with 27 intercepted Jobs requests: role/company/city/skill query forwarding, Enter+arrow deduplication, canonical city autocomplete, quick-filter contracts, panel/chip/URL/Back synchronization, draft/cancel/apply and blocked-response retry. Total browser assertions: 245. Final tests: 75 across 16 focused files plus one existing-reader contract test (8 unrelated tests not selected). TypeScript, production frontend build, API bundle safety and diff checks passed on Node 24.22.3. Remote retention, merge and hosted verification remain pending.

No production fixtures, new assets/fonts/dependencies, backend changes or live database/API consumption. Existing static footer Stack may still load; only its unnecessary introduction instance is removed. Browser interception counts are frontend requests, not billed database reads or proof of backend cache hits. Arbitrary unvisited pagination remains F5E; physical Safari and real-catalogue availability are not verified. No F6 work. Additional cost Rs.0 / $0.

Evidence gallery (before/local/hosted labels): https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/jobs-compact/

Implementation/local tests, GitHub retention, merge, production deployment and hosted verification must be distinguished. Final release evidence will be retained on a non-production documentation checkpoint after the hosted pass, avoiding a duplicate production deployment for documentation alone.

## Asset and bundle impact

No asset addition or new animation loop. Discovery route JS grows 97,486→99,063 bytes (+1,577); Python gzip comparison 28,988→29,501 bytes (+513). Entry stays 257,478 bytes; gzip changes 81,337→81,343 bytes (+6, changed chunk references). These are local generated-bundle sizes, not measured network transfer. Landing geometry/nav comparisons are identical. No F4C re-optimization or new performance claim. Browser checks recorded no JavaScript exceptions. Controlled catalogue requests never reached a live backend; this does not assert real database-read counts.

## Final release — hosted verification

- IMPLEMENTED / LOCALLY TESTED: `7d0fe0d0972f37c5a8d874e5bf701f82c53c624b` on `frontend/f5b-compact-search`. Remote SHA verified before merge.
- MERGED / MAIN REMOTELY VERIFIED: `34e036e07920e670269c2c7a789a0f4c216b33fd`.
- PRODUCTION DEPLOYED: automatic successful Vercel `G9eWJjHieuYM5CyrQTfqbRe45UeW`; actual https://career-radar-eta.vercel.app/jobs checked. No duplicate manual production deployment.
- HOSTED VERIFIED: 151 existing regression + 94 compact assertions, 39 + 27 intercepted Jobs requests. All eight hosted Jobs geometry records match local after records exactly. All eight hosted landing geometries match. Desktop/mobile Jobs and Home asset HTTP and JavaScript checks passed (intentional intercepted API failures excluded). Three normal hosted animation/route cycles passed active/offscreen groups, simulated hidden-tab suspension, automatic reduced motion and cleanup.
- Counts/requests: typing+Enter+arrow coalesce to one request; settled resubmit zero; combined quick toggles within the debounce one; draft/cancel/open-panel zero; Apply one; cached Back zero; explicit blocked-response retry one fresh request. This is controlled frontend evidence, not live database-read accounting.
- Evidence uses the deployed JavaScript and intercepted labelled fixture records. No fixture appears in production source. Before screenshots are the unchanged starting-main build, after screenshots the actual production website with the same viewport/response. Review media stays outside application assets/loading paths.
- PHYSICALLY VERIFIED: not performed; Chromium emulation only, no WebKit installed for this task. Owner acceptance pending. Actual originating response behind the owner’s zero label remains unknown. No live catalogue or recovery budget consumed.
- Rollback retained: `65680629ef22f97f3eb0471a1baf4b05bdc33cfb` / Vercel `FK7FXJJetghCCUnpfhgjj7ABQqxr`. No claim of authenticated one-click rollback access.
- Final release docs retained on `docs/f5b-compact-hosted-verification`, not merged to main solely for documentation. No backend/auth/payment/entitlement implementation touched; purchasing remains disabled. Cost Rs.0 / $0. Stop pending owner acceptance; no F6.

Gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/jobs-compact/

Desktop before/after: before-viewport-1440x900.png / hosted-viewport-1440x900.png. Mobile: before-viewport-390x844.png / hosted-viewport-390x844.png. All eight complete pages and initial viewport captures retained. Hosted quick filters, city/role autocomplete, filter sheet, card, pagination, Mark, Glide, loading/error/retry evidence and actual browser interaction recordings are listed in the gallery. Layout, request and bundle JSON plus test/build logs are available there. Existing accepted manual-motion WCAG 2.2.2 limitation is unchanged; no full WCAG-compliance claim. Arbitrary unvisited pages, backend cache discrepancy and real-data verification remain separate coordination items.

Hosted landing functional follow-up: fixed-clock decorative-idle isolation after hero entrance measured 0px stopped, reverse and return differences for all three travelling canvases at desktop/mobile. Normal clocks were separately exercised in the three animation cycles. Landing menu, FAQ and all three pricing durations passed; purchasing stayed disabled. Original six canvases were retained. See hosted-journey.json and compact-hosted-visibility.log in the gallery.
