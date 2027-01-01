# CareerRadar frontend design

- Keep the landscape, tactile mascots, brand colours, DM Sans and Instrument Serif. Preserve the mobile headline offset and its stable rotating word box so the CTA stays still.
- Give the hero and company row breathing room using the row’s own top padding. Use 44px on desktop, 40px through 1024px and 28px through 600px. Keep the warm cream background continuous. Avoid changing neighbouring sections to adjust a gap.
- Keep all 24 logos in one seamless row with muted marks and original colours on fine-pointer hover. Reserve image dimensions before load to prevent shifting. Use transforms for motion and static CSS for spacing.
- Keep scrolling natural on touch devices. Preserve focus, pause and reduced-motion access. Confirm removals with the owner and retain an accessible equivalent for any removed control.
- Check actual desktop and phone layouts for overflow and layout shifts. Distinguish browser emulation from physical device testing.
- The company strip shows only the 24 logos. Keep the heading, directory CTA and separate pause button out of this strip. Share the keyboard and footer motion controls so the row stays uncluttered and pausable.
- How It Works uses one centered introduction, alternating mascot and copy on desktop, then a single vertical sequence on phones. Keep the approved assets above their own text during entry and clear of it at rest. Reserve each position, preserve natural scrolling, and show the settled composition when motion is paused or reduced.
- A mascot travelling between sections keeps one visual identity. Drive the same instance from actual scroll position in both directions, including mid-path reversals. Independent timed entrances, swapped copies and moving text are not substitutes. Keep travel above copy, below navigation and transparent to pointer input.
- On portrait phones preserve the navigation and copy coordinates independently of the landscape height. Size the meadow below the CTA from mascot width, keep the poster and film on the same proportional crop, and let short screens scroll. Check both full and reduced visible heights without shrinking the cast.
- The original travelling canvases stop at Discover, Review and Apply. Company Signals has its own three permanent seats on the profile border. Share the decoded assets, paint helpers and scheduler across both trios. Account for transparent artwork padding, reserve the group space and keep reactions brief with quiet intervals. Present profile categories as a preview, never as invented employer activity.
- Keep the hero cast above the copy haze without moving the copy. Select artwork and backing resolution for the measured display size and density, capped at source resolution. Never compensate with colour filters. All three characters follow fine mouse movement only when settled. Glide adds a bank and brief blink.

### F3D · Landing FAQ

Keep one #signals FAQ immediately after Company Signals. On cream, pair a DM Sans heading with olive italic Instrument Serif and a subdued introduction. Use a divided list beside the introduction, stacked at 800px and below. No cards or mascot additions. Native full-row buttons inside headings have visible focus, at least 48px height, stable panel IDs and nonshrinking plus/minus icons. Start with the first answer open. Permit zero or one open answer. Animate intrinsic height over 210ms with ease-out and skip transitions for reduced or paused motion. Keep answers static and distinguish free browsing from application unlocks and external applications.

### F4 · Pricing

Place the shared pricing section immediately after #signals. Keep exactly two surfaces, Free on warm paper and Pro on forest green. Use olive italic Instrument Serif for the second heading line and lime for the selected duration. On phones, stack Free first and keep all durations on one row. Use native controls with visible focus and 44px targets. Display the full one-time pass amount with tabular digits. Change values immediately without moving the controls. Keep one-time payment terms and purchase unavailability visible. Only /pricing adds the five pricing questions using the same disclosure pattern.

Show standard dollar prices without region labels or a currency selector. Let users choose only the duration to avoid implying control over future payment eligibility.

### F4B · Public footer

End the landing page directly after Pricing. Use the navigation brand at top left with the opportunity tagline. Arrange Explore, Company, Resources and Legal beside it, switching to two columns on phones. Keep links at least 44px tall. Reuse the lowercase wordmark with a downward fade and three tiny static textile mascots. No new animation, extra promotions or unfinished links. The owner removed manual pause controls and accepted the potential WCAG 2.2.2 limitation.

Footer artwork uses 135% of its original box with unchanged aspect ratio and decorative region. The owner explicitly removed manual motion controls, accepting the potential WCAG 2.2.2 limitation. Preserve automatic reduced motion, visibility suspension and scheduling.

### F4C · Performance under the approved design freeze

Keep the approved layout, artwork, six canvases, static footer and animation paths intact. Optimize discovery and delivery of the same resources. Preserve reduced motion and visibility suspension. Keep the owner-accepted manual-pause limitation documented. Use repeatable lab results and distinguish them from real-user p75 data.

### F5B · Approved Jobs product page

