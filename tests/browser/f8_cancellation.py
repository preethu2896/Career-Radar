from playwright.sync_api import sync_playwright
from urllib.parse import urlparse,parse_qs
from pathlib import Path
import json,sys
BASE=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:5278';LABEL=sys.argv[2] if len(sys.argv)>2 else 'local';OUT=Path('/workspace/shared/F0/f8-implementation')
# Reuse only controlled fixture factories, not the main verification runner.
ns={'__file__':str(Path(__file__).with_name('f8_profile.py'))};exec(Path(__file__).with_name('f8_profile.py').read_text().split('with sync_playwright()')[0],ns);company=ns['company'];row=ns['row'];checks=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for phase in ['company','jobs','overview']:
  c=b.new_context(viewport=dict(width=390,height=844));t=c.new_page();held=[];fail=[];calls=[];errors=[]
  def route(r):
   u=urlparse(r.request.url);q={k:v[0] for k,v in parse_qs(u.query).items()};a=q.get('action')
   if '/api/' in u.path or 'catalogue.test.invalid' in u.netloc:
    calls.append(q)
    if (phase=='company' and a=='company') or (phase=='jobs' and a=='jobs' and q.get('query')) or (phase=='overview' and a=='job'):
     held.append(r);return
    if a=='company':v={'company':company('overview' if phase=='overview' else 'normal')}
    elif a=='jobs':v={'rows':[row(i) for i in range(15)],'total':18,'nextCursor':'known-next'}
    elif a=='company_facets':v={'locations':[],'industries':[]}
    elif a=='companies':v={'rows':[],'total':0,'nextCursor':None}
    else:v={'job':None}
    r.fulfill(status=200,json=v)
   elif 'supabase.co' in u.netloc:r.abort()
   else:r.continue_()
  c.route('**/*',route);t.on('requestfailed',lambda r:fail.append(r.url));t.on('pageerror',lambda e:errors.append(str(e)));t.goto(BASE+'/companies/controlled-company')
  if phase=='jobs':
   t.locator('.role-card').first.wait_for();q=t.get_by_label('Search company roles',exact=True);q.fill('Alpha');t.wait_for_timeout(550);ck(len(held)==1,'first search in flight');q.fill('Beta');t.wait_for_timeout(550);ck(any('query=Alpha' in u for u in fail),'superseded jobs aborted');ck(len(held)==2,'one replacement search');held[-1].fulfill(status=200,json={'rows':[{**row(1),'title':'Replacement result'}],'total':1,'nextCursor':None});t.get_by_text('Replacement result',exact=True).wait_for();ck(t.locator('.role-card').count()==1,'latest results only');ck(t.locator('.career-card').count()==1,'access card stable during search')
  else:
   for _ in range(100):
    if held:break
    t.wait_for_timeout(30)
   ck(bool(held),phase+' in flight');t.locator('.cr-market-tabs a[href="/companies"]').click();t.wait_for_url(BASE+'/companies');t.wait_for_timeout(300);ck(any(('action=company' in u if phase=='company' else 'action=job&' in u or 'action=job%' in u) for u in fail),phase+' abort on unmount');ck(t.locator('.f8-profile').count()==0,phase+' no stale view')
  ck(not errors,phase+' no JS errors');
  for r in held:
   try:r.abort()
   except:pass
  c.unroute_all(behavior='wait');c.close()
 b.close()
OUT.joinpath(LABEL+'-cancellation.json').write_text(json.dumps(checks,indent=2));print(LABEL,len(checks),'cancellation checks passed')
