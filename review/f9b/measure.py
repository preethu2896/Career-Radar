from pathlib import Path
from playwright.sync_api import sync_playwright
import json
out=Path('/workspace/shared/F0/f9b')
data=[]
script="""window.metrics={long:[],cls:0,frames:[],draws:0}
new PerformanceObserver(l=>l.getEntries().forEach(e=>metrics.long.push([e.startTime,e.duration]))).observe({type:'longtask',buffered:true})
new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)metrics.cls+=e.value})).observe({type:'layout-shift',buffered:true})
const clear=CanvasRenderingContext2D.prototype.clearRect
CanvasRenderingContext2D.prototype.clearRect=function(...args){metrics.draws++;return clear.apply(this,args)}
window.sample=()=>{let end=performance.now()+15000;requestAnimationFrame(function frame(t){metrics.frames.push(t);if(t<end)requestAnimationFrame(frame)})}
"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 for app,q,w,h,dpr in [('f9-auth','motion=subtle',1440,900,1)]*3+[('f9b','',1440,900,1),('f9b','mode=signup',390,844,3),('f9b','',390,844,3)]:
    p=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=dpr)
    p.add_init_script(script)
    p.goto('http://localhost:3000/'+app+'/interactive/?'+q)
    p.wait_for_selector('input')
    info=dict(app=app,query=q,width=w)
    def run(label,ms,action=None):
        p.evaluate('metrics.frames=[];metrics.draws=0')
        if action:action()
        p.wait_for_timeout(ms)
        frames,draws=p.evaluate('[metrics.frames,metrics.draws]')
        delta=sorted(y-x for x,y in zip(frames,frames[1:]))
        info[label]=dict(frames=len(frames),draws=draws,median=round(delta[len(delta)//2],1),p95=round(delta[int(len(delta)*.95)],1))
    if app=='f9b' and w>1000:
        p.wait_for_function("performance.getEntriesByName('scene-ready').length>0")
        p.evaluate("sample()")
        run('entrance',3050)
        run('conversation',7650)
        run('idle',1200)
        run('cursor',300,lambda:p.mouse.move(725,655,steps=50))
        p.mouse.move(990,490)
    else:p.wait_for_timeout(2300)
    info.update(p.evaluate("""()=>{let r=performance.getEntriesByType('resource');return {long:metrics.long,cls:metrics.cls,ready:performance.getEntriesByName('scene-ready')[0]?.startTime,assets:r.map(e=>[e.name.split('/').pop(),e.transferSize]),bytes:r.reduce((a,e)=>a+e.transferSize,0),count:r.length,canvas:[...document.querySelectorAll('canvas')].reduce((a,c)=>a+4*c.width*c.height,0)}}"""))
    print({k:v for k,v in info.items() if k!='assets'},flush=True);data.append(info);p.close()
 b.close()
(out/'performance.json').write_text(json.dumps(data,indent=2))
