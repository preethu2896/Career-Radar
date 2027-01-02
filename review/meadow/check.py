from bench import *
sizes=[(1920,1080),(1440,900),(1280,800),(768,1024),(430,932),(390,844),(390,664),(375,812),(320,568)]
metrics=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 for w,h in sizes:
  mobile=w<1000
  p=b.new_page(viewport=dict(width=w,height=h),is_mobile=mobile,has_touch=mobile,device_scale_factor=2 if mobile else 1)
  p.set_default_timeout(12000)
  req=[];errors=[]
  p.on('request',lambda r:req.append(r.url.split('/')[-1]))
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.add_init_script("""window.shifts=0;window.tasks=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)shifts+=e.value})).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>tasks.push(...l.getEntries().map(x=>x.duration))).observe({type:'longtask',buffered:true});new MutationObserver((_,o)=>{if(document.querySelector('.drop')){window.ready=performance.now();o.disconnect()}}).observe(document,{subtree:true,childList:true})""")
  p.goto(base+'?bench');p.wait_for_selector('.drop');p.evaluate('document.fonts.ready');p.wait_for_timeout(450)
  def layout():
   return p.evaluate("""()=>{let active=[...document.querySelectorAll('button,input,summary,textarea')].filter(x=>x.getBoundingClientRect().width);return [document.documentElement.scrollWidth-innerWidth,document.body.scrollHeight,active.filter(x=>x.type!=='checkbox'&&x.getBoundingClientRect().height<44).length,active.filter(x=>x.tagName==='TEXTAREA'&&parseFloat(getComputedStyle(x).fontSize)<16).length]}""")
  result=dict(w=w,h=h,pack=layout(),initial=req.copy(),perf=p.evaluate("""()=>({ready,shifts,tasks,heap:performance.memory?.usedJSHeapSize,transfer:performance.getEntriesByType('resource').reduce((s,x)=>s+x.transferSize,0)})"""))
  if mobile:assert not any(x.startswith(('mStack','field','scene','mMark','mGlide')) for x in req)
  assert p.locator('canvas').count()==0 and p.locator('.actor').count()==(0 if mobile else 3)
  def click(a):p.locator('[data-a="'+a+'"]').first.click()
  def file(name):
   p.locator('[type=file]').set_input_files('public/pdf/'+name+'.pdf');p.locator('#consent').check()
  file('career');click('read');p.wait_for_selector('[data-group=Experience]')
  p.locator('[data-group=Skills] summary').click();p.locator('[data-group=Skills] input').first.check()
  result['review']=layout();result['after']=p.evaluate('({tasks,shifts,heap:performance.memory.usedJSHeapSize})')
  click('apply');result['prefs']=layout()
  p.locator('[data-pref]').first.fill('a,b,c,d');click('finish');assert 'Too many' in p.inner_text('#note')
  p.locator('[data-pref]').first.fill('Designer');click('finish');click('Profile')
  assert 'Figma' in p.inner_text('body') and not p.locator('.actor').count()
  result['profile']=layout();click('edit');result['edit']=layout()
  click('conflict');click('finish');assert 'newer profile' in p.inner_text('#note')
  click('cancel');click('replace');file('scan');click('read');p.wait_for_selector('[data-group=Name]');assert 'selectable' in p.inner_text('body')
  if w in [1440,390]:p.screenshot(path=str(out/(str(w)+'fallback.png')),scale='css')
  click('cancel');click('delete');click('yes');assert 'Figma' in p.inner_text('body')
  if w==390:
   assert p.evaluate("""async()=>{let f=new File(['%PDF-','x'.repeat(5242880)],'x.pdf',{type:'application/pdf'});let a=engine.extract(f);engine.stop();return !await engine.valid(f)&&(await a).status==='cancelled'&&(await engine.extract(f,'extended',1)).status==='timeout'}""")
   p.locator('.product-account summary').click();click('Sign out');p.wait_for_selector('.drop')
  result.update(requests=req,errors=errors);metrics.append(result);print(w,result['pack'],result['profile'],result['review'],result['edit'],errors,flush=True)
  (out/'matrix.json').write_text(json.dumps(metrics,indent=1));p.close()
