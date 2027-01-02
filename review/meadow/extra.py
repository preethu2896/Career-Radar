from bench import *
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 for width,height in [(1440,900),(390,844)]:
  p=b.new_page(viewport=dict(width=width,height=height),is_mobile=width==390,has_touch=width==390)
  p.set_default_timeout(12000)
  def click(k):p.locator('[data-a="'+k+'"]').first.click()
  def file(key):
   p.locator('[type=file]').set_input_files('public/pdf/'+key+'.pdf')
   p.get_by_text('Ready to save',exact=True).wait_for()
   p.locator('#consent').check()
  def loaded():
   for _ in range(160):
    if p.evaluate('inspectState().pending'):return
    p.wait_for_timeout(100)
   raise AssertionError('Extraction deadline')
  p.goto(base+'?bench');p.wait_for_selector('.drop')
  if width==1440:
   p.wait_for_selector('.talk')
   assert p.evaluate("""()=>{let c=document.querySelector('.onboard section').getBoundingClientRect();return [...document.querySelectorAll('.actor,.talk')].every(el=>{let r=el.getBoundingClientRect();return r.right<c.left||r.left>c.right})}""")
   p.emulate_media(reduced_motion='reduce');p.wait_for_timeout(200);assert p.evaluate('!document.querySelector("#stage").getAnimations({subtree:true}).length')
   p.emulate_media(reduced_motion='no-preference')
  p.locator('[type=file]').set_input_files(dict(name='bad.pdf',mimeType='application/pdf',buffer=b'wrong header'))
  p.get_by_text('Choose a valid PDF',exact=False).wait_for()
  file('career');click('unpick');assert p.locator('[data-a=read]').is_disabled()
  file('career');click('read');click('back');file('scan');click('read');loaded();click('finish')
  p.wait_for_selector('.jobs-page');p.locator('.product-account summary').click();click('Profile')
  assert 'Figma' not in p.inner_text('body') and 'No details found' in p.inner_text('body')
  p.screenshot(path=str(out/(str(width)+'fallback.png')),full_page=True,scale='css')
  click('edit');click('plus:Headline');p.locator('[data-edit=Headline]').fill('Designer');click('finish');assert 'Designer' in p.inner_text('body')
  click('replace');file('career');click('read');p.wait_for_selector('[data-group=Headline]');assert 'Replace current' in p.locator('[data-group=Headline]').text_content()
  click('cancel');assert 'Designer' in p.inner_text('body') and 'Product Designer' not in p.inner_text('body')
  p.locator('.product-account summary').click();click('Sign out');p.wait_for_selector('.drop')
  assert not p.locator('[type=file]').input_value()
  p.goto(base+'?bench');p.wait_for_selector('.drop')
  assert p.evaluate("""async()=>{let f=new File(['%PDF-','x'.repeat(5242880)],'x.pdf',{type:'application/pdf'});let a=engine.extract(f);engine.stop();return !await engine.valid(f)&&(await a).status==='cancelled'&&(await engine.extract(f,'extended',1)).status==='timeout'}""")
  print(width,'validation, stale selection, timeout, fallback, optional preferences, conflict protection and sign-out passed',flush=True)
  p.close()
