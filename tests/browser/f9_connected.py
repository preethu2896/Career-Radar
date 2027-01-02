"""Anonymous Clerk initialization and controlled interactions only. No form submissions."""
import json,sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
base,label=sys.argv[1:3]
out=Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
sizes=[(1440,900),(1920,1080),(1280,800),(768,1024),(390,844),(430,932),(390,664),(375,812),(320,568)]
checks=[];metrics=[];errors=[]
def ck(v,k):
    if not v:raise AssertionError(k)
    checks.append(k)
def allow(r):
    u=urlsplit(r.request.url)
    if u.path.startswith(('/api/','/rest/','/functions/')):r.abort()
    elif u.hostname==urlsplit(base).hostname and r.request.method=='GET':r.continue_()
    elif u.hostname.endswith('.clerk.accounts.dev') and (r.request.method in ['GET','OPTIONS'] or u.path=='/v1/dev_browser'):r.continue_()
    else:r.abort()
observer="""window.lab={long:[],cls:0,frames:[],t:0,form:0,sdk:0}
new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)lab.cls+=e.value})).observe({type:'layout-shift',buffered:true})
new PerformanceObserver(l=>l.getEntries().forEach(e=>lab.long.push(Math.round(e.duration)))).observe({type:'longtask',buffered:true})
requestAnimationFrame(function tick(t){
 if(!lab.sdk&&window.Clerk?.loaded)lab.sdk=t
 if(!lab.form&&document.querySelector('.cr-auth9 input'))lab.form=t
 if(lab.form&&lab.t>lab.form)lab.frames.push(t-lab.t)
 lab.t=t
 if(!lab.form||t-lab.form<5000)requestAnimationFrame(tick)
})"""
def open_page(w,h,path):
    p=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=3 if w<500 else 1,is_mobile=w<500,has_touch=w<=768)
    p.set_default_timeout(20000)
    p.on('pageerror',lambda e: errors.append('browser error'))
    actual=[0,0,0]
    def size(r):
        u=urlsplit(r.url)
        try:n=r.sizes()['responseBodySize']
        except:return
        actual[0 if u.hostname.endswith('.clerk.accounts.dev') else 1 if any(x in u.path for x in ['scene-','/hero/field','/hero/Stack','/hero/book','/hero/tassel','/hero/Glide']) else 2]+=n
    p.on('requestfinished',size)
    p.route('**/*',allow);p.add_init_script(observer)
    response=p.goto(base+'/'+path,wait_until='domcontentloaded',timeout=40000)
    ck(response.status==200,'HTTP '+path)
    p.wait_for_selector('.cr-auth9 input')
    p.evaluate('document.fonts.ready')
    ck(p.evaluate("!!window.Clerk?.loaded"),'Clerk loaded')
    if w>=1000:p.wait_for_selector('.troupe[data-eyes]')
    return p,actual
def data(p,actual,path):
    ck(not p.locator(".meadow button,.meadow [role=button],.pause").count(),"no manual controls")
    m=p.evaluate("""()=>{let r=performance.getEntriesByType('resource'),f=lab.frames.sort((a,b)=>a-b),can=[...document.querySelectorAll('canvas')];return {width:innerWidth,height:innerHeight,scrollH:document.documentElement.scrollHeight,scrollW:document.documentElement.scrollWidth,targets:[...document.querySelectorAll('.login-panel :is(input,button,a)')].every(i=>{let a=(i.type==='checkbox'?i.closest('label'):i).getBoundingClientRect();return a.width>=44&&a.height>=44}),form:lab.form,sdk:lab.sdk,scene:performance.getEntriesByName('scene-ready')[0]?.startTime,resources:r.length,transfer:r.reduce((n,a)=>n+a.transferSize,0),clerkRequests:r.filter(a=>a.name.includes('.clerk.accounts.dev')).length,sceneRequests:r.filter(a=>/scene-|heroAnimation-|field.webp|phone.webp|Stack.webp|Glide.webp|book.webp|tassel.webp/.test(a.name)).length,canvas:can.reduce((n,c)=>n+c.width*c.height*4,0),cls:lab.cls,long:lab.long,frameMedian:f[Math.floor(f.length/2)],p95:f[Math.floor(f.length*.95)]}}""")
    m.update(path=path,bodyBytes=actual.copy());metrics.append(m)
    print(path,m['width'],m['height'],m['scrollH'],m['targets'],m['sceneRequests'],flush=True)
    ck(m['scrollW']==m['width'],'width');ck(m['targets'],'touch targets')
    ck(m['scrollH']==m['height'] or path=='signup' and m['width']==320,'height')
    if m['width']<1000:ck(m['sceneRequests']==m['canvas']==0 and p.locator('.meadow,canvas').count()==0,'compact exclusion')
    else:ck(p.locator('canvas').count()==3,'desktop trio')
    ck(p.locator('.back').count()==1 and p.locator('.back').get_attribute('href')=='/','back')
    if path in ['login','signup']:
        ck(p.locator('.google img').evaluate('e=>e.naturalWidth>0'),'Google icon')
        ck(p.locator('.primary').is_enabled(),'enabled')
def capture(p,name):
    p.screenshot(path=out/(label+'-'+name+'.png'),full_page=True,scale='css')
