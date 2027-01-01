from playwright.sync_api import sync_playwright
from pathlib import Path
import json
out=Path('/workspace/shared/F0/f8-refined');evidence=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h in [(1440,900),(390,844)]:
  c=b.new_context(viewport=dict(width=w,height=h));t=c.new_page();t.goto('https://www.remjobs.works/company/nuvant-consulting-group/jobs',wait_until='domcontentloaded');t.wait_for_timeout(1200)
  field=t.get_by_label("Search Nuvant Consulting Group's jobs by title",exact=True);field.fill('Account');t.wait_for_timeout(1000);field.scroll_into_view_if_needed();t.screenshot(path=str(out/f'remjobs-search-{w}.png'))
  item=dict(viewport=[w,h],search='Account',searchUrl=t.url,textAfterSearch=t.locator('main').inner_text()[-4500:])
  field.fill('');t.wait_for_timeout(700);remote=t.get_by_role('button',name='Remote 44',exact=True);remote.click();t.wait_for_timeout(1000);remote.scroll_into_view_if_needed();t.screenshot(path=str(out/f'remjobs-remote-{w}.png'));item.update(remoteUrl=t.url,remotePressed=remote.get_attribute('aria-pressed'),textAfterRemote=t.locator('main').inner_text()[-4500:]);evidence.append(item);c.close()
 b.close()
out.joinpath('competitor-control-observations.json').write_text(json.dumps(evidence,indent=2));print('Inspected title search and Remote control on desktop and mobile; no account/paid action used.')
