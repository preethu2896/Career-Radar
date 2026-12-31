import asyncio,json,sys,pathlib
from urllib.parse import urlparse
from playwright.async_api import async_playwright,expect
from f6_fixtures import setup,ROLE
BASE=sys.argv[1];LABEL=sys.argv[2];OUT=pathlib.Path('/workspace/shared/F0/f6-implementation');checks=[];traces=[]
def ck(value,name):
 checks.append(dict(check=name,passed=bool(value)));assert value,name
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium')
  async def ready(t):
   await t.goto(BASE+ROLE,wait_until='domcontentloaded');await t.locator('.jd-header').wait_for();await t.evaluate('document.fonts.ready');await t.locator('.jd-related-list').wait_for()
  async def shot(t,name,full=True):
   if full:
    await t.locator('.cr-end').scroll_into_view_if_needed();await t.wait_for_timeout(150);await t.evaluate("scrollTo({top:0,behavior:'instant'})");await t.wait_for_timeout(100)
   await t.screenshot(path=str(OUT/f'{LABEL}-{name}.png'),full_page=full)
  for w,h,dpr in [(1920,1080,1),(1440,900,1),(1280,800,1),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]:
   c,t,ctl=await setup(b,w,h,dpr);await ready(t)
   ck(await t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w}x{h} no overflow')
   ck(await t.locator('.jd-header h1').count()==1,f'{w} real title')
   ck(await t.locator('.cr-market-tabs a').count()==2,f'{w} Jobs/Companies only')
   ck(await t.locator('.cr-market-tabs a').first.is_visible() and await t.locator('.cr-market-tabs a').last.is_visible(),f'{w} direct navigation visible')
   ck(await t.locator('.jobs-product-menu,.jobs-mobile-active').count()==0,f'{w} no separate navigation menu')
   ck(await t.locator('.cr-market-tabs a').evaluate_all('es=>es.every(e=>e.getBoundingClientRect().height>=43.9)'),f'{w} navigation 44px')
   ck(await t.locator('.job-detail :is(a,button)').evaluate_all('es=>es.filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().height>=43.9)'),f'{w} detail controls 44px')
   ck('checked' not in (await t.locator('.job-detail').inner_text()).lower(),f'{w} no checked labels')
   ck(await t.locator('.jd-role-meta time').count()==1,f'{w} posted date in metadata')
   geometry=await t.locator('.jd-role-meta').evaluate('e=>{let a=e.getBoundingClientRect(),b=e.querySelector("time").getBoundingClientRect();return {right:a.right,dateRight:b.right,top:a.top,dateTop:b.top,height:a.height}}')
   if w>=1280:ck(abs(geometry['right']-geometry['dateRight'])<1,f'{w} date aligned right')
   ck('Controlled company source overview' in await t.locator('.jd-company-context').inner_text(),f'{w} company source text restored')
   ck(await t.locator('.jd-related-list article').count()==1,f'{w} supported same-company role')
   ck(await t.locator('.jd-related-list a').count()==1,f'{w} one internal related role action')
   ck(await t.locator('.job-detail a[href^="http"]').count()==0,f'{w} no public application destination')
   ck([q.get('action') for q in ctl['calls']]==['job','jobs'],f'{w} two public requests; no facets')
   await t.screenshot(path=str(OUT/f'{LABEL}-viewport-{w}x{h}.png'));await shot(t,f'page-{w}x{h}');await t.locator('.jd-role-meta').screenshot(path=str(OUT/f'{LABEL}-metadata-{w}x{h}.png'))
   summary=t.locator('.product-account summary');await summary.click();await expect(summary).to_have_attribute('aria-expanded','true')
   panel=t.locator('.product-account-panel');await panel.locator('a[href="/login"]').wait_for(timeout=20000);ck('Pricing' in await panel.inner_text() and 'Sign in' in await panel.inner_text(),f'{w} guest account access')
   ck(await panel.locator('a[href="/profile"],a[href="/settings"],button').count()==0,f'{w} guest has no signed-in actions')
   await shot(t,f'guest-menu-{w}',False);await t.keyboard.press('Escape');ck(await summary.evaluate('e=>e===document.activeElement'),f'{w} Escape restores focus');ck(not await panel.is_visible(),f'{w} Escape dismisses')
   await summary.focus();await t.keyboard.press('ArrowDown');ck(await panel.locator('a').first.evaluate('e=>e===document.activeElement'),f'{w} arrow navigation');await t.keyboard.press('End');ck(await panel.locator('a').last.evaluate('e=>e===document.activeElement'),f'{w} End navigation');await t.keyboard.press('Escape')
   await summary.click();await t.locator('.jd-header h1').click();ck(not await panel.is_visible(),f'{w} outside click dismisses')
   count=len(ctl['calls']);await t.locator('.cr-market-tabs a[href="/companies"]').click();await t.wait_for_url(BASE+'/companies');await t.go_back();await t.locator('.jd-header').wait_for();await t.wait_for_timeout(150)
   ck(not any(q.get('action') in ['job','jobs','facets'] for q in ctl['calls'][count:]),f'{w} same-context public cache restored')
   ck(not ctl['errors'] and not ctl['bad'],f'{w} no JS/asset errors');traces.append(dict(viewport=[w,h],calls=ctl['calls'],geometry=geometry));await c.close()
  for w,h in [(1440,900),(390,844),(320,568)]:
   for mode in ['long','missing','invalid','future','stale','related-error','related-empty','error','blocked','unavailable']:
    c,t,ctl=await setup(b,w,h,2 if w<500 else 1,mode=mode);await t.goto(BASE+ROLE,wait_until='domcontentloaded');await t.evaluate('document.fonts.ready')
    if mode in ['error','blocked']:
     await t.get_by_role('button',name='Try again',exact=True).wait_for();ck(await t.locator('.job-detail').count()==0,f'{w} {mode} error not unavailable');ctl['mode']='normal';before=len(ctl['calls']);await shot(t,f'{mode}-{w}');await t.get_by_role('button',name='Try again',exact=True).click();await t.locator('.jd-header').wait_for();ck(len([q for q in ctl['calls'][before:] if q.get('action')=='job'])==1,f'{w} {mode} explicit retry once')
    elif mode=='unavailable':await t.get_by_text('This role is unavailable.',exact=True).wait_for();ck(await t.locator('.jd-access-card').count()==0,f'{w} unavailable has no access');await shot(t,f'{mode}-{w}')
    else:
     await t.locator('.jd-header').wait_for()
     if mode=='related-error':
      await t.get_by_text('We couldn’t load other roles.',exact=True).wait_for();ck('No other roles' not in await t.locator('.jd-related').inner_text(),f'{w} related failure not empty');ctl['mode']='normal';before=len(ctl['calls']);await t.locator('.jd-related button').click();await t.locator('.jd-related-list').wait_for();ck(len(ctl['calls'])==before+1,f'{w} related retry one request')
     elif mode=='related-empty':await t.get_by_text('No other roles from this company are available here.',exact=True).wait_for()
     elif mode in ['missing','invalid','future']:ck(await t.locator('.jd-role-meta time').count()==0,f'{w} {mode} no inferred posted date')
     elif mode=='stale':ck(await t.locator('.jd-access-card button').is_disabled(),f'{w} stale application disabled')
     ck(await t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {mode} no overflow');await shot(t,f'{mode}-{w}')
     if mode=='long' and w<500:
      await t.locator('.jd-access-card').scroll_into_view_if_needed();await t.wait_for_timeout(100);ck(not await t.locator('.jd-mobile-application').is_visible(),f'{w} inline access avoids sticky duplicate')
      await t.locator('.jd-description .sf-rich-description li').nth(10).scroll_into_view_if_needed();await t.wait_for_timeout(150);ck(await t.locator('.jd-mobile-application').is_visible(),f'{w} sticky action visible');await shot(t,f'sticky-{w}',False);await t.emulate_media(reduced_motion='reduce');ck(await t.locator('.jd-mobile-application').is_visible(),f'{w} reduced motion usable');await t.locator('.cr-end').scroll_into_view_if_needed();await t.wait_for_timeout(150);ck(not await t.locator('.jd-mobile-application').is_visible(),f'{w} footer clearance')
    ck(not ctl['errors'],f'{w} {mode} no JS errors');await c.close()
  for related in [False,True]:
   c,t,ctl=await setup(b,390,844);ctl['delayRelated' if related else 'delayJob']=1.5;await t.goto(BASE+ROLE,wait_until='domcontentloaded')
   if related:await t.locator('.jd-header').wait_for()
   else:await t.get_by_label('Loading role',exact=True).wait_for();await shot(t,'loading',False)
   await t.wait_for_timeout(100);await t.locator('.cr-market-tabs a[href="/jobs"]').click();await t.wait_for_url(BASE+'/jobs');await t.wait_for_timeout(1800)
   ck(any(('exclude=' in u if related else 'action=job&' in u) for u in ctl['aborted']),('related' if related else 'detail')+' request cancelled on route change');ck(await t.locator('.jd-mobile-application').count()==0,'sticky portal removed on unmount');await c.close()
  await b.close()
 OUT.joinpath(LABEL+'-details-verification.json').write_text(json.dumps(dict(checks=checks,traces=traces),indent=2));print(LABEL,len(checks),'details checks passed')
asyncio.run(main())