def matrix():
    for w,h in sizes:
        p,size=open_page(w,h,'login')
        for path in ['login','signup']:
            if path=='signup':
                p.locator('.switch button').click();p.wait_for_selector('[name=firstName]')
            p.wait_for_timeout(3850 if path=='login' and w>=1000 else 650)
            data(p,size,path)
            if w in (1440,390,320) and h!=664:capture(p,path+'-'+str(w))
            if w>=1000:ck(p.locator('.troupe').get_attribute('data-phase')=='settled','no replay')
        p.close()
    for path in ['forgot-password','reset-password','signup']:
        p,size=open_page(390,844,path);p.wait_for_timeout(850);data(p,size,path);p.close()
def names():
    p,size=open_page(1440,900,'signup')
    pwfield=p.locator('[name=password]')
    def eyes(closed):ck(p.locator('.troupe').get_attribute('data-eyes')==('closed' if closed else 'open'),'privacy')
    pwfield.focus();eyes(True)
    p.locator('[name=confirmPassword]').focus();p.wait_for_timeout(220);eyes(True)
    p.wait_for_timeout(3400);p.locator('canvas').first.hover();eyes(True)
    capture(p,'privacy')
    n=p.locator('[name=firstName]');n.focus();p.wait_for_timeout(270);eyes(False)
    p.route('**/*',lambda r:r.abort())
    n.fill('Pr');p.wait_for_timeout(510);n.fill('Priya');p.wait_for_timeout(750)
    ck('Priya' not in p.locator('.talk').inner_text(),'debounce')
    p.locator('.talk').filter(has_text='Priya').wait_for(timeout=6000)
    ck(n.evaluate("e=>document.activeElement===e"),'dynamic greeting while focused')
    p.wait_for_timeout(330);capture(p,'name')
    n.press('Backspace');ck('Priya' not in p.locator('.talk').inner_text(),'clear old name')
    n.fill('Alex');p.locator('.switch button').click();p.wait_for_selector('[name=email]')
    p.wait_for_timeout(1300);ck('Alex' not in p.locator('.talk').inner_text(),'switch cancels')
    p.locator('.switch button').click();n.wait_for()
    n.fill('李');p.locator('.talk').filter(has_text='李').wait_for(timeout=6000)
    pwfield.focus();eyes(True);ck('李' not in p.locator('.talk').inner_text(),'privacy clears greeting')
    p.locator('.visibility').first.click();ck(pwfield.get_attribute('type')=='text','visibility')
    p.close()
def interactions():
    p,_=open_page(1440,900,'signup')
    p.route('**/*',lambda r:r.abort())
    n=p.locator('[name=firstName]');bubble=p.locator('.talk')
    n.focus()
    n.evaluate("""e=>{e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'さ');e.dispatchEvent(new InputEvent('input',{isComposing:true,bubbles:true}))}""")
    p.wait_for_timeout(1350)
    ck('Nice name' not in bubble.inner_text(),'IME incomplete')
    n.fill('さくら');n.dispatch_event('compositionend')
    bubble.filter(has_text='さくら').wait_for(timeout=7000)
    ck(True,'IME completed')
    def fresh():
        p.locator('.switch button').click();p.wait_for_selector('[name=email]')
        p.locator('.switch button').click();n.wait_for();n.focus()
    fresh()
    n.fill('<img src=x onerror=alert(1)>')
    bubble.filter(has_text='Lovely to meet you.').wait_for(timeout=7000)
    ck(not bubble.locator('*').count(),'no HTML interpretation')
    fresh()
    p.context.grant_permissions(['clipboard-read','clipboard-write'])
    p.evaluate("navigator.clipboard.writeText('محمد' .repeat(16))")
    n.press('Control+v')
    bubble.filter(has_text='محمد'*7+'…').wait_for(timeout=7000)
    ck(bubble.evaluate('e=>e.scrollWidth<=e.clientWidth && e.getBoundingClientRect().right<=innerWidth*.52'),'RTL long paste')
    group=p.locator('.troupe')
    def paused():ck(group.get_attribute('data-phase')=='suspended','suspended')
    p.emulate_media(reduced_motion='reduce');p.wait_for_timeout(200);paused()
    p.locator('[name=password]').focus()
    ck(group.get_attribute('data-eyes')=='closed','static privacy')
    p.emulate_media(reduced_motion='no-preference');p.wait_for_timeout(200)
    p.evaluate("document.querySelector('.meadow').style.transform='translateY(200vh)'")
    p.wait_for_timeout(250);paused()
    p.evaluate("""()=>{document.querySelector('.meadow').style.transform=''; window.oldCan=[...document.querySelectorAll('canvas')]}""")
    p.wait_for_timeout(300)
    p.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))")
    paused()
    p.set_viewport_size(dict(width=768,height=1024));p.wait_for_timeout(300)
    ck(p.evaluate('oldCan.every(c=>!c.width&&!c.height&&!c.isConnected)'),'cleanup')
    p.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 for target in sys.argv[4:] or ['matrix','names']:globals()[target]()
 ck(not errors,'no browser errors')
 b.close()
(out/(label+'.json')).write_text(json.dumps(dict(checks=checks,metrics=metrics),indent=2))
print(label,len(checks),'checks passed')
