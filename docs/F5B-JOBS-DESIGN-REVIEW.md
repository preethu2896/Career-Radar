# F5B · Jobs design review — awaiting owner visual approval

## Delivery boundary

F5A audit accepted. F4C and the complete landing page are owner visually accepted and frozen. This milestone creates an isolated review application in `/workspace/f5b-review`, not application route changes. No main merge, deployment, live catalogue call, database query, authentication/entitlement change or dependency installation is authorized or performed. Physical Safari testing and real-user performance remain separate. The documented owner-accepted WCAG 2.2.2 manual-motion-control limitation is unchanged.

F5A audit checkpoint: `docs/f5a-jobs-audit` at `3a35b42fa3fcca865938bd9dac93a6cd735eaebf`, remotely retained. Production main was `24c78ae33ceeb4c6c9783395bfec7a97a6c17147`. No recovery branch was checked out, edited or merged.

Review gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/jobs-preview/

## Content evidence

No verified job records are available within the no-live-access boundary. Cards are explicitly labelled structural placeholders: Job title, Company name, Location from employer, optional-field labels, and unfilled posted/checked dates. No listings, salary amounts, totals, company vacancies or page counts are invented. Three card scaffolds communicate the design; the eventual page size is 24 jobs. View role is unavailable in the wireframe; implementation must navigate to internal job details and never expose application URLs.

Autocomplete uses the existing local `ROLE_TITLES` vocabulary and `searchSuggestions` helper. Suggested role terms are not listings. The Companies category accurately reports that verified catalogue suggestions are unavailable. Recent searches arise from actual review input and stay in local state; no fabricated history is displayed. Separate no-match, unavailable-catalogue, loading and end-of-results illustrations avoid treating unavailable access as an empty catalogue.

## Approved design direction, pending final layout review

Use existing #F4F1E8 paper, #15372F forest, #50682C olive, #FAF9F4 card, #CD5634 coral and #C8F269 lime identity. Reuse existing fonts and original artwork; no new fonts, icons, artwork or dependencies. The actual shared SiteHeader, PublicFooter and CompanyLogo fallback components are imported into the isolated review. Product navigation is intercepted there to avoid entering live routes.

- Desktop: 1120px maximum content width; compact introduction and static Stack; visible title/company/keyword search and separate location field; 228px filter sidebar; 28px sidebar/list gap; result heading and honest summary; active chips; supported sort; single-column cards; numbered pagination; original footer. At <=900px use the narrow layout and filter sheet.
- Mobile: 92% content width; compact introduction and smaller Stack; visible stacked 16px search/location inputs; Search button; Filters and Sort row; chips; summary; single-column cards; compact pagination; original footer. At 320px labels and optional metadata wrap naturally. No horizontal scroll.
- Typography: Instrument Serif heading 48px desktop/36px mobile; DM Sans section headings 22/20, job titles 18/17, company names 14, search inputs 16, filter labels 14, metadata 13 and buttons 14. Inputs/selects remain 16px on phones to avoid focus zoom. Existing navigation/footer typography is preserved.
- Spacing: introduction bottom 12px; search-to-results 32px desktop/24px mobile; card gap 12px; card padding 22px 24px desktop/18px 16px mobile; result tools bottom 16px. Thin restrained borders, no nested heavy panels, no card shadows.
- Job cards: original CompanyLogo or fallback; title/company hierarchy; supplied location, optional workplace/employment/salary; separately labelled Posted and Checked; one internal View role action. Omit unavailable metadata in implementation. No protected URL or duplicate action.
- Static mascots: Stack 88px desktop, 56×62px mobile contain box; Mark 90×100px contain box in no-match state; Glide 66×60px contain box at the end. Original asset proportions preserved with object-fit:contain. Original footer unchanged. No canvas or continuous animation loop.

## Controls and states

Only supported categories: Date posted (any/24 hours/7 days/30 days), Company, Workplace, Location, Freshers or internships. Sort: Recently checked, Newest posted, Company name. No job-alert control, skills, salary or experience-range filters.

