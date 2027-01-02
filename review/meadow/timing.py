from bench import *
runs=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 for w,h in [(1440,900),(390,844)]:
  for sample in range(3):
   p=b.new_page(viewport=dict(width=w,height=h),is_mobile=w<500,has_touch=w<500)
   p.add_init_script("""window.metrics={tasks:[],frames:[],cls:0}
   new PerformanceObserver(l=>l.getEntries().forEach(e=>metrics.tasks.push([e.startTime,e.duration]))).observe({type:'longtask',buffered:true})
   new PerformanceObserver(l=>l.getEntries().forEach(e=>metrics.frames.push([e.startTime,e.duration,e.blockingDuration,e.scripts.map(s=>[s.sourceURL.split('/').pop(),s.duration,s.forcedStyleAndLayoutDuration])]))).observe({type:'long-animation-frame',buffered:true})
   new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)metrics.cls+=e.value})).observe({type:'layout-shift',buffered:true})
   new MutationObserver((l,o)=>{if(document.querySelector('.drop')){metrics.ready=performance.now();o.disconnect()}}).observe(document,{subtree:true,childList:true})""")
   p.goto(base+'?bench');p.wait_for_selector('.drop');p.wait_for_timeout(550)
   p.evaluate("""()=>{let r=performance.getEntriesByType('resource');Object.assign(metrics,{bytes:r.reduce((s,e)=>s+e.transferSize,0),resources:r.map(e=>[e.name.split('/').pop(),e.transferSize,e.responseEnd]),heap:performance.memory.usedJSHeapSize})}""")
   p.locator('input[type=file]').set_input_files('public/pdf/career.pdf');p.get_by_text('Ready to save',exact=True).wait_for();p.locator('#consent').check()
   p.evaluate("""async()=>{metrics.start=performance.now();document.querySelector('[data-a=read]').click();while(!inspectState().pending&&performance.now()-metrics.start<16000)await new Promise(r=>setTimeout(r,10));metrics.extract=performance.now()-metrics.start}""")
   assert p.evaluate('inspectState().pending')
   p.evaluate("document.querySelector('[data-a=finish]').click()")
   p.wait_for_selector('.jobs-page')
   if sample==0 and w==1440:(out/'population.json').write_text(json.dumps(p.evaluate('inspectState().historyData'),indent=1))
   p.wait_for_timeout(450);v=p.evaluate('metrics');v['width']=w
   print(w,round(v['ready']),round(v['extract']),v['bytes'],v['tasks'],flush=True)
   runs.append(v);p.close()
 (out/'performance.json').write_text(json.dumps(runs,indent=1))
