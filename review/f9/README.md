# F9 isolated authentication and mascot review

Audit and presentation only; no production route imports this entry. Read docs/F9-AUTHENTICATION-AUDIT.md for the implemented/configured method matrix, public metadata evidence, security boundaries, proposed copy/layout, performance and approval limitations.

Use existing installed tools:

```
tsc --noEmit -p review/f9/tsconfig.json
vite build --config review/f9/vite.config.ts
python review/f9/verify.py
python review/f9/lifecycle.py
python review/f9/resources.py
python review/f9/gallery.py
vitest run tests/auth.test.ts tests/authInitialPaint.test.ts tests/authRace.test.ts tests/productClerkSignOut.test.ts review/f9/clerk-flow-audit.test.ts
```

Build output/gallery/media live outside production and Git at /workspace/shared/F0/f9-auth, served by the existing managed port-3000 static preview. Its owner-authenticated Cloud link is not a production deployment. The existing server restarts on environment wake.

Forms use uncontrolled visual fields. There is no credential onChange/value state, FormData, storage, real provider call, real account or fake automatic success. Generic focus enums alone reach the decorative renderer. Review controls choose states explicitly; success always identifies itself as simulated. Do not enter real credentials. Existing fonts, logo, optimized art and original hero eye/texture approach are reused; no source/public assets or landing renderer are modified. Static is the default; the optional finite scheduler suspends offscreen/hidden/reduced-motion and cleans up. One canvas is capped at source resolution/DPR3, not resized every frame.

Current production audit blocks all writes and catalogue/account APIs; only public configuration GETs were inspected. No provider configuration changed and no real credentials, codes, API keys or sessions are in evidence. Current Loading sign-in screenshots are intentionally constrained by blocked Clerk dev-browser initialization, not proof of a live outage. F8 evidence fixes are reviewed/documented for future selective reconciliation only; not merged here.
