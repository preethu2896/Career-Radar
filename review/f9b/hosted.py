"""Exercise the private preview service via its non-loopback address."""
from playwright.sync_api import sync_playwright
from urllib.request import build_opener,ProxyHandler
import socket
base='http://'+socket.gethostbyname(socket.gethostname())+':3000/f9c/'
opener=build_opener(ProxyHandler({}))
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 for w,h in [(320,568),(390,844),(430,932),(844,390)]:
    p=b.new_page(viewport=dict(width=w,height=h),is_mobile=True,has_touch=True)
    assert p.goto(base).status==200
    assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
    if w==320:
        targets=p.evaluate("[...new Set([...document.links,...document.images,...document.querySelectorAll('video')].map(e=>e.href||e.src))]")
        for url in targets:
            assert url.startswith(base)
            with opener.open(url,timeout=5) as r:assert r.status==200
        print(len(targets),'HTTP 200',flush=True)
    for key in ('signin','signup'):
        p.goto(base+key+'-1440x900.png')
        assert p.locator('img').evaluate('i=>i.naturalWidth===1440&&i.naturalHeight===900')
        p.goto(base+'interactive/?mode='+key)
        p.locator('.google img').wait_for()
        assert p.locator('.meadow,canvas').count()==0
    p.goto(base)
    p.evaluate("document.querySelector('video').play()")
    p.wait_for_timeout(550)
    assert p.evaluate("document.querySelector('video').currentTime>0")
    print('gallery, PNGs, forms, video playback',w,h,flush=True)
    p.close()
 p=b.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True)
 p.set_default_timeout(6500)
 for demo in ['name','privacy','chat']:
    p.goto(base+'desktop/?demo='+demo)
    f=p.frame_locator('iframe')
    if demo=='privacy':f.locator('[data-eyes=closed]').wait_for()
    else:f.locator('.talk').filter(has_text=('Preetham' if demo=='name' else 'Ready')).wait_for()
    print('demo',demo,'passed')
 b.close()
