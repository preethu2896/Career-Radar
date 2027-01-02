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
   p.locator('[type=file]').set_input_files('public/pdf/'+name+'.pdf')
   p.get_by_text('Ready to save',exact=True).wait_for();p.locator('#consent').check()
  assert p.inner_text('h1')=="Let's get to know you." and p.locator('[data-a=read]').is_disabled()
  p.keyboard.press('Tab');assert p.evaluate('document.activeElement.matches(":focus-visible")')
  file('career');click('read');assert p.inner_text('h1')=='What are you looking for?'
  assert p.locator('input[type=checkbox]').count()==3 and not p.locator('[data-group]').count()
  result['prefs']=layout()
  for _ in range(160):
   if p.evaluate('inspectState().pending'):break
   p.wait_for_timeout(100)
  assert p.evaluate('inspectState().pending')
  p.locator('[data-pref]').first.fill('a,b,c,d');click('finish');assert 'Too many' in p.inner_text('#note')
  p.locator('[data-pref]').first.fill('Designer');p.locator('[data-mode]').last.check();click('back');click('read')
  assert p.locator('[data-pref]').first.input_value()=='Designer' and p.locator('[data-mode]').last.is_checked()
  click('finish');p.wait_for_selector('.jobs-page');assert p.url.endswith('/story2/jobs/')
  assert sum(n.startswith('worker-') for n in req)==1
  p.locator('.product-account summary').click();click('Profile')
  assert 'Figma' in p.inner_text('body') and not p.locator('.actor').count()
  assert p.evaluate("inspectState().historyData.Experience[0].fields.employer==='Example Studio' && inspectState().historyData.Headline[0].source==='extracted'")
  result['profile']=layout();click('edit');result['edit']=layout()
  p.locator('[data-edit=Headline]').fill('Senior designer');click('finish')
  assert p.evaluate("inspectState().historyData.Headline[0].source==='manual'")
  click('replace');file('engineering');click('read');p.wait_for_selector('[data-group=Experience]')
  g=p.locator('[data-group=Experience]');g.locator('summary').click();g.locator('button[aria-pressed]').first.click()
  result['compare']=layout();click('apply')
  assert all(s in p.inner_text('body') for s in ['Senior designer','Example Studio','Example Cloud'])
  click('delete');click('yes');assert 'Example Cloud' in p.inner_text('body')
  assert not errors and not any(x[0] or x[2] or x[3] for x in [result[k] for k in ('pack','prefs','profile','edit','compare')]),result
  if mobile:assert not any(x.startswith(('mStack','field','scene','mMark','mGlide')) for x in req)
  result.update(requests=req,errors=errors);metrics.append(result);print(w,h,'pass',flush=True)
  (out/'matrix.json').write_text(json.dumps(metrics,indent=1));p.close()
