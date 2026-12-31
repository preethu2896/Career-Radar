# Lab benchmark using an already installed Python Playwright and Chromium.
# Usage: python scripts/qa-landing-performance.py LABEL URL [RUNS]
# Primary configurations: mobile 390x844 DPR3, desktop 1440x900 DPR1.
from playwright.sync_api import sync_playwright
import json,sys,time,statistics,os
from pathlib import Path
label=sys.argv[1];url=sys.argv[2];runs=int(sys.argv[3]) if len(sys.argv)>3 else 5
out=os.environ.get('PERFORMANCE_OUTPUT','qa-artifacts/performance/').rstrip('/')+'/'
Path(out).mkdir(parents=True,exist_ok=True)
init="""window.pm={lcp:[],shifts:[],long:[],frames:[],video:[]};for(let type of ['largest-contentful-paint','layout-shift','longtask'])new PerformanceObserver(l=>{for(let e of l.getEntries())if(type==='largest-contentful-paint')pm.lcp.push({t:e.startTime,size:e.size,tag:e.element?.tagName,id:e.element?.id,url:e.url,load:e.loadTime,render:e.renderTime});else if(type==='layout-shift'){if(!e.hadRecentInput)pm.shifts.push({t:e.startTime,v:e.value})}else pm.long.push({t:e.startTime,d:e.duration})}).observe({type,buffered:true});document.addEventListener('playing',e=>{if(e.target.tagName==='VIDEO')pm.video.push({event:'playing',t:performance.now()})},true);document.addEventListener('loadeddata',e=>{if(e.target.tagName==='VIDEO')pm.video.push({event:'loadeddata',t:performance.now()})},true);function step(t){pm.frames.push(t);requestAnimationFrame(step)}requestAnimationFrame(step);"""
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h,dpr in [(390,844,3),(1440,900,1)]:
  for n in range(runs):
   c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,is_mobile=w==390,has_touch=w==390)
   t=c.new_page();s=c.new_cdp_session(t);s.send('Network.enable');s.send('Network.setCacheDisabled',dict(cacheDisabled=True));s.send('Network.emulateNetworkConditions',dict(offline=False,latency=80,downloadThroughput=1250000,uploadThroughput=250000));s.send('Performance.enable')
   traffic={};s.on('Network.responseReceived',lambda e:traffic.update({e['requestId']:{'url':e['response']['url'],'type':e['type'],'status':e['response']['status'],'mime':e['response']['mimeType'],'bytes':0}}));s.on('Network.loadingFinished',lambda e:traffic.get(e['requestId'],{}).update(bytes=e['encodedDataLength']))
   t.add_init_script(init)
   started=time.monotonic();t.goto(url,wait_until='commit');t.wait_for_timeout(max(0,15000-(time.monotonic()-started)*1000))
   v=t.evaluate("""()=>{let n=performance.getEntriesByType('navigation')[0],r=performance.getEntriesByType('resource'),f=pm.frames.slice(1).map((t,i)=>t-pm.frames[i]);return {...pm,frames:null,cls:pm.shifts.reduce((a,e)=>a+e.v,0),tbt:pm.long.filter(e=>e.t>=(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0)).reduce((a,e)=>a+Math.max(0,e.d-50),0),fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,ttfb:n.responseStart,frameMedian:f.sort((a,b)=>a-b)[Math.floor(f.length*.5)],frameP95:f[Math.floor(f.length*.95)],slowFrames:f.filter(x=>x>33.4).length,canvasBytes:[...document.querySelectorAll('canvas')].reduce((a,c)=>a+c.width*c.height*4,0),canvas:[...document.querySelectorAll('canvas')].map(c=>({w:c.width,h:c.height,css:c.getBoundingClientRect().width})),heap:performance.memory?.usedJSHeapSize,resources:r.map(e=>({name:e.name,start:e.startTime,end:e.responseEnd,transfer:e.transferSize,encoded:e.encodedBodySize})),videoQuality:document.querySelector('video')?.getVideoPlaybackQuality?.().droppedVideoFrames}}""")
   v.update(label=label,width=w,dpr=dpr,run=n+1,network=list(traffic.values()),cdp=s.send('Performance.getMetrics')['metrics'])
   json.dump(v,open(out+f'{label}-{w}-{n+1}.json','w'))
   print(label,w,n+1,'LCP',v['lcp'][-1] if v['lcp'] else None,'FCP',v['fcp'],'CLS',v['cls'],'bytes',sum(x['bytes'] for x in traffic.values()),flush=True)
   c.close()
 b.close()
