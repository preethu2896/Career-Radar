import asyncio,json,pathlib,datetime,sys
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
OUT=pathlib.Path('/workspace/shared/F0/f8-company-profile');BASE='https://career-radar-eta.vercel.app';NOW=datetime.datetime.now(datetime.timezone.utc)
def company(desc=True):return dict(id='controlled-company',identityKey='controlled',name='Controlled company — audit fixture',profilePath='/companies/controlled-company',description='Controlled source company overview.' if desc else None,industry='Controlled industry',city='Bengaluru',country='India',website=None,careerUrls=[],hasCareerPortal=True,logoUrl=None,cityAssociations=[],sourceRows=[],roles=[],openingCounts=[],verificationStatuses=[],identityReviewStatuses=[])
def job(i):return dict(id='controlled-role-'+str(i),company_id='controlled-company',company_name='Controlled company — audit fixture',company_slug='controlled-company',role_slug='controlled-role-'+str(i),title='Controlled source role '+str(i),location='Bengaluru',work_mode='Remote',employment_type='Full-time',salary=None,status='OPEN',has_verified_source=True,source_kind='OFFICIAL',last_checked_at=NOW.isoformat(),published_at=(NOW-datetime.timedelta(days=2)).isoformat() if i%2==0 else None,description='About the company\nControlled source company paragraph from the role.',application_url=None,source_url=None)
async def main():
 results=[]
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium')
  for mode,w,h in [('normal',1440,900),('normal',390,844),('missing-description',390,844),('empty',390,844),('jobs-error',390,844),('blocked-company',390,844),('blocked-jobs',390,844),('loading',390,844)]:
   c=await b.new_context(viewport=dict(width=w,height=h));t=await c.new_page();calls=[];errors=[]
   async def route(r):
    u=urlparse(r.request.url);q={k:v[0] for k,v in parse_qs(u.query).items()};a=q.get('action')
    if '/api/' in u.path:
     calls.append(q)
     if a=='company':
      if mode=='loading':await asyncio.sleep(2)
      value={'company':company(mode!='missing-description')} if mode!='blocked-company' else {'company':None,'code':'CATALOGUE_READS_BLOCKED'}
     elif a=='companies':value=dict(rows=[],total=0,nextCursor=None)
     elif a=='jobs':
      if mode=='jobs-error':await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
      value=dict(rows=[] if mode in ['empty','blocked-jobs'] else [job(i) for i in range(15)],total=0 if mode in ['empty','blocked-jobs'] else 18,nextCursor=None if mode in ['empty','blocked-jobs'] else 'controlled-next')
      if mode=='blocked-jobs':value['code']='CATALOGUE_READS_BLOCKED'
     elif a=='job':value={'job':job(0)}
     else:await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
     try:await r.fulfill(status=200,json=value)
     except:pass
    elif 'supabase.co' in u.netloc:await r.abort()
    else:await r.continue_()
   await c.route('**/*',route);t.on('pageerror',lambda e:errors.append(str(e)));await t.goto(BASE+'/companies/controlled-company',wait_until='domcontentloaded');await t.wait_for_timeout(600 if mode=='loading' else 1400);await t.evaluate('document.fonts.ready');await t.screenshot(path=str(OUT/f'audit-{mode}-{w}.png'),full_page=True);text=await t.locator('#discovery-main').inner_text();results.append(dict(mode=mode,viewport=[w,h],calls=list(calls),text=text[:3000],errors=errors,overflow=await t.evaluate('document.documentElement.scrollWidth>innerWidth')))
   if mode=='normal' and w==1440:
    before=len(calls);await t.get_by_role('button',name='Show more roles').click();await t.wait_for_timeout(400);results[-1]['moreRequests']=calls[before:]
   await c.close()
  await b.close()
 OUT.joinpath('audit-current.json').write_text(json.dumps(results,indent=2));print([(r['mode'],r['viewport'],[q.get('action') for q in r['calls']],r['overflow']) for r in results])
if __name__=='__main__':asyncio.run(main())
