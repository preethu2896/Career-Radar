from pathlib import Path
from html import escape
import shutil
out=Path('/workspace/shared/F0/f9b')
intro="""<!doctype html><html lang=en><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name=robots content="noindex,nofollow"><title>CareerRadar · The living meadow</title>
<style>
@font-face{font-family:DM;src:url(/hero/1.woff)}@font-face{font-family:SerifDisplay;src:url(/hero/5.woff)}
body{margin:0;background:#f4f1e8;color:#15372f;font:16px/1.55 DM,sans-serif}
main{max-width:1200px;margin:auto;padding:4vw}h1,h2{font:clamp(40px,5vw,68px)/1.05 SerifDisplay,serif;margin:24px 0}h2{font-size:36px}
a{color:#15372f;text-underline-offset:4px}nav{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}nav a{padding:11px 18px;border-radius:30px;background:#faf9f4;border:1px solid #15372f30;text-decoration:none}nav a:first-child{background:#15372f;color:white}
section{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr))}section a{background:#faf9f4;padding:12px;border-radius:15px;text-decoration:none}
img{display:block;object-fit:contain;object-position:top;width:100%;height:255px;margin:0 0 10px}video{width:100%;max-width:880px;border-radius:16px}p{max-width:68ch}
.frame{overflow:auto}iframe{border:0;display:block}a:focus-visible{outline:3px solid #cd5634}
</style><main>CAREERRADAR &nbsp; / &nbsp; F9B DESIGN REVIEW"""
links=[('Interactive preview','interactive/'),('Sign up','interactive/?mode=signup'),('Walking and flight','interactive/?demo=arrival'),('Sample greeting','interactive/?mode=signup&demo=name'),('Password privacy','interactive/?demo=privacy'),('Meadow conversation','interactive/?demo=chat'),('Reduced motion','interactive/?still=1')]
for device,w,h in [('desktop',1440,900),('mobile',390,844)]:
 for mode,name in [('signin','sign in'),('signup','sign up')]:
    slug=device+'-'+mode+'.html';label=device.title()+' '+name
    links.append((label,slug))
    (out/slug).write_text(intro+f'<h1>{label}</h1><nav><a href="interactive/?mode={mode}">Open responsive preview</a><a href="./">Gallery</a><a href="{mode}-{w}x{h}.png">Full capture</a></nav><p>{w} × {h} frame. Use sample inputs only. Desktop motion requires a fine pointer and hover.</p><div class="frame"><iframe title="{label}" width="{w}" height="{h}" src="interactive/?mode={mode}"></iframe></div></main></html>')
body=intro+"""<h1>Meet in the meadow.</h1><p>Use sample inputs only. No authentication is connected. On a desktop, let the three friends arrive, then hover over each one. Try signing up with a sample first name and tab to email. Focus a password field to see all three close their eyes.</p><p>Use the review controls at the top of the form to replay or simulate a state. Small screens, touch devices and narrow tablets get just the form. Watch the recording below to see the desktop scene on a phone.</p><nav>"""
body+=''.join(f'<a href="{escape(url)}">{name}</a>' for name,url in links)
body+='''</nav><video controls playsinline preload="none" poster="demo-name.png" src="meadow.mp4"></video><p><a href="meadow.mp4">Browser recording</a> · Arrival, dialogue, hover, a fictional sample greeting and password privacy. Silent.</p>'''
for group,prefix in [('Sign in','signin'),('Sign up','signup'),('Conversation and privacy','demo'),('Desktop form states','state-1440'),('Mobile form states','state-390')]:
 body+='<h2>'+group+'</h2><section>'
 for f in sorted(out.glob(prefix+'-*.png'),reverse=True):
    label=f.stem[len(prefix)+1:].replace('x',' × ') if prefix in ('signin','signup') else f.stem[len(prefix)+1:].replace('-',' ').capitalize()
    body+=f'<a href="{f.name}"><img loading="lazy" alt="{group} {label}" src="{f.name}">{label}</a>'
 body+='</section>'
body+='<h2>Verification</h2><nav>'+''.join(f'<a href="{x}">{x}</a>' for x in ['audit.md','matrix.json','functions.json','lifecycle.json','performance.json','../f9-auth/'])+'</nav></main></html>'
(out/'index.html').write_text(body)
shutil.copy('../../docs/F9B-LIVING-MEADOW.md',out/'audit.md')
