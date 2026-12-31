# F5B · Jobs implementation and release verification

## Owner decisions and retained checkpoints

F5A accepted. F4C and the complete landing are visually accepted and frozen. F5B design previews accepted subject to the new heading, Jobs-specific navbar and removal of every review-only explanation. Revised navigation remains subject to final owner visual acceptance after deployment.

- Starting main and rollback commit: `24c78ae33ceeb4c6c9783395bfec7a97a6c17147`.
- Vercel rollback: `9sxVUdCd6tJRELiHzuioCZcwKpCi`; GitHub Vercel status verified successful. No new authenticated dashboard/rollback-access claim.
- F5A remote: `docs/f5a-jobs-audit` / `3a35b42fa3fcca865938bd9dac93a6cd735eaebf`.
- Approved F5B documentation remote: `docs/f5b-design-preview` / `51277446bfabcc765745f5725dfe4554f743fef9`.
- Approved isolated source remote: `checkpoint/f5b-approved-review` / `3280e47395a3225a52dbf98e9955e3eef9a1984e`.
- Implementation branch: `frontend/f5b-jobs`, created directly from verified origin/main. No recovery branch, old redesign branch or preview source was merged.

## Implementation

`JobsPage.tsx` is used for the Jobs listing only. Dashboard and job-detail implementations remain on their previous path. The existing SiteHeader account/session/sign-out logic is reused; only the `/jobs` presentation has scoped product navigation styles. The approved landing navbar source is untouched. The shared global footer is unchanged.

Heading: “Your next move is on the radar.” Supporting description: “Discover open roles, explore new companies and find opportunities directly from the source.” Instrument Serif 48/36, regular forest first phrase and olive italic second phrase. Static original Stack retains the review's 88px desktop / 56×62px mobile contain box. Mark 90×100 only after a successful empty result; Glide 66×60 only at an API-confirmed end, lazy loaded. No additional canvases, loops, fonts, artwork or runtime dependencies.

Visible search and location inputs use 16px text and 44px input targets. Autocomplete reuses existing normalization, role vocabulary, static company suggestions and local recent searches, without the prior desktop-width restriction. Company suggestion labels do not claim live vacancies. Existing request deadlines, cancellation, short-query guard and response caching remain. Search/filter changes debounce 400ms. Desktop sidebar and native mobile sheet stage drafts; Apply changes all filters together. Close/Escape discard drafts and restore focus. Only date/company/workplace/location/freshers-or-internships and the three supported sorts are offered. No Job alerts control.

Cards use actual response fields and existing CompanyLogo fallback. Missing metadata is omitted. Posted and Checked remain separate. One View role link uses jobPath; application/career/contact destinations never appear in card markup. No production fixtures or review explanations ship. Loading, request failure, short-search guidance, confirmed zero matches, expired/missing page history and confirmed end are separate states. Result counts display only when actually supplied and not part of short-query guidance.

## Pagination and efficiency

24 jobs per page. JobsPageCache holds at most four query chains with up to twenty cursor/page entries per chain, 30-second page-response freshness and five-minute cursor-chain expiry. Query identity includes normalized supported filters and sort. It stores public responses in memory only. Next uses only the server-provided cursor; known previous/page controls reuse cached responses. Ellipsis represents hidden known positions, not fabricated totals. Page changes replace rows rather than accumulating them.

Committed query state and page are reflected in the URL/history. Back/Forward restores query/page and stored scroll position; explicit page selection starts at the results. Missing cursor history, including a direct distant-page URL, sends no intervening reads and offers explicit first-page recovery. Cursor expiry clears the local chain and offers the same recovery. That user action bypasses the old first-page browser response and asks for revalidation, rather than reusing an expired cursor from memory. No new API parameters, endpoint, OFFSET or count query was added.

