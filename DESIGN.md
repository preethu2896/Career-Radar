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

### F5B · Jobs direction and review boundary

The owner approved a compact functional Jobs direction: cream/forest identity; Instrument Serif page heading at 48px desktop/36px mobile; DM Sans section headings 22/20, titles 18/17, company names/filter labels/buttons 14, search inputs 16 and metadata 13. Keep search and location visible. Use a desktop filter sidebar and a mobile draft-and-apply bottom sheet with 44px controls. Cards have one internal View role action and only supplied metadata. Reuse static original Stack, Mark and Glide for the introduction, no-match and end states. Preserve the actual shared header/footer. Remove Job alerts from the proposal. Numbered pagination replaces the audit's initial Show more recommendation, subject to safe cursor availability; never invent totals or fetch intermediate pages for distant jumps. F5B is an isolated structural review; final layout approval and production implementation remain pending. See docs/F5B-JOBS-DESIGN-REVIEW.md.
