from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse
import json
out=Path('/workspace/shared/F0/f9-auth');results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for route in ['/login','/signup','/forgot-password','/reset-password']:
  for w,h in [(1440,900),(390,844)]:
   c=b.new_context(viewport=dict(width=w,height=h));t=c.new_page();requests=[];settings=[];blocked=[];errors=[]
   def intercept(r):
    u=urlparse(r.request.url);safe=u.netloc+u.path
    if r.request.method not in ['GET','HEAD'] or '/api/' in u.path or '/rest/' in u.path or '/functions/' in u.path:blocked.append({'endpoint':safe,'method':r.request.method});r.abort()
    else:r.continue_()
   def response(r):
    u=urlparse(r.url)
    if '/auth/v1/settings' in u.path:
     try:
      d=r.json();settings.append({'kind':'supabase-public-providers','email':d.get('external',{}).get('email'),'google':d.get('external',{}).get('google'),'status':r.status})
     except:pass
    if 'clerk' in u.netloc and '/environment' in u.path:
     try:
      d=r.json();found=[]
      def walk(x):
       if isinstance(x,dict):
        for k,v in x.items():
         if k=='oauth_google':found.append({'provider':'oauth_google','enabled':v.get('enabled') if isinstance(v,dict) else None})
         walk(v)
       elif isinstance(x,list):
        for v in x:walk(v)
      walk(d);settings.append({'kind':'clerk-public-environment','providers':found,'status':r.status})
     except:pass
   c.route('**/*',intercept);t.on('response',response);t.on('request',lambda r:requests.append(urlparse(r.url).netloc+urlparse(r.url).path));t.on('pageerror',lambda e:errors.append(str(e)))
   r=t.goto('https://career-radar-eta.vercel.app'+route,wait_until='domcontentloaded');t.wait_for_timeout(1600);t.evaluate('document.fonts.ready');text=t.locator('body').inner_text();t.screenshot(path=str(out/f'current-{route[1:]}-{w}.png'),full_page=True)
   results.append({'route':route,'viewport':[w,h],'http':r.status,'title':t.title(),'text':text,'settings':settings,'hasClerkResource':any('clerk' in u for u in requests),'requests':requests,'blocked':blocked,'overflow':t.evaluate('document.documentElement.scrollWidth>innerWidth'),'errors':errors});print(route,w,'Clerk',results[-1]['hasClerkResource'],'settings',settings,'UI',text[:70],flush=True);c.close()
 b.close()
out.joinpath('current-auth-audit.json').write_text(json.dumps(results,indent=2))
