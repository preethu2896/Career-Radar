# CareerRadar frontend foundations

## F1B scope

F1A research accepted. MyJobb informs editorial sequencing, RemJobs informs search and employer discovery, Aarivi informs compact reading order, and StartupArena informs identity and retained browsing context. Keep CareerRadar's own artwork, logo, green palette, font families, content and behavior. References grant no permission to reuse external material.

Baseline `09e0526f87808cac4174fe5ca56343d0aadb8e54` on `frontend/redesign`. No imports in the application, route changes, backend integration, new dependencies or changes to business rules. Keep all existing routes including /refer. Never expose application or company career destinations outside the existing authorization checks. Preserve free discovery, onboarding, private résumés, three distinct free unlocks, repeat access, membership and payment availability, assistant contracts and retired features. No production or backend synchronization.

## Audit and adoption

- app.css defines the hero more than once. For example, the later 54–88px clamp supersedes the earlier 58–100px clamp. productTypography.css controls non-landing type with scoped selectors, with 639px and short-screen overrides. Global normalization risks changing the cascade.
- auditPolish.css mixes 36 and 44px controls. candidateWorkspace.css repeats button and field treatments with 36–46px heights and 5–30px corner values. discovery.css uses a 42px sort field and a 36px narrow variant. Jobs and companies boards repeat responsive filter treatments with different card radii and breakpoints. Header and workspace styles use different 639/680/760/767px boundaries. Existing focus uses a mixture of container focus-within, native outlines and explicit focus-visible. Keep those page-specific rules until reviewed.
- Use LoadingSkeleton for generic requests, CompanySkeletons for existing company layouts, SearchFeedback for actual counts, SearchAutocomplete and SuggestionPicker for existing keyboard suggestions, SingleSelect for its existing listbox behavior. Keep existing filter dialogs in place. No second search engine or data store.
- Future approved adoption requires importing src/ui/foundations/foundations.css and wrapping just the approved subtree in .cr-kit. Use kit-row for wrapping controls, kit-stack for vertical groups and kit-grid with explicit column spans. Avoid nested competing layout classes. Use Button, DialogAction and Hint from Controls.tsx only where appropriate. Recheck focus, screen sizes, computed styles and motion in each host. Removing those local imports and classes rolls back adoption. No app runtime cost for F1B.
- The review entry under review/f1b uses these controls independently. Build with `node review/f1b/build.mjs` into ignored qa-artifacts/f1b or supply a dedicated private output directory outside dist. The capture comparison, ZIP and standards links point to supplementary evidence placed beside the private build. Never publish review assets under public or app routes. No production credentials or user submissions.

## Locked declarations

Root names in app.css retain their original double hyphens.

| Name | Hex | Role |
| --- | --- | --- |
| ink | #202722 | Body text |
| muted | #69716b | Existing secondary colour |
| paper | #f4f1e8 | Canvas |
| surface | #faf9f4 | Grouped content |
| deep | #15372f | Primary action |
| deep-2 | #204c40 | Hover |
| lime | #c8f269 | Dark-surface accent |
| line | #dedfd5 | Decorative separator |
| coral | #ef715f | Existing accent |

Existing product aliases remain cr-green #15372f, cr-ink #202722, cr-paper #f4f1e8, cr-muted #58665f, cr-line #d9dfd6, sf-surface #fbfaf6, sf-muted #526359 and sf-line #d8ded4. The kit consumes the matching source variables with original fallback values. It uses existing #287e6d for light-background focus and #b42318 for errors. Only decorative separators use the low-contrast line token. Brand swatches are samples, never text contrast recommendations.

## Exact kit values

All custom property suffixes below use the --kit- prefix.

- ink, paper, surface, primary, hover and line resolve to ink, paper, surface, deep, deep-2 and line. muted resolves to cr-muted. danger and ring use the existing error and focus values above.
- Body uses 400 DM Sans, ui-sans-serif, system-ui, sans-serif. Requested weights 400/500/600/700. Editorial serif uses Instrument Serif, Georgia, serif, regular and italic. Retain existing local CareerRadar Inter 500 only for the logo marquee. No new fonts.
- display 40px (30px at ≤639), section-type 24px/1.2, title 16px/1.375, body 15px/1.625, action 14px/1.4, meta 13px. Field text 16px for readability. Existing product pricing 56/44px, tags 12px and labels 11px remain unchanged. Review headings belong to the gallery only.
- xs/sm/md/lg/xl/xxl/section = 4/8/12/16/24/32/48px. Use for label gaps, control groups, field insets, card padding, dialog padding, larger groups and section separation respectively.
- width 1200px, reading 68ch maximum. 12 columns with 32px gutters from 1024px, 8 with 24px through 1023px, 4 with 16px through 639px. Gutters drop to 12px through 359px. Grid gap 16px. These are opt-in tracks, not a job-card column decision.
- Border 1px. Radius 8px controls, 12px panels, 4px small status labels. Flat cards. Dialog shadow 0 12px 30px rgba(28,50,43,.08). Overlay rgba(28,50,43,.55).
- Control target 44px minimum. Icons 18px. Native check/radio 20px within 44px labels. Ring 3px with 3px offset. Keep a contrasting surrounding surface. Use lime on deep gallery links.
- Dialog maximum width 460px, height 85dvh. Sheets align to the bottom through 639px, with 16px plus safe-area-inset-bottom and the greater of 16px or the lateral inset. The wrapper also respects left and right insets. Standard action colour transitions 120ms only when motion is allowed. Skeletons are static.

## Component inventory and behavior

