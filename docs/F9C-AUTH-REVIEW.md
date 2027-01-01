# F9C — compact forms and iPhone desktop review

Owner requested a header return link, less vertical scrolling, the original meadow with editorial copy, a greeting while typing and a dedicated mobile-accessible desktop review. This preview branch docs/f9c-mobile-desktop-review continues the isolated review/f9b source at 4d1c67c8a4a516689e9f8c6253535b3d999f5fc4. The F9 and F9B checkpoints and portals are retained. No application route, identity logic, provider or backend changed. F8 evidence-only test reconciliation and server onboarding coordination remain separate.

[Private gallery](https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f9c/) · [Desktop design review](https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f9c/desktop/)

## Design and scope

All workflows have a single Back to CareerRadar link beside the wordmark before the heading. The home destination stays / with navigation intercepted for this mock. All buttons remain simulated. The new-password hint sits next to its label. Form gaps respond to available height. Only the short wide layout pairs signup fields. The 320px signup keeps all fields, consent, account navigation and full link targets. Natural document scrolling accommodates errors, enlarged text and reduced height. No body clipping or scrollable form panel. The desktop meadow clips only incoming artwork outside its bounds. The form uses 100svh then 100dvh as a minimum and accounts for vertical safe-area insets.

Desktop keeps 52% meadow, an eyebrow, a two-line Instrument Serif heading with olive italic horizon and short DM Sans copy. The copy mounts with desktop CSS to prevent an unstyled initial layout. A narrower text measure below 640px of meadow width leaves room for Glide. Original weight-shift choreography, hover, priority, visibility handling and pause/reduction remain. A 1.1s trailing first-name timer resets during input and respects composition. Blur is the fallback. The local name is never persisted or submitted. Direct password-to-password focus keeps eyes closed. No credentials reach the scene. The button uses the unmodified [Google Firebase UI authentication SVG](https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg) served locally. No provider SDK or live session in review. The CSP still blocks connections and form submission.

Normal compact authentication excludes the desktop module, art and canvases. Only the dedicated same-origin /f9c/desktop/ viewer embeds a virtual-desktop iframe that overrides the fine-pointer requirement at 1440×900. The scaled frame permits pinch zoom. The separate touch controls switch pages, replay, enter the owner sample, show conversations, close or reopen eyes and trigger individual reactions. The drag pad maps touch coordinates to pointer movement. The sample fields are read-only in this viewer to prevent keyboard interference. Use the normal interactive preview for editable sample inputs. The viewer, state controls and recording must never ship with production authentication.

## Lab evidence

Chromium dimensions below are CSS pixels. Each normal document width equalled viewport width. Sign-in and signup content heights are rounded, including the preview warning. The full [geometry matrix](https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f9c/geometry.json) records available height, document dimensions, overflow, required inputs, return link, switch and CTA visibility for 11 states over 15 conditions.

| Viewport | Sign in | Sign up | Extra scroll in/up |
|---|---:|---:|---:|
|1920×1080|610|871|0/0|
|1440×900|598|852|0/0|
|1280×800|531|761|0/0|
|768×1024|593|798|0/0|
|430×932|586|787|0/0|
|390×844|578|813|0/0|
|390×664|522|659|0/0|
|375×812|522|742|0/0|
|320×568|510|736|0/168|
|1000×560|510|492|0/0|
|999×560|510|492|0/0|
|1000×559|510|492|0/0|

At 320×568 consent wraps to two lines of interactive links. The CTA and account switch follow below the fold. Additional scroll on invalid sign-in is 40px. Existing-account signup errors add scroll of 55px at 1440×900, 61px at 1280×800, 71px at 390×844, 93px at 390×664, 31px at 375×812 and 287px at 320×568. All primary fields are reachable. Enlarged text at 390×844 needed 214px more for signup. Keyboard-height simulations needed 130/279px at 390×380 and 190/416px at 320×320. These are controlled geometry simulations. Physical Safari, dynamic toolbars, real keyboards, real-user speed, Clerk behavior and production are unverified.

Reproduce in review/f9b using the existing tooling and shared /hero resources. Run tsc --noEmit -p tsconfig.json and vite build --config vite.config.ts, then bash publish.sh for the private desktop viewer. Run geometry.py, pathcheck.py, verify.py, lifecycle.py, phone.py, measure.py and record.py individually, followed by gallery.py and hosted.py. Keep generated media outside the repository. The hosted preview uses the existing Cloud server on port 3000.

## Results and outstanding checks

Isolated tsc and Vite passed. The responsive suite passed 215 checks, behavior 49, lifecycle 9 and phone viewer 48. Separate geometry runs recorded 165 rows with zero horizontal overflow and one top return link. All measured touch targets met the minimum when measured in the actual forms, including the checkbox label. The virtual desktop itself is scaled, with separate full-size review buttons. In an early path check three frames touched copy at 1000×560. With narrower text the five final desktop samples had zero intersections across 988 frames. Review includes 43 PNGs, a 46.57s silent H.264 Main 1440×900 yuv420p fast-start MP4 and JSON evidence. The private hosted service returned 200 for 59 targets. Chromium opened desktop PNGs and played the video at 320×568, 390×844, 430×932 and 844×390. Direct greeting, chat and privacy routes passed. No claim of actual iPhone compatibility testing.

Single lab samples relative to recorded F9B. Desktop resource transfer excluding HTML 553972 → 561984 bytes, 15 → 16 requests, scene JS gzip 4.42 → 4.69 kB, canvas backing 475912 unchanged, ready 214.8 → 291.9 ms. Mobile at 390×844 DPR3 264518 → 271149 bytes, 8 → 9 requests, no scene or canvas. One new resource is the local Google artwork. Desktop initial unstyled text caused CLS 0.02150 before the mount correction and 0.000034 after. Mobile sign-in CLS 0.000210. Median measured intervals 16.7 ms with no long task in the final sample. No new APIs, libraries, paid services or inference. Real device acceptance remains pending.

## F9 approved authentication integration

The owner accepted this composition. Controlled integrated Chromium sign-in fits all nine sizes. Registration fits eight, with 719 px document height at 320×568. No horizontal overflow. Tablet and mobile showed no scene requests or canvas bytes. Local 1440×900 canvas backing 475,912 bytes, production build scene JS 4.67 kB gzip. Use tests/browser/f9_connected.py for anonymous evidence. Physical-device acceptance is separate.
