from check import *
def run(p,film=False):
 def wait(n=800):p.wait_for_timeout(n if film else 60)
 def go(s):
  p.goto(base+'app.html?s='+s);p.wait_for_selector('h1');wait(1850)
 def tap(k):
  p.locator('[data-a="'+k+'"]').click();wait()
 def upload(name='Design.pdf',data=b'%PDF-1.4\n%%EOF'):
  with p.expect_file_chooser() as fc:tap('browse' if p.locator('[data-a=browse]').count() else 'replace')
  fc.value.set_files(dict(name=name,mimeType='application/pdf',buffer=data))
  wait(620)
 go('welcome')
 p.locator('#roles').press_sequentially('Product designer',delay=85 if film else 1);tap('roles')
 p.locator('#cities').fill('Pune');tap('cities');tap('resume')
 assert p.locator('[data-a=browse]').is_disabled()
 tap('welcome');assert p.locator('[data-a=roles0]').count();tap('resume')
 p.check('#consent');wait()
 if not film:
  for name,data in [('a.txt',b'%PDF-'),('a.pdf',b'wrong'),('big.pdf',b'%PDF-'+b'x'*5242880)]:
   upload(name,data);p.wait_for_selector('[role=alert]');tap('clear')
 upload();assert p.locator('progress').count();p.wait_for_selector('.success');wait(1600);tap('done');p.wait_for_selector('[data-a=jobs]');wait(1500)
 go('profile');tap('change')
 p.locator('#last').fill('Rao');wait()
 p.locator('[value="On-site"]').check();wait()
 if not film:
  tap('cancel');tap('edit');assert p.input_value('#last')=='Rao'
 tap('save');p.wait_for_selector('.heading:has-text("Mira Rao")');wait(1800)
 upload('Updated.pdf');p.wait_for_selector('.success');wait(1400);tap('remove');wait(1300);tap('profile');wait(1700)
 if not film:
  tap('remove');tap('delete');p.wait_for_selector('.drop')
  go('savefail');tap('save');p.wait_for_selector('text=Changes saved.')
  go('uploadfail');tap('retry');p.wait_for_selector('.success')
  go('network');tap('profile');p.wait_for_selector('.heading')
  p.locator('summary').focus();p.keyboard.press('Enter');assert p.locator('details[open]').count();p.keyboard.press('Escape');assert not p.locator('details[open]').count()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
  for w,h in [(1440,900),(320,568),(390,844)]:
   p=b.new_page(viewport=dict(width=w,height=h),is_mobile=w<500,has_touch=w<500)
   bad=[];p.on('request',lambda r:bad.append('unexpected') if r.method!='GET' or not r.url.startswith(base) else None);p.on('pageerror',lambda e:bad.append(str(e)))
   p.set_default_timeout(6000);run(p);assert not bad,bad;print(w,'ok',flush=True);p.close()
  b.close()