Arbitrary unvisited jumps, durable shared deep-link checkpoints and generation/expiry coordination remain pending F5E. Do not claim unrestricted numbered pagination. A local cache hit is not proof of a production proxy/CDN hit or a billed-read saving. The F5A discrepancy remains: production createCatalogueProxy() does not enable options.localCache while older documentation claims warm-process local responses. Backend owners must reconcile that separately; this task changes no backend code.

## Controlled verification and performance

Controlled browser fixtures and interception are outside the production loading path. They are deliberately labelled in evidence and never shipped as catalogue content. No live catalogue/database read was performed. Frontend request counts are not database-read counts.

Representative observed behavior: rapid typing one request; autocomplete no per-key catalogue request beyond the debounced search; draft filter edits zero; batched Apply one; sort one; next known page one; cached Back/Forward zero; unavailable distant page zero; failure retry one; superseded request aborted with one replacement. Expired-page recovery explicitly refreshes the first page. Initial new Jobs listing requires no facets request.

Local frozen-landing comparison matched geometry exactly at eight sizes. Existing six mascot canvases (plus the separate pre-existing background canvas) remain; three normal animation/navigation cycles verified offscreen and hidden-tab suspension, reduced motion and cleanup. Automatic motion remains, with the owner-accepted potential WCAG 2.2.2 limitation. No full WCAG-compliance claim.

One paired cold-cache local lab run per viewport/build, 10 Mbps download, 2 Mbps upload, 80ms latency, eight-second observation, no CPU throttling:

| Config | Before transfer | After transfer | Requests before/after | LCP before/after | CLS before/after |
|---|---:|---:|---:|---:|---:|
| 1440×900 DPR1 | 1,153,920 B | 1,154,517 B | 28 / 28 | 716 / 556 ms | 0.000664 / 0.011195 |
| 390×844 DPR3 | 786,762 B | 787,359 B | 24 / 24 | 488 / 500 ms | 0 / 0 |

Actual transfer was recorded through browser network events, not inferred from disk. Desktop LCP was H1; mobile LCP was the hero SECTION. Desktop CLS increased by 0.010532 in the corrected build’s individual pair despite identical settled geometry, remains below 0.1, and is reported without attributing a proven cause. An earlier pair recorded desktop CLS 0.000664→0.011195, LCP 624→516ms, and mobile LCP 460→460ms; its transfer delta was +593B. The first final-build pair also recorded desktop LCP 660→524ms, CLS 0.010901→0.011195 and mobile LCP 488→460ms with +589B transfer. These samples are retained as evidence of lab variability, not a proven improvement. The corrected-build mobile LCP increased by 12ms; request counts remained unchanged. These are local samples, not real-user p75 or production guarantees. Deferred-video variability and physical Safari testing remain documented separately. Entry JS gzip grew 81,206→81,337 B in these builds; Jobs-specific code is in the discovery route. No material landing transfer/request regression was observed in the sample. No meadow optimization was attempted.

Final local gate: 71 tests passed across 17 focused files; TypeScript, production frontend build and existing API bundle safety checks passed. The final controlled Jobs browser sweep passed 151 assertions at eight requested sizes and recorded 39 intercepted Jobs requests across its scenarios. All live catalogue traffic was intercepted. Fixed-clock travel comparisons after full hero entrance measured 0px stopped/reverse/return differences for all three original canvases at desktop and mobile; normal idle motion was separately verified without clock control.

## Release record

IMPLEMENTED / LOCALLY TESTED / GITHUB RETAINED / MERGED / PRODUCTION DEPLOYED / PRODUCTION VERIFIED. PHYSICALLY VERIFIED: no. Final owner visual acceptance: pending.

