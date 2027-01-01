"""Cold isolated-preview layout observations, not real-user Core Web Vitals."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,shutil,subprocess
out=Path('/workspace/shared/F0/f7-companies');result=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h,dpr in [(1440,900,1),(390,844,3)]:
  folder=Path('/workspace/marks/f7/layout-videos')/str(w);folder.mkdir(parents=True,exist_ok=True)
  c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,record_video_dir=str(folder),record_video_size=dict(width=w,height=h));t=c.new_page();blocked=[]
  def route(r):
   if '/api/' in r.request.url or 'supabase.co' in r.request.url or 'clerk' in r.request.url:blocked.append(r.request.url);r.abort()
   else:r.continue_()
  c.route('**/*',route);cdp=c.new_cdp_session(t);cdp.send('Network.enable');cdp.send('Network.setCacheDisabled',{'cacheDisabled':True});cdp.send('Network.emulateNetworkConditions',dict(offline=False,latency=150,downloadThroughput=1600000/8,uploadThroughput=750000/8))
  t.add_init_script("""window.shifts=[];new PerformanceObserver(l=>{for(const e of l.getEntries()){shifts.push({t:e.startTime,value:e.value,input:e.hadRecentInput,sources:e.sources.map(s=>({node:s.node?.tagName,from:s.previousRect,to:s.currentRect}))})}}).observe({type:'layout-shift',buffered:true});""")
  t.goto('http://localhost:3000/f7-companies/interactive/');t.evaluate('document.fonts.ready');t.wait_for_timeout(3000);data=t.evaluate('({shifts,resources:performance.getEntriesByType("resource").map(e=>({name:e.name.split("/").pop(),bytes:e.transferSize,kind:e.initiatorType})),canvases:document.querySelectorAll("canvas").length})')
  eligible=[s for s in data['shifts'] if not s['input']];score=0;window=[]
  for s in eligible:
   if window and (s['t']-window[-1]['t']>=1000 or s['t']-window[0]['t']>5000):window=[]
   window.append(s);score=max(score,sum(x['value'] for x in window))
  data.update(viewport=[w,h],dpr=dpr,cls=score,blockedCatalogueOrAuth=blocked);result.append(data);c.close();f=list(folder.glob('*.webm'))[-1];shutil.copy2(f,out/f'preview-cold-layout-{w}.webm')
 b.close()
out.joinpath('preview-layout-observations.json').write_text(json.dumps(result,indent=2));print([(x['viewport'],x['cls'],len(x['resources']),x['canvases']) for x in result])
