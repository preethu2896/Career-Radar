from check import *
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 a=[]
 for w,h in [(390,844),(1440,900),(320,568)]:
  for st in ['welcome','profile']:
   p=b.new_page(viewport=dict(width=w,height=h),is_mobile=w<500,has_touch=w<500)
   p.add_init_script("window.lab={cls:0,long:[]};new PerformanceObserver(l=>l.getEntries().forEach(e=>lab.long.push(e.duration))).observe({type:'longtask',buffered:true});new PerformanceObserver(l=>l.getEntries().forEach(e=>lab.cls+=e.value)).observe({type:'layout-shift',buffered:true})")
   p.goto(base+'app.html?s='+st);p.evaluate('document.fonts.ready');p.wait_for_timeout(900)
   v=p.evaluate("""()=>{let a=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')];return {...lab,ready:performance.getEntriesByName('form-ready')[0].startTime,count:a.length,bytes:a.reduce((s,e)=>s+e.transferSize,0)}}""")
   print(w,st,v,flush=True);a.append([w,st,v]);p.close()
 Path('cold.json').write_text(json.dumps(a))
 b.close()
