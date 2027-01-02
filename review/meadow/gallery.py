from bench import *
s='''<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>CareerRadar · Review</title><link rel=stylesheet href=ui.css><style>.wrap{display:block}section{padding:20px 0;border-top:1px solid #15372f30}.wrap a{margin-right:12px}.wrap h1{margin:16px 0}video{max-height:62vh;background:#15372f}h2{margin-top:16px}</style><main class=wrap><div class=brand><img width=30 src=logo.png alt="">CareerRadar · Design review</div><h1>From a resume to <i>your story.</i></h1><p>Real on-device PDF reading. Simulated private storage and profile changes. Use only synthetic files. Refresh to reset.</p>
<section><h2>01 &nbsp; Résumé & preferences</h2><a href="viewer.html">Desktop on your phone ↗</a><a href="./">Mobile onboarding ↗</a><p>Use sample on the desktop viewer or download a synthetic PDF below for mobile. Continue, then Explore jobs. The catalogue is disconnected. Use the account menu → Profile to see your auto-filled sections.</p><h2>02 &nbsp; Your professional profile</h2><a href="viewer.html?profile">Desktop profile viewer ↗</a><a href="./?profile">Mobile profile ↗</a><p>Try editing, replacing the PDF, keeping your current profile or comparing entries.</p></section>
<section><h2>Browser journeys</h2><a href="journey.mp4">Desktop recording</a><a href="mobile.mp4">Mobile recording</a><video controls playsinline preload=metadata src=journey.mp4></video></section>
<section><h2>Try a sample</h2><p>Download a PDF and select it in the preview. Scan, locked, broken and pages demonstrate manual fallback. Unsafe contains synthetic text to test filtering.</p>'''
for f in sorted(Path('public/pdf').glob('*.pdf')):s+=f'<a href="pdf/{f.name}" download>{f.stem.title()} ↓</a>'
s+='''</section><section><h2>Previous extraction benchmark</h2><p>Expected text in the correct category, per viewport. Original 26/50 · Extended 45/50 · With heading and skill helpers 50/50. Seven readable fixtures and four failure cases. These are controlled checks, not a general accuracy estimate.</p><a href="expected.json">Expected facts</a><a href="benchmark.json">Full results</a><a href="performance.json">Timing</a><a href="population.json">Auto-filled details</a><a href="matrix.json">Browser measurements</a><a href="LICENSE.career-ops.txt">MIT notice</a></section>'''
for width in [1440,390]:
 s+=f'<section><h2>{width}px · Open to zoom</h2><div class=gallery>'
 for k in ['pack','selected','direction','profile','edit','compare','remove','fallback']:
  path=str(width)+k+'.png'
  s+=f'<a href="{path}"><img loading=lazy alt="" src="{path}">{k.title()} ↗</a>'
 s+='</div></section>'
(out/'gallery.html').write_text(s+'</main></html>')
