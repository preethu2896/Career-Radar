"""Current deployed directory requests measured through interception only."""
import asyncio,json,pathlib
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location('audit',pathlib.Path(__file__).with_name('audit-current.py'));m=module_from_spec(spec)
# Import only controlled record helpers; the audit entry point is guarded.
spec.loader.exec_module(m)
async def run():
 results=[]
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium')
  for w,h in [(1440,900),(390,844)]:
   c=await b.new_context(viewport=dict(width=w,height=h));t=await c.new_page();calls=[];aborted=[]
   async def route(r):
    u=urlparse(r.request.url);q={k:v[0] for k,v in parse_qs(u.query).items()}
    if '/api/' in u.path:
     calls.append(q)
     if q.get('action')=='companies':
      if q.get('query')=='slow':await asyncio.sleep(1.5)
      v=dict(rows=[m.row(i) for i in range(4)],total=4,nextCursor=None)
     elif q.get('action')=='company_facets':v=dict(total=4,added=4,industries=['Controlled industry'],locations=['Bengaluru'])
     else:await r.fulfill(status=503,json={});return
     try:await r.fulfill(status=200,json=v)
     except:pass
    elif 'supabase.co' in u.netloc:await r.abort()
    elif u.path=='/data/company-search-options.json':await r.fulfill(status=200,json=dict(names=['Controlled company'],industries=[],locations=[]))
    else:await r.continue_()
   await c.route('**/*',route);t.on('requestfailed',lambda r:aborted.append(r.url) if '/api/' in r.url else None);await t.goto('https://career-radar-eta.vercel.app/companies');await t.locator('.sf-company-board-card').first.wait_for();inp=t.get_by_label('Search companies',exact=True);before=len(calls)
   await inp.press_sequentially('cached',delay=40);await t.wait_for_timeout(650);rapid=len(calls)-before;assert rapid==1
   before=len(calls);await inp.fill('');await t.wait_for_timeout(500);await inp.fill('cached');await t.wait_for_timeout(500);cacheRequests=len(calls)-before;assert cacheRequests==0
   before=len(calls);await inp.fill('slow');await t.wait_for_timeout(500);await inp.fill('replacement');await t.wait_for_timeout(1800);replacementCalls=calls[before:];assert len(replacementCalls)==2;assert any('query=slow' in u for u in aborted)
   assert '0 companies' not in await t.locator('.sf-board-results').inner_text();results.append(dict(viewport=[w,h],initialRequests=2,rapidTypingRequests=rapid,cachedRevisitRequests=cacheRequests,replacementRequests=replacementCalls,abortedSupersededRequest=True));await c.close()
  await b.close()
 pathlib.Path('/workspace/shared/F0/f7-companies/audit-request-behavior.json').write_text(json.dumps(results,indent=2));print(json.dumps(results,indent=2))
asyncio.run(run())