Button defaults to a non-submit secondary action. Primary, secondary, text, icon and danger share disabled and busy semantics. Always name icon controls. Provide adjacent status feedback for asynchronous actions. Use inline labels, native text/search/select, labelled checkbox and radio options, fieldset legends, required validation with described errors, pressed filter chips, noninteractive badges and disclosure dropdowns. Review search is local only. Use an ordinary disclosure for optional actions and a select for exclusive choices.

DialogAction uses showModal, an associated heading, native focus containment, Close, Escape and focus restoration. Its sheet variant shares behavior. Hint provides a described tooltip with hover, focus, click, blur and Escape. Keep essential information outside tooltips. Cards group related information. LoadingSkeleton exposes status. Use a labelled empty state for absent data, descriptive errors and safe retry only when available. Pagination examples navigate review topics with disabled boundaries and a live status. Preserve actual cursor continuation for product data.

### Deferred card specifications

- Jobs in reading order: employer identity, job title, location, work arrangement, experience, employment type, supplied salary, genuine skills, verified posting information and existing detail action. On phones wrap metadata, keep the title intact and place the action after facts. Do not decide desktop columns before reviewing populated genuine data.
- Companies: identity with existing fallback, location, industry, genuine description, verified openings if available and existing profile action. Distinguish missing data from zero openings. The review uses the F0 directory record 73 Strings, Bengaluru, India. No inferred hiring status.
- Use available fields only. No synthetic examples, fabricated activity, claims, testimonials, salaries or previews. Keep fixtures confined to automated tests.

## Approval queue

> Historical queue. See [the current targeted roadmap](FRONTEND-TARGETED-REVIEW.md). The hero and footer are locked.

F2 remains pending. Review consistent navigation, Jobs, Companies and account access, preserving /refer while reducing emphasis on unavailable capabilities. Later milestones should review mobile search outside filters, preserved query/filter/scroll context, accessible sheets clear of actions at 320px and vertically comparable prices.

F3 requires separate owner decisions for existing navigation, landscape hero, headline, supporting copy and CTA, logo marquee, walkthrough, trust and career sections, pricing, FAQ, closing action and footer. For each record current screenshot and behavior, problem, relevant reference, desktop/mobile alternatives, proposed improvement, retain/improve/replace/remove recommendation and explicit approval. Preserve section order, animations, artwork and composition in the meantime. Hero search, discovery shortcuts, real jobs, company discovery and new storytelling remain ideas only.

Open integrity review: unverified 10,000+ claim, illustrative signal notifications, scripted walkthrough and hidden illustrative hero markup at the corresponding home reviews. Address the unfinished support address at F21. Do not infer adoption from screenshots.

Remaining framework: F4 walkthrough, F5–F8 jobs/search/filters/details, F9–F10 company directory/profile, F11–F12 pricing/referrals, F13–F18 auth/onboarding/profile/résumé/settings/assistants, F19–F22 information/support/legal, F23–F26 states, responsive accessibility, performance and final acceptance. FE-03 remains incomplete.

## F1B local verification record

Node 24.22.3, isolated Chromium and Vite. The regular tsc check and separate strict review entry check passed. The full Vitest run passed 730 tests in 96 files including four new component and brand assertions. Initial sandbox denied the local timing test its loopback listener. Rerunning with loopback permission passed without code or test changes.

- Original and updated production builds had the same 7,800 paths and SHA-256 file digests. No review code or CSS is reachable from the application build.
- Measured at 1440×900, 1280×800, 768×1024, 390×844 and 320×568. The gallery loaded DM Sans and Instrument Serif. No horizontal document overflow, no measured overlapping visible control rectangles, and no measured target below 44px including check/radio labels. Two short navigation targets were widened before final verification. Tested normal and expanded disclosure, keyboard focus, disabled and loading, validation, offline search, selection, pagination boundaries, hint Escape, modal focus/return and close. Reduced motion produced 0s and normal motion two 120ms transitions. Tested 200% CSS zoom, a 2× Chromium visual viewport at 320px, and simulated 34px bottom inset on sheets. No physical display or keyboard certification.
- Contrast against paper/surface respectively: ink 13.53/14.49, deep 11.48/12.30, product muted 5.34/5.72, error 5.82/6.24 and focus 4.33/4.64. Lime on deep 10.10. Locked root muted on paper is 4.45 and coral on paper 2.58. Do not rely on these for small type. No brand edits. No formal WCAG certification.
- Public browser comparison blocked external services. 85 matched checks across 35 signed-out path cases at desktop and mobile and five cases each at the other three widths. Compared destinations, headings/sections, width, disabled controls, initial text, hero properties and uncaught errors. No authenticated or genuine populated job verification. No browser error events detected.
- All five first-screen homepage captures exactly match F0 and the original build. Initial full captures differed with lazy image loading. Rebuilt a clean archive of the approved commit, scrolled into the walkthrough and trust section, waited for image decoding and returned to the top. Four full-page pairs matched pixel-for-pixel. The 390px pair differed at 420 pixels in two existing notification icons. A repeat produced identical PNG hashes on both builds. Other settled listing/profile differences were at most 79 pixels per image and at most two RGB levels per channel. Login matched at all five sizes. The private evidence includes before/after, raw and settled comparisons and pixel masks. No visual change attributable to F1B.
- Live checks on desktop and phone widths confirmed marquee movement, walkthrough step change, trust reveal and FAQ expansion. The homepage Jobs link navigated at all five sizes. This verifies key behaviors, not every possible path or animation frame.
- Still open: production-only Vercel suppression needs independent confirmation, real authentication, protected application and careers access, populated roles, hosted staging, real-user tests, physical phones, Safari and production verification. Known F0 filter obstruction at 320px and missing configuration states remain page work. No final frontend acceptance.
