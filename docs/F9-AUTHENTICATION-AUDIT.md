# F9 — Authentication audit and mascot-led isolated preview

## Status, boundaries and owner decisions

The owner accepts F8 Company Profile at production main `9c7e9ff95a27432308d5c018657bf859c4b6506b`. This main was fetched/verified before F9. F8 acceptance is visual acceptance, not physical Safari, real-user performance or live-entitlement verification. Its known backend onboarding/zero-profile/cache coordination remains separate. Existing accepted motion accessibility limitation is unchanged.

Dedicated branch: `docs/f9-auth-mascot-preview`, created directly from verified origin/main. F9 is audit and isolated review only. No production route/source/package/asset/configuration changes, main merge or deployment. No real credentials, accounts, authentication submissions, emails, catalogue/database queries, migrations, Clerk configuration writes, payments or paid services. F10 is not started.

Owner requests Mark for proposed sign-in and Stack for proposed sign-up, preserving their artwork and personality. Copy and actual layout/motion are proposals awaiting approval. No Glide: a confirmed transition does not justify a third decorative character here, and onboarding is outside scope. No separate sign-out page or farewell animation is proposed; logout must not wait, and the accepted landing must remain unchanged.

Private owner gallery: https://34bbe5bf63588191a1d45332cca24f72--3000--preview.chatgpt.site/f9-auth/
Interactive base: same portal `/f9-auth/interactive/`.
Desktop/mobile reference pages: `/f9-auth/desktop-signin.html`, `mobile-signin.html`, `desktop-signup.html`, `mobile-signup.html`.
Direct motion demonstration: `/f9-auth/interactive/?mode=signin&motion=subtle`.

## A–B. Existing authentication architecture and methods

Source inspected: `src/ui/AuthFlows.tsx`, `ClerkRoot.tsx`, `SiteHeader.tsx`, `App.tsx`, `src/services/auth.ts`, `clerkAuth.ts`; read-only identity bridge/RPC source. No backend changes or execution of migrations.

