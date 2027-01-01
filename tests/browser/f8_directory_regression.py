# Same F7 assertions; retain exact request-count checks with additional settlement time under hosted browser load.
import asyncio,json,pathlib,sys,datetime
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
BASE=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:5273';LABEL=sys.argv[2] if len(sys.argv)>2 else 'local';OUT=pathlib.Path('/workspace/shared/F0/f7-implementation');checks=[];traces=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
def row(i):
 return dict(id='controlled-'+str(i),identityKey='controlled-'+str(i),name='Controlled company '+str(i) if i!=3 else 'A deliberately long controlled company name for source information and international research',industry='Software' if i%3==0 else None,city='Bengaluru' if i%2==0 else None,country='India' if i%2==0 else None,description='Controlled source company description for browser testing only.' if i%3==0 else None,liveJobCount=4 if i%4==0 else None,cityAssociations=[],sourceRows=[],roles=[],openingCounts=[],careerUrls=[],website=None,verificationStatuses=[],identityReviewStatuses=[],profilePath='/companies/controlled-'+str(i),logoUrl='/company-logos/atlan.png' if i==0 else None)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium')
  async def setup(w,h,dpr=1,mode='normal'):
   c=await b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,is_mobile=w<500,has_touch=w<500);t=await c.new_page();ctl=dict(mode=mode,calls=[],aborted=[],errors=[],delay=0,suggestions=0)
   async def intercept(r):
    u=urlparse(r.request.url);q={k:v[0] for k,v in parse_qs(u.query).items()}
    if '/api/' in u.path or 'catalogue.test.invalid' in u.netloc:
     ctl['calls'].append(q);a=q.get('action')
     if a=='company_facets':v=dict(total=30,added=12,locations=['Bengaluru','Mumbai'],industries=['Software','Research'])
     elif a=='companies':
      await asyncio.sleep(ctl['delay'])
      if ctl['mode']=='http-error':await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
      if ctl['mode']=='expired' and q.get('cursor'):await r.fulfill(status=400,json={'error':'expired'});return
      if ctl['mode']=='blocked':v=dict(rows=[],total=0,code='CATALOGUE_READS_BLOCKED')
      elif ctl['mode']=='malformed':v=dict(rows=[{'name':'bad'}],total=1)
      elif ctl['mode']=='empty':v=dict(rows=[],total=0,nextCursor=None)
      elif ctl['mode']=='reset' and q.get('cursor'):v=dict(rows=[row(i) for i in range(24)],total=30,cursorReset=True)
      else:
       rows=[row(i) for i in (range(24,30) if q.get('cursor') else range(24))]
       if ctl['mode']=='missing':rows=[dict(id='missing',name='Only supplied name',logoUrl='/company-logos/does-not-exist.png',cityAssociations=[])];v=dict(rows=rows,nextCursor=None)
       elif ctl['mode']=='invalid-count':v=dict(rows=[{**row(0),'liveJobCount':None},{**row(1),'liveJobCount':-1},{**row(2),'liveJobCount':0}],total=3,nextCursor=None)
       else:v=dict(rows=rows,total=30,nextCursor=None if q.get('cursor') else 'controlled-page-two')
     elif a=='company':v=dict(company=row(0))
     elif a=='jobs':v=dict(rows=[],total=0,nextCursor=None,postedCounts={})
     else:await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
     try:await r.fulfill(status=200,json=v)
     except:pass
    elif 'supabase.co' in u.netloc:await r.abort()
    elif u.path=='/data/company-search-options.json':ctl['suggestions']+=1;await r.fulfill(status=200,json=dict(names=['Controlled company 0','Controlled company 1'],industries=['Software'],locations=['Bengaluru']))
    else:await r.continue_()
   await c.route('**/*',intercept);t.on('pageerror',lambda e:ctl['errors'].append(str(e)));t.on('requestfailed',lambda r:ctl['aborted'].append(r.url) if '/api/' in r.url else None);return c,t,ctl
  async def ready(t,path='/companies'):
   await t.goto(BASE+path,wait_until='domcontentloaded');await t.locator('.company-grid:not(.skeleton-grid) .directory-card').first.wait_for();await t.evaluate('document.fonts.ready')
  async def shot(t,name,full=True):
   if full:
    await t.locator('.cr-end-art').scroll_into_view_if_needed();await t.wait_for_function("() => Array.from(document.querySelectorAll('.cr-end-art img')).every(e=>e.complete&&e.naturalWidth)");await t.evaluate('scrollTo(0,0)')
   await t.screenshot(path=str(OUT/f'{LABEL}-{name}.png'),full_page=full)
  for w,h,dpr in [(1920,1080,1),(1440,900,1),(1280,800,1),(768,1024,2),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]:
   c,t,ctl=await setup(w,h,dpr);await ready(t);ck(await t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} no overflow');ck(await t.locator('.directory-card').count()==24,f'{w} page size24');ck(await t.locator('.company-grid').evaluate('e=>getComputedStyle(e).gridTemplateColumns.split(" ").length')==(3 if w>1000 else 2 if w>600 else 1),f'{w} correct grid');ck(await t.locator('.directory-intro h1').inner_text()=='Look beyond the familiar.',f'{w} approved heading');ck(await t.locator('.cr-market-tabs [aria-current=page]').inner_text()=='Companies',f'{w} accepted nav');ck(await t.locator('.directory-search input').evaluate('e=>getComputedStyle(e).fontSize')=='16px',f'{w} search16');ck(await t.locator('.directory-controls button').evaluate_all('es=>es.every(e=>e.getBoundingClientRect().height>=44)'),f'{w} controls44');ck(await t.locator('.directory-card a[href^="http"]').count()==0,f'{w} internal destinations');ck('preview' not in (await t.locator('.companies-directory').inner_text()).lower(),f'{w} no preview labels');ck([q['action'] for q in ctl['calls']]==['company_facets','companies'],f'{w} two initial requests no N+1');ck(await t.locator('.role-count').count()==6,f'{w} supplied counts only');await shot(t,f'full-{w}x{h}');await shot(t,f'viewport-{w}x{h}',False);await t.locator('.directory-card').first.screenshot(path=str(OUT/f'{LABEL}-card-{w}.png'))
   inp=t.get_by_label('Search companies',exact=True);await inp.fill('Controlled');await t.get_by_role('listbox').wait_for();ck(await t.locator('[role=listbox] [role=option]').count()>0,f'{w} autocomplete');await inp.press('ArrowDown');ck(await inp.get_attribute('aria-activedescendant') is not None,f'{w} keyboard suggestions');await shot(t,f'autocomplete-{w}',False);await inp.press('Escape');await inp.fill('');await t.wait_for_timeout(1000)
   await t.get_by_role('button',name='Filters',exact=True).click();before=len(ctl['calls']);await t.get_by_label('Company location',exact=True).fill('Bengaluru');await t.get_by_label('Company industry').select_option('Software');await t.wait_for_timeout(1000);ck(len(ctl['calls'])==before,f'{w} drafts zero requests');await shot(t,f'filters-{w}',False);await t.get_by_role('button',name='Cancel',exact=True).click();ck('city=' not in t.url,f'{w} cancel no commit');await t.wait_for_function("() => document.activeElement===document.querySelector('.directory-controls button')");ck(True,f'{w} focus restored');await t.get_by_role('button',name='Filters',exact=True).click();ck(await t.get_by_label('Company location',exact=True).input_value()=='',f'{w} reopen committed state');await t.get_by_label('Company location',exact=True).fill('Bengaluru');await t.get_by_label('Company industry').select_option('Software');before=len(ctl['calls']);await t.get_by_role('button',name='Apply filters',exact=True).click();
   for _ in range(100):
    if len(ctl['calls'])>before:break
    await t.wait_for_timeout(30)
   print('Apply timing',w,'before',before,'after',len(ctl['calls']),'new',ctl['calls'][before:],flush=True)
   await t.wait_for_timeout(200);ck(len(ctl['calls'])==before+1,f'{w} single Apply request');ck('city=Bengaluru' in t.url and 'industry=Software' in t.url,f'{w} URL filters');await t.get_by_role('button',name='Remove Bengaluru',exact=True).click();await t.wait_for_timeout(1000);ck('city=' not in t.url,f'{w} removable chip');await t.get_by_label('Sort companies').select_option('name');await t.wait_for_timeout(1000);ck('sort=name' in t.url,f'{w} sort URL');await t.get_by_role('button',name='Next page',exact=True).click();await t.get_by_role('button',name='Page 2',exact=True).wait_for();await t.wait_for_timeout(100);ck(await t.locator('.directory-card').count()==6,f'{w} page2 replaces rows');before=len(ctl['calls']);await t.go_back();await t.get_by_role('button',name='Page 1',exact=True).wait_for();await t.wait_for_timeout(1000);ck(await t.locator('.directory-card').count()==24,f'{w} Back page1');await t.go_forward();await t.wait_for_timeout(300);ck(await t.locator('.directory-card').count()==6,f'{w} Forward page2');ck(len(ctl['calls'])==before,f'{w} cached navigation0');await t.locator('.company-pagination').screenshot(path=str(OUT/f'{LABEL}-pagination-{w}.png'));ck(not ctl['errors'],f'{w} no JS errors');traces.append(dict(viewport=[w,h],calls=ctl['calls']));await c.close()
  for mode in ['empty','http-error','blocked','malformed','missing','invalid-count','expired','reset']:
   c,t,ctl=await setup(390,844,3,mode);await t.goto(BASE+'/companies',wait_until='domcontentloaded');await t.wait_for_timeout(650)
   if mode in ['http-error','blocked','malformed']:
    await t.get_by_role('button',name='Try again',exact=True).wait_for();ck(True,mode+' truthful retry');ck('No matching' not in await t.locator('.companies-directory').inner_text(),mode+' not empty');await shot(t,mode+'-error');ctl['mode']='normal';before=len(ctl['calls']);await t.get_by_role('button',name='Try again',exact=True).click();await t.locator('.company-grid:not(.skeleton-grid) .directory-card').first.wait_for();ck(len(ctl['calls'])==before+1,mode+' one refreshed retry')
   elif mode=='empty':await t.get_by_text('No matching companies.',exact=True).wait_for();ck(True,'confirmed empty only')
   elif mode=='missing':await t.locator('.company-grid:not(.skeleton-grid) .directory-card').first.wait_for();ck(await t.locator('.role-count').count()==0,'missing count omitted');ck(await t.locator('.company-location').count()==0,'missing place omitted');await t.locator('.directory-card img').wait_for(state='detached');ck(True,'broken logo fallback')
   elif mode=='invalid-count':await t.locator('.company-grid:not(.skeleton-grid) .directory-card').first.wait_for();ck(await t.locator('.role-count').count()==1,'only genuine zero count displayed')
   else:
    await t.get_by_role('button',name='Next page',exact=True).click();await t.get_by_role('button',name='Return to first page',exact=True).wait_for();ck('page=2' in t.url,mode+' page1 not silently mislabeled');before=len(ctl['calls']);await t.get_by_role('button',name='Return to first page',exact=True).click();await t.locator('.company-grid:not(.skeleton-grid) .directory-card').first.wait_for();ck(len(ctl['calls'])==before+1,mode+' explicit recovery one refresh')
   await shot(t,mode);ck(not ctl['errors'],mode+' no JS errors');await c.close()
  for path in ['/companies?page=9','/companies?page=999']:
   c,t,ctl=await setup(390,844);await t.goto(BASE+path);await t.get_by_role('button',name='Return to first page',exact=True).wait_for();ck([q['action'] for q in ctl['calls']]==['company_facets'],'missing cursor no intermediate pages');await c.close()
  for w in [1440,390]:
   c,t,ctl=await setup(w,900 if w>500 else 844);await ready(t);inp=t.get_by_label('Search companies',exact=True);before=len(ctl['calls']);await inp.press_sequentially('Data design',delay=35);await t.wait_for_timeout(1000);ck(len(ctl['calls'])==before+1,f'{w} rapid typing1');ck(await inp.input_value()=='Data design' and ctl['calls'][-1].get('query')=='Data design',f'{w} typed multiword query preserves spaces');before=len(ctl['calls']);await inp.press('Enter');await t.get_by_role('button',name='Submit company search').click();await t.wait_for_timeout(1000);ck(len(ctl['calls'])==before,f'{w} Enter/arrow duplicate0');await inp.fill('');await t.wait_for_timeout(1000);await inp.focus();ck(await t.get_by_label('Recent searches').count()==1,f'{w} recent search');ctl['delay']=1.5;await inp.fill('slow');await t.wait_for_timeout(1000);await shot(t,f'loading-{w}',False);await inp.fill('replacement');await t.wait_for_timeout(2100);ck(any('query=slow' in u for u in ctl['aborted']),f'{w} cancellation');traces.append(dict(viewport=w,requestEfficiencyCalls=ctl['calls']));await c.close()
  await b.close()
 OUT.joinpath(LABEL+'-verification.json').write_text(json.dumps(dict(checks=checks,traces=traces),indent=2));print(LABEL,len(checks),'Companies checks passed')
if __name__=='__main__':
 asyncio.run(main())