Desktop filters are staged with an Apply action. Mobile uses a native modal bottom sheet with focus containment, named Close button, Escape dismissal, scrollable content, Clear and Apply controls, safe-area padding and maximum 86svh height. Changes stay in a draft; closing discards them. Reopening resets to applied values. Apply commits all selections together. No request per individual selection. Chips permit individual removal and Clear all. All new buttons and selects are at least 44px high. Keyboard focus uses the existing coral accent.

Autocomplete overlays content rather than moving the location field or cards. It has a labelled combobox, option states, ArrowUp/ArrowDown selection, Enter acceptance and Escape dismissal. Recent searches are separate from role/company categories. Empty suggestions permit a normal free-text search. Proposed production recent history should remain bounded and local, using the existing helper.

Gallery states: default, autocomplete, active filters, bottom sheet, loading, no match with Mark, request failure/retry, numbered pagination and end with Glide. Loading skeletons are static. Retry is a local state demonstration, not a request. Existing reduced-motion CSS remains active; the preview introduces no entrance or looping animations.

## Numbered pagination feasibility and backend coordination

Source evidence: `supabase/functions/_shared/hotCursor.ts:28` defaults to 24 and rejects limits above 24 and nonzero offsets. Its response returns nextCursor, page and maxPages:20. maxPages is a traversal cap, not a known result-page count. Do not show it as a total.

Frontend-only numbered controls can use a bounded map of already obtained cursors and cached page responses, keyed by normalized search/filter/sort/generation. Next uses only the returned nextCursor. Previous/visited numbers reuse cached results or their known cursor. No intermediate-page fetch is needed to revisit a known page. Do not render unknown page numbers as available. The review's explicit visited-page illustration is not catalogue evidence; its selected page and ellipsis are layout specimens.

Put normalized search, filters, sort and page in the URL; keep the associated cursor map/page cache in bounded session/history state. Push committed searches/filter changes and page changes so Back/Forward can restore them. Reset the cursor chain when the query changes. Abort superseded searches, deduplicate identical in-flight keys, retain the existing debounce/short-query guards and avoid refetch-on-focus. Restore scroll after the page layout is available. If a cache/cursor expires, report that state and offer page 1 rather than walking intermediate pages.

A fresh direct link to an unvisited distant page cannot currently be guaranteed. Arbitrary jumps require a separately approved backend contract, for example generation-bound precomputed cursor waypoints or a bounded materialized result snapshot lookup. Backend owners must assess validity, expiry, cacheability and free-tier read costs. Do not implement OFFSET, expensive total counts, cursor fabrication or repeated requests to reach a page. If actual totals become available, use only verified server evidence. No backend change is made in F5B.

## Verification and limitations

All requested complete-page sizes and desktop/mobile state captures are linked in the private gallery, with original-resolution screenshots and focused card/search/autocomplete/filter/sheet/pagination/mascot/state captures. Machine-readable results are `verification.json` in the gallery. Chromium browser emulation only; no physical Safari claim. Preview interaction tests do not prove live search, metadata availability, backend pagination, authentication or unlock behavior. No production build was needed because production source is untouched; the isolated review was bundled with existing Vite tooling.

Final layout approval is pending. Recommended implementation scope after approval: shared Jobs view, visible search, staged supported filters, restrained cards, bounded known-cursor numbered navigation, URL/Back restoration and distinct loading/empty/error/end states. Keep arbitrary unvisited jumps and salary contract propagation under backend coordination. Preserve frozen landing, authentication, purchasing-disabled gate and protected-link handling.

Final isolated verification: 96 primary checks and 29 supplementary checks passed (125 total). Eight requested viewport sizes, 24 desktop/mobile/narrow state sweeps, native modal keyboard behavior, recent/empty suggestions, local draft/apply semantics, 44px new control heights and reduced motion checked. Zero observed JS errors, failed HTTP responses, fetch/XHR or external requests in the guarded primary sweep. 64 screenshots retained, including full pages and focused views. Isolated Vite build passed; inherited unused background CSS URLs emit build warnings but produced no failed requests in the tested review. Production TypeScript/build were not rerun because no production source changed. Review source and verification tooling have local Git checkpoints in `/workspace/f5b-review`; no source from that review was merged into the application.
