"""Run against the isolated Cloud preview server. Never submit a real form."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,sys
out=Path('/workspace/shared/F0/f9c')
base='http://localhost:3000/f9c/interactive/'
checks=[];errors=[]
def check(ok,label):
    assert ok,label
    checks.append(label)
def page(w=1440,h=900,query='',**kw):
    p=b.new_page(viewport=dict(width=w,height=h),**kw)
    p.set_default_timeout(4500)
    p.on('pageerror',lambda e: errors.append('browser error'))
    p.on('request',lambda r:errors.append('unexpected request') if r.method!='GET' or not r.url.startswith(('http://localhost:3000/hero/',base)) else None)
    p.on('response',lambda r:errors.append('HTTP error') if r.status>=400 else None)
    p.goto(base+'?'+query)
    p.wait_for_selector('.brand')
    p.evaluate('document.fonts.ready')
    if w>=1000:p.wait_for_selector('.troupe[data-eyes]')
    return p
def shot(p,name):
    p.screenshot(path=out/(name+'.png'),full_page=True)
def eyes(p,mode):
    check(p.locator('.troupe').get_attribute('data-eyes')==mode,'eyes '+mode)
def state(p,s):
    p.locator('details').evaluate('(el)=>el.open=true')
    p.locator('[aria-label="Preview state"]').evaluate("(e,s)=>{e.value=s;e.dispatchEvent(new Event('change',{bubbles:true}))}",s)
    p.locator('details').evaluate('(el)=>el.open=false')
    p.wait_for_timeout(250)
def layout(p,key,desk):
    check(p.evaluate('document.documentElement.scrollWidth<=innerWidth'),key+' fits')
    check(p.evaluate('''[...document.querySelectorAll("a,button,input,select,summary")].every(e=>{const r=(e.type==='checkbox'?e.closest('label'):e).getBoundingClientRect();return !r.width||r.width>=44&&r.height>=44})'''),key+' touch targets')
    check(p.evaluate('''[...document.querySelectorAll('input')].every(i=>i.labels.length&& (i.type==='checkbox'||(i.autocomplete&&parseFloat(getComputedStyle(i).fontSize)>=16)))'''),key+' labels and autocomplete')
    check(p.locator('canvas').count()==(3 if desk else 0),key+' canvas count')
    if not desk:
        check(p.evaluate('''!performance.getEntriesByType('resource').some(e=>/scene-|field.webp|Stack|Glide|Mark|tassel|book.webp/.test(e.name))'''),key+' no scene resources')
    else:
        check(p.evaluate('''(()=>{let x=0;return [...document.querySelectorAll('canvas')].every(c=>{let r=c.getBoundingClientRect(),ok=r.left>=x&&r.bottom<=innerHeight+1&&r.right<=document.querySelector('.meadow').clientWidth;x=r.right;return ok})})()'''),key+' clear silhouettes')
def matrix():
    for w,h in [(1920,1080),(1440,900),(1280,800),(768,1024),(430,932),(390,844),(390,664),(375,812),(320,568)]:
        for mode in ['signin','signup']:
            k=f'{mode}-{w}x{h}'
            p=page(w,h,'mode='+mode,device_scale_factor=1 if w>=1000 else 2,has_touch=w<1000)
            p.wait_for_timeout(3590 if w>=1000 else 140)
            layout(p,k,w>=1000)
            check(p.locator('input').first.bounding_box()['y']<h-45,k+' first field')
            shot(p,k)
            if k=='signin-1440x900':
                p.locator('.meadow').screenshot(path=out/'editorial.png')
            if w>=1000:
                check(p.evaluate("""(()=>{let b=document.querySelector('.talk').getBoundingClientRect(),a=document.querySelector('.editorial').getBoundingClientRect();return a.bottom<b.top&&b.left>=0&&b.right<=innerWidth*.52&&b.bottom<document.querySelector('canvas').getBoundingClientRect().top})()"""),'speech clearance '+k)
            if w in [1440,390] and h in [900,844] and mode=='signin':
                for s in ['verification','invalid-code','recovery','reset','pending','invalid-credentials','network-error','existing-account','success']:
                    state(p,s)
                    layout(p,s+str(w),w>=1000)
                    if w>1000:check(p.locator('.talk').is_visible() or s in ['invalid-credentials','network-error','existing-account'],'reaction or error cooldown '+s)
                    shot(p,f'state-{w}-{s}')
                    if s=='reset':
                        p.locator('#password').focus()
                        if w>1000:eyes(p,'closed')
            p.close();print(k,flush=True)
def functions():
    p=page(query='mode=signup')
    p.locator('#password').focus();eyes(p,'closed')
    p.locator('#confirmPassword').focus();p.wait_for_timeout(250);eyes(p,'closed')
    p.wait_for_timeout(3200)
    for a in p.locator('canvas').all():
        a.hover();eyes(p,'closed')
    p.locator('input[name=email]').focus();p.wait_for_timeout(220);eyes(p,'open')
    p.locator('.switch button').click()
    check(p.locator('.troupe').get_attribute('data-phase')=='settled','no repeat on switch')
    p.locator('.pause').click()
    p.locator('#password').focus();eyes(p,'closed')
    p.locator('.visibility').click()
    check(p.locator('#password').get_attribute('type')=='text','visibility')
    p.locator('.pause').click()
    p.locator('input[name=email]').focus()
    p.evaluate("window.keep=document.activeElement;window.old=[...document.querySelectorAll('canvas')]")
    p.set_viewport_size(dict(width=768,height=900));p.wait_for_timeout(300)
    check(p.evaluate("keep===document.activeElement&&old.every(c=>!c.isConnected&&!c.width&&!c.height)"),'resize cleanup and focus')
    p.set_viewport_size(dict(width=1440,height=900));p.wait_for_selector('.troupe[data-phase=settled]')
    check(p.evaluate('keep===document.activeElement'),'focus on return')
    p.evaluate("document.querySelector('.auth-review').style.marginTop='120vh'");p.wait_for_selector('.troupe[data-phase=suspended]',state='attached')
    check(p.evaluate("!document.querySelector('.troupe').getAnimations({subtree:true}).length"),'offscreen stopped')
    p.evaluate("document.querySelector('.auth-review').style.marginTop='0'");p.wait_for_selector('.troupe[data-phase=settled]')
    p.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))")
    check(p.locator('.troupe').get_attribute('data-phase')=='suspended','simulated hidden document')
    p.close()
    p=page(reduced_motion='reduce')
    p.locator('#password').focus();eyes(p,'closed')
    check(p.evaluate("!document.getAnimations().length"),'reduced motion skips arrival')
    p.keyboard.press('Tab');p.wait_for_timeout(160);eyes(p,'open')
    check(p.evaluate("document.activeElement.matches(':focus-visible')"),'keyboard focus')
    p.close()
    for j,v in enumerate(['   Zoë 李   ','<script>void 0</script>','λ'*90,'']):
        p=page(query='mode=signup')
        n=p.locator('[name=givenName]');n.focus();n.fill(v)
        p.wait_for_timeout(700)
        check('meet you' not in p.locator('.talk').inner_text(),'no greeting while editing')
        p.keyboard.press('Tab');p.wait_for_timeout(2690)
        check(p.locator('.talk').inner_text()==('Lovely to meet you, Zoë 李.' if j==0 else 'Lovely to meet you.'),'local name or fallback '+str(j))
        check(p.evaluate("!localStorage.length&&!sessionStorage.length&&!document.cookie&&!document.querySelector('.talk *')"),'no storage or html')
        n.focus();p.keyboard.press('Tab');p.wait_for_timeout(250)
        check(not p.locator('.talk').is_visible(),'name cooldown')
        state(p,'pending')
        check('moment' in p.locator('.talk').inner_text(),'pending replaces dialogue')
        p.close()
    p=page(query='mode=signup')
    n=p.locator('[name=givenName]');n.fill('Pr');p.wait_for_timeout(580);n.fill('Preetham')
    p.wait_for_timeout(750)
    check('Hello there' not in p.locator('.talk').inner_text(),'typing debounce reset')
    p.locator('.talk').filter(has_text='Preetham').wait_for()
    check(n.evaluate('el=>el===document.activeElement'),'greet while focused')
    p.screenshot(path=out/'demo-name.png')
    n.press('Tab')
    check('Preetham' in p.locator('.talk').inner_text(),'blur no duplicate')
    p.locator('#password').focus();p.wait_for_timeout(380);eyes(p,'closed')
    p.screenshot(path=out/'demo-privacy.png')
    p.close()
    p=page(query='demo=chat')
    for txt in ['Ready','Patience','Good things']:
        p.wait_for_function('txt=>document.querySelector(".talk").textContent.includes(txt)',arg=txt)
        check(p.locator('.talk:visible').count()==1,'one speaker '+txt)
    p.locator('.pause').click();p.locator('.pause').click()
    for i,a in enumerate(p.locator('canvas').all()):
        a.hover();p.wait_for_timeout(460)
        check(p.locator('.talk').is_visible(),'hover '+str(i))
        p.locator('.pause').click();p.locator('.pause').click()
    p.locator('input[name=email]').focus();p.keyboard.press('Enter')
    check(p.locator('.preview-notice').is_visible(),'no authentication')
    p.close()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for suite in sys.argv[1:] or ['matrix','functions']:
        globals()[suite]()
        check(not errors,'no JS/HTTP/unexpected requests')
        print(len(checks),'checks',flush=True)
        (out/(suite+'.json')).write_text(json.dumps(checks,indent=2))
        checks.clear()
    b.close()
