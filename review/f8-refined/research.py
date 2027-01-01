from playwright.sync_api import sync_playwright
from pathlib import Path
import json
out=Path('/workspace/shared/F0/f8-refined');results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for slug in ['nuvant-consulting-group','novatech-automation','nue-io','nureva']:
  for w,h in [(1440,900),(390,844)]:
   c=b.new_context(viewport=dict(width=w,height=h),is_mobile=w<500,has_touch=w<500,device_scale_factor=2 if w<500 else 1);t=c.new_page();r=t.goto('https://www.remjobs.works/company/'+slug,wait_until='domcontentloaded',timeout=60000);t.wait_for_timeout(1800)
   data=dict(slug=slug,viewport=[w,h],status=r.status,url=t.url,title=t.title(),text=t.locator('main').inner_text() if t.locator('main').count() else t.locator('body').inner_text(),headings=t.locator('h1,h2,h3').evaluate_all('es=>es.map(e=>({tag:e.tagName,text:e.textContent}))'),meta=t.locator('meta[name],meta[property],link[rel=canonical]').evaluate_all('es=>es.map(e=>({name:e.getAttribute("name")||e.getAttribute("property")||"canonical",content:e.getAttribute("content")||e.getAttribute("href")}))'),jsonld=t.locator('script[type="application/ld+json"]').all_text_contents(),controls=t.locator('main input,main select,main button,main details,main a[href*="?"],main a[href*="#"]').evaluate_all('es=>es.map(e=>({tag:e.tagName,text:e.textContent,href:e.getAttribute("href"),label:e.getAttribute("aria-label")}))'),overflow=t.evaluate('document.documentElement.scrollWidth>innerWidth'),headerHeight=t.locator('header').first.evaluate('e=>e.getBoundingClientRect().height') if t.locator('header').count() else None)
   t.screenshot(path=str(out/f'remjobs-{slug}-{w}-full.png'),full_page=True);t.screenshot(path=str(out/f'remjobs-{slug}-{w}-viewport.png'))
   if slug=='nuvant-consulting-group':
    ds=t.locator('main details');
    if ds.count():ds.first.locator('summary').click();data['faqOpened']=ds.first.inner_text();ds.first.screenshot(path=str(out/f'remjobs-question-{w}.png'))
   results.append(data);print(slug,w,r.status,data['overflow'],data['headings'],flush=True);c.close()
 b.close()
out.joinpath('competitor-observations.json').write_text(json.dumps(results,indent=2))