The owner accepted the F5B review with these final corrections: use “Your next move” in regular forest Instrument Serif and “is on the radar.” in olive italic, at 48px desktop/36px mobile, with natural wrapping. The compact supporting copy is “Discover open roles, explore new companies and find opportunities directly from the source.” The owner’s compact-search correction removes Stack and its reserved space from the Jobs introduction; allow the approved heading and description to use the available width. Never ship review notices, placeholder records, cursor explanations or engineering labels in the Jobs interface.

Scope the product navigation presentation to `/jobs`: original logo, Jobs/Companies/Pricing, existing account access, underlined active Jobs state, and an accessible compact mobile menu. Do not change the landing pill navigation or unrelated route presentation. Use the approved cream/forest/olive system, 228px desktop filter sidebar, 12px card gaps, one-column cards, 44px controls and one visible 16px combined search input with precise location in Filters. Stage filters and commit Apply together; dismissing the mobile sheet must discard drafts. Keep card metadata honest and the single View role action internal. Mark belongs only to a confirmed no-match response; Glide belongs only to a confirmed available-results end. Short-query guidance and request failures are separate states.

Use numbered reachable pages from actual returned cursors and a bounded query-specific cache. Never invent totals, fetch intervening pages for distant navigation, or silently show page one under an unavailable page number. Provide explicit first-page recovery. Arbitrary unvisited jumps remain F5E backend coordination. Preserve the frozen landing, six animated mascot instances, static footer, disabled purchasing and accepted manual-motion accessibility limitation.

### F5B · Compact search correction

Use one 56px pill with the existing search icon, “Role, company or city” input and a 44px circular forest arrow submit button. Keep the introduction mascot-free. Place Filters, Remote and Last 24h directly below, with pressed states using the existing workMode=Remote and posted=1 contracts. Desktop Filters focuses the existing sidebar; mobile opens the staged native sheet. Keep precise location inside that panel. Apply, cancel, chips, history and quick toggles share committed state. Preserve 400ms debounce, query semantics and idempotent submission; do not force a second read on Enter/arrow.

Pair Opportunities and sorting in one row where space permits; at 320px let sorting wrap rather than truncate its label. Reserve the summary line, but show a count only for a current, successful response with positive consistent evidence. Reject blocked/malformed success-shaped responses and distinguish confirmed empty from request failure. Do not infer catalogue availability from HTTP status alone. The Jobs card, product navbar, numbered reachable pages, Mark/Glide states and global footer remain unchanged. Landing design and mascot systems are frozen.

### F5B · Final heading and date correction

On mobile through 600px, keep “Your next move” and “is on the radar.” on exactly two separate, unbroken lines, using the existing 36px regular forest and italic olive serif. Desktop remains inline at its approved size. Jobs cards show only relative actual published_at dates (today, hours, days); omit missing, invalid or future dates. Never display checked labels or substitute checked time for posted time. Retain checked timestamps internally for sorting, freshness and expiry. No other Jobs or landing presentation changes.

### F6 · Approved details and shared product navigation

F5B Jobs and the F6 preview are owner accepted. Implement the editorial details layout with 48px/36px Instrument Serif title, source description/requirements and restored source company overview, a 312px desktop application sidebar and a single mobile column. Keep body sections on cream with dividers and one restrained paper access surface. Preserve source prose and sanitization; do not invent missing metadata. Genuine posted dates belong in the metadata row, aligned right on desktop and wrapping naturally on phones. Never display checked-date labels on details or its related cards; preserve freshness/sorting internally.

The shared product navbar shows original branding, Jobs, Companies and the account control. Keep both discovery links directly visible at 320px, with no separate navigation hamburger and no Pricing in the main links. Signed-in disclosure: Profile, Settings, Subscription, Pricing, Sign out. Guests get Sign in and Pricing only. Use existing routes and auth functions, native keyboard access, Arrow/Home/End navigation, Escape/outside dismissal and focus restoration. These selectors never apply to the accepted landing navbar.

One private application controller serves inline and sticky presentations. Do not recheck or consume on scroll. Only user activation consumes a free unlock; the server remains authoritative. Mobile CTA is below navigation/modals, respects safe areas, hides at the inline card/footer and cleans up on route exit. No fake setup gate: existing server onboarding-completion enforcement remains backend coordination. Purchases stay disabled.

Freeze the Jobs heading/content/layout. The deferred mobile Jobs heading correction belongs to F7; do not implement it during F6. Company/account page bodies and the landing remain unchanged apart from the explicitly approved shared product header.

