from playwright.sync_api import sync_playwright
import json
root='/workspace/shared/F0/jobs-preview'
checks=[]
def ck(v,label):
 assert v,label
 checks.append(label)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h in [(1440,900),(390,844)]:
  t=b.new_page(viewport=dict(width=w,height=h));t.goto('http://localhost:3000/jobs-preview/live/');t.evaluate('document.fonts.ready')
  t.locator('#job-query').fill('Product');t.locator('#job-query').press('Escape');t.locator('.search-button').click();t.locator('#job-query').fill('');t.locator('#job-query').focus();ck('Product' in t.locator('.suggestions').inner_text(),str(w)+' recent searches')
  t.locator('.suggestions').screenshot(path=root+f'/screenshots/close-recent-{w}.png');t.screenshot(path=root+f'/screenshots/recent-{w}.png',full_page=True)
  t.locator('#job-query').fill('Unmatched search term');ck('No matching suggested terms' in t.locator('.suggestions').inner_text(),str(w)+' suggestion empty state');t.locator('.suggestions').screenshot(path=root+f'/screenshots/close-suggestion-empty-{w}.png');t.screenshot(path=root+f'/screenshots/suggestion-empty-{w}.png',full_page=True)
  if w==390:
   t.locator('#job-query').press('Escape');t.locator('.open-filters').click()
   for i in range(16):
    t.keyboard.press('Tab');ck(t.evaluate("document.activeElement===document.body || document.querySelector('dialog').contains(document.activeElement)"),'Sheet focus containment '+str(i+1))
   t.keyboard.press('Escape');ck(t.locator('.open-filters').evaluate('(e)=>e===document.activeElement'),'Sheet restores opener focus')
   t.emulate_media(reduced_motion='reduce');ck(t.locator('.jobs-intro').evaluate("e=>getComputedStyle(e).animationName==='none'"),'Reduced motion static preview');ck(t.locator('canvas').count()==0,'No added canvas loops')
  t.close()
 t=b.new_page();errs=[];t.on('response',lambda r:errs.append(r.url) if r.status>=400 else None);t.goto('http://localhost:3000/jobs-preview/');ck(t.get_by_role('heading',name='CareerRadar · Jobs design review').is_visible(),'Gallery renders')
 for path in ['desktop.html','live/','F5B-JOBS-DESIGN-REVIEW.md','verification.json']:
  ck(t.request.get('http://localhost:3000/jobs-preview/'+path).status==200,'Review link '+path)
 ck(not errs,'Gallery assets load');b.close()
json.dump(dict(checks=checks,count=len(checks)),open(root+'/additional-verification.json','w'),indent=2)
print(len(checks),'additional checks passed')
