# F8 — Competitor review and isolated design refinement

## Scope, evidence and preservation

Owner requested live desktop/mobile competitor research and an improved isolated proposal, not production implementation. F7 acceptance and all existing frozen designs remain intact. Base: F8 checkpoint `209c7a174c840a738c04650ae351691efec1ee14`; dedicated branch `docs/f8-competitor-refinement`. Verified remote main remains `a0f7088c15d836f2a99e32cbe425225ec90fee8d`. Existing F8 preview source/build/gallery and its branch are retained unchanged. No main merge, production deployment, backend work, live CareerRadar catalogue reads or paid upgrades.

Previous F8: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f8-company-profile/interactive/
Revised F8: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f8-refined/interactive/
Gallery/comparison: same portal `/f8-refined/` and `/f8-refined/comparison.html`.

Review content is controlled structural fixtures, not actual company records. No competitor employer facts, descriptions, logos or other proprietary assets are copied into the CareerRadar design. Competitor screenshots/DOM observations are separate research evidence outside the production loading path; not a dataset import. Existing local logo sample is for placement only and remains explicitly labelled. Preview career destinations are absent and paid actions disabled. Account changes are presentation only.

## A. Actual competitor inspection

Opened the actual rendered website in Chromium at 1440×900 and touch/mobile 390×844 (DPR2):

- https://www.remjobs.works/company/nuvant-consulting-group
- https://www.remjobs.works/company/novatech-automation
- https://www.remjobs.works/company/nue-io
- https://www.remjobs.works/company/nureva

Also inspected Nuvant's `/jobs` tab at both sizes and expanded its company FAQ. No follow, sign-up, payment or private-career action was executed. On the dedicated Jobs tab, title search updated the URL to `?q=Account`, and the Remote control updated it to `?remote=1` with aria-pressed=true at both widths; screenshots/observation JSON retain this evidence. This verifies visible interaction and URL synchronization, not independent vacancy validity or backend query efficiency. Company names/counts below are claims displayed by RemJobs, not independently verified hiring facts: Nuvant 72 open / 44 remote; NovaTech 4 / 1; Nue.io 2 / 1; Nureva 4 / 1. Captures and raw browser observation JSON live in the gallery. Pages change; these are point-in-time observations, not a guarantee of their current content.

Reusable page structure: common site navigation and featured ads, breadcrumbs, logo/initial fallback, company heading and optional introductory source sentence, Follow control, About/Jobs/Salaries/Reviews navigation, compact hiring summary and facts, role list, conditional salary summary, About, company-specific FAQ, protected founder/career promotion, related-country companies, broad discovery-link collections and footer. Nuvant's profile shows 25 of the displayed 72 roles; small-company pages show all their displayed rows. Nureva adds countries/workplace mix. Salary summary appeared for Nuvant but not the other three inspected profiles. These optional sections demonstrate data-dependent rather than identical cards everywhere.

Job rows are dense linked titles with location/workplace/team and dates. Nuvant's dedicated jobs tab adds title search, team/Remote/pay controls, posted pay where supplied and page navigation. Overview team/workplace summaries are not equivalent to working search controls. No overview search box or sort selector was observed; the jobs tab says newest first. Do not attribute full functional filters/sorting to the overview. Follow/reviews/alerts controls and salary methodologies were observed, not authenticated/end-to-end verified.

Mobile: single-column content, compact top nav with menu, horizontal company tab strip and two-column ads. No page-level horizontal overflow in the eight profile captures, but horizontal tabs and advertisements consume significant space before jobs. Company logo/text wrap into a tall header for Nuvant. Numerous promotional and discovery blocks create a long page. Desktop uses a main content column and promotional/hiring sidebar. Natural hierarchy and scannable role rows are stronger than the amount of surrounding content.

## B–D. CareerRadar comparison, missing usefulness and recommendations

