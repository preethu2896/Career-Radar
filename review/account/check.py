from playwright.sync_api import sync_playwright
from pathlib import Path
import socket,json
base='http://'+socket.gethostbyname(socket.gethostname())+':3000/account/'
out=Path('/workspace/shared/F0/account')
states='welcome welcome&plain resume upload invalid large uploadfail ready done complete profile incomplete edit saving validation savefail none replacing replacefail remove unavailable loading network'.split()
sizes=[(1440,900),(390,844),(320,568),(768,1024),(430,932),(390,664),(375,812),(1280,800),(1920,1080)]
def check():
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
  errors=[];metrics=[]
  for w,h in sizes:
   p=b.new_page(viewport=dict(width=w,height=h),is_mobile=w<500,has_touch=w<=768,device_scale_factor=2 if w<500 else 1)
   p.on('pageerror',lambda e:errors.append(str(e)[:90]))
   p.add_init_script("""window.stat={cls:0,long:[]};new PerformanceObserver(l=>l.getEntries().forEach(e=>stat.long.push(e.duration))).observe({type:'longtask',buffered:true});new PerformanceObserver(l=>l.getEntries().forEach(e=>stat.cls+=e.value)).observe({type:'layout-shift',buffered:true})""")
   for st in states:
    assert p.goto(base+'app.html?s='+st).ok
    p.evaluate('document.fonts.ready');p.wait_for_timeout(75)
    d=p.evaluate("""()=>{let a=performance.getEntriesByType('resource');return {...stat,h:document.documentElement.scrollHeight,over:document.documentElement.scrollWidth-innerWidth,ready:performance.getEntriesByName('form-ready')[0]?.startTime,requests:a.length,bytes:a.reduce((t,e)=>t+e.transferSize,0)+performance.getEntriesByType('navigation')[0].transferSize,glide:a.filter(e=>e.name.includes('Glide')).length,bad:[...document.querySelectorAll('button,a,summary,input:not([hidden])')].filter(i=>i.getClientRects().length).filter(i=>{let r=(i.type=='checkbox'?i.closest('label'):i).getBoundingClientRect();return r.width<44||r.height<44||r.left<0||r.right>innerWidth+1||i.tagName==='INPUT'&&(!i.labels.length||parseFloat(getComputedStyle(i).fontSize)<16&&i.type!=='checkbox')}).map(i=>i.outerHTML.slice(0,80))}}""")
    if d['over'] or d['bad'] or not d.get('ready') or (w<=768 and d['glide']):errors.append((w,h,st,d['over'],d['bad']))
    metrics.append([w,h,st,d])
    if (w,h) in sizes[:2] or w==320 and st in ['profile','welcome','edit','resume']:
     p.screenshot(path=out/f"{st.replace('&','-')}-{w}.png",full_page=True,scale='css')
   print(w,h,len(errors),errors[:1],flush=True);p.close()
  Path('measurements.json').write_text(json.dumps(metrics))
  assert not errors,errors[:3]
  b.close()
if __name__=='__main__':check()
