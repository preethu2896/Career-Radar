"""Read-only deployed-shell audit. All catalogue/auth API requests are intercepted."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse,parse_qs
from pathlib import Path
from datetime import datetime,timezone,timedelta
import json
OUT=Path('/workspace/shared/F0/f6-job-details/audit');OUT.mkdir(parents=True,exist_ok=True)
BASE='https://career-radar-eta.vercel.app';PATH='/jobs/source-company/source-role'
now=datetime.now(timezone.utc)
def record(i='one'):
 return dict(id='controlled-'+i,company_id='controlled-company',company_slug='source-company',role_slug='source-role' if i=='one' else 'other-role',company_name='Source company — controlled placeholder',title='Job title from source',location='Source location',work_mode='Hybrid',employment_type='Full-time',experience_requirement='Source experience requirement',education_requirement=None,graduation_requirement=None,marks_requirement=None,salary=None,skills=['Source skill'],description='Responsibilities\n[Employer-provided responsibilities placeholder.]\nRequirements\n[Employer-provided requirements placeholder.]\nAbout the company\n[Source company overview placeholder.]',published_at=(now-timedelta(days=3)).isoformat(),last_checked_at=now.isoformat(),first_seen_at=now.isoformat(),status='OPEN',source_kind='OFFICIAL',has_verified_source=True,feed_board_id='controlled-source',application_url=None,source_url=None,contact_email=None,contact_source_url=None,company_profile_path='/companies/india/source-location/source-company')
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h in [(1440,900),(390,844),(320,568)]:
  for mode in (['default','missing','unavailable','error','loading','related-error'] if w!=320 else ['default']):
   t=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=2 if w<500 else 1,is_mobile=w<500,has_touch=w<500);calls=[];errors=[]
   def route(r):
    u=r.request.url;q={k:v[0] for k,v in parse_qs(urlparse(u).query).items()}
    if '/api/' in urlparse(u).path or 'supabase.co' in u:
     calls.append(q)
     if q.get('action')=='facets':r.fulfill(status=200,json=dict(companies=[],featured=[],total=0,locations=[]))
     elif q.get('action')=='job':
      if mode=='loading':r.abort();return
      if mode=='error':r.fulfill(status=503,json={'error':'Controlled catalogue unavailable'});return
      j=record()
      if mode=='missing':
       for k in ['published_at','location','employment_type','work_mode','experience_requirement','description']:j[k]=None
       j['skills']=[]
      r.fulfill(status=200,json={'job':None if mode=='unavailable' else j})
     elif q.get('action')=='jobs':r.fulfill(status=503 if mode=='related-error' else 200,json={'error':'Controlled failure'} if mode=='related-error' else dict(rows=[record('two')],total=1,postedCounts={},nextCursor=None))
     else:r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'})
    elif urlparse(u).netloc!=urlparse(BASE).netloc:r.fulfill(status=503,json={'code':'EXTERNAL_API_BLOCKED'})
    else:r.continue_()
   t.route('**/*',route);t.on('pageerror',lambda e:errors.append(str(e)))
   if mode=='loading':t.add_init_script("const read=window.fetch;window.fetch=(input,init)=>new URL(typeof input==='string'?input:(input.url||input.href),location.origin).searchParams.get('action')==='job'?new Promise(()=>{}):read(input,init)")
   t.goto(BASE+PATH,wait_until='domcontentloaded');t.evaluate('document.fonts.ready')
   if mode=='loading':t.get_by_label('Loading role',exact=True).wait_for()
   elif mode=='error':t.get_by_role('button',name='Try again',exact=True).first.wait_for()
   elif mode=='unavailable':t.get_by_text('This role is unavailable.',exact=True).wait_for()
   else:t.locator('.sf-role-title h1').wait_for();t.wait_for_timeout(400)
   m=dict(width=w,height=h,mode=mode,calls=calls.copy(),jsErrors=errors,overflow=t.evaluate('document.documentElement.scrollWidth-innerWidth'))
   if mode in ['default','missing']:
    text=t.locator('.sf-role-detail').inner_text();m['checkedLabelsVisible']='Last checked' in text or 'checked on' in text;m['companyOverviewDisplayed']='[Source company overview placeholder.]' in text
   t.screenshot(path=str(OUT/f'existing-{mode}-{w}.png'),full_page=True)
   if mode=='default' and w==1440:
    m['coldActions']=[c.get('action') for c in calls]
    before=len(calls);t.goto(BASE+PATH,wait_until='domcontentloaded');t.locator('.sf-role-title h1').wait_for();t.wait_for_timeout(400);m['reloadActions']=[c.get('action') for c in calls[before:]]
    t.locator('.sf-role-title a').click();t.wait_for_timeout(300);before=len(calls);t.go_back();t.locator('.sf-role-title h1').wait_for();t.wait_for_timeout(400);m['sameContextReturnActions']=[c.get('action') for c in calls[before:]]
   results.append(m);t.close()
 b.close()
OUT.joinpath('existing-audit.json').write_text(json.dumps(results,indent=2));print('Existing deployed shell captured with intercepted structural records; no live API access.',len(results),'captures')
