# CareerRadar F5B isolated review

Design review only; no production route modification. Uses existing dependencies from `/workspace/radar-check/node_modules` and actual shared components/assets from `/workspace/production-landing`. No dependency installation or live catalogue request is needed.

Run `node_modules/.bin/vite --host 0.0.0.0 --port 5260 --strictPort` for local development. The private review build was generated with `node_modules/.bin/vite build --base /jobs-preview/live/ --outDir /workspace/shared/F0/jobs-preview/live` and is served by the existing static review server on port 3000. No production deployment.

Tools under `tools/` capture the eight requested sizes, named states and focused views and test local interactions. They use installed Python Playwright and Chromium and block external browser requests during the main sweep. Captures and results live under `/workspace/shared/F0/jobs-preview`. Gallery source generation is separate from application rendering.

All data-shaped content is explicitly structural. No listings, totals or page counts are represented. Job-detail navigation is disabled for placeholders; product header/footer destinations are intercepted within the review. Original header/footer styling is retained.

Main-source production behavior is unchanged. Final owner layout approval is pending. Arbitrary unvisited numbered-page jumps require backend coordination; see the design-review specification.
