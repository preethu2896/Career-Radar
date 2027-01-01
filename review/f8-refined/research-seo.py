from playwright.sync_api import sync_playwright
from pathlib import Path
import json,re
out=Path('/workspace/shared/F0/f8-refined');data=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for slug in ['nuvant-consulting-group','novatech-automation','nue-io','nureva']:
  c=b.new_context(java_script_enabled=False);t=c.new_page();r=t.goto('https://www.remjobs.works/company/'+slug,wait_until='domcontentloaded',timeout=60000)
  data.append(dict(slug=slug,status=r.status,title=t.title(),headings=t.locator('h1,h2').all_text_contents(),initialHtmlHasCompany=slug.split('-')[0].lower() in t.locator('h1').inner_text().lower(),jsonldCount=t.locator('script[type="application/ld+json"]').count(),xRobots=r.headers.get('x-robots-tag'),tabs=t.locator('a').evaluate_all('es=>es.filter(e=>/^(About|Jobs|Salaries|Reviews)/.test(e.textContent.trim())).map(e=>({text:e.textContent,href:e.getAttribute("href")}))')));c.close()
 for w,h in [(1440,900),(390,844)]:
  c=b.new_context(viewport=dict(width=w,height=h));t=c.new_page();r=t.goto('https://www.remjobs.works/company/nuvant-consulting-group/jobs',wait_until='domcontentloaded',timeout=60000);t.wait_for_timeout(1600)
  data.append(dict(url=t.url,viewport=[w,h],status=r.status,title=t.title(),text=t.locator('main').inner_text()[:10000],controls=t.locator('main input,main select,main button').evaluate_all('es=>es.map(e=>({tag:e.tagName,text:e.textContent,label:e.getAttribute("aria-label"),placeholder:e.getAttribute("placeholder")}))')));t.screenshot(path=str(out/f'remjobs-jobs-tab-{w}.png'),full_page=True);c.close()
 b.close()
out.joinpath('competitor-seo-interactions.json').write_text(json.dumps(data,indent=2));print(json.dumps(data)[:4500])
