from playwright.sync_api import sync_playwright
from pathlib import Path
import json
out=Path('/workspace/shared/F0/f9c')
checks=[]
def ok(v,t):
    assert v,t
    checks.append(t)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h in [(390,844),(430,932),(320,568),(844,390)]:
    p=b.new_page(viewport=dict(width=w,height=h),is_mobile=True,has_touch=True,device_scale_factor=2)
    p.set_default_timeout(6000)
    p.goto('http://localhost:3000/f9c/desktop/')
    f=p.frame_locator('iframe')
    f.locator('.troupe[data-phase=entrance]').wait_for()
    ok(p.evaluate("document.documentElement.scrollWidth===innerWidth"),'fit')
    ok(f.locator('.editorial').is_visible() and f.locator('canvas').count()==3,'editorial and trio')
    ok(f.locator('body').evaluate("e=>e.clientWidth===1440&&e.scrollHeight===900"),'virtual frame')
    f.locator('.troupe[data-phase=settled]').wait_for()
    p.wait_for_timeout(320)
    p.screenshot(path=out/f'viewer-{w}.png',full_page=True)
    ok(f.locator('canvas').evaluate_all('cs=>cs.every(c=>c.getBoundingClientRect().left>0&&c.getBoundingClientRect().right<749)'),'settled')
    p.locator('#sample').tap()
    f.locator('.talk').filter(has_text='Preetham').wait_for()
    ok(f.locator('[name=givenName]').is_visible(),'sample in signup')
    p.locator('#privacy').tap()
    f.locator('[data-eyes=closed]').wait_for()
    ok(f.locator('.talk').is_visible(),'privacy')
    p.locator('#open').tap()
    f.locator('[data-eyes=open]').wait_for()
    p.locator('#chat').tap()
    f.locator('.talk').filter(has_text='Ready').wait_for()
    ok(True,'chat')
    p.locator('#replay').tap()
    f.locator('[data-phase=entrance]').wait_for()
    ok(True,'replay')
    f.locator('[data-phase=settled]').wait_for()
    for i,key in enumerate(['stack','mark','glide']):
        p.locator('#'+key).tap()
        p.wait_for_timeout(300)
        ok(f.locator('canvas').nth(i).evaluate("e=>e.getAnimations().some(a=>a.id==='greeting')"),key)
    p.locator('#signin').tap()
    f.locator('h1').filter(has_text='Welcome').wait_for()
    ok(True,'switch')
    p.close()
    print(w,h,len(checks),flush=True)
 b.close()
(out/'phone.json').write_text(json.dumps(checks))
