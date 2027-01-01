from playwright.sync_api import sync_playwright
from pathlib import Path
import json
out=Path('/workspace/shared/F0/f9c')
base='http://localhost:3000/f9c/interactive/'
sizes=[(1920,1080),(1440,900),(1280,800),(768,1024),(430,932),(390,844),(390,664),(375,812),(320,568),(1000,560),(999,560),(1000,559)]
states=['signin','signup','verification','recovery','reset','invalid-credentials','pending','existing-account','network-error','invalid-code','success']
measure="""()=>{const d=document.documentElement,r=s=>document.querySelector(s)?.getBoundingClientRect(),fits=e=>!e?'n/a':e.bottom<=innerHeight+.1&&e.top>=0,all=s=>Array.from(document.querySelectorAll(s))
return {width:innerWidth,height:innerHeight,available:d.clientHeight,scrollWidth:d.scrollWidth,scrollHeight:d.scrollHeight,content:r('.auth-panel').height,overflowX:d.scrollWidth-innerWidth,overflowY:d.scrollHeight-innerHeight,cta:fits(r('.primary')),back:fits(r('.back')),switch:fits(r('.switch button')),fields:all('input[required]').every(e=>fits(e.getBoundingClientRect())),backTop:all('.back').length===1&&r('.back').bottom<=r('h1').top,targets:all('.auth-panel :is(button,a,input)').every(e=>{const t=(e.type=='checkbox'?e.closest('label'):e).getBoundingClientRect();return t.width>=44&&t.height>=44}),google:!r('.google')||document.querySelector('.google img').naturalWidth>0,canvases:all('canvas').length,sceneRequests:performance.getEntriesByType('resource').filter(e=>/scene-|field.webp|Stack|Glide|book.webp|tassel/.test(e.name)).length}}"""
data=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h in sizes+[(390,380),(320,320),(390,844)]:
  large=(w,h)==(390,844) and len(data)>120
  p=b.new_page(viewport=dict(width=w,height=h),has_touch=w<900,is_mobile=w<900)
  for mode in ['signin','signup']:
   p.goto(base+'?mode='+mode+'&still=1')
   if large:p.add_style_tag(content='body *{font-size:125%} .auth-panel :is(input,button,label,p,small,a,span){font-size:20px!important}h1{font-size:48px!important}')
   if w>=1000 and h>=560:p.wait_for_selector('.troupe[data-eyes]')
   for s in ([mode,'existing-account'] if mode=='signup' else [x for x in states if x not in ['signup','existing-account']]):
    if s!=mode:
     p.locator('select[aria-label="Preview state"]').evaluate("(e,s)=>{e.value=s;e.dispatchEvent(new Event('change',{bubbles:true}))}",s)
    p.evaluate("document.fonts.ready")
    p.wait_for_timeout(55)
    a=p.evaluate(measure)
    a.update(state=s,kind='enlarged' if large else 'keyboard' if h<500 else 'normal')
    data.append(a)
    if s in ['signin','signup'] and w in [320,1000,1440,390,375] and not large:p.screenshot(path=f'/tmp/c{w}-{h}-{s}.png',full_page=True)
  print(w,h,[(m['state'],m['overflowY']) for m in data[-11:] if m['overflowY'] or m['state'] in ['signin','signup']],flush=True)
  p.close()
 b.close()
(out/'geometry.json').write_text(json.dumps(data,indent=2))
for key in ('targets','google','backTop'):print(key,sum(not a[key] for a in data))
print('x',max(a['overflowX'] for a in data))
