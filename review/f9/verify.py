from playwright.sync_api import sync_playwright
from pathlib import Path
import json
OUT=Path('/workspace/shared/F0/f9-auth');BASE='http://localhost:3000/f9-auth/interactive/';checks=[];events=[];metrics=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 def setup(w,h,dpr=1,fail=False):
  c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,is_mobile=w<500,has_touch=w<500);t=c.new_page();errors=[];requests=[]
  def route(r):
   requests.append(r.request.url)
   if ('/api/' in r.request.url or 'clerk' in r.request.url or 'supabase.co' in r.request.url or r.request.method not in ['GET','HEAD']):events.append(r.request.url);r.abort()
   elif fail and '.webp' in r.request.url:r.abort()
   else:r.continue_()
  c.route('**/*',route);t.on('pageerror',lambda e:errors.append(str(e)));return c,t,errors,requests
 def ready(t,url):
  t.goto(url);t.evaluate('document.fonts.ready');t.locator('.mascot-art img').wait_for(state='attached');t.wait_for_function('()=>document.querySelector(".mascot-art img").complete')
 for w,h,dpr in [(1920,1080,1),(1440,900,1),(1280,800,1),(768,1024,2),(430,932,2),(390,844,3),(390,664,3),(375,812,2),(320,568,2)]:
  for mode in ['signin','signup']:
   c,t,errors,reqs=setup(w,h,dpr);ready(t,BASE+'?mode='+mode);ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{mode} {w} no overflow');ck(t.locator('h1').count()==1,f'{mode} {w} heading hierarchy');ck(t.locator('.mascot-art').count()==1,f'{mode} {w} one mascot');ck(t.locator('.mascot-art').get_attribute('data-character')==('Mark' if mode=='signin' else 'Stack'),f'{mode} {w} correct character');ck(t.locator('canvas').evaluate('e=>e.width===0&&e.height===0'),f'{mode} {w} static no canvas allocation');ck(t.locator('.field input').evaluate_all('es=>es.every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)'),f'{mode} {w} input font');ck(t.locator('input[name=email]').get_attribute('autocomplete')=='username',f'{mode} {w} email autocomplete');ck(t.locator('input[name=password]').get_attribute('autocomplete')==('current-password' if mode=='signin' else 'new-password'),f'{mode} {w} password manager');ck(t.locator('.auth-review button,.auth-review a').evaluate_all('es=>es.filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().height>=43.9)'),f'{mode} {w} 44px targets');ck(not errors,f'{mode} {w} no errors');ck(not any(n in r for n in ['Glide.webp','wind.mp4','phone.mp4','book.webp','tassel.webp'] for r in reqs),f'{mode} {w} no unnecessary assets');
   if w<=850:ck(t.locator('.mascot-art').bounding_box()['height']<=80,f'{mode} {w} compact scene');ck(t.locator('.brand').bounding_box()['y']<t.locator('.welcome').bounding_box()['y'],f'{mode} {w} brand first')
   t.screenshot(path=str(OUT/f'{mode}-full-{w}x{h}.png'),full_page=True);t.screenshot(path=str(OUT/f'{mode}-viewport-{w}x{h}.png'));t.locator('.welcome').screenshot(path=str(OUT/f'{mode}-mascot-{w}.png'));t.locator('form').screenshot(path=str(OUT/f'{mode}-form-{w}.png'))
   rect=t.locator('.auth-review').bounding_box();metrics.append(dict(viewport=[w,h,dpr],mode=mode,scene=t.locator('.mascot-art').bounding_box(),formTop=t.locator('form').bounding_box()['y'],primaryTop=t.locator('form .primary').bounding_box()['y'],requests=len(reqs)));t.get_by_role('button',name='Show password',exact=True).click();ck(t.locator('input[name=password]').get_attribute('type')=='text',f'{mode} {w} visibility');
   if mode=='signup':ck(t.locator('input[name=confirmPassword]').get_attribute('type')=='password',f'{mode} {w} independent visibility');ck(t.locator('a[href="/terms"]').count()==1 and t.locator('a[href="/privacy"]').count()==1,f'{mode} {w} legal routes');ck(t.locator('input[name=givenName]').get_attribute('autocomplete')=='given-name',f'{mode} {w} first name')
   t.locator('form .primary').click();ck('No credentials were read or sent' in t.locator('.preview-notice').inner_text(),f'{mode} {w} submit isolated');ck(t.locator('.transition-state').count()==0,f'{mode} {w} no fake success');t.locator('input[name=email]').focus();t.keyboard.press('Tab');ck(t.locator('input[name=password]').evaluate('e=>e===document.activeElement'),f'{mode} {w} keyboard');ck(t.locator('input[name=password]').evaluate('e=>getComputedStyle(e).outlineStyle')=='solid',f'{mode} {w} visible focus');c.close()
 for w,h in [(1440,900),(390,844),(320,568)]:
  c,t,errors,reqs=setup(w,h,3 if w<500 else 1)
  for state in ['verification','invalid-code','recovery','reset','pending','invalid-credentials','network-error','existing-account','success']:
   ready(t,BASE+'?mode=signup&state='+state);ck(t.evaluate('document.documentElement.scrollWidth===innerWidth'),f'{w} {state} no overflow');ck(not errors,f'{w} {state} no JS errors')
   if state in ['verification','invalid-code','reset']:ck(t.locator('input[name=verificationCode]').get_attribute('autocomplete')=='one-time-code',f'{w} {state} code autocomplete');ck(t.locator('input[name=verificationCode]').get_attribute('inputmode')=='numeric',f'{w} {state} numeric keyboard hint')
   if state=='pending':ck(t.locator('form .primary').is_disabled(),f'{w} pending disabled')
   if state=='success':ck('No sign-in occurred' in t.locator('.transition-state').inner_text(),f'{w} success controlled only')
   t.screenshot(path=str(OUT/f'state-{state}-{w}.png'),full_page=True)
  t.goto(BASE+'?mode=signin');t.locator('.review-tools summary').click();ck(t.locator('.brand').bounding_box()['y']>t.locator('.review-tools').bounding_box()['height'],f'{w} expanded toolbar no overlap');c.close()
 # Animation work is finite, optional and disconnected from field contents.
 for mode in ['signin','signup']:
  c,t,errors,reqs=setup(390,844,3);ready(t,BASE+'?mode='+mode+'&motion=subtle');t.wait_for_function('()=>document.querySelector("canvas").dataset.draws>0');t.locator('input[name=password]').focus();t.wait_for_timeout(750);canvas=t.locator('canvas');ck(canvas.evaluate('e=>e.width>0&&e.height<=324'),mode+' bounded backing');n=canvas.get_attribute('data-draws');t.locator('input[name=password]').fill('controlled-not-a-real-password');t.wait_for_timeout(150);ck(canvas.get_attribute('data-draws')==n,mode+' contents do not drive animation');t.screenshot(path=str(OUT/f'animated-{mode}-390.png'),full_page=True)
  t.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))");t.wait_for_timeout(100);n=canvas.get_attribute('data-draws');t.wait_for_timeout(400);ck(canvas.get_attribute('data-draws')==n,mode+' hidden suspension');t.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))");t.emulate_media(reduced_motion='reduce');t.wait_for_timeout(100);n=canvas.get_attribute('data-draws');t.wait_for_timeout(400);ck(canvas.get_attribute('data-draws')==n,mode+' reduced motion stops');ck(not errors,mode+' animation no errors');c.close()
 c,t,errors,reqs=setup(320,568,2,fail=True);t.goto(BASE);t.get_by_role('button',name='Sign in',exact=True).wait_for();ck(t.get_by_role('button',name='Sign in',exact=True).is_enabled(),'art failure preserves form');ck(not errors,'art failure no JS exception');c.close();ck(not events,'zero auth/catalogue/write requests');b.close()
OUT.joinpath('preview-verification.json').write_text(json.dumps(dict(checks=checks,metrics=metrics,forbiddenRequests=events),indent=2));print(len(checks),'preview checks passed')
