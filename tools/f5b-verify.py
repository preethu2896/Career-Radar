from playwright.sync_api import sync_playwright
import json,os
out='/workspace/shared/F0/jobs-preview'
url='http://localhost:3000/jobs-preview/live/'
sizes=[(1920,1080),(1440,900),(1280,800),(430,932),(390,844),(390,664),(375,812),(320,568)]
results=[];checks=[];errors=[];failed=[];api=[];external=[]
def check(value,label):
 checks.append(dict(check=label,passed=bool(value)))
 if not value: raise AssertionError(label)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 def new(w,h):
  c=b.new_context(viewport=dict(width=w,height=h),is_mobile=w<500,has_touch=w<500,device_scale_factor=1)
  c.route('**/*',lambda route:route.continue_() if route.request.url.startswith('http://localhost:3000/') else (external.append(route.request.url),route.abort())[-1])
  t=c.new_page();t.on('pageerror',lambda e:errors.append(str(e)));t.on('response',lambda r:failed.append([r.status,r.url]) if r.status>=400 else None);t.on('request',lambda r:api.append(r.url) if r.resource_type in ['fetch','xhr'] else None)
  return c,t
 def ready(t,state='default'):
  t.goto(url+'?state='+state);t.locator('.jobs-intro').wait_for();t.evaluate('document.fonts.ready');t.wait_for_timeout(120)
  if not t.locator('dialog').is_visible():
   t.locator('.cr-end').scroll_into_view_if_needed();t.wait_for_timeout(250);t.evaluate('window.scrollTo(0,0)');t.wait_for_timeout(80)
 def shot(t,name):t.screenshot(path=out+'/screenshots/'+name+'.png',full_page=True)
 for w,h in sizes:
  c,t=new(w,h);ready(t)
  m=t.evaluate('''()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,heading:getComputedStyle(document.querySelector('h1')).fontSize,title:getComputedStyle(document.querySelector('.review-job h3')).fontSize,input:getComputedStyle(document.querySelector('#job-query')).fontSize,canvases:document.querySelectorAll('canvas').length,cards:document.querySelectorAll('.review-job').length,footer:!!document.querySelector('.cr-end')})''')
  check(m['scroll']==w,f'{w}x{h}: no horizontal overflow');check(m['heading']==('36px' if w<500 else '48px'),f'{w}x{h}: heading specification');check(m['input']=='16px',f'{w}x{h}: 16px search input');check(m['canvases']==0 and m['footer'],f'{w}x{h}: static mascots and shared footer')
  shot(t,f'default-{w}x{h}');results.append(dict(viewport=[w,h],metrics=m));c.close()
 for w,h in [(1440,900),(390,844),(320,568)]:
  c,t=new(w,h)
  for state in ['autocomplete','active','sheet','loading','empty','error','pagination','end']:
   ready(t,state)
   check(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w}: {state} no horizontal overflow')
   shot(t,f'{state}-{w}')
   if state=='sheet':t.screenshot(path=out+f'/screenshots/sheet-viewport-{w}.png')
   if w in [1440,390]:
    selector={'autocomplete':'.suggestions','active':'.active-chips','sheet':'.filter-sheet','loading':'.card-stack','empty':'.result-state','error':'.result-state','pagination':'.number-pages','end':'.end-state'}[state]
    t.locator(selector).screenshot(path=out+f'/screenshots/close-{state}-{w}.png')
  ready(t)
  if w==1440:
   for name,selector in [('card','.review-job:first-child'),('search','.search-row'),('filters','.review-sidebar'),('stack','.jobs-intro'),('footer','.cr-end')]:t.locator(selector).screenshot(path=out+'/screenshots/close-'+name+'.png')
  if w<500:
   t.locator('.open-filters').click();t.locator('dialog select').first.select_option('Remote');check(t.locator('.active-chips').count()==0,f'{w}: draft not applied immediately')
   t.get_by_role('button',name='Close filters',exact=True).click();check(t.locator('.active-chips').count()==0,f'{w}: closing discards draft')
   t.locator('.open-filters').click();check(t.locator('dialog select').first.input_value()=='',f'{w}: draft resets to applied')
   t.locator('dialog select').first.select_option('Remote');t.locator('dialog').get_by_role('button',name='Apply filters',exact=True).click();check(t.locator('.active-chips').inner_text().find('Remote')>=0,f'{w}: apply filters together')
   t.locator('.open-filters').click();t.keyboard.press('Escape');check(not t.locator('dialog').is_visible(),f'{w}: Escape closes sheet')
   check(t.evaluate("[...document.querySelectorAll('.jobs-review button,.jobs-review select')].filter(e=>e.getBoundingClientRect().width&&getComputedStyle(e).visibility!=='hidden').every(e=>e.getBoundingClientRect().height>=44)"),f'{w}: new button/select touch heights >=44px')
  ready(t,'autocomplete');t.locator('#job-query').press('ArrowDown');check(t.locator('#job-query').get_attribute('aria-activedescendant')=='term-0',f'{w}: keyboard suggestion highlight');t.locator('#job-query').press('Enter');check(t.locator('#job-query').input_value().startswith('Software'),f'{w}: keyboard suggestion selected');check(t.locator('.suggestions').count()==0,f'{w}: selection closes autocomplete')
  ready(t);t.locator('#job-query').fill('Product');t.locator('#job-query').press('Escape');t.locator('.search-button').click();t.locator('#job-query').fill('');t.locator('#job-query').focus();check('Product' in t.locator('.suggestions').inner_text(),f'{w}: recent search local only')
  ready(t,'pagination');t.get_by_role('button',name='Previous page',exact=True).click();check(t.get_by_role('button',name='Page 5',exact=True).get_attribute('aria-current')=='page',f'{w}: numbered previous navigation');t.get_by_role('button',name='Page 1',exact=True).click();check(t.get_by_role('button',name='Previous page',exact=True).is_disabled(),f'{w}: first page previous disabled')
  ready(t,'error');t.get_by_role('button',name='Try again',exact=True).click();check(t.get_by_role('button',name='Trying again…',exact=True).is_disabled(),f'{w}: retry feedback');t.wait_for_timeout(700);check(t.get_by_role('button',name='Try again',exact=True).is_enabled(),f'{w}: retry returns')
  c.close()
 check(not errors,'No JavaScript errors');check(not failed,'No failed HTTP responses');check(not api,'Zero fetch/XHR requests');check(not external,'No external requests')
 b.close()
json.dump(dict(results=results,checks=checks,errors=errors,failed=failed,api=api,external=external),open(out+'/verification.json','w'),indent=2)
print(json.dumps(dict(viewports=len(results),checks=len(checks),errors=errors,failed=failed,api=api,external=external)))