| Area | RemJobs advantage / observation | CareerRadar advantage / improvement | Contract boundary |
|---|---|---|---|
| Understand company | Name, context sentence, facts and website easy to identify | Keep genuine source overview, optional industry/location and direct ordinary website together; avoid duplicate metadata | Existing optional public fields; no new data calls |
| Find roles | Clear Jobs navigation and dense lists; dedicated scoped title search | Prioritize Open roles anchor and make workplace selection visible; keep accepted internal detail cards | Generic jobs action supports companyId + query/workMode/sort; profile wiring is future implementation |
| Mobile task order | Reusable tabs, but jobs are pushed below ads/summary | Move paid-access card after roles; provide direct Career access anchor for those who need it | Responsive presentation only; no entitlement change |
| Counts | Prominent total, remote/team/country breakdowns | Only trusted total in identity; summary reports loaded rows on page, never treats partial page as whole-company total | Total/liveJobCount optional; remote/team/country aggregates not established |
| Refine roles | Visible chips in dedicated jobs tab | All/Remote/Hybrid/Onsite controls, removable search/workplace chips and Clear all | Existing supported workMode/query contracts; no invented team/salary filters |
| Reach source | Ordinary website and locked career pathway distinguished | Visible ordinary company website by overview; one explicit paid-career access surface and a brief application explanation | Public safe origin only; private career URLs never enter public markup/fixtures |
| Empty/failure | Reusable sections, but live failure semantics not tested | Explicit confirmed-zero exit, no-match reset, separate blocked/error and unavailable-count states | Current profile envelope/cancellation fixes remain future implementation |
| Information density | Compact job rows show more roles | Preserve accepted CareerRadar card hierarchy/posted-only policy instead of copying dense rows | Existing job metadata only, no checked-date labels |
| Access model | Membership/alerts/founder promotion | Free full descriptions and clearer job-unlock versus paid-career distinction, no ads or countdown offers | Existing CareerRadar authorization; purchasing disabled |
| Discovery/SEO | Server-visible content, rich metadata, internal links and schema | Recommend semantic company metadata, public internal links and reliable canonical treatment | Source-supported metadata only; server rendering/indexation work needs coordination |

Useful future features not adopted: full-catalogue remote/team/location mix, normalized company salary aggregates, following/alerts, reviews, founder/contact data and arbitrary pagination. These require approved product scope and reliable backend contracts. Never compute whole-company aggregates from the first 15 roles, repurpose industry as team, or infer offices from job locations. Do not promise these features in the new design.

Avoid: featured ads, contact upsells, fake blurred contact data, duplicated facts, generic generated company summaries, countdown pricing, oversized mobile headers, salary charts without normalized source evidence, unsupported review/follow tabs, large link farms and unbounded related/count requests. Do not copy competitor fonts, logo, colours or card geometry.

## E. Revised desktop/mobile proposal and each meaningful change

1. Company section navigation puts Open roles first, followed by About and Career access. All are real in-page anchors; About is omitted when no overview exists. This makes both discovery and the original-source pathway reachable without another page or sticky obstruction.
2. About uses the company name and a visible ordinary Company website beside source prose. The previous duplicated aside metadata/website block is removed. No AI description or fabricated summary is introduced; long prose expands in full on demand.
3. Desktop preserves the editorial main column + 312px access aside. A compact Applying to a role section explains the existing internal job-details path and free/paid distinction, replacing redundant facts. No founder promotion, extra illustration or new feature promise.
4. Mobile/tablet place roles before the paid-career card. The Career access jump remains visible in the header. This prioritizes free discovery without changing access rules; no sticky CTA or duplicated access surface.
5. Workplace choices are exposed directly rather than hidden in a select. All controls stay at least 44px; input stays 16px. Search/workplace chips can be removed independently or cleared together. Changing sort/filter resets known-page presentation.
6. Loaded-row summary says “15 roles on this page” (or the actual loaded amount), not a fabricated total. Trusted whole-company count is separate and omitted for unknown/failure states. No remote/team totals are shown.
7. Confirmed no-jobs state offers Explore other companies; no-match state has an active reset. Failure remains retry, never zero vacancies. Missing optional fields/overview produce no empty panels or dangling About anchor.
8. Accepted navbar/account/footer, fonts, textile footer assets, palette and role card presentation are reused. No new mascots or animation. Previous F8 remains independently reviewable, not overwritten.

