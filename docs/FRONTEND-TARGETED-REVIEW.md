# CareerRadar targeted frontend review

F1B accepted at 660e8a4cd73b2eacd063d82215bc714adce115f0. This plan supersedes the approval queue in FRONTEND-FOUNDATIONS.md. Only the F2 header was approved for implementation. Earlier proposals below are historical review notes. The existing website is the foundation. Keep the landscape, logo, exact colours, DM Sans, Instrument Serif and limited CareerRadar Inter. Adopt F1B controls locally as individual changes are approved.

## Homepage in existing order and separate pricing review

A preserves, B corrects content or function, C refines presentation, D requires a substantial change. Each change needs owner approval. Screenshot pairs in the private archive use current-WIDTH-KEY.png and proposed-WIDTH-KEY.png. The top key includes navigation. Menu captures exist only where collapsed. The home key includes the complete page.

### B · Navigation (header)

The floating bar keeps the identity and Jobs CTA. Desktop omits direct pricing and guide links. The phone menu also misses Companies and sends How it works to About. Use Jobs, Companies, How it works on this page, Pricing and Our approach at both sizes. Keep Sign in and existing account states. Preserve /refer on product navigation. Mark current Pricing and support Escape and focus return.

### B · Open menu (menu)

Compare the compact menu at phone widths. The tablet proposal also collapses to protect label spacing. One menu, the same destinations and a 44px minimum for its new actions.

### A · Landscape hero (hero)

The headline, illustration and action already orient the visitor. The CTA opens job discovery. No search field or new claims. Preserve the entire desktop and phone composition, typography, motion and artwork. The fixed navigation is excluded from these crops.

### B · Company marquee (logos)

Two opposing rows are recognizable. The 10,000+ claim is unsupported. Logos alone prove neither partnership nor openings. Keep the movement and local artwork. Qualify the logos and add pause and resume for motion users. Reduced motion shows stationary logos. Verify source, identity and legibility before release.

### B / D · How it works & career walkthrough (guide)

Keep the heading and editorial sequence. The existing scripted search, role, unlock and destination could be mistaken for live results. Shorten the explanation. Replace just the demonstration with a five-step guide to discovery, filtering, review, authorized access and submission by the applicant. Side controls wrap above the text on phones.

### D · Signal illustration (trust)

The forest-green panel and photo provide contrast. Scripted notifications and the promise of better signals suggest live personalized monitoring. The CTA lands on FAQs. Keep the photo and composition. Explain destination checks and link to Our approach. No invented activity. The image follows the text on phones.

### B · Company discovery invitation (audience)

The editorial break works. Vague signal language and a jobs CTA obscure the company journey. Retain the headline and centered layout. Name the directory and send the action to Companies. Never infer an opening from a profile.

### C · Homepage membership (plans)

Three benefit lists repeat and smaller screens hide comparisons off to the side. The free entry and unavailable state deserve prominence. Use one Free and Pro summary with proposed periods, a Start free action and a comparison link. Two columns stack and prices become vertical rows. No checkout action.

### B · Questions & answers (faq)

The accordion already supports scanning. Broad signals language leaves the limits of access and freshness unclear. Keep the disclosure pattern. Explain sourcing, freshness, public access, distinct and repeat unlocks, unavailable purchases, employer submission, résumé privacy and conditional assistant access. Link to support and setup.

### A · Closing invitation (closing)

The final branded prompt provides a direct return to Jobs after the FAQ. It remains legible in the narrow composition. Keep the existing message, artwork and CTA. No additional pitch.

### A · Footer (footer)

The brand, columns, grouped links and mobile stack stay intact. Career signals currently lands on the FAQ. No preview edits. Request separate approval for link naming, home logo label and any shortlist wording. Crops can vary slightly at fractional scroll positions.

### C · Dedicated pricing page (pricing)

The shared section repeats the homepage without a decision flow. The monthly endorsement lacks an approved basis. Compare benefits once. Select one proposed duration with radio controls, review the selection and see disabled checkout, account links, billing questions and refund policy. Three choices stack on narrow screens.

## Source and release checks

- src/ui/App.tsx handles the homepage, #how-it-works, #signals and #top. The first and closing actions go to /jobs. Retain pending, retry, sign-in, Profile, Settings, Subscription, sign-out and error states. Preserve /refer without promoting unavailable functionality. Test active route cues, focus when scrolling, menu close and authenticated layouts before shipping. Obsolete hidden hero-art markup remains untouched and requires separate approval.
- The footer targets /companies, /jobs, /jobs?experience=internship, /jobs?location=Bengaluru, /jobs?query=software, /about, /help, /contact, /, /terms, /privacy and /refund-policy plus the three local anchors. Routes and query keys exist in source. No live inventory guarantee. Seek permission to label #signals as FAQ, identify the home logo correctly and avoid implying a saved shortlist. The unfinished support address needs an owner-supplied contact.
- Of 28 local logo assets, 14 displayed names exactly matched the local directory ignoring case. The rest require alias and source review. No count establishes active employers. Check Meesho artwork metadata and CRED, Freshworks and Groww title coverage. Two 60-second tracks reuse local SVGs with hidden duplicates. Retain hover, focus and motion preferences. Short mobile labels and small icons need phone review. Measure real-device frame cost separately.
- src/ui/walkthrough/CareerDemo.tsx scripts Frontend Developer and Frontend Engineer, Bengaluru, unlocking and a portal. The separate Applied AI and career-page-change notifications are illustrative. No evidence of live alerts or scoring follows from those graphics. Keep the step sequence without simulated results. Do not imply auto-apply, career matching, guaranteed freshness or turnkey assistant availability.
- src/ui/PricingSection.tsx serves both surfaces. Preserve one source for equal Pro benefits and proposed USD durations. Daily $1 for 24 hours, Weekly $2.50 for 7 days, Monthly $9 for 30 days. Remove unapproved value ranking and unrelated teasers from the proposal. No discounts or default selection. The current page already states checkout is closed.
- src/ui/Settings.tsx and supabase/functions/account-settings/index.ts expose remaining access and paid expiry with purchasingEnabled false. Under supabase/migrations/202611260001_application_access.sql free search and descriptions consume nothing. After authentication and required setup, the first three distinct free application unlocks are recorded. Reopening one does not consume another. Active paid access permits protected applications and company careers links. Do not convert paid-period views into permanent free unlocks or expose destinations in public markup.

