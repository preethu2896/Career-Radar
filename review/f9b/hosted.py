"""Check the portal's underlying HTTP service and fixed frame routes."""
from playwright.sync_api import sync_playwright
import socket,urllib.request
host=socket.gethostbyname(socket.gethostname())
base=f'http://{host}:3000/f9b/'
print(base)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
    p=b.new_page(viewport={'width':1440,'height':900})
    p.set_default_timeout(5000)
    assert p.goto(base).status==200
    targets=p.evaluate("[...new Set([...document.links,...document.images,...document.querySelectorAll('video')].map(e=>e.href||e.src))]")
    for url in targets:
        assert url.startswith('http://'+host+':3000/')
        with opener.open(url,timeout=5) as r:assert r.status==200
    print(len(targets),'gallery and media destinations HTTP 200')
    for url in targets:
        if url.endswith('.html'):
            p.goto(url)
            fr=p.frame_locator('iframe')
            fr.locator('.brand').wait_for()
            if 'desktop' in url:fr.locator('.troupe[data-eyes]').wait_for()
            assert fr.locator('canvas').count()==(3 if 'desktop' in url else 0)
            assert fr.locator('[name=givenName]').count()==int('signup' in url)
            print(url.split('/')[-1],'passed')
        if 'demo=' in url or 'still=' in url:
            p.goto(url)
            p.wait_for_selector('.troupe[data-eyes]')
            if 'privacy' in url:p.wait_for_selector('[data-eyes=closed]')
            elif 'name' in url:p.locator('.talk').filter(has_text='Preetham').wait_for()
            elif 'chat' in url:p.locator('.talk').filter(has_text='Ready').wait_for()
            elif 'arrival' in url:p.wait_for_selector('[data-phase=entrance]')
            else:p.wait_for_selector('[data-phase=suspended]')
            print(url.split('?')[-1],'passed')
    b.close()
