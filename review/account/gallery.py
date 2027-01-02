from check import *
titles=['Welcome and preferences','Welcome without Glide','Private résumé setup','Upload pending','Invalid PDF','File too large','Upload failed','Upload complete','Completion','Already completed','Your profile','Incomplete setup','Edit profile','Saving changes','Validation message','Save failed','No résumé','Replacing a PDF','Replacement failed','Confirm removal','Résumé unavailable','Profile loading','Network error']
s="""<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=ui.css><title>CareerRadar · Design review</title><div class=wrap><div class=brand><img src=logo.png width=28 height=28 alt=""><span>career<span>radar</span></span></div><p>F10 & F11 · Design review</p><h1>From welcome <em>to profile.</em></h1><p>Simulated records only. No sign-in, uploads or account changes. Use the sample PDF button below the form to try the journey.</p><div class=gallery>"""
for st,title in [('welcome','F10 · Onboarding'),('profile','F11 · Profile')]:
 s+=f'<article class=paper><h2>{title}</h2><a href="viewer.html?{st}">Desktop on your phone →</a><br><a href="app.html?s={st}">Interactive mobile layout →</a></article>'
s+='</div><h2 style="margin:32px 0 16px">Walkthrough</h2><video controls playsinline preload=none poster="welcome-1440.png" src="journey.mp4"></video><a href="journey.mp4">Open recording</a><p>Select a screen to try it. Tap any screenshot for full resolution.</p>'
for i,(st,t) in enumerate(zip(states,titles)):
 if i in [0,10]:s+='<h2>'+('Onboarding' if i==0 else 'Profile and résumé')+'</h2>'
 s+=f'<article><h3><a href="app.html?s={st}">{t} →</a></h3><div class=gallery>'
 for w in [1440,390]+([320] if st in ['welcome','resume','profile','edit'] else []):
  path=st.replace('&','-')+'-'+str(w)+'.png'
  s+=f'<a href="{path}">{w}px · {t}<img loading=lazy alt="{t}, {w}px" src="{path}"></a>'
 s+='</div></article>'
Path('index.html').write_text(s+'</div>')
