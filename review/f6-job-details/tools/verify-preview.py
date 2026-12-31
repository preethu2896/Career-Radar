"""Offline preview verification: no catalogue/identity/checkout request is permitted."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,sys
BASE=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:3000/f6-job-details/preview/'
OUT=Path('/workspace/shared/F0/f6-job-details/screenshots');OUT.mkdir(parents=True,exist_ok=True)
SIZES=[(1920,1080,1),(1440,900,1),(1280,800,1),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]
STATES=['signed-out','setup','free','exhausted','unlocked','paid','expired','access-error','checking','long','missing','related','related-error','related-empty','loading','error','unavailable']
checks=[];metrics=[];requests=[];errors=[];bad=[];network=[]
def ck(value,name):
 checks.append(dict(name=name,passed=bool(value)))
 assert value,name
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 def page(w,h,dpr=1):
  t=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=dpr,is_mobile=w<500,has_touch=w<500)
  def route(r):
   u=r.request.url
   if '/api/' in u or 'supabase.co' in u or 'action=access' in u or 'checkout' in u:
    network.append(u);r.abort()
   else:r.continue_()
  t.route('**/*',route);t.on('pageerror',lambda e:errors.append(str(e)));t.on('request',lambda r:requests.append(dict(url=r.url,method=r.method,type=r.resource_type)));t.on('response',lambda r:bad.append([r.status,r.url]) if r.status>=400 else None)
  return t
 def ready(t,state):
  t.goto(BASE+'?state='+state,wait_until='domcontentloaded');t.evaluate('document.fonts.ready');t.locator('.detail-preview').wait_for();t.wait_for_timeout(120)
 def full(t,name):
  t.locator('.cr-end').scroll_into_view_if_needed();t.wait_for_timeout(120);t.evaluate("scrollTo({top:0,behavior:'instant'})");t.wait_for_timeout(100);t.screenshot(path=str(OUT/(name+'.png')),full_page=True)
 for w,h,dpr in SIZES:
  t=page(w,h,dpr);ready(t,'free')
  ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w}x{h} no overflow')
  ck(t.locator('h1').count()==1,f'{w} one page heading')
  ck(t.locator('canvas').count()==0,f'{w} no animated mascots')
  ck(t.locator('.cr-end-art img').count()==3,f'{w} original static footer trio')
  ck('checked' not in t.locator('.detail-preview').inner_text().lower(),f'{w} posted date only')
  ck(t.locator('.detail-preview :is(button,a)').evaluate_all('es=>es.filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().height>=43.9)'),f'{w} 44px content targets')
  ck(t.locator('.detail-preview a[href^="http"]').count()==0,f'{w} no protected external destination')
  ck(t.locator('.source-logo').first.evaluate('e=>getComputedStyle(e).display')=='grid',f'{w} fallback centered')
  m=t.locator('.detail-layout').evaluate('e=>({columns:getComputedStyle(e).gridTemplateColumns,headerFont:getComputedStyle(e.querySelector("h1")).fontSize})');metrics.append(dict(viewport=[w,h],dpr=dpr,layout=m))
  ck(m['headerFont']==('36px' if w<=800 else '48px'),f'{w} title scale')
  t.screenshot(path=str(OUT/f'preview-viewport-{w}x{h}.png'));full(t,f'preview-page-{w}x{h}');t.locator('.job-header').screenshot(path=str(OUT/f'preview-header-{w}.png'))
  if w in [1440,390]:
   t.locator('.access-card').screenshot(path=str(OUT/f'preview-free-card-{w}.png'));t.locator('.related-roles').screenshot(path=str(OUT/f'preview-related-{w}.png'))
  t.close()
 for w,h in [(1440,900),(390,844)]:
  for state in STATES:
   t=page(w,h,2 if w==390 else 1);ready(t,state)
   ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {state} no overflow')
   ck(t.locator('.detail-preview a[href^="http"]').count()==0,f'{w} {state} no external URL')
   if t.locator('.access-card').count() and state!='loading':
    t.locator('.access-card').screenshot(path=str(OUT/f'preview-{state}-card-{w}.png'))
    button=t.locator('.access-card button');ck(button.is_disabled()==(state in ['expired','checking']),f'{w} {state} access availability')
    if not button.is_disabled():
     button.click();ck('No sign-in, unlock, payment' in t.locator('.review-feedback').inner_text(),f'{w} {state} action cannot grant access');ck(not network,f'{w} {state} no backend call')
   if state=='missing':
    ck(t.locator('.role-meta,.posted,.additional-info').count()==0,f'{w} missing metadata omitted')
    ck('source did not provide a description' in t.locator('.description').inner_text(),f'{w} genuine missing-description state')
   if state=='paid':ck('Pro access is active' in t.locator('.access-card').inner_text(),f'{w} paid state')
   if state=='exhausted':ck('Purchases are not available' in t.locator('.access-card').inner_text(),f'{w} purchase gate')
   if state in ['long','missing','expired','loading','error','unavailable','related-error','related-empty']:full(t,f'preview-{state}-{w}')
   t.close()
 t=page(390,844,3);ready(t,'long');t.locator('.access-card').scroll_into_view_if_needed();t.wait_for_timeout(180);ck(not t.locator('.mobile-application').is_visible(),'mobile bar hidden while access card visible')
 t.locator('.source-section').nth(2).scroll_into_view_if_needed();t.wait_for_timeout(180);ck(t.locator('.mobile-application').is_visible(),'mobile bar shown after inline card leaves viewport');ck(t.locator('.mobile-application button').bounding_box()['height']>=44,'sticky target at least 44px');t.screenshot(path=str(OUT/'preview-mobile-sticky.png'))
 t.emulate_media(reduced_motion='reduce');t.wait_for_timeout(100);ck(t.locator('canvas').count()==0,'reduced motion no animation resources');t.locator('.cr-end').scroll_into_view_if_needed();t.wait_for_timeout(180);ck(not t.locator('.mobile-application').is_visible(),'mobile bar hidden at footer');t.close()
 t=page(320,568,2);ready(t,'long');t.locator('.access-card').scroll_into_view_if_needed();t.wait_for_timeout(150);t.locator('.source-section').nth(3).scroll_into_view_if_needed();t.wait_for_timeout(150);ck(t.locator('.mobile-application').is_visible(),'320px sticky control fits');ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),'320px sticky no overflow');t.screenshot(path=str(OUT/'preview-mobile-sticky-320.png'));t.close()
 t=page(390,844);ready(t,'free');select=t.locator('.review-tools select');select.focus();ck(select.evaluate('e=>e===document.activeElement'),'state selector keyboard focus');select.select_option('unlocked');t.locator('.access-card button').focus();t.keyboard.press('Enter');ck('No sign-in' in t.locator('.review-feedback').inner_text(),'keyboard action safe');t.locator('.access-card button').focus();ck(t.locator('.access-card button').evaluate('e=>getComputedStyle(e).outlineStyle')!='none','keyboard focus visible');t.close()
 ck(not network,'zero API/auth/payment requests');ck(not errors,'no JavaScript exceptions');ck(not bad,'no HTTP asset failures');b.close()
OUT.parent.joinpath('verification.json').write_text(json.dumps(dict(checks=checks,metrics=metrics,apiRequests=network,jsErrors=errors,httpFailures=bad,requests=requests),indent=2));print(len(checks),'preview checks passed; zero API/auth/payment requests; eight responsive configurations')
