from bench import *
from urllib.request import build_opener,ProxyHandler
opener=build_opener(ProxyHandler({}))
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 for w,h in [(390,844),(320,568),(430,932),(844,390)]:
  p=b.new_page(viewport=dict(width=w,height=h),is_mobile=True,has_touch=True)
  p.set_default_timeout(9000)
  assert p.goto(base+'gallery.html').ok
  assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
  if w==390:
   links=p.evaluate('[...new Set([...document.links].map(a=>a.href))]')
   for link in links:
    with opener.open(link) as r:assert r.status==200 and r.read(15)
   print(len(links),'links ok',flush=True)
   p.evaluate("document.querySelector('video').play()");p.wait_for_timeout(850)
   assert p.evaluate("document.querySelector('video').currentTime>0")
   p.evaluate("const v=document.querySelector('video');v.src='mobile.mp4';v.play()");p.wait_for_timeout(1000);assert p.evaluate("document.querySelector('video').currentTime>0")
  for st in ['welcome','profile']:
   assert p.goto(base+'viewer.html?'+st).ok
   f=p.frame_locator('iframe')
   f.locator('h1').wait_for()
   assert f.locator('body').evaluate('e=>innerWidth===1440')
   assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
   if st=='welcome':
    f.locator('.who2').wait_for()
    p.get_by_text('Use sample',exact=True).tap();f.get_by_text('Ready to save').wait_for();p.get_by_text('Toggle consent').tap();p.get_by_text('Continue',exact=True).tap();f.locator('[data-pref]').first.wait_for();p.get_by_text('Explore jobs',exact=True).tap();f.locator('.jobs-page').wait_for();p.get_by_text('View profile',exact=True).tap();f.get_by_text('Figma',exact=True).wait_for()
   else:
    p.get_by_text('Edit',exact=True).tap();f.locator('[data-edit=Headline]').wait_for()
  print(w,'viewers pass',flush=True);p.close()
 b.close()