All changes are owner-review proposals. No production company-profile search/pagination/cancellation integration has been implemented. Existing company action may exclude companies with zero eligible jobs; controlled zero state does not prove a stable zero-profile contract.

## F. Supported data versus future coordination

Existing source: name/logo/fallback, optional description/industry/city/country/headquarters, sanitized ordinary website, jobs companyId/query/location/workMode/sort/published_at and other optional metadata, reliable liveJobCount/response total when supplied. Source provenance can be described only as actually supported, never “independently verified” by inference. Job cards link internally; actual posted dates only.

Future/backend coordination: validated blocked/malformed response distinctions, stable profiles without current jobs, explicit career availability/expiry reason, onboarding-completion gate, full aggregate statistics, salary normalization, arbitrary unvisited cursor-page navigation, durable cache/indexation contract. Existing paid-only career access, three distinct free job application unlocks and server authorization remain unchanged. No new entitlements or payments.

## G. SEO and discoverability evidence

All four RemJobs pages delivered meaningful company H1/H2/content with JavaScript disabled, plus title/description, canonical, Open Graph/Twitter and JSON-LD graph types WebPage, Organization, BreadcrumbList, ItemList and FAQPage. This is observed server-visible structure, not proof of ranking, traffic, correctness or rich-result eligibility. Nuvant declared `noindex, follow`; NovaTech, Nue.io and Nureva declared `index, follow`. Reasons for those policies are unknown. Do not blindly copy the noindex policy or assume all profiles are indexed. Their related country/company and job links provide crawl paths; their large keyword-heavy link collections need not be reproduced.

CareerRadar source audit: CompanyProfile sets a client-side company title. `App.tsx/usePageMetadata` default branch assigns a not-found description even to company/detail paths; this is a source-level metadata defect, not a live crawl result. No company-profile-specific rel=canonical/JSON-LD was found in the inspected source; history path normalization is not a canonical link. No sitemap/robots implementation file found in the repository audit. Infrastructure may apply other rules; search indexing and production headers were not exhaustively tested.

Recommend, for future approved implementation: source-based company title/description, stable canonical public profile URL, Companies → profile breadcrumbs, crawlable internal role links and narrowly accurate Organization/Breadcrumb/ItemList schema if server delivery supports it. Never embed protected URLs or pretend the company profile is a single JobPosting. No generated company FAQ for SEO alone, fabricated stats or schema count from partial rows. Server rendering/prerendering/status/index policy is future coordination and must not consume live read budgets. Revised fixture preview explicitly has noindex,nofollow and no factual employer schema.

## H. Performance and safety

Revised isolated build: JS 206.99kB / 64.29kB gzip, CSS 28.58kB / 5.89kB gzip. Prior isolated build: JS 205.94kB / 63.95kB gzip, CSS 25.80kB / 5.42kB gzip. Delta: +1.05kB JS (+0.34kB gzip), +2.78kB CSS (+0.47kB gzip). These are build output sizes, not measured production transfer or real-user performance. Both reuse React/shared navigation/footer and existing assets. Prototype-only duplicated base CSS can be consolidated in a future approved implementation; no production bundle changes occurred here.

No new dependencies/assets/fonts/animation loops, no competitor resources referenced by the CareerRadar preview, no catalogue/auth requests during all controlled preview checks. Existing prior profile audit measured 3 cold public requests (4 if source description fallback needed), plus one cursor-page request. Removing unnecessary related fetching and propagating cancellation are implementation recommendations, not savings claimed as delivered. Do not create N+1 metadata or vacancy-count calls. Aggregates cannot be obtained by fetching every page.

## I–J. Preview verification and measurements

356 controlled browser checks passed. The gallery contains 172 curated screenshots, including actual competitor captures and previous/revised CareerRadar comparisons. Nine requested sizes including 768×1024 tablet, DPR2/3 mobile. Captures cover both full previous/revised pages, initial viewports, cards/controls/pagination, seven career access states at three widths, account menu, long names/descriptions, missing logo/info, confirmed zero, unknown count, loading and failures. No page overflow or observed JS errors. Checks cover actual fixture filtering/chips/sort/page transitions, reset, reduced motion and career-anchor navigation. No live catalogue or private access was called. This is Chromium emulation, not physical iPhone Safari/WebKit verification.

