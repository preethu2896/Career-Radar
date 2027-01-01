import asyncio,json,pathlib
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
OUT=pathlib.Path('/workspace/shared/F0/f7-companies');OUT.mkdir(exist_ok=True)
BASE='https://career-radar-eta.vercel.app'
def row(i):
 return dict(id='audit-'+str(i),name='Controlled company '+str(i),identityKey='fixture-'+str(i),website=None,careerUrls=[],industry='Controlled industry' if i%2==0 else None,headquarters=None,verificationStatuses=[],cityAssociations=[],sourceRows=[],roles=[],openingCounts=[],identityReviewStatuses=[],city='Bengaluru' if i%2==0 else None,country='India',profilePath='/companies/controlled-'+str(i),addedAt='2026-12-01T00:00:00Z',description='Controlled source description.',liveJobCount=3 if i%2==0 else None)
async def main():
 checks=[];trace={}
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium')
  async def setup(w,h,mode='default'):
   c=await b.new_context(viewport=dict(width=w,height=h),device_scale_factor=2 if w<500 else 1,is_mobile=w<500,has_touch=w<500);t=await c.new_page();ctl=dict(mode=mode,calls=[],static=0,errors=[])
   async def intercept(r):
    u=urlparse(r.request.url);q={k:v[0] for k,v in parse_qs(u.query).items()}
    if '/api/' in u.path:
     ctl['calls'].append(q)
     if ctl['mode']=='error':await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
     if q.get('action')=='company_facets':v=dict(total=30,added=12,industries=['Controlled industry'],locations=['Bengaluru','Mumbai'])
     elif q.get('action')=='companies':
      if ctl['mode']=='loading':await asyncio.sleep(2)
      if ctl['mode']=='blocked200':v={'rows':[],'total':0,'code':'CATALOGUE_READS_BLOCKED'}
      else:v=dict(rows=[] if ctl['mode']=='empty' else [row(i) for i in (range(24) if not q.get('cursor') else range(24,48))],total=0 if ctl['mode']=='empty' else 60,nextCursor=None if ctl['mode']=='empty' else 'controlled-next')
     else:await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
     await r.fulfill(status=200,json=v)
    elif 'supabase.co' in u.netloc:await r.abort()
    elif u.path=='/data/company-search-options.json':ctl['static']+=1;await r.fulfill(status=200,json=dict(names=['Controlled company 1','Controlled company 2'],locations=['Bengaluru'],industries=['Controlled industry']))
    else:await r.continue_()
   await c.route('**/*',intercept);t.on('pageerror',lambda e:ctl['errors'].append(str(e)));return c,t,ctl
  for w,h in [(1920,1080),(1440,900),(1280,800),(430,932),(390,844),(390,664),(375,812),(320,568)]:
   c,t,ctl=await setup(w,h);await t.goto(BASE+'/companies');await t.locator('.sf-company-board-card').first.wait_for();await t.evaluate('document.fonts.ready');await t.screenshot(path=str(OUT/f'audit-current-{w}x{h}.png'),full_page=True);checks.append(dict(viewport=[w,h],overflow=await t.evaluate('document.documentElement.scrollWidth>innerWidth'),cards=await t.locator('.sf-company-board-card').count(),calls=ctl['calls'],errors=ctl['errors']));await c.close()
  for w in [1440,390]:
   c,t,ctl=await setup(w,900 if w>500 else 844);await t.goto(BASE+'/companies');await t.locator('.sf-company-board-card').first.wait_for();inp=t.get_by_label('Search companies',exact=True);await inp.fill('Controlled');await t.wait_for_timeout(600);suggest=await t.locator('[role=listbox]').count();await t.screenshot(path=str(OUT/f'audit-autocomplete-{w}.png'));trace[str(w)]=dict(suggestionListboxes=suggest,staticLoads=ctl['static'],calls=list(ctl['calls']))
   if w<500:
    await inp.fill('');await t.wait_for_timeout(500);await t.get_by_role('button',name='Company filters',exact=True).click();await t.locator('.sf-board-filter-dialog summary').filter(has_text='Industry').click();before=len(ctl['calls']);await t.get_by_label('Company industry').select_option('Controlled industry');await t.wait_for_timeout(500);await t.screenshot(path=str(OUT/'audit-current-mobile-filter.png'));trace['mobileImmediateFilterRequests']=len(ctl['calls'])-before;await t.get_by_role('button',name='Close company filters').click();trace['cancelLeavesIndustryCommitted']='industry=Controlled' in t.url
   else:
    await t.get_by_role('button',name='Show more companies').click();await t.wait_for_timeout(550);trace['afterMoreCards']=await t.locator('.sf-company-board-card').count();before=len(ctl['calls']);await t.get_by_label('Sort companies').select_option('name');await t.wait_for_timeout(550);trace['sortAfterCursorCalls']=ctl['calls'][before:];await t.locator('.sf-company-board-card').first.screenshot(path=str(OUT/'audit-card.png'))
   await c.close()
  for mode in ['loading','empty','error','blocked200']:
   c,t,ctl=await setup(390,844,mode);await t.goto(BASE+'/companies');await t.wait_for_timeout(600 if mode=='loading' else 1100);await t.screenshot(path=str(OUT/f'audit-{mode}.png'),full_page=True);trace[mode]=dict(text=(await t.locator('.sf-board-results').inner_text())[:1500],calls=ctl['calls']);await c.close()
  await b.close()
 OUT.joinpath('audit-browser.json').write_text(json.dumps(dict(checks=checks,trace=trace),indent=2));print(json.dumps(dict(checks=checks,trace=trace),indent=2))
if __name__=='__main__':
 asyncio.run(main())
