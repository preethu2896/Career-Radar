import asyncio,json,pathlib,sys
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
from f7_companies import row
BASE=sys.argv[1];LABEL=sys.argv[2];OUT=pathlib.Path('/workspace/shared/F0/f7-implementation');checks=[];metrics=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium')
  async def route(r):
   u=urlparse(r.request.url);a=parse_qs(u.query).get('action',[''])[0]
   if '/api/' in u.path:
    if a=='company':v=dict(company={**row(0),'hasCareerPortal':True})
    elif a=='companies':v=dict(rows=[row(i) for i in range(24)],total=30,nextCursor=None)
    elif a=='company_facets':v=dict(total=30,added=0,industries=[],locations=[])
    elif a=='jobs':v=dict(rows=[],total=0,postedCounts={},nextCursor=None)
    elif a=='facets':v=dict(companies=[],featured=[],total=0,locations=[])
    else:await r.fulfill(status=503,json={'code':'CATALOGUE_READS_BLOCKED'});return
    await r.fulfill(status=200,json=v)
   elif 'supabase.co' in u.netloc:await r.abort()
   else:await r.continue_()
  for w,h in [(1920,1080),(1440,900),(1280,800),(768,1024),(430,932),(390,844),(390,664),(375,812),(320,568)]:
   t=await b.new_page(viewport=dict(width=w,height=h),device_scale_factor=3 if w==390 else 1);await t.route('**/*',route);await t.goto(BASE+'/jobs');await t.locator('.jobs-intro h1').wait_for();await t.evaluate('document.fonts.ready');await t.wait_for_timeout(600);v=await t.locator('.jobs-intro h1').evaluate('e=>{const s=getComputedStyle(e),a=e.querySelector("span"),b=e.querySelector("em"),r=e.getBoundingClientRect(),x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return {font:s.fontSize,line:s.lineHeight,spacing:s.letterSpacing,face:s.fontFamily,color:getComputedStyle(a).color,italicColor:getComputedStyle(b).color,italic:getComputedStyle(b).fontStyle,regular:getComputedStyle(a).fontStyle,rect:[r.x,r.y,r.width,r.height],a:[x.x,x.y,x.width,x.height],b:[y.x,y.y,y.width,y.height],text:e.innerText}}');ck(v['font']==('34px' if w<600 else '48px'),f'{w} font');ck(v['color']=='rgb(21, 55, 47)' and v['italicColor']=='rgb(80, 104, 44)',f'{w} approved colors');ck(v['regular']=='normal' and v['italic']=='italic',f'{w} serif styles');
   if w<600:ck(abs(float(v['line'].removesuffix('px'))-39.44)<.01,f'{w} line1.16');ck(v['a'][1]<v['b'][1] and v['a'][0]>=0 and v['b'][0]>=0 and v['a'][0]+v['a'][2]<=w and v['b'][0]+v['b'][2]<=w,f'{w} exact two fitting lines')
   ck(await t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} no overflow');metrics.append(dict(viewport=[w,h],heading=v));await t.screenshot(path=str(OUT/f'{LABEL}-jobs-heading-{w}x{h}.png'));await t.close()
  t=await b.new_page(viewport=dict(width=390,height=844));await t.route('**/*',route);await t.goto(BASE+'/companies');await t.locator('.company-grid:not(.skeleton-grid) .view-company').first.click();await t.wait_for_url(BASE+'/companies/controlled-0');await t.get_by_role('heading',name='Controlled company 0',exact=True).wait_for();ck(True,'View company navigates existing profile');ck(await t.locator('.cr-market-tabs [aria-current=page]').inner_text()=='Companies','Company profile navbar preserved');await t.goto(BASE+'/companies');await t.locator('.product-account summary').click();await t.get_by_role('link',name='Sign in',exact=True).wait_for(timeout=25000);ck(await t.locator('.product-account-panel a').count()==2,'Guest account actions preserved');await t.locator('.product-account summary').press('Escape');ck(not await t.locator('.product-account').get_attribute('open'),'Account Escape');await t.close();await b.close()
 OUT.joinpath(LABEL+'-heading-navigation.json').write_text(json.dumps(dict(checks=checks,metrics=metrics),indent=2));print(LABEL,len(checks),'heading/navigation checks passed')
asyncio.run(main())