- Final feature checkpoint: `frontend/f5b-jobs` / `312a331e5f333292b5bc537c2cc5ad7344843fae`, pushed and remote hash verified. Initial implementation `06562c43aec5a3c26bed83a8122462f168fabdae` remains retained in its history.
- Final main merge: `65680629ef22f97f3eb0471a1baf4b05bdc33cfb`, pushed and remote hash verified. It preserves the intermediate release `0fa89a3` and original rollback main `24c78ae` in its ancestry; no recovery commits were included.
- Final automatic Vercel production deployment: `FK7FXJJetghCCUnpfhgjj7ABQqxr`; GitHub Vercel status reports success / Deployment has completed.
- Active production: https://career-radar-eta.vercel.app/jobs . Actual hosted browser rendering shows the new heading and Jobs product navbar, including settled guest account access.
- Final hosted Jobs sweep: 151 assertions passed at all eight sizes, including DPR2/DPR3 mobile. There were 40 intercepted Jobs requests across those scenarios (39 in the local sweep); all specific per-action request limits passed; no live catalogue reads were permitted and no JavaScript errors were observed. Intentional test 400/503 responses exercised failure/recovery.
- Fourteen hosted route-shell assertions passed: internal View role navigation, unchanged details/Companies/Pricing navigation, shared footer, standard default pricing and disabled purchasing. Signed-in authentication/unlock transactions were not exercised.
- Eighteen additional hosted deep-pagination assertions passed at 1440, 390 and 320px. Explicit Next actions obtained pages 1–6, then a returned cursor enabled page 7. Ellipsis rendered without overflow; known-page jumps and Back used zero additional requests. All responses were intercepted, not live listings.
- Hosted landing geometry matched the unchanged-main baseline at all eight sizes with maximum difference 0px. Floating-navbar dimensions and styling matched before/after locally; actual production navbar captures are retained separately.
- Hosted desktop/mobile travel checks: after the complete original entrance, the test held decorative time fixed to isolate travel geometry. Each original canvas stopped/reversed/returned at the same coordinates (0px differences) and retained identity. Separate normal-clock checks passed three route cycles for idle rendering, video, simulated document-hidden events and offscreen suspension, reduced motion and cleanup. Landing menu, FAQ and all three USD pricing selections worked; purchasing remained disabled.
- The evidence gallery includes complete hosted desktop/mobile/320px pages, successful active-Jobs/footer-Jobs URL-and-control reset checks with Back restoration, revised navbars, heading/Stack, search/autocomplete, sidebar/sheet, cards, deep pagination, Mark/Glide states, failures, landing before/after and actual browser interaction recordings. Controlled records are explicitly identified as test fixtures. Review media is outside the production application loading path.

This hosted record is retained on the non-production `docs/f5b-hosted-verification` checkpoint. It is deliberately not merged into main solely to generate another production deployment. The approved implementation remains the deployed main commit above. Original rollback remains `24c78ae33ceeb4c6c9783395bfec7a97a6c17147` / `9sxVUdCd6tJRELiHzuioCZcwKpCi`; authenticated dashboard rollback access was not retested.

Evidence gallery (controlled local and hosted captures labelled separately):
https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/jobs-implementation/

Backend recovery, authentication, entitlements, private-link sanitization, pricing and purchasing-disabled gate are unchanged. No dependencies installed, migrations run, live collection started or paid services used. Cost Rs.0 / $0. Final owner acceptance remains pending; do not start F6 or unrelated work.

### Final same-route navigation correction

An additional hosted check after the first release found that the shared router's same-path navigation updates history without remounting the Jobs view. Selecting the active Jobs link could therefore clear the URL query but retain old search controls. A Jobs-scoped completed-link listener now synchronizes its state to that actual destination; normal modifier keys, external links, downloads and hash navigation are excluded, queued work is guarded on unmount, and current mobile Jobs selection closes its menu. The shared landing router is untouched. This correction required a second automatic production release. Final main `6568062` / Vercel `FK7FXJJetghCCUnpfhgjj7ABQqxr` passed the expanded 151-check hosted suite. `0fa89a3` / `7c67yFQm82G53Lkt2NHDKGDyS4NL` remains an intermediate checkpoint, not the final review target. Final owner visual acceptance is still pending.
