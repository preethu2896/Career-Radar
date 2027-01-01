from playwright.sync_api import sync_playwright
from pathlib import Path
import json
OUT=Path('/workspace/shared/F0/f9-auth');data=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h,dpr in [(1440,900,1),(390,844,3)]:
  for mode in ['signin','signup']:
   for motion in ['static','subtle']:
    c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr);t=c.new_page();t.add_init_script("window.lab={cls:0,longTasks:0,longTaskMs:0};new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)lab.cls+=e.value}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries()){lab.longTasks++;lab.longTaskMs+=e.duration}}).observe({type:'longtask',buffered:true})");t.goto('http://localhost:3000/f9-auth/interactive/?mode='+mode+'&motion='+motion);t.evaluate('document.fonts.ready');t.wait_for_timeout(2200)
    if motion=='subtle':t.wait_for_function('()=>document.querySelector("canvas").dataset.draws>0')
    info=t.evaluate('''()=>({lab,resources:performance.getEntriesByType('resource').map(e=>({name:e.name.split('/').pop(),bytes:e.transferSize,decoded:e.decodedBodySize})),canvas:[...document.querySelectorAll('canvas')].map(e=>({cssWidth:e.clientWidth,cssHeight:e.clientHeight,width:e.width,height:e.height,rgba:e.width*e.height*4,draws:Number(e.dataset.draws||0)}))})''');before=info['canvas'][0]['draws'];t.wait_for_timeout(1000);info.update(mode=mode,motion=motion,viewport=[w,h,dpr],idleDrawsDuring1s=t.locator('canvas').evaluate('e=>Number(e.dataset.draws||0)')-before);data.append(info);c.close()
 b.close()
OUT.joinpath('resource-measurements.json').write_text(json.dumps(data,indent=2));print([(x['mode'],x['motion'],x['viewport'][0],sum(v['bytes'] for v in x['resources']),len(x['resources']),x['canvas'][0]['rgba'],x['idleDrawsDuring1s'],x['lab']) for x in data])
