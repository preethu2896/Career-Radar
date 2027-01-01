from playwright.sync_api import sync_playwright
from pathlib import Path
import json
OUT=Path('/workspace/shared/F0/f8-refined');BASE='http://localhost:3000/f8-refined/interactive/';OLD='http://localhost:3000/f8-company-profile/interactive/';checks=[];network=[];measure=[]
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
 def geometry(t):return t.evaluate('''()=>Object.fromEntries(['.company-identity','.overview','.open-roles','.role-card','.career-card'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return[s,{top:r.top+scrollY,height:r.height,width:r.width}]}))''')
 for w,h,dpr in [(1920,1080,1),(1440,900,1),(1280,800,1),(768,1024,2),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]:
  c,t,errors=setup(w,h,dpr);t.goto(OLD);t.evaluate('document.fonts.ready');before=geometry(t);full(t,f'previous-full-{w}x{h}');t.screenshot(path=str(OUT/f'previous-viewport-{w}x{h}.png'));t.goto(BASE);t.evaluate('document.fonts.ready');after=geometry(t)
  measure.append(dict(viewport=[w,h],dpr=dpr,before=before,after=after,firstRoleTopReduction=round(before['.role-card']['top']-after['.role-card']['top'],2)))
  ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} no overflow');ck(t.locator('.role-card').count()==15,f'{w} fifteen per page');ck(t.locator('.career-card').count()==1,f'{w} single access');ck(t.locator('canvas').count()==0,f'{w} no canvas');ck(t.locator('.cr-market-tabs [aria-current=page]').inner_text()=='Companies',f'{w} navbar');ck(t.locator('.career-card a').count()==0,f'{w} no private destination');ck(t.locator('.role-card time').evaluate_all('es=>es.every(e=>e.textContent.startsWith("Posted"))'),f'{w} posted only');ck(not errors,f'{w} no errors');ck(t.locator('.company-identity nav a').all_text_contents()==['Open roles ','About','Career access'],f'{w} section hierarchy')
  if w<901:ck(after['.career-card']['top']>after['.role-card']['top'],f'{w} jobs before access');ck(after['.role-card']['top']<before['.role-card']['top'],f'{w} earlier roles')
  full(t,f'revised-full-{w}x{h}');t.screenshot(path=str(OUT/f'revised-viewport-{w}x{h}.png'))
  for sel,label in [('.company-identity','identity'),('.overview','overview'),('.role-card','role-card'),('.career-card','career'),('.role-controls','controls')]:t.locator(sel).first.screenshot(path=str(OUT/f'revised-{label}-{w}x{h}.png'))
  t.get_by_role('button',name='Remote',exact=True).click();ck(t.locator('.role-card').count()==6,f'{w} remote filter');ck(t.get_by_role('button',name='Remote',exact=True).get_attribute('aria-pressed')=='true',f'{w} selected filter');ck(t.get_by_label('Remove workplace filter').count()==1,f'{w} chip');t.get_by_label('Remove workplace filter').click();ck(t.locator('.role-card').count()==15,f'{w} removal');t.get_by_label('Search company roles').fill('title 01');ck(t.locator('.role-card').count()==1,f'{w} scoped search');t.get_by_role('button',name='Clear all',exact=True).click();t.get_by_label('Sort company roles').select_option('checked');ck(t.locator('.role-card h3').first.inner_text().endswith('18'),f'{w} sorting');t.get_by_label('Sort company roles').select_option('posted')
  t.get_by_role('button',name='Next page',exact=True).click();ck(t.get_by_role('button',name='Page 2',exact=True).get_attribute('aria-current')=='page',f'{w} reachable page2');ck(t.locator('.role-card').count()==3,f'{w} replace page');ck(t.get_by_role('button',name='Next page',exact=True).is_disabled(),f'{w} end');t.locator('.pagination').screenshot(path=str(OUT/f'revised-pagination-{w}x{h}.png'));t.get_by_role('button',name='Previous page',exact=True).click();ck(t.locator('.role-card').count()==15,f'{w} previous');c.close()
 for w,h in [(1440,900),(390,844),(320,568)]:
  c,t,errors=setup(w,h,3 if w<500 else 1)
  for access in ['signed-out','free','paid','expired','checking','failure','unavailable']:
   t.goto(BASE+'?access='+access);t.evaluate('document.fonts.ready');ck(t.locator('.career-card').count()==1,f'{w} {access} visible');ck(t.locator('.career-card a').count()==0,f'{w} {access} no URL');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {access} no overflow');t.locator('.career-card').screenshot(path=str(OUT/f'access-{access}-{w}.png'))
   if access in ['paid','free','expired','unavailable','checking']:ck(t.locator('.career-card button').is_disabled(),f'{w} {access} preview gated')
  for state in ['long-name','long-description','missing-logo','missing-info','zero-jobs','unknown-count','loading','company-error','jobs-error','related']:
   t.goto(BASE+'?state='+state);t.evaluate('document.fonts.ready');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {state} no overflow');ck(not errors,f'{w} {state} no errors')
   if state=='missing-info':ck(t.locator('.overview,.company-details').count()==0,f'{w} omit missing');ck(t.locator('[href="#overview"]').count()==0,f'{w} no absent anchor')
   if state in ['unknown-count','jobs-error']:ck('open roles' not in t.locator('.identity-meta').inner_text(),f'{w} omit count')
   if state=='zero-jobs':ck(t.locator('.role-card').count()==0,f'{w} confirmed zero');ck(t.locator('.state-exit[href="/companies"]').count()==1,f'{w} empty exit')
   if state=='jobs-error':ck('No available roles' not in t.locator('.profile-review').inner_text(),f'{w} failure not empty')
   full(t,f'state-{state}-{w}')
   if state=='long-description':t.get_by_role('button',name='Read full overview').click();ck(t.locator('.source-prose p').count()==14,f'{w} full source');full(t,f'state-expanded-description-{w}')
  t.goto(BASE+'?account=signed-in');t.locator('.product-account summary').click();ck(t.locator('.product-account-panel a').count()==4,f'{w} account destinations');t.screenshot(path=str(OUT/f'account-{w}.png'));t.locator('.product-account summary').press('Escape');ck(not t.locator('.product-account').get_attribute('open'),f'{w} account escape');c.close()
 c,t,errors=setup(390,844,3);t.emulate_media(reduced_motion='reduce');t.goto(BASE);t.get_by_label('Search company roles').fill('not-a-role');ck(t.locator('.state h3').inner_text()=='No matching roles.', 'no-match state');t.get_by_role('button',name='Clear search and filters',exact=True).click();ck(t.locator('.role-card').count()==15,'no-match recovery');t.get_by_role('link',name='Career access',exact=True).click();ck(t.locator('.career-card').evaluate('e=>e.getBoundingClientRect().top')<100,'career jump');ck(not errors,'reduced motion no errors');c.close()
 ck(not network,'zero catalogue/auth requests');b.close()
OUT.joinpath('preview-verification.json').write_text(json.dumps(dict(checks=checks,blockedRequests=network,geometry=measure),indent=2));print(len(checks),'preview checks passed')
