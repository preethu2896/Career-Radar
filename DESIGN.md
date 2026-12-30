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
