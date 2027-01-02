from bench import *
def run(p,video=False,shot=''):
 p.set_default_timeout(9000)
 def wait(n=1000):p.wait_for_timeout(n if video else 60)
 def click(a):p.locator('[data-a="'+a+'"]').first.click();wait(680)
 def snap(n):
  if shot:p.screenshot(path=str(out/(shot+n+'.png')),scale='css',full_page=True)
 def choose(name):
  p.locator('[type=file]').set_input_files('public/pdf/'+name+'.pdf')
  p.get_by_text('Ready to save',exact=True).wait_for()
  wait(1200);p.locator('#consent').check();wait()
 p.goto(base);p.wait_for_selector('.drop');p.evaluate('document.fonts.ready');p.wait_for_timeout(3350)
 snap('pack');choose('career');snap('selected');click('read');wait(1800)
 p.locator('[data-pref]').first.fill('Product designer');wait()
 p.locator('[data-pref]').last.fill('Pune');p.locator('[data-mode]').last.check();wait();snap('direction')
 click('back');click('read');click('finish');p.wait_for_selector('.jobs-page');wait(750)
 p.locator('.product-account summary').click();click('Profile')
 p.get_by_text('Figma',exact=True).wait_for();wait();snap('profile')
 click('edit');p.locator('[data-edit=Headline]').fill('Senior product designer');wait();snap('edit')
 click('finish');click('replace');choose('engineering');click('read')
 p.locator('[data-group=Experience] summary').click();wait();snap('compare')
 click('cancel');assert 'Senior product designer' in p.inner_text('body')
 click('delete');snap('remove');wait();click('cancel');wait()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
  for w in [1440,390]:
   p=b.new_page(viewport=dict(width=w,height=900 if w==1440 else 844),is_mobile=w==390,has_touch=w==390)
   p.on('pageerror',lambda e:print(e,flush=True));p.on('response',lambda r:print(r.status,r.url,flush=True) if r.status>=400 else None)
   run(p,shot=str(w));p.close()
