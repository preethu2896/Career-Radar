from playwright.sync_api import sync_playwright
from pathlib import Path
import json
OUT=Path('/workspace/shared/F0/f8-company-profile');BASE='http://localhost:3000/f8-company-profile/interactive/';checks=[];network=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 def setup(w,h,dpr=1):
  c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,is_mobile=w<500,has_touch=w<500);t=c.new_page();errors=[]
  def route(r):
   if '/api/' in r.request.url or 'supabase.co' in r.request.url or 'clerk' in r.request.url:network.append(r.request.url);r.abort()
   else:r.continue_()
  c.route('**/*',route);t.on('pageerror',lambda e:errors.append(str(e)));return c,t,errors
 def full(t,name):
  t.locator('.cr-end-art').scroll_into_view_if_needed();t.wait_for_function("() => [...document.querySelectorAll('.cr-end-art img')].every(e=>e.complete&&e.naturalWidth>0)");t.evaluate('scrollTo(0,0)');t.screenshot(path=str(OUT/(name+'.png')),full_page=True)
 for w,h,dpr in [(1920,1080,1),(1440,900,1),(1280,800,1),(768,1024,2),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]:
  c,t,errors=setup(w,h,dpr);t.goto(BASE);t.locator('.role-card').first.wait_for();t.evaluate('document.fonts.ready');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} no overflow');ck(t.locator('.role-card').count()==15,f'{w} fifteen per existing contract');ck(t.locator('.career-card').count()==1,f'{w} single access surface');ck(t.locator('canvas').count()==0,f'{w} no canvases');ck(t.locator('.cr-market-tabs [aria-current=page]').inner_text()=='Companies',f'{w} navbar');ck(t.locator('.career-card a[href^="http"]').count()==0,f'{w} no private URL');ck(t.locator('.role-card footer time').evaluate_all('es=>es.every(e=>e.textContent.startsWith("Posted")&&!e.textContent.includes("Checked"))'),f'{w} posted only');ck(t.locator('.role-card footer a').evaluate_all('es=>es.every(e=>e.getAttribute("href").startsWith("/jobs/"))'),f'{w} internal roles');ck(not errors,f'{w} no errors');full(t,f'preview-full-{w}x{h}');t.screenshot(path=str(OUT/f'preview-viewport-{w}x{h}.png'))
  for sel,label in [('.company-identity','identity'),('.overview','overview'),('.role-card','role-card'),('.career-card','career'),('.role-controls','controls')]:t.locator(sel).first.screenshot(path=str(OUT/f'preview-{label}-{w}.png'))
  t.get_by_role('button',name='Next page',exact=True).click();ck(t.get_by_role('button',name='Page 2',exact=True).get_attribute('aria-current')=='page',f'{w} reachable page2');ck(t.locator('.role-card').count()==3,f'{w} replace page');ck(t.get_by_role('button',name='Next page',exact=True).is_disabled(),f'{w} known end');t.locator('.pagination').screenshot(path=str(OUT/f'preview-pagination-{w}.png'));t.get_by_role('button',name='Previous page',exact=True).click();ck(t.locator('.role-card').count()==15,f'{w} previous');t.get_by_label('Workplace',exact=True).select_option('Remote');ck(t.locator('.role-card').count()==6,f'{w} workplace demo');t.get_by_label('Workplace',exact=True).select_option('');t.get_by_label('Search company roles').fill('title 01');ck(t.locator('.role-card').count()==1,f'{w} scoped search demo');c.close()
 for w,h in [(1440,900),(390,844),(320,568)]:
  c,t,errors=setup(w,h,3 if w<500 else 1)
  for access in ['signed-out','free','paid','expired','checking','failure','unavailable']:
   t.goto(BASE+'?access='+access);t.evaluate('document.fonts.ready');ck(t.locator('.career-card').count()==1,f'{w} {access} visible');ck(t.locator('.career-card a').count()==0,f'{w} {access} no destination');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {access} no overflow');full(t,f'access-{access}-{w}');t.locator('.career-card').screenshot(path=str(OUT/f'access-closeup-{access}-{w}.png'))
   if access in ['paid','free','expired','unavailable','checking']:ck(t.locator('.career-card button').is_disabled(),f'{w} {access} preview gate')
  for state in ['long-name','long-description','missing-logo','missing-info','zero-jobs','unknown-count','loading','company-error','jobs-error','related']:
   t.goto(BASE+'?state='+state);t.evaluate('document.fonts.ready');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {state} no overflow');ck(not errors,f'{w} {state} no errors')
   if state=='missing-info':ck(t.locator('.overview,.company-details').count()==0,f'{w} missing sections omitted')
   if state in ['unknown-count','jobs-error']:ck('open roles' not in t.locator('.identity-meta').inner_text(),f'{w} unavailable count omitted')
   if state=='jobs-error':ck('No available roles' not in t.locator('.profile-review').inner_text(),f'{w} failure not empty')
   full(t,f'state-{state}-{w}')
   if state=='long-description':t.get_by_role('button',name='Read full overview').click();ck(t.locator('.source-prose p').count()==14,f'{w} full long source');full(t,f'state-expanded-description-{w}')
  t.goto(BASE+'?account=signed-in');t.locator('.product-account summary').click();ck(t.locator('.product-account-panel a').count()==4,f'{w} existing account destinations');t.screenshot(path=str(OUT/f'account-{w}.png'));t.locator('.product-account summary').press('Escape');ck(not t.locator('.product-account').get_attribute('open'),f'{w} escape');c.close()
 ck(not network,'zero catalogue/auth requests');b.close()
OUT.joinpath('preview-verification.json').write_text(json.dumps(dict(checks=checks,blockedRequests=network),indent=2));print(len(checks),'preview checks passed')
