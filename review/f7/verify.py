"""Isolated review-only verification; never fetches a catalogue or auth API."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,sys
OUT=Path('/workspace/shared/F0/f7-companies');BASE=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:3000/f7-companies/interactive/'
sizes=[(1920,1080,1),(1440,900,1),(1280,800,1),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]
checks=[];metrics=[];requests=[]
def ck(v,n):
 checks.append(dict(check=n,passed=bool(v)));assert v,n
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 def setup(w,h,dpr=1):
  c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,is_mobile=w<500,has_touch=w<500);t=c.new_page();errors=[]
  def route(r):
   if '/api/' in r.request.url or 'supabase.co' in r.request.url or 'clerk' in r.request.url:requests.append(r.request.url);r.abort()
   else:r.continue_()
  c.route('**/*',route);t.on('pageerror',lambda e:errors.append(str(e)));return c,t,errors
 for w,h,dpr in sizes:
  c,t,errors=setup(w,h,dpr);t.goto(BASE);t.locator('.company-card').first.wait_for();t.evaluate('document.fonts.ready');t.wait_for_timeout(100)
  ck(t.locator('.company-card').count()==24,f'{w} 24 examples');ck(t.locator('.cr-market-tabs a[aria-current=page]').inner_text()=='Companies',f'{w} active Companies');ck(t.locator('.cr-market-tabs a').count()==2,f'{w} direct two links');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} no overflow');ck(t.locator('canvas').count()==0,f'{w} no canvas loops');ck(not errors,f'{w} no JS errors');ck(t.locator('.cr-end-art img').count()==3,f'{w} existing static footer');ck(t.locator('.directory-intro img').count()==0,f'{w} no intro mascot');ck(t.locator('.directory-search input').evaluate('e=>getComputedStyle(e).fontSize')=='16px',f'{w} 16px search');ck(t.locator('.directory-controls button').evaluate_all('es=>es.every(e=>e.getBoundingClientRect().height>=44)'),f'{w} 44px quick controls');ck(t.locator('.company-card img').count()==1,f'{w} existing real logo asset');ck(t.locator('.role-count').count()<24,f'{w} optional counts omitted');
  cols=t.locator('.company-grid').evaluate('e=>getComputedStyle(e).gridTemplateColumns.split(" ").length');metrics.append(dict(viewport=[w,h],dpr=dpr,columns=cols,firstCard=t.locator('.company-card').first.bounding_box(),search=t.locator('.directory-search').bounding_box()))
  t.screenshot(path=str(OUT/f'preview-viewport-{w}x{h}.png'));t.locator('.cr-end-art').scroll_into_view_if_needed();t.wait_for_function("Array.from(document.querySelectorAll('.cr-end-art img')).every(e=>e.complete&&e.naturalWidth>0)");t.evaluate('scrollTo(0,0)');t.screenshot(path=str(OUT/f'preview-full-{w}x{h}.png'),full_page=True)
  for sel,name in [('.directory-search','search'),('.company-card','card'),('.company-pagination','pagination')]:t.locator(sel).first.screenshot(path=str(OUT/f'preview-{name}-{w}x{h}.png'))
  t.evaluate('scrollTo(0,0)');inp=t.get_by_label('Search companies',exact=True);inp.fill('Company');t.get_by_role('listbox').wait_for();ck(t.locator('[role=listbox] [role=option]').count()<=8,f'{w} bounded suggestions');inp.press('ArrowDown');ck(inp.get_attribute('aria-activedescendant') is not None,f'{w} keyboard active suggestion');t.screenshot(path=str(OUT/f'preview-autocomplete-{w}x{h}.png'));inp.press('Escape');inp.fill('');t.wait_for_timeout(450)
  t.get_by_role('button',name='Filters',exact=True).click();t.get_by_label('Company location',exact=True).select_option('Bengaluru');ck(t.locator('.filter-chips button').count()==0,f'{w} filters draft only');t.screenshot(path=str(OUT/f'preview-filters-{w}x{h}.png'));t.get_by_role('button',name='Cancel',exact=True).click();ck(t.locator('.filter-chips button').count()==0,f'{w} cancel discards');ck(t.locator(':focus').inner_text()=='Filters',f'{w} focus restored');t.get_by_role('button',name='Filters',exact=True).click();ck(t.get_by_label('Company location',exact=True).input_value()=='',f'{w} reopen current state');t.get_by_label('Company location',exact=True).select_option('Bengaluru');t.get_by_role('button',name='Apply filters',exact=True).click();ck(t.get_by_role('button',name='Remove Bengaluru',exact=True).count()==1,f'{w} Apply chip');t.get_by_role('button',name='Remove Bengaluru',exact=True).click();t.get_by_role('button',name='Newly added',exact=True).click();ck(t.get_by_role('button',name='Newly added',exact=True).get_attribute('aria-pressed')=='true',f'{w} Newly added toggle');t.get_by_role('button',name='Newly added',exact=True).click()
  t.get_by_label('Sort companies').select_option('name');ck(t.get_by_label('Sort companies').input_value()=='name',f'{w} supported sort');t.get_by_label('Sort companies').select_option('recent');t.get_by_role('button',name='Next page',exact=True).click();ck(t.get_by_role('button',name='Page 2',exact=True).get_attribute('aria-current')=='page',f'{w} reached page2');ck(t.get_by_role('button',name='Next page',exact=True).is_disabled(),f'{w} bounded end');t.locator('.company-pagination').screenshot(path=str(OUT/f'preview-reachable-page2-{w}x{h}.png'))
  t.locator('.product-account summary').click();t.get_by_role('link',name='Sign in',exact=True).wait_for();ck(t.locator('.product-account-panel a').count()==2,f'{w} guest actions');t.screenshot(path=str(OUT/f'preview-account-guest-{w}x{h}.png'));t.locator('.product-account summary').press('Escape');ck(not t.locator('.product-account').get_attribute('open'),f'{w} account Escape');
  t.goto(BASE+'?view=headings');t.evaluate('document.fonts.ready');ck(t.locator('.heading-option').count()==3,f'{w} three heading options');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} heading options no overflow');ck(t.locator('.heading-sample h3').evaluate_all('es=>es.every(e=>e.innerText==="Your next move\\nis on the radar.")'),f'{w} exact words');t.locator('.cr-end-art').scroll_into_view_if_needed();t.wait_for_function("Array.from(document.querySelectorAll('.cr-end-art img')).every(e=>e.complete&&e.naturalWidth>0)");t.evaluate('scrollTo(0,0)');t.screenshot(path=str(OUT/f'jobs-headings-{w}x{h}.png'),full_page=True);
  if w in [390,320]:
   for key in ['a','b','c']:t.locator('.option-'+key).screenshot(path=str(OUT/f'jobs-heading-{key}-{w}.png'))
  c.close()
 for w,h in [(1440,900),(390,844),(320,568)]:
  c,t,errors=setup(w,h,2 if w<500 else 1)
  for state in ['loading','empty','error','missing','long']:
   t.goto(BASE+'?state='+state);t.evaluate('document.fonts.ready');t.wait_for_timeout(100);ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {state} no overflow');ck(not errors,f'{w} {state} no errors');
   if state=='missing':ck(t.locator('.company-card img').count()==0,f'{w} missing/broken logo initials');ck(t.locator('.role-count').count()==0,f'{w} missing count omitted')
   if state=='error':ck('0 companies' not in t.locator('.companies-preview').inner_text(),f'{w} error not zero')
   if state=='loading':ck(t.get_by_label('Loading company cards').count()==1,f'{w} skeleton state')
   t.locator('.cr-end-art').scroll_into_view_if_needed();t.wait_for_function("Array.from(document.querySelectorAll('.cr-end-art img')).every(e=>e.complete&&e.naturalWidth>0)");t.evaluate('scrollTo(0,0)');t.screenshot(path=str(OUT/f'preview-{state}-{w}.png'),full_page=True)
  t.goto(BASE+'?account=signed-in');t.locator('.product-account summary').click();ck(t.locator('.product-account-panel a').count()==4,f'{w} signed-in routes');ck(t.get_by_role('button',name='Sign out',exact=True).count()==1,f'{w} signout preview action');t.screenshot(path=str(OUT/f'preview-account-signed-{w}.png'));t.get_by_role('button',name='Sign out',exact=True).click();ck('Sign in' in t.locator('.product-account summary').inner_text(),f'{w} isolated guest state after signout');c.close()
 ck(not requests,'zero catalogue/auth requests');b.close()
OUT.joinpath('preview-verification.json').write_text(json.dumps(dict(checks=checks,metrics=metrics,blockedRequests=requests),indent=2));print(len(checks),'preview checks passed')
