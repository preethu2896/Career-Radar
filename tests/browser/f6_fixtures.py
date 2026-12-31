import asyncio,json,datetime
from urllib.parse import urlparse,parse_qs
USER='00000000-0000-4000-a000-000000000001'
ROLE='/jobs/controlled-employer/controlled-role'
APP='https://application.test.invalid/controlled'
NOW=datetime.datetime.now(datetime.timezone.utc)
def row(i=0,mode='normal'):
 d=dict(id='00000000-0000-4000-a000-'+str(i+6).zfill(12),company_id='controlled-company',company_slug='controlled-employer',role_slug='controlled-role' if not i else 'controlled-role-'+str(i),company_name='Controlled employer — not a live listing',title='Controlled job title — browser fixture' if not i else 'Controlled related role '+str(i),location='Bengaluru',work_mode='Hybrid',employment_type='Full-time',experience_requirement='Controlled source experience requirement',education_requirement=None,graduation_requirement=None,marks_requirement=None,salary=None,skills=['Controlled skill'],description='About the role\nControlled source role paragraph for browser verification only.\nResponsibilities\n- Controlled source duty one.\n- Controlled source duty two.\nRequirements\n- Controlled source requirement.\nAbout the company\nControlled company source overview, retained without another company request.',application_instructions=None,application_url=None,source_url=None,contact_email=None,contact_source_url=None,source_kind='OFFICIAL',status='OPEN',has_verified_source=True,feed_board_id='controlled-source',published_at=(NOW-datetime.timedelta(days=3)).isoformat(),first_seen_at=NOW.isoformat(),last_checked_at=NOW.isoformat(),company_profile_path='/jobs/india/bengaluru/controlled-employer')
 if mode=='long':d['title']='Controlled exceptionally long source role title with multiple responsibilities and a long uninterruptedwordforresponsiveverification';d['description']=d['description'].split('About the company')[0]+'\n'.join('Controlled source paragraph '+str(i)+'. This browser fixture verifies natural reading and scrolling without representing a real job description.' for i in range(30))+'\nAbout the company\nControlled company source overview.'
 if mode=='missing':
  for k in ['location','work_mode','employment_type','published_at','salary','description','experience_requirement']:d[k]=None
  d['skills']=[]
 if mode=='future':d['published_at']=(NOW+datetime.timedelta(days=1)).isoformat()
 if mode=='invalid':d['published_at']='invalid'
 if mode=='stale':d['last_checked_at']=(NOW-datetime.timedelta(days=5)).isoformat()
 return d
PROFILE=dict(id=USER,first_name='Controlled',last_name='User',career_stage='Professional',experience_level='1-3 years',target_roles=[],skills=[],preferred_cities=[],work_preferences=[],industries=[],onboarding_complete=True)
SESSION=dict(access_token='controlled-access-token',refresh_token='controlled-refresh-token',token_type='bearer',expires_in=3600,expires_at=int(NOW.timestamp())+3600,user=dict(id=USER,email='controlled@example.invalid',aud='authenticated',app_metadata={},user_metadata={},created_at=NOW.isoformat()))
async def setup(browser,w,h,dpr=1,mode='normal',auth=False,access='free'):
 c=await browser.new_context(viewport={'width':w,'height':h},device_scale_factor=dpr,is_mobile=w<500,has_touch=w<500)
 if auth:
  await c.add_init_script('localStorage.setItem("sb-controlled-auth-auth-token",'+json.dumps(json.dumps(SESSION))+')')
 t=await c.new_page();ctl=dict(mode=mode,access=access,profileComplete=True,calls=[],accessCalls=[],authCalls=[],errors=[],bad=[],aborted=[],delayJob=0,delayRelated=0)
 async def route(r):
  u=r.request.url;p=urlparse(u);q={k:v[0] for k,v in parse_qs(p.query).items()};body={}
  if r.request.method=='POST':
   try:body=r.request.post_data_json or {}
   except:pass
  if '/api/' in p.path or 'catalogue.test.invalid' in u:
   ctl['calls'].append(q)
   if q.get('action')=='job':
    await asyncio.sleep(ctl['delayJob'])
    if ctl['mode']=='error':await r.fulfill(status=503,json={'error':'Controlled failure'});return
    if ctl['mode']=='blocked':value={'job':None,'code':'CATALOGUE_READS_BLOCKED'}
    else:value={'job':None if ctl['mode']=='unavailable' else row(mode=ctl['mode'])}
   elif q.get('action')=='jobs':
    if q.get('exclude'):
     await asyncio.sleep(ctl['delayRelated'])
     if ctl['mode']=='related-error':await r.fulfill(status=503,json={'error':'Controlled related failure'});return
     value=dict(rows=[] if ctl['mode']=='related-empty' else [row(1)],total=0 if ctl['mode']=='related-empty' else 1,nextCursor=None,postedCounts={})
    else:value=dict(rows=[row(i) for i in range(24)],total=26,nextCursor='controlled-next-page',postedCounts={})
   elif q.get('action')=='facets':value=dict(companies=[],featured=[],total=0,locations=[])
   else:await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
   try:await r.fulfill(status=200,json=value)
   except:pass
  elif 'supabase.co' in p.netloc:
   if '/functions/v1/catalogue' in p.path:
    ctl['accessCalls'].append(body)
    if ctl['access']=='error':await r.fulfill(status=503,json={'error':'Controlled access unavailable'});return
    unlocked=ctl['access'] in ['unlocked','paid'] or bool(body.get('consume'))
    remaining=0 if ctl['access'] in ['exhausted','unlocked','paid'] else 2 if body.get('consume') else 3
    await r.fulfill(status=200,json=dict(paid=ctl['access']=='paid',remaining=remaining,unlocked=unlocked,urls=[dict(label='Apply',url=APP)] if unlocked else []))
   elif '/auth/v1/' in p.path:
    ctl['authCalls'].append(dict(path=p.path,method=r.request.method))
    if 'logout' in p.path:await r.fulfill(status=204);return
    await r.fulfill(status=200,json=SESSION if '/token' in p.path else SESSION['user'])
   elif '/rest/v1/profiles' in p.path:await r.fulfill(status=200,json={**PROFILE,'onboarding_complete':ctl['profileComplete']})
   elif '/functions/v1/account-settings' in p.path:await r.fulfill(status=200,json=dict(email='controlled@example.invalid',passwordEnabled=True,providers=['email'],productUpdates=False,membership=dict(paid=False,paidUntil=None,remaining=3,purchasingEnabled=False)))
   else:await r.fulfill(status=200,json=[])
  else:await r.continue_()
 await c.route('**/*',route);t.on('pageerror',lambda e:ctl['errors'].append(str(e)));t.on('requestfailed',lambda r:ctl['aborted'].append(r.url) if '/api/' in r.url else None);t.on('response',lambda r:ctl['bad'].append([r.status,r.url]) if r.status>=400 and '/api/' not in r.url and 'supabase.co' not in r.url else None)
 return c,t,ctl