Routes: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback`. `AuthReady` waits for Clerk runtime on authentication/account routes; public discovery can render immediately. Current custom AuthShell/AuthRoute presents first name (signup required), optional last name, email, password, signup password confirmation, existing Terms/Privacy acceptance, visibility toggles, recovery and account switching. It calls supported Clerk SDK hooks/methods, not raw provider password HTTP endpoints. Alternate Supabase implementation remains behind the provider flag and is not the active observed Clerk mode. Current app.css source uses a large landscape/gradient story column with promotional lists, a 420px-minimum desktop form column and layered mobile overrides hiding the story. Some compact rules specify 40px controls; their final computed connected-form sizes require verification rather than assuming a violation. The restricted browser shell does not verify those existing form layouts. Preview uses measured 44px-or-larger controls. The desktop auth audit also observed the globally preloaded landing poster; potential route-specific delivery improvements must not disturb the accepted landing and are not implemented here.

| Method / state | Implementation | Current configuration / verification |
|---|---|---|
| Email + password sign-in | Clerk signIn.password adapter + finalize; UI implemented | Password enabled in public instance metadata; source/mock-tested, no live sign-in |
| Password signup | Clerk signUp.password, existing legal/name metadata, then verification/finalize | Password required and enabled; no live signup |
| Email verification code | sendEmailCode/verifyEmailCode/resend for signup and supported sign-in challenge | Email required; email_code verification and verify_at_sign_up enabled; no delivery test |
| Google | oauth_google through SDK SSO/callback, existing signup terms UI gate | Public environment GET reports enabled; no OAuth round-trip |
| Email-code-only primary sign-in | Configured as email first factor | No standalone passwordless request UI/adapter: partially supported, not offered as a new flow |
| Password recovery | create identifier, resetPasswordEmailCode send/verify/submit, finishSignIn | Source + SDK-mock verification; no real reset email or password update |
| Email magic-link confirmation | Legacy Supabase branch only | Not the active Clerk flow; no new magic-link control |
| Phone/username/passkey/authenticator-app | No requested implementation | Disabled in observed public attribute metadata; no preview controls |
| Other social/enterprise providers | No current public UI adapters | Not established as enabled; do not invent support |

The deployed auth routes load a `.clerk.accounts.dev` development-instance SDK, confirming active Clerk resources. A fresh no-write browser audit at 1440×900 and 390×844 blocked every non-GET/HEAD request plus API/rest/functions endpoints. Clerk's automatic dev_browser initialization POST was therefore blocked and the page remained at Loading sign-in. This restricted observation is not proof of a production outage or successful auth. No browser client/account was created by this audit. Raw request query strings/headers/tokens/keys are not recorded.

A separate anonymous **read-only public** `/v1/environment` GET succeeded. Only whitelisted provider/attribute/password-policy metadata was retained in provider-metadata.json. It reports Google enabled, email/password enabled, email_code verification, 15-character password minimum and no composition rules. App evaluatePasswordPolicy correctly uses 15 characters without uppercase/number/symbol rules when Clerk is active; eight-character composition belongs only to the legacy branch. No minimum-length mismatch exists. One generic nonstructured error fallback still contains legacy eight-character wording; structured Clerk errors use provider longMessage/message. That wording is a future UI consistency item, not an auth-rule change now.

The Clerk getAuthProviders helper currently returns email/google=true unconditionally. Observed configuration agrees today, but the helper is not an ongoing reliable provider-discovery mechanism. Final implementation should render actual supported Clerk strategies/appearance rather than infer future availability. The development-instance deployment and production-instance readiness require separate configuration review, not changes during F9.

## Sessions, redirects, onboarding and account sync

ClerkRoot mounts ClerkProvider with /login and /signup and installs a runtime bridge once loaded. Session token refresh remains SDK-owned. clerkSession maps the provider subject through authenticated candidate-identity POST, coalesces the identity flight, caches subject→candidate UUID, rejects stale identity generations and does not force token refresh on every read. The bridge has a 40s client deadline; server bridge source has its own bound. Profile snapshots coalesce reads and use 15s freshness. Missing profiles use name metadata fallback and onboarding_complete=false, not fabricated saved profile data.

Backend source verifies the provider identity and maps/creates the stable candidate UUID through existing ensure_clerk_candidate; existing profiles are not overwritten by the insert-on-conflict path. This is source-audited, not live identity-link/profile-sync verification. No migration or database operation was run. The frontend must preserve these boundaries and existing imported-account mapping.

safeInternalRedirect permits only application-origin paths, rejecting external URLs, protocol-relative URLs and backslash variants. Account switch keeps sanitized return parameters. Google SSO uses the existing origin plus safe destination, with /auth/callback redirect; callback delegates state/provider processing to Clerk. No new OAuth/state logic in this preview. Controlled unit audit verifies unsafe OAuth return falls back to /onboarding.

Protected target handling includes onboarding/dashboard/profile/account/settings via useProtectedAuth. Guest is redirected to login with an internal return target; completed onboarding redirects away from onboarding to dashboard. Existing explicit safe return destinations can take users directly to an internal requested route. This is not proof of a server-side onboarding-completion gate in application access: that known gap remains backend coordination.

Current pending verification/reset attempt is held in module memory. Reload/direct reset navigation can lose the pending attempt and require restart; no persistence workaround is added. Sign-in needs_client_trust/needs_second_factor uses the existing email challenge helper; unsupported challenge states produce a restart error. Configured phone/TOTP/passkey challenges are not invented by this design.

Existing account handling includes Clerk provider errors and a legacy Supabase empty-identities anti-enumeration branch. No real account enumeration was performed. AuthReady currently has no dedicated initialization timeout/error surface in the bridge; a loading/retry design is proposed without claiming it already solves provider initialization. Current form error text can be provider-specific; proposed errors remain concise and non-embarrassing.

## C. Mascot asset/rendering audit

Original full images: Stack 563×532 / 95770 bytes; Mark 431×532 / 71040; Glide 558×532 / 50676. Existing optimized variants: mStack 343×324 / 40748; mMark 262×324 / 33492; mGlide 340×324 / 24368. Mark layers book (65386 bytes), tassel (8444), mobile mbook (30910), mtassel (4454) already exist. No new artwork/files are generated or downloaded from external services.

Approved heroAnimation uses canonical 724-height canvas coordinates, original eye/iris sampling, textile layers, DPR/source-resolution cap, one shared landing scheduler, viewport/tab/reduced-motion suspension and cleanup. The original three travelling canvases and independent three-character Company Signals group remain untouched; footer remains static. mountHero cannot be mounted inside auth without scene/video/journey side effects, so the isolated adapter reuses its exact eye geometry/paint approach with the original assets and no landing imports/refactor.

Static image presentation uses original artwork with object-fit:contain, correct intrinsic dimensions, reserved scene area and responsive existing sources. No recolouring, filters, opacity wash, artificial accessories or new faces. Animated preview preserves the existing rig's identity and iris source. One optional canvas is capped at source resolution and DPR3; no per-frame canvas resize. Static mode has zero canvas backing allocation and no decorative scheduler.

## D–F. Proposed layouts and copy

Sign in: Mark; “Welcome back.” with olive italic back, supporting “Your next opportunity is waiting.” Sign up: Stack; “Your next chapter starts here.” with olive italic second phrase; supporting “Discover companies, explore roles and find your next opportunity.” All copy is proposed, not a guarantee of vacancies or employment.

Desktop uses a cream editorial split, original character on an understated baseline, concise serif heading left and a focused form with original CareerRadar logo/wordmark right. One thin divider, paper inputs and forest CTA; no coloured mascot rectangle, fabricated metrics, testimonials, gradients, heavy shadows or promotional lists. Through smaller desktop widths the form remains 380px with a tighter gap; at 850px and below it becomes a compact single column, rather than forcing a cramped split.

Mobile uses branding, compact heading/copy with a 60–76px original mascot, then the form. It does not stack the full desktop scene. Input fonts stay 16px, interactive targets at least 44px. Natural page scrolling preserves all required fields at 320×568 and short heights; the entire signup form is not claimed visible in one viewport. No 100vh/fixed clipping or sticky CTA. No full global footer/product navbar is introduced into auth; their production implementations remain unchanged.

Sign-in shows currently configured Google and existing email/password, password visibility/recovery, account switch and return-home. Signup retains app-required first name, email/password/confirmation and existing Terms/Privacy consent. Optional last name is omitted from the proposed minimal form; final transport may preserve it as empty. No resume/preferences/skills/new consent fields. Clerk metadata makes first name optional, but the existing app requires it; this preview preserves the app requirement, not a new policy. Password help reflects current Clerk 15-character policy.

These are isolated semantic field presentations, **not a replacement secure authentication engine**. Final implementation should prefer supported Clerk components/appearance/customization and retain existing SDK challenge/callback/identity/redirect/consent behavior. CAPTCHA/bot protection and rate limiting are provider-owned and must be present in real integration; the empty review slot is not a fake CAPTCHA or security claim.

## G–I. Interactions, states, privacy and sign out

Static is the proposed default to prioritize speed and the form. Optional review mode demonstrates quiet natural blink about every eight seconds and a finite small generic-focus reaction. Eye direction only reflects enum states neutral/form/password/pending/acknowledge. During password focus Mark/Stack gently look away; no field values, characters, length, email contents or code contents are read for animation. No pointer tracking, microphone, camera, sensors, telemetry or storage APIs are used. Hidden/offscreen/reduced motion stops scheduling, with cleanup on mode/name/unmount. Quiet intervals have no rAF work. No exaggerated bounce, rotation, negative reaction, confetti or artificial real success.

Review states: default signin/signup, verification-code entry, invalid/expired code, recovery email, reset code + new password, pending, invalid credentials, network error, existing account and explicitly simulated provider-confirmed transition. Resend/retry/switch/visibility can be explored without submitting any data. The review does not read field values even when clicking its form actions. Success can only be selected in review controls and explicitly says no sign-in occurred. No automatic fake success or redirect. A real acknowledgement must never delay the existing redirect; omit it if navigation occurs immediately. All browser fixtures are outside the production loading path.

Existing product sign out awaits the real auth.signOut transport, clears cached identity/drafts, calls Clerk signOut in Clerk mode, then navigates home. Failure shows retry; no animation delay or confirmation. Mock test confirms SDK transport/cache invalidation, not actual provider token revocation. No real sign-out call was performed. No dedicated farewell page/toast is added: it would either delay secure logout or change the frozen landing without useful justification.

## J. Security / implementation coordination

No production Clerk configuration, credentials, sessions, OAuth state, rate limits, CAPTCHA, authorization or account-sync logic changed. Provider calls/challenges are not copied into the preview. Current provider-ready errors, attempt reload recovery, dynamic provider availability and legal metadata parity for signup-via-Google require careful integration verification; current frontend terms checkbox gate is not proof of server-persisted OAuth consent. Preserve current rules and ask separately before changing policy/configuration. Auth deployment readiness is not proven by the design.

## K–M. Verification and resource measurements

433 browser checks passed across 1920×1080, 1440×900, 1280×800, 768×1024, 430×932, 390×844, 390×664, 375×812 and 320×568. Both signin/signup full pages, viewport captures, mascot/form close-ups; state captures at 1440/390/320; static/animated, hidden tab, reduced motion, keyboard focus, visibility toggles, password-manager attributes, code input hint, privacy/no credential-driven draws, 44px controls, zero horizontal overflow, asset failure and zero auth/catalogue/write requests verified. Browser touch/viewport emulation is not physical Safari/native keyboard testing.

49 source/helper tests passed across five files, using controlled mocks only. Four additional Clerk adapter tests verify challenge preservation, signup verification/legal metadata, reset attempt/code order and safe OAuth return URL; no real auth submission/session/account. Isolated TypeScript and build passed. No migrations or broader backend suites run. 10 additional lifecycle checks passed: quiet intervals have no rAF, offscreen timers/draws stop, static selection releases backing surfaces and pending work. A 390×300 lab viewport is used to actually move art offscreen; the taller initial test could not scroll it outside view. This is not native keyboard verification.

Isolated bundle: JS 159.99kB / 51.84kB gzip; CSS 7.79kB / 2.26kB gzip. Existing React/icons/fonts/assets reused; no new dependencies/video/WebGL. This preview does **not** include connected Clerk SDK/bot-challenge overhead, so it is not a production-auth speed comparison or real-user Core Web Vitals result.

Cold isolated browser resource observations (single runs, resource transfer excludes HTML document; not a benchmark distribution):

| Viewport / mode | Art | Resource bytes | Resource requests | Canvas backing RGBA bytes | CLS | Draws in quiet 1s |
|---|---|---|---|---|---|---|
| 1440px signin | static | 340291 | 9 | 0 | 0.000032 | 0 |
| 1440px signin | subtle | 414721 | 11 | 218400 | 0.000032 | 0 |
| 1440px signup | static | 365021 | 9 | 0 | 0.000002 | 0 |
| 1440px signup | subtle | 365021 | 9 | 286000 | 0.000002 | 0 |
| 390px signin | static | 302743 | 9 | 0 | 0.000208 | 0 |
| 390px signin | subtle | 338707 | 11 | 168720 | 0.000208 | 0 |
| 390px signup | static | 309999 | 9 | 0 | 0.000012 | 0 |
| 390px signup | subtle | 309999 | 9 | 219792 | 0.000012 | 0 |

One desktop Mark-animated run recorded one 57ms initialization long task; other measured runs recorded zero long tasks. Reported, not hidden. Static mode is therefore the recommended default. Near-zero lab CLS is not a zero guarantee. Animated Mark adds two existing layer requests: desktop +74430 transfer bytes including resource overhead, mobile +35964. Animated Stack reuses the same base artwork request. Decoded source memory can be estimated separately from dimensions (Mark desktop three layers ~2.75MB; mobile ~1.02MB); these are RGBA estimates, not physical GPU/battery/thermal measurements. The small source cache is bounded by the two characters, two sizes and existing Mark layers; no Glide asset is requested. Production landing source/assets/loops are bit-identical to main, so no production impact is claimed from review-only measurements.

## N–P. GitHub, checklist and F8 reconciliation plan

Audit/preview files and this document are retained on the dedicated non-production F9 branch. DESIGN.md, docs/DEVELOPMENT-CHECKLIST.md and docs/PROJECT-STATUS.md record F8 owner acceptance and F9 proposal status. Original F8 preview, competitor refinement, F8 implementation/evidence and all backend recovery branches are preserved. No main merge or production deployment.

Inspected F8 evidence checkpoint `797908a0e91bef77231b600872c438a9fc597086`: nine files, docs/test tooling only, no production source differences from 9c7e9ff. The key cancellation fix sets __file__ in the fixture-prefix execution context. Additional directory replay retains exact assertions with Apply request traces/additional settlement; gallery/pricing tooling and release docs are evidence-only.

During final F9 implementation, first fetch/verify then create a clean branch from current main. Review and selectively reconcile the cancellation helper/README and useful regression harness changes, preserving their assertions; prefer condition-based settlement where feasible. Run F8 cancellation/profile and authentication/accepted-route regressions with controlled fixtures, then include the reviewed test fixes in that ordinary implementation checkpoint. Do not merge the entire evidence branch, rewrite history or import recovery work. No F8 fix was merged during this F9 audit/preview task.

## Q–T. Limitations, approvals and next task

Restricted current-page inspection intentionally blocks Clerk dev_browser initialization, so only its loading shell is captured; actual auth usability/provider challenges are not live verified. Public config confirms enabled methods, not successful OAuth/email/recovery delivery or security-rule correctness. No real accounts/credentials/tokens/private records were accessed. Production instance readiness, attempt reload UX, generic legacy error copy, signup OAuth consent parity, server onboarding gate and physical Safari remain follow-up coordination.

Owner approval is required for the proposed copy/composition, Mark/Stack presentation and whether optional motion should be included in final authentication. No production design/configuration decision is assumed approved by preview delivery. Recommended next task: owner reviews this gallery and chooses the authentication presentation, then explicitly authorizes final F9 implementation with real Clerk customization and controlled integration verification. No F10. Additional infrastructure cost Rs.0 / $0.

## Remote retention and preview delivery

Audit/preview checkpoint `ee7c4f94076009c991f9a78479f6de07ca9fc3fa` was pushed and verified on `origin/docs/f9-auth-mascot-preview`. Remote production main remained exactly `9c7e9ff95a27432308d5c018657bf859c4b6506b`; F8 evidence checkpoint `797908a0e91bef77231b600872c438a9fc597086` was inspected, not merged. All original/evidence/recovery checkpoints are preserved.

The gallery's 105 screenshot/evidence links returned HTTP200. All four fixed desktop/mobile reference frames were browser-verified to load the correct form/character at the stated frame width. The service returned HTTP200 on its non-loopback address; current Cloud status confirms the owner-authenticated port-3000 preview URL. No claim that the owner's browser session has already opened it. TypeScript/build, 433 browser checks, 10 lifecycle checks and 49 mocked authentication/helper tests passed. Production application/config/package/asset/test paths remain unchanged from main; only review source and documentation were added. No main merge, production deployment, provider writes, real accounts or F10. Await owner visual approval.

## F9B owner direction and review status

[Living meadow refinement](F9B-LIVING-MEADOW.md) supersedes the single-character visual proposal. Preserve this earlier audit and gallery. Desktop now previews all three companions and compact layouts exclude the scene entirely. The narrowly authorized first-name blur greeting is ephemeral. The scene reads no email, password, code or provider response. Success is explicitly simulated only. Provider configuration was not rechecked or changed. The F8 test reconciliation plan above remains pending and has not been merged.

## F9C refinement

The [F9C preview](F9C-AUTH-REVIEW.md) retains mock-only controls, existing Clerk requirements, local Google artwork and the home path. First-name personalization uses a cancellable settled-input timer with blur fallback. The desktop viewer's controlled fields are read-only and no real authentication occurs. F8 evidence reconciliation remains deferred.

## F9 approved authentication integration

The historical preview entries above describe earlier checkpoints. The integrated frontend uses real adapters, provider challenges and immediate redirects. The compact form retains required first name and consent, omits optional surname, and retains the configured 15-character new-password minimum. No demo routes. Clerk development-instance boot is not real account verification.

Local checks passed 784 tests across 104 files including mocked challenge, legal metadata, reset ordering and redirect safety. Chromium passed 187 form/scene checks plus 13 composition, injection, paste, suspension and cleanup checks. Company directory 272, company profile 253, cancellation 14 and job details 283 checks used controlled responses. F8 evidence 797908a supplied cancellation loader path resolution and bounded directory timing adjustments retaining the single Apply assertion. No evidence branch merge. Eight landing geometries matched with six canvases. Production Vite, TypeScript and plain Node bundle safety passed.

### Hosted evidence at 986206f
199 Chromium checks passed on the production alias with approved synthetic first-name inputs, no credentials submitted, anonymous Clerk development browser initialization only. All nine sign-in and eight signup layouts fit. 320×568 signup has 151 px natural overflow. Zero mobile scene requests and canvases. Public home, Jobs, directory and pricing shells passed at 1440 and 390 with API traffic intercepted. The obsolete F5B single-line/36px harness was replaced for this run by the current F7 Jobs harness (151 checks, 39 intercepted requests), plus 50 heading/navigation and 54 pricing checks. No Jobs changes.

Production login lab samples, milliseconds and bytes, desktop 1440×900 / mobile 390×844. Clerk loaded 2885 / 1340, first form input 2902 / 1340, scene 4254 / absent. Median frame intervals 16.7 / 16.7, p95 16.8 / 16.7, CLS 0.0212 / 0.00021. No observed hosted long tasks in these samples. Local samples did show 65 and 87 ms desktop tasks, 51, 57 and 50 ms mobile. Resource Timing transfers 806833 / 522013 across 24 / 17 entries. Separate Playwright response-body measurements for Clerk host 336508 / 336550, decorative scene 284388 / 0, other including document 310325 / 309446. Cross-origin transfer reporting differs from response-body accounting. F9C lacked the app and Clerk. No user performance conclusions.

Phone review service /f9-final/ includes the 47.9 s H.264 recording, production captures and measurements. Playback and original desktop viewer checked in Chromium at phone widths. Account creation, email, Google identity, real sessions, recovery, logout and physical iPhone tests remain unverified.
