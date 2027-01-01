from pathlib import Path
from html import escape
from shutil import copy
out=Path('/workspace/shared/F0/f9c')
head="""<!DOCTYPE html><html lang=en><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>CareerRadar · On the horizon</title>
<style>
@font-face{font-family:DM;src:url(/hero/1.woff)}@font-face{font-family:IS;src:url(/hero/5.woff)}
*{box-sizing:border-box}body{margin:0;background:#f4f1e8;color:#15372f;font:15px/1.45 DM,sans-serif}main{max-width:1200px;margin:auto;padding:26px clamp(16px,4vw,50px)}
h1,h2{font:clamp(40px,5vw,68px)/1.05 IS;margin:14px 0}h2{font-size:32px;margin-top:30px}
a{color:inherit;text-underline-offset:4px}nav{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));margin:20px 0}
nav a{background:#faf9f4;border:1px solid #15372f30;border-radius:12px;text-decoration:none;padding:10px 14px;min-height:46px;display:flex;align-items:center}
nav a:first-child{background:#15372f;color:white}
section{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))}
section a{background:#faf9f4;border-radius:14px;padding:12px;text-decoration:none}
img{display:block;width:100%;height:220px;object-fit:contain;object-position:top;margin-bottom:10px}
video{width:100%;border-radius:12px;background:#faf9f4}
p{max-width:62ch}small{color:#50682c;letter-spacing:.1em}
a:focus-visible{outline:3px solid #cd5634}
</style><main><small>CAREERRADAR &nbsp; / &nbsp; F9C REVIEW</small>
<h1>On the horizon.</h1>
<p>Open the desktop viewer on your phone for the meadow and touch controls. Use the mobile links for the form on its own. This is a design demonstration. Use sample data only.</p>"""
links=[('Desktop design review','desktop/'),('Desktop sign in · PNG','signin-1440x900.png'),('Desktop sign up · PNG','signup-1440x900.png'),('Mobile sign in','interactive/'),('Mobile sign up','interactive/?mode=signup'),('Play recording · MP4','meadow.mp4'),('Name conversation','desktop/?demo=name'),('Password privacy','desktop/?demo=privacy'),('All form states','interactive/?tools=1'),('Desktop sign up · interactive','desktop/?mode=signup')]
def nav(items):
 return '<nav>'+''.join(f'<a href="{escape(url)}">{label}</a>' for label,url in items)+'</nav>'
body=head+nav(links)+'<video controls playsinline preload="none" poster="signin-1440x900.png" src="meadow.mp4"></video><p>Silent Chromium recording at normal speed. Open any screenshot to zoom in.</p>'
for group,prefix in [('Sign in','signin'),('Sign up','signup'),('The meadow','demo'),('Desktop review on phones','viewer'),('Desktop states','state-1440'),('Mobile states','state-390')]:
 body+='<h2>'+group+'</h2><section>'
 for f in sorted(out.glob(prefix+'-*.png'),reverse=True)+([out/'editorial.png'] if prefix=='demo' else []):
    label=f.stem.replace(prefix+'-','').replace('-',' ').capitalize()
    body+=f'<a href="{f.name}"><img loading="lazy" alt="{group} {label}" src="{f.name}">{label}</a>'
 body+='</section>'
body+='<h2>Review notes</h2>'+nav([(x,x) for x in ['audit.md','geometry.json','matrix.json','functions.json','phone.json','paths.json','lifecycle.json','performance.json']])+'</main></html>'
(out/'index.html').write_text(body)
copy('../../docs/F9C-AUTH-REVIEW.md',out/'audit.md')
