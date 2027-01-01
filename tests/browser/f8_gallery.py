from pathlib import Path
from html import escape
import shutil,json
out=Path('/workspace/shared/F0/f8-implementation')
for name in ['final-tests.log','build.log','baseline-build.log','safety-build.log','browser.log','cancellation.log','final-smoke.log','companies-regression.log','jobs-final.log','details-regression.log','landing.log','animation.log','hosted-profile.log','hosted-cancellation.log','hosted-companies.log','hosted-companies-final.log','hosted-jobs.log','hosted-details.log','hosted-landing.log','hosted-animation.log','hosted-pricing.log','owner-shots.log']:
 f=Path('/workspace/marks/f8-implementation')/name
 if f.exists():shutil.copy(f,out/name)
groups=[('Hosted production profiles — controlled catalogue','hosted-profile-'),('Hosted identity','hosted-identity-'),('Hosted open-role card','hosted-role-'),('Hosted loading, empty and failure states','hosted-'),('Local profiles','local-profile-'),('Local private-access states (controlled authorization)','local-final-access-'),('Local state verification','local-'),('Landing regression — before / after','landing-')]
used=set();body=''
for title,prefix in groups:
 files=[f for f in sorted(out.glob(prefix+'*.png')) if f.name not in used];used.update(f.name for f in files)
 if not files:continue
 body+=f'<details><summary>{escape(title)} ({len(files)})</summary><div class="grid">'
 for f in files:body+=f'<a href="{f.name}"><img loading="lazy" src="{f.name}" alt="{escape(f.stem)}"><span>{escape(f.stem)}</span></a>'
 body+='</div></details>'
links=''.join(f'<a href="{escape(f.name)}">{escape(f.stem)}</a>' for f in sorted(out.glob('*.json')))
logs=''.join(f'<a href="{escape(f.name)}">{escape(f.stem)}</a>' for f in sorted(out.glob('*.log')))
out.joinpath('index.html').write_text('''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>CareerRadar F8 original design — verification</title><style>body{background:#F4F1E8;color:#15372F;font:15px/1.6 system-ui;margin:0}main{max-width:1280px;margin:auto;padding:32px 20px}h1{font-size:34px;line-height:1.2}a{color:inherit}nav{display:flex;flex-wrap:wrap;gap:16px;margin:20px 0}summary{font-weight:600;cursor:pointer;padding:12px}details{border-top:1px solid #15372f30;margin-top:20px;padding:10px 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:20px}.grid a{background:#FAF9F4;padding:12px;border:1px solid #15372f26;border-radius:12px;overflow:hidden}.grid img{width:100%;height:260px;object-fit:contain;object-position:top}.grid span{display:block;overflow-wrap:anywhere}</style><main><h1>F8 — Original company profile implementation</h1><p>Owner-selected original design. Hosted captures show the actual production application with controlled catalogue responses intercepted before network access. They do not verify live company records, vacancies, real-user entitlements or physical Safari. Fixtures are outside the production loading path. Private-access captures use local controlled authorization; no genuine protected URL is in evidence.</p><nav><a href="release.md">Implementation and release record</a><a href="../f8-company-profile/interactive/">Original approved preview</a><a href="https://career-radar-eta.vercel.app/companies">Production Companies directory</a></nav><h2>Machine-readable evidence</h2><nav>'''+links+'</nav><h2>Test and build logs</h2><nav>'+logs+'</nav>'+body+'<p>No live catalogue/DB queries during verification. No backend, auth, entitlement or payment changes. Rs.0 / $0. Await owner acceptance; F9 not started.</p></main></html>')
print(len(used),'curated screenshots')