Permanent future scope: all user-facing Companies, Company Profile, Sign In, Sign Up, Onboarding, User Profile, Resume, Settings, Subscription, Billing, Application Access, Information and Legal pages eventually follow the approved design system. Audit exact routes in their relevant phases; do not invent destinations or start those redesigns now.

### F7 · Approved Companies implementation and Jobs Option B

The owner accepts Companies preview 4be0ef46941dcfc79889802646e94d9871d8d12e and mobile Jobs heading Option B. Implement the compact mascot-free “Look beyond the familiar.” introduction, its approved supporting sentence, a single company/industry search, three/two/one-column grid, source-supported optional cards, staged native filter dialog/sheet, supported sorting and reachable numbered pages. Reuse the accepted navbar and global footer unchanged. No review controls, fixture labels or engineering explanations belong in production.

Location, Industry and Newly added are the supported filters. Apply commits draft changes together; Cancel/close/Escape discard them and restore focus. Suggestion popovers overlay the filter content so blur never moves a target between pointer-down and pointer-up. Show optional source descriptions, locations and valid supplied liveJobCount only; research openingCounts and absent values never become live vacancy claims or zero defaults. Empty states require a validated successful empty envelope, never blocked/malformed data.

Use bounded public query-specific cursor/response history, 24 rows per page and only returned reachable cursors. Missing/expired/reset history offers explicit first-page recovery. No fabricated totals, arbitrary unvisited jumps, OFFSET queries, N+1 metadata requests or private career URLs. Maintain cancellation, cache limits, deadlines and normalized company/industry semantics. Full arbitrary page navigation remains backend coordination.

At widths through 600px only, Jobs uses exactly “Your next move” / “is on the radar.” in Instrument Serif 34px, line-height 1.16 and Option B tracking −0.01em. Keep forest regular / olive italic and the two unbroken lines; preserve desktop Jobs and all other Jobs design/functionality. F6, landing, Company Profiles, account pages, auth, entitlements and purchasing stay unchanged. Physical Safari/real-user verification and the existing accepted WCAG 2.2.2 limitation remain separately documented. Do not begin F8.

### F8 · Owner-selected original company profile

The owner accepts original F8 checkpoint 209c7a174c840a738c04650ae351691efec1ee14 and declines the competitor-inspired revision. Preserve both historical previews. Implement original identity, source overview, 312px desktop career aside, original role cards, select-based workplace/sort controls, navbar/account/footer and spacing. Mobile order is identity → overview → career-access card → roles → footer. Do not move roles above career access, introduce revised anchor navigation, sticky CTA, mascots or visual alternatives. Omit unavailable metadata and all checked-date labels; genuine posted dates only. Keep paid-only company careers distinct from ordinary public website and individual job unlocks. Expiry/availability copy must reflect actual server evidence. Retain existing authorization and disabled purchases. No SEO architecture changes: competitor findings are deferred to a dedicated SEO phase. No F9.

### F9 · Authentication mascot proposal — audit/review only

F8 original Company Profile is owner accepted at 9c7e9ff. Owner requests exploring approved Mark for returning sign-in and Stack for new sign-up, with existing artwork, privacy-safe generic focus reactions and a form-first compact mobile composition. Copy/layout/static-versus-subtle motion remain proposals awaiting visual approval. Do not redraw mascots, modify landing animation, inspect credentials for character behavior or replace provider security with a visual mock. F9 review does not authorize production routes/configuration/auth rules. Existing F8 test evidence requires selective reconciliation in final implementation; no merge now. See docs/F9-AUTHENTICATION-AUDIT.md. Do not begin F10.

## F9B authentication proposal — awaiting visual approval

Keep the authentication form first in the loading path. Desktop sign-in and signup share the original static meadow with all three tactile characters. Preserve original silhouettes and imply walking by shifting weight. Let Glide fly. Load no scene module, art or dialogue on compact or touch-first layouts. Mount independently of the form so a resize preserves its fields. Only the first name may personalize local decorative dialogue, on completion. Close all eyes on password focus even during arrival or reduced motion. Keep form messages authoritative and never hold navigation for animation. See docs/F9B-LIVING-MEADOW.md. This supersedes F9 design exploration only.

## F9C review — owner corrections

Place a single return link in the authentication brand header so users need not reach the end of the form. Fit the standard form using dynamic viewport spacing and permit natural overflow for short and enlarged views. The 52% desktop meadow carries “Good things are on the horizon.” above the cast. Respond to settled first-name input after 1.1 seconds with blur fallback. Keep the phone-accessible scaled desktop viewer isolated from normal form-only mobile delivery. See docs/F9C-AUTH-REVIEW.md for the measurements and approval boundary.
