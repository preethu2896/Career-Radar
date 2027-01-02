from bench import *
def run(p,video=False,shot=''):
 p.set_default_timeout(5000)
 def wait(n=1400):p.wait_for_timeout(n if video else 60)
 def click(k):p.locator('[data-a="'+k+'"]').first.click();wait(850)
 def snap(n):
  if shot:p.screenshot(path=str(out/(shot+n+'.png')),full_page=True,scale='css')
 p.goto(base);p.wait_for_selector('.drop');p.evaluate('document.fonts.ready');wait(4000 if video else 300)
 if shot: p.wait_for_timeout(3000)
 snap('pack');click('sample');p.locator('#consent').check();wait();click('read')
 p.wait_for_selector('[data-group=Name]');p.locator('[data-group=Headline] summary').click();wait()
 p.locator('[data-group=Headline] [data-use]').check();p.locator('[data-group=Headline] textarea').fill('Product designer · Accessibility');wait()
 snap('review')
 for key in ['Experience','Skills','Projects','Education']:
  g=p.locator('[data-group='+key+']');g.locator('summary').click();g.locator('input').first.check();wait(520)
 click('apply');snap('direction');p.locator('[data-pref]').first.fill('Product designer');p.locator('[data-mode]').last.check();wait()
 click('finish');wait(3200);snap('done');click('Profile');wait();snap('profile');click('edit');p.locator('[data-edit=Headline]').fill('Senior product designer');wait();snap('edit');click('finish');click('replace');click('sample');p.locator('#consent').check();click('read')
 p.wait_for_selector('[data-group=Experience]');p.locator('[data-group=Experience] summary').click();wait();snap('compare');click('cancel');assert 'Senior product designer' in p.inner_text('body')
 click('delete');snap('remove');wait();click('cancel');wait()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
  for w in [1440,390]:
   p=b.new_page(viewport=dict(width=w,height=900 if w==1440 else 844));p.on('pageerror',lambda e: print(e));run(p,shot=str(w));p.close()