First role top coordinate, same viewport/fixtures/font/loading conditions, including the same review-only toolbar in both versions:

| Viewport | DPR | Previous | Revised | Earlier by |
|---|---|---|---|---|
| 1920×1080 | 1 | 706.70px | 706.52px | 0.19px |
| 1440×900 | 1 | 706.70px | 706.52px | 0.19px |
| 1280×800 | 1 | 706.70px | 706.52px | 0.19px |
| 768×1024 | 2 | 965.45px | 707.88px | 257.58px |
| 430×932 | 2 | 981.77px | 711.77px | 270.00px |
| 390×844 | 3 | 1004.86px | 711.77px | 293.09px |
| 390×664 | 3 | 1004.86px | 711.77px | 293.09px |
| 375×812 | 2 | 1054.75px | 760.95px | 293.80px |
| 320×568 | 2 | 1054.75px | 788.14px | 266.61px |

The primary mobile reduction is reordering paid access after jobs; desktop remains effectively unchanged (0.19px). Real source text, signed-in presentation and state can alter these coordinates. They are not an app-wide performance metric. No screenshot cropping/sharpening or artwork editing used to improve results. Full-resolution originals are linked from the comparison page.

Isolated TypeScript and Vite build passed. Git diff checks and production-source isolation checks apply before checkpoint. Existing source-unit failures from initial F8 remain documented (four unchanged companyOpenings mocks missing abortSignal); they are not falsely marked fixed by this review. No production build/deployment required for isolated work. All previous accepted route source remains untouched.

## K–L. Limitations and approval boundary

Competitor company data, membership actions, alerts, review quality and salary accuracy were not independently verified. Research controls do not prove backend search semantics or database efficiency. No logged-in competitor private data was accessed. Cloud preview links are owner authenticated and depend on this environment, not permanent public production hosting. Physical Safari, live CareerRadar catalogue/private access and real-user performance remain unverified. The previously owner-accepted WCAG 2.2.2 manual-motion limitation is unchanged.

Owner approval is needed for the revised task order, section jumps, source website placement, visible workplace controls and access guidance before production implementation. No owner approval is assumed for future aggregates, alerts, reviews, backend authorization, arbitrary page jumps or SEO infrastructure work. No F9 work. Additional infrastructure cost Rs.0 / $0.

## Remote checkpoint and delivery verification

Audit/refinement implementation `2bb0915848f468fda6d1c1083a2084a33f62db40` was pushed to `origin/docs/f8-competitor-refinement` and verified with `git ls-remote`. Prior F8 remains remotely retained at `209c7a174c840a738c04650ae351691efec1ee14`; production main remains `a0f7088c15d836f2a99e32cbe425225ec90fee8d`. Gallery links for all 172 screenshots, interactive previews and evidence returned HTTP200. Comparison viewport/capture switching and 390px overflow check passed; the existing service responded HTTP200 on its non-loopback address with proxy bypass. Cloud status confirms the owner-authenticated port-3000 portal; owner browser-session viewing is not claimed. No production routes/packages/assets changed and no merge/deployment occurred. This delivery addendum/gallery indexing correction is a separate follow-up checkpoint.

## Owner decision — original design selected

The owner declines this competitor-inspired revision and accepts original F8 checkpoint 209c7a174c840a738c04650ae351691efec1ee14 for production implementation. The historical revised preview/branch remains retained. None of its mobile role-first order, revised section navigation, workplace chips or access guidance is approved for this implementation. Research/SEO findings remain historical evidence and future dedicated SEO coordination, not current implementation scope. See F8-COMPANY-PROFILE-AUDIT.md for original-design implementation and release verification.

Original-design implementation is production-render verified at main 9c7e9ff / deployment 8Jfcjd8qPPD39rqqnTtBXafWAYqW. This competitor-inspired revision remains declined and historical; all SEO architecture findings remain deferred. See F8-COMPANY-PROFILE-AUDIT.md for verification and limitations.
