import sys,json,datetime
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parent));from f6_fixtures import SESSION,USER,PROFILE
BASE=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:5278';LABEL=sys.argv[2] if len(sys.argv)>2 else 'local';OUT=Path('/workspace/shared/F0/f8-implementation');checks=[];traces=[];NOW=datetime.datetime.now(datetime.timezone.utc)
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
def company(mode='normal'):
 return dict(id='controlled-company',name='Company name' if mode!='long' else 'A deliberately long company name for technology research and international operations',description=None if mode in ['missing','overview'] else 'Source-provided company information appears here. This controlled paragraph demonstrates the reading layout and is not a factual description of an employer.'+ ('\n\nSource company paragraph for controlled browser verification. '*60 if mode=='long' else ''),industry=None if mode=='missing' else 'Source industry',city=None if mode=='missing' else 'Bengaluru',country=None if mode=='missing' else 'India',website=None if mode=='missing' else 'https://example.org',logoUrl=None if mode=='missing' else '/company-logos/atlan.png',careerUrls=[],cityAssociations=[],sourceRows=[],roles=[],openingCounts=[],verificationStatuses=[],identityReviewStatuses=[],profilePath='/companies/controlled-company')
def row(i=0,mode='normal'):
 return dict(id='controlled-role-'+str(i),company_id='controlled-company',company_slug='controlled-employer',role_slug='role-'+str(i),company_name='Company name',title='Source role title '+str(i+1).zfill(2) if i!=2 else 'A long source-supplied role title spanning multiple responsibilities',location=None if mode=='missing' else 'Source location',work_mode=None if mode=='missing' else 'Remote',employment_type=None if mode=='missing' else 'Full-time',salary=None,published_at=(NOW-datetime.timedelta(days=2)).isoformat() if i%3==0 else None,last_checked_at=NOW.isoformat(),status='OPEN',source_kind='OFFICIAL',has_verified_source=True,description='Responsibilities\nControlled source role paragraph.',application_url=None,source_url=None,contact_email=None,contact_source_url=None)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 def setup(w,h,dpr=1,mode='normal',access=None):
  c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,is_mobile=w<500,has_touch=w<500)
  if access:c.add_init_script('localStorage.setItem("sb-controlled-auth-auth-token",'+json.dumps(json.dumps(SESSION))+')')
  t=c.new_page();ctl=dict(mode=mode,calls=[],accessCalls=[],errors=[],failed=[],delay=0,companyDelay=0,detailDelay=0)
  def intercept(r):
   u=urlparse(r.request.url);q={k:v[0] for k,v in parse_qs(u.query).items()}
   if '/api/' in u.path or 'catalogue.test.invalid' in u.netloc:
    ctl['calls'].append(q);a=q.get('action');m=ctl['mode']
    if a=='company':
     if ctl['companyDelay']:t.wait_for_timeout(ctl['companyDelay'])
     v={'company':company(m)}
     if m=='blocked-company':v={'company':None,'code':'CATALOGUE_READS_BLOCKED'}
     if m=='null':v={'company':None}
    elif a=='jobs':
     if ctl['delay']:t.wait_for_timeout(ctl['delay'])
     if m=='expired' and q.get('cursor'):r.fulfill(status=400,json={'error':'expired'});return
     if m=='http-error':r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
     v={'rows':[row(i,m) for i in (range(15,18) if q.get('cursor') else range(15))],'total':18,'nextCursor':None if q.get('cursor') else 'known-next'}
     if m=='unknown':v.pop('total')
     if m=='zero':v={'rows':[],'total':0,'nextCursor':None}
     if m=='blocked':v={'rows':[],'total':0,'code':'CATALOGUE_READS_BLOCKED'}
     if m=='malformed':v={'rows':[{}],'total':0}
     if m=='reset' and q.get('cursor'):v['cursorReset']=True
    elif a=='job':
     if ctl['detailDelay']:t.wait_for_timeout(ctl['detailDelay'])
     v={'job':None if m=='missing' else {**row(0),'description':'About the company\nControlled source overview from a role.\nResponsibilities\nSource role words.'}}
    else:r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
    try:r.fulfill(status=200,json=v)
    except:pass
   elif 'supabase.co' in u.netloc:
    if u.path.endswith('/functions/v1/catalogue'):
     ctl['accessCalls'].append(r.request.post_data_json)
     if access=='failure':r.fulfill(status=503,json={'error':'Controlled access failure'});return
     if access=='checking':t.wait_for_timeout(2000)
     v=dict(paid=access in ['paid','unavailable'],unlocked=access in ['paid','unavailable'],remaining=3,urls=[dict(label='Open career website',url='https://career-access.test.invalid/authorized')] if access=='paid' else [])
     r.fulfill(status=200,json=v)
    elif u.path.startswith('/rest/v1/candidate_profiles'):r.fulfill(status=200,json=PROFILE)
    elif u.path.startswith('/auth/v1/user'):r.fulfill(status=200,json=SESSION['user'])
    elif u.path.startswith('/auth/v1/token'):r.fulfill(status=200,json=SESSION)
    else:r.fulfill(status=200,json=[])
   else:r.continue_()
  c.route('**/*',intercept);t.on('pageerror',lambda e:ctl['errors'].append(str(e)));return c,t,ctl
 def ready(t,url='/companies/controlled-company'):t.goto(BASE+url);t.locator('.f8-profile .role-card').first.wait_for();t.evaluate('document.fonts.ready')
 def shot(t,name):
  t.locator('.cr-end-art').scroll_into_view_if_needed();t.wait_for_function('()=>[...document.querySelectorAll(".cr-end-art img")].every(e=>e.complete&&e.naturalWidth>0)');t.evaluate('scrollTo(0,0)');t.screenshot(path=str(OUT/f'{LABEL}-{name}.png'),full_page=True)
 for w,h,dpr in [(1920,1080,1),(1440,900,1),(1280,800,1),(768,1024,2),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]:
  c,t,ctl=setup(w,h,dpr);ready(t);ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} no overflow');ck(t.locator('.f8-profile .role-card').count()==15,f'{w} fifteen cards');ck(t.locator('.career-card').count()==1,f'{w} one career card');ck(t.locator('.f8-profile canvas').count()==0,f'{w} no canvas');ck(t.locator('.cr-market-tabs [aria-current=page]').inner_text()=='Companies',f'{w} Companies active');ck(not t.locator('.f8-profile a[href*="career-access.test"]').count(),f'{w} no public protected URL');ck(not any(x.get('action')=='companies' for x in ctl['calls']),f'{w} no related request');ck(len(ctl['calls'])==2,f'{w} two cold requests');ck('Checked' not in t.locator('.f8-profile').inner_text(),f'{w} no visible Checked date');ck('Structural preview' not in t.locator('.f8-profile').inner_text(),f'{w} no preview labels');
  rect=t.locator('.career-card').bounding_box();role=t.locator('.role-card').first.bounding_box();overview=t.locator('.overview').bounding_box()
  if w<=900:ck(overview['y']<rect['y']<role['y'],f'{w} original mobile order')
  else:ck(abs(rect['width']-312)<1,f'{w} 312px sidebar')
  shot(t,f'profile-{w}x{h}');t.locator('.company-identity').screenshot(path=str(OUT/f'{LABEL}-identity-{w}.png'));t.locator('.role-card').first.screenshot(path=str(OUT/f'{LABEL}-role-{w}.png'))
  t.get_by_label('Next page',exact=True).click();t.get_by_role('button',name='Page 2',exact=True).wait_for();t.wait_for_function('()=>document.querySelectorAll(".role-card").length===3');ck(t.get_by_label('Next page',exact=True).is_disabled(),f'{w} end');n=len(ctl['calls']);t.get_by_label('Previous page',exact=True).click();t.wait_for_function('()=>document.querySelectorAll(".role-card").length===15');ck(len(ctl['calls'])==n,f'{w} cached page no request');t.go_back();t.wait_for_function('()=>document.querySelectorAll(".role-card").length===3');ck(t.get_by_role('button',name='Page 2',exact=True).get_attribute('aria-current')=='page',f'{w} browser back');t.go_forward();t.wait_for_function('()=>document.querySelectorAll(".role-card").length===15');ck(not ctl['errors'],f'{w} no JS errors');traces.append(dict(viewport=[w,h],calls=ctl['calls'],geometry=dict(career=rect,role=role)));c.close()
 for mode in ['long','missing','overview','zero','unknown','blocked','malformed','http-error','blocked-company','null']:
  for w,h in [(1440,900),(390,844),(320,568)]:
   c,t,ctl=setup(w,h,2 if w<500 else 1,mode=mode);t.goto(BASE+'/companies/controlled-company')
   if mode in ['blocked','malformed','http-error']:t.get_by_text('We couldn’t load roles.',exact=True).wait_for();ck('No available roles' not in t.locator('.f8-profile').inner_text(),f'{w} {mode} failure not empty');ctl['mode']='normal';n=len(ctl['calls']);t.locator('.open-roles button',has_text='Try again').click();t.locator('.role-card').first.wait_for();ck(len(ctl['calls'])==n+1,f'{w} {mode} retry jobs only')
   elif mode=='blocked-company':t.get_by_text('We couldn’t load this company.',exact=True).wait_for();ck('Company not found.' not in t.locator('.f8-profile').inner_text(),f'{w} blocked company not absent')
   elif mode=='null':t.get_by_text('Company not found.',exact=True).wait_for()
   elif mode=='zero':t.get_by_text('No available roles listed.',exact=True).wait_for();ck('0 open roles' in t.locator('.identity-meta').inner_text(),f'{w} zero supported')
   else:
    t.locator('.role-card').first.wait_for()
    if mode=='overview':t.get_by_text('Controlled source overview from a role.',exact=False).wait_for();ck(len(ctl['calls'])==3,f'{w} fallback one detail')
    if mode=='unknown':ck('open roles' not in t.locator('.identity-meta').inner_text(),f'{w} unknown count omitted')
    if mode=='missing':ck(t.locator('.overview,.company-details').count()==0,f'{w} missing panels omitted')
    if mode=='long':t.get_by_role('button',name='Read full overview').click();ck(t.get_by_role('button',name='Show less').get_attribute('aria-expanded')=='true',f'{w} source expansion')
   t.evaluate('document.fonts.ready');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {mode} no overflow');shot(t,f'{mode}-{w}');ck(not ctl['errors'],f'{w} {mode} no errors');c.close()
 # Request efficiency and truthful cursor recovery.
 c,t,ctl=setup(390,844,3);ready(t);n=len(ctl['calls']);q=t.get_by_label('Search company roles',exact=True);q.fill('Eng');q.fill('Engineer');q.fill('Engineering');t.wait_for_timeout(550);t.locator('.role-card').first.wait_for();ck(len(ctl['calls'])==n+1,'rapid typing one request');n=len(ctl['calls']);q.press('Enter');t.get_by_label('Search roles',exact=True).click();t.wait_for_timeout(500);ck(len(ctl['calls'])==n,'Enter and arrow no duplicate');t.get_by_label('Workplace',exact=True).select_option('Remote');t.wait_for_timeout(550);ck(ctl['calls'][-1].get('workMode')=='Remote','workplace scoped');ck(ctl['calls'][-1].get('companyId')=='controlled-company','company always pinned');t.get_by_label('Sort company roles',exact=True).select_option('checked');t.wait_for_timeout(550);ck(ctl['calls'][-1].get('sort')=='checked','sort supported');traces.append(dict(efficiency=ctl['calls']));c.close()
 for mode in ['expired','reset']:
  c,t,ctl=setup(390,844,mode=mode);ready(t);t.get_by_label('Next page',exact=True).click();t.get_by_text('This page is no longer available.',exact=True).wait_for();ck(t.locator('.role-card').count()==0,mode+' no stale page');ctl['mode']='normal';t.get_by_role('button',name='Return to first page').click();t.locator('.role-card').first.wait_for();ck('page=2' not in t.url,mode+' explicit first-page recovery');c.close()
 c,t,ctl=setup(390,844);t.goto(BASE+'/companies/controlled-company?page=9');t.get_by_text('This page is no longer available.',exact=True).wait_for();ck(len([x for x in ctl['calls'] if x.get('action')=='jobs'])==0,'unknown history no intermediate fetch');c.close()
 if LABEL=='local':
  for access in ['free','paid','unavailable','failure','checking']:
   c,t,ctl=setup(390,844,access=access);ready(t);t.wait_for_timeout(300 if access=='checking' else 700)
   text=t.locator('.career-card').inner_text()
   if access=='paid':ck(t.locator('.career-card a[href^="https://career-access.test.invalid/"]').count()==1,'authorized career private URL');ck(len(ctl['accessCalls'])==1,'single company access check')
   elif access=='unavailable':ck('Career website unavailable' in text,'authorized no URLs unavailable')
   elif access=='failure':ck('We couldn’t check access.' in text,'access failure retry')
   elif access=='free':ck('Pro access — coming soon' in text,'free paid-only no unlock');ck(t.locator('.career-card a[href^="http"]').count()==0,'free no protected URL')
   else:ck('Checking' in text,'access checking')
   shot(t,'access-'+access);t.wait_for_timeout(2100 if access=='checking' else 0);ck(all(x.get('kind')=='company' and not x.get('consume') for x in ctl['accessCalls']),'company never consumes job unlock');c.close()
 b.close()
OUT.joinpath(LABEL+'-verification.json').write_text(json.dumps(dict(checks=checks,traces=traces),indent=2));print(LABEL,len(checks),'checks passed')
