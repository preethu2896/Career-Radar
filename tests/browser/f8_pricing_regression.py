from playwright.sync_api import sync_playwright
from pathlib import Path
import json
checks=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for path in ['/pricing','/']:
  for w,h in [(1440,900),(390,844),(320,568)]:
   c=b.new_context(viewport=dict(width=w,height=h));t=c.new_page();t.route('**/api/**',lambda r:r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'}));t.route('**/*.supabase.co/**',lambda r:r.abort());t.goto('https://career-radar-eta.vercel.app'+path);t.locator('.pass-pro').wait_for();ck(t.get_by_role('radio',name='30 days',exact=True).is_checked(),path+str(w)+' default');ck(t.locator('.pass-pro button').is_disabled(),path+str(w)+' purchasing disabled');ck(t.locator('.pass-pair article').count()==2,path+str(w)+' two cards');ck(not t.locator('select[aria-label*=region i]').count(),path+str(w)+' no region');
   for d,price in [('7','$3.99'),('30','$9.99'),('90','$19.99')]:t.get_by_role('radio',name=d+' days',exact=True).check();ck(t.locator('.pass-pro .pass-amount strong').inner_text()==price,path+str(w)+' '+price)
   ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),path+str(w)+' no overflow');ck(t.locator('.cr-end').count()==1,path+str(w)+' global footer');c.close()
 b.close()
Path('/workspace/shared/F0/f8-implementation/hosted-pricing.json').write_text(json.dumps(checks,indent=2));print(len(checks),'hosted pricing regression checks passed')
