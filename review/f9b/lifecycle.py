"""Instrument the private review host only. No field content or personal data collected."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
out=Path('/workspace/shared/F0/f9c')
base='http://localhost:3000/f9c/interactive/'
passed=[]
def test(v,k):
    assert v,k
    passed.append(k)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    p=b.new_page(viewport=dict(width=1440,height=900))
    p.add_init_script("""window.activeTimers=new Set;window.activeFrames=new Set;let st=window.setTimeout,ct=window.clearTimeout,raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame;window.setTimeout=(fn,d,...args)=>{let id=st(()=>{activeTimers.delete(id);fn(...args)},d);activeTimers.add(id);return id};window.clearTimeout=id=>{activeTimers.delete(id);ct(id)};window.requestAnimationFrame=fn=>{let id=raf(t=>{activeFrames.delete(id);fn(t)});activeFrames.add(id);return id};window.cancelAnimationFrame=id=>{activeFrames.delete(id);caf(id)};
    window.animationsSeen=[];let animate=Element.prototype.animate;Element.prototype.animate=function(k,o){if(this.className=='actor')animationsSeen.push(k.transform);return animate.call(this,k,o)}
    """)
    p.goto(base)
    p.wait_for_selector('.troupe[data-phase=entrance]')
    test(p.evaluate("animationsSeen.length===3&&animationsSeen[2].length===5"),'three entrances including banked flight')
    p.wait_for_selector('.troupe[data-phase=settled]')
    test(p.evaluate("document.querySelector('.talk').textContent.includes('welcome')"),'arrival dialogue')
    p.locator('.pause').click();p.wait_for_timeout(250)
    test(p.evaluate("!activeTimers.size&&!activeFrames.size&&!document.getAnimations().length"),'pause releases timers and animations')
    p.locator('.pause').click()
    p.mouse.move(6,110);p.wait_for_timeout(120)
    p.evaluate("window.prev=[...document.querySelectorAll('canvas')].map(c=>c.toDataURL())")
    p.mouse.move(1270,745);p.wait_for_timeout(120)
    test(p.evaluate("[...document.querySelectorAll('canvas')].every((c,i)=>c.toDataURL()!=prev[i])"),'cursor moves all three gazes')
    p.locator('#password').focus()
    p.evaluate("window.prev=[...document.querySelectorAll('canvas')].map(c=>c.toDataURL())")
    for a in p.locator('canvas').all():a.hover()
    test(p.evaluate("[...document.querySelectorAll('canvas')].every((c,i)=>c.toDataURL()==prev[i])"),'no eye changes while hovering during privacy')
    p.set_viewport_size(dict(width=768,height=1024));p.wait_for_timeout(300)
    test(p.evaluate("!activeTimers.size&&!activeFrames.size&&!document.querySelector('canvas')"),'unmount releases timers and frames')
    p.set_viewport_size(dict(width=1000,height=560))
    p.wait_for_selector('.troupe[data-eyes=closed]')
    test(p.evaluate("animationsSeen.length===3"),'minimum desktop keeps focus and skips replay')
    p.set_viewport_size(dict(width=999,height=560));p.wait_for_timeout(200)
    test(not p.locator('.meadow').count(),'below threshold excludes scene')
    p.close()
    p=b.new_page()
    p.route('**/scene-*.js',lambda r:r.abort())
    p.goto(base);p.locator('input[name=email]').focus();p.keyboard.press('Enter')
    test(p.locator('.preview-notice').is_visible() and not p.locator('canvas').count(),'form usable after module failure')
    b.close()
print(len(passed),'lifecycle checks')
(out/'lifecycle.json').write_text(json.dumps(passed,indent=2))