## Payment plan only

Choose an approved duration → sign in and finish any required setup → reconfirm a server quote and terms → open provider checkout only when enabled → show processing until verified. A redirect alone never grants access. On confirmed success, refresh the account and show the expiry. On failure offer a safe retry. Cancellation returns to the chosen duration with no grant. Reconcile uncertain outcomes before retrying. After expiry restore existing access rules. Show billing history and support through the account with refund policy access. Provider, renewal, taxes, refund terms and backend work require separate approval.

No working provider session, verified settlement flow, receipts, self-service purchase or refund processing found in this frontend path. Require server-side authorization and price validation, idempotent event handling, pending reconciliation, expiry and revocation tests and an approved support contact. Never infer a renewal policy. Leave purchase disabled until a separate backend-coordinated milestone.

## Local evidence

Chromium at 1440×900, 1280×800, 768×1024, 390×844 and 320×568. Offline signed-out captures used reduced motion, section scrolling, image decoding and return to top. The current first viewport matched F0 and F1B at every width. The isolated hero matched exactly at all five widths. Hero and footer markup matched after resolving local asset prefixes. Across 38 footer elements per width, computed fonts, foregrounds, backgrounds, relative vertical positions and heights matched. Maximum horizontal difference was 0.015625 CSS px. Footer rasterizations differ and cropped height varied by one pixel at 390 and 768. Inspect raw images. No footer styling change.

No horizontal document overflow in current or proposed pages or gallery at these sizes. Tested menu keyboard opening, Escape and focus return, destination dialog, pause, guide selection, FAQ expansion, radio selection, disabled checkout and billing disclosure. Desktop Sign in was widened from 41 to 44px in the review. Sampled new controls met 44px including labels. The static review explains destinations locally and does not reproduce all application logic or motion. External font requests were blocked for repeatability. No physical device, Safari, Firefox, authenticated, real listing, protected access, payment, staging, real-user or production verification. Vercel dashboard suppression requires independent confirmation.

## Revised implementation order

1. F1B accepted. F2 header implemented, awaiting acceptance. Keep both locks.
2. F3 approve individual corrections to marquee, explanation, walkthrough, trust, invitation and FAQ. Absorb the old separate walkthrough pass. Keep closing action.
3. Review homepage membership once, then dedicated pricing, sharing the approved plan source. No payments.
4. Jobs listing, search and autocomplete, filters, sorting, pagination and job details. Preserve context and address 320px obstruction.
5. Companies directory then profiles. Confirm genuine populated examples before layout commitments.
6. Authentication, candidate onboarding and setup, profile and private résumé management, settings and assistant connections.
7. Supported referral, information, help, contact and legal surfaces. Keep unavailable and retired functions out of scope.
8. Cross-page states, responsive, keyboard, accessibility and performance acceptance. Repeat relevant checks at each earlier milestone.
9. Payment integration only with separate authorization and coordinated backend work. Repeat accessibility and entitlement checks.
10. Final acceptance after staging, real-user and separately approved production evidence. FE-03 remains open.

Preserve individual decisions and capture before and after for each approved change. No speculative tools, new routes, automatic redesign, backend synchronization, merge or deployment.

## F2 direct navigation

The owner selected Alternative A from the three header studies. Keep the single floating ribbon, one Jobs destination, Companies, the homepage walkthrough, Pricing, Our approach and existing account actions. At 875px and below the menu uses 16px DM Sans and 48px rows. A 24px three-line icon switches to a 22px close icon within a 44px target. Below 561px the primary label shortens to Jobs. Pricing identifies the current page where the existing product header displays that link. No changes to authentication, hero, footer, payment, backend or other page content.

### Local evidence

- Base efd4918a9ea190d1375d1ada6a5990456a3200db. TypeScript with no emit and the Vite frontend build passed. Seven selected Vitest files passed 64 tests, including isolated account state rendering. Account test doubles are restricted to tests.
- Chromium at 1440×900, 1280×800, 768×1024, 390×844 and 320×568. Seven signed-out destinations per size. Measured visible targets of at least 44px with no overlap or document overflow. Verified menu state, keyboard access, Escape, focus restoration, outside tap, resize and navigation. The landing scroll regression ran with local Chromium and adjusted viewport coverage.
- Private F2 gallery and 35 PNGs outside the application. Compared existing and built pages with the same cached brand fonts, motion reduced and images decoded. Each isolated hero and footer pair matched pixel for pixel. The previous 768px layout used desktop links and has no open menu capture.
- The existing navbar exceptions script failed its signup height assertion at 320×568 on both builds. Direct comparisons using cached brand fonts measured 631px on both. A supplemental run continued past the height assertion but timed out waiting for the onboarding login redirect. Without Supabase configuration the existing protected-auth hook exits before redirecting. Direct onboarding and profile visits behaved the same before and after. Leave those issues for the auth review.
- Real account actions, physical devices, Safari, Firefox, staging, real-user and production verification are pending. No acceptance implied. After owner acceptance, review the company marquee alone with original screenshots, references, three distinct interactive studies and an explicit owner decision.
