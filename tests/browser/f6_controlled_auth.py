import asyncio,json,sys,pathlib
from playwright.async_api import async_playwright,expect
from f6_fixtures import setup,ROLE,APP,USER
from urllib.parse import urlparse
BASE=sys.argv[1]
if urlparse(BASE).hostname not in ['localhost','127.0.0.1']:raise RuntimeError('Use the isolated controlled-auth build; never submit fixture credentials to a live provider.')
OUT=pathlib.Path('/workspace/shared/F0/f6-implementation');checks=[];traces=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium')
  for w,h in [(1440,900),(390,844),(320,568)]:
   for mode in ['free','unlocked','paid','exhausted','error','incomplete','stale']:
    c,t,ctl=await setup(b,w,h,2 if w<500 else 1,auth=True,access='free' if mode in ['incomplete','stale'] else mode,mode='stale' if mode=='stale' else 'long')
    ctl['profileComplete']=mode!='incomplete';await t.goto(BASE+ROLE,wait_until='domcontentloaded');await t.locator('[data-access-state]').wait_for();await expect(t.locator('[data-access-state]')).not_to_have_attribute('data-access-state','checking')
    card=t.locator('.jd-access-card');state=await card.get_attribute('data-access-state');ck(state==('expired' if mode=='stale' else 'free' if mode=='incomplete' else mode),f'{w} {mode} actual authorization presentation')
    ck(len(ctl['accessCalls'])==(0 if mode=='stale' else 1),f'{w} {mode} one initial access check (none stale)')
    ck(all(not x.get('consume') for x in ctl['accessCalls']),f'{w} {mode} no automatic consumption')
    if mode=='incomplete':ck('Complete account setup' not in await card.inner_text(),f'{w} no pretend onboarding enforcement')
    if mode not in ['paid','unlocked']:ck(await t.locator(f'a[href="{APP}"]').count()==0,f'{w} {mode} no ungranted link')
    else:ck(await card.locator(f'a[href="{APP}"]').count()==1,f'{w} {mode} authorized test destination only')
    await card.screenshot(path=str(OUT/f'controlled-auth-{mode}-{w}.png'))
    if mode in ['free','incomplete']:
     await card.get_by_role('button',name='Unlock application link',exact=True).click();await card.locator(f'a[href="{APP}"]').wait_for();ck(len(ctl['accessCalls'])==2 and ctl['accessCalls'][-1].get('consume') is True,f'{w} {mode} explicit unlock one request')
    if mode=='error':
     ctl['access']='free';await card.get_by_role('button',name='Retry access check',exact=True).click();await expect(card).to_have_attribute('data-access-state','free');ck(len(ctl['accessCalls'])==2 and not ctl['accessCalls'][-1].get('consume'),f'{w} retry does not consume')
    if mode=='free':
     count=len(ctl['accessCalls']);await card.scroll_into_view_if_needed();await t.wait_for_timeout(120);await t.locator('.jd-description li').nth(10).scroll_into_view_if_needed();await t.wait_for_timeout(150)
     if w<500:ck(await t.locator('.jd-mobile-application').is_visible(),f'{w} shared sticky state');ck(await t.locator('.jd-mobile-application a').get_attribute('href')==APP,f'{w} sticky uses granted access')
     ck(len(ctl['accessCalls'])==count,f'{w} scrolling never repeats access check')
     await t.evaluate('scrollTo({top:0,behavior:"instant"})');await t.get_by_label('Profile menu',exact=True).click();panel=t.locator('.product-account-panel');ck((await panel.inner_text()).splitlines()==['Profile','Settings','Subscription','Pricing','Sign out'],f'{w} exact signed-in destinations');await t.screenshot(path=str(OUT/f'controlled-auth-menu-{w}.png'))
     await t.keyboard.press('ArrowDown');await t.keyboard.press('End');ck(await panel.get_by_role('button',name='Sign out',exact=True).evaluate('e=>e===document.activeElement'),f'{w} keyboard reaches sign out');await t.keyboard.press('Escape');ck(await t.get_by_label('Profile menu',exact=True).evaluate('e=>e===document.activeElement'),f'{w} profile Escape restores focus')
     await t.get_by_label('Profile menu',exact=True).click();await panel.get_by_role('button',name='Sign out',exact=True).click();await t.wait_for_url(BASE+'/');ck(sum('/logout' in q['path'] for q in ctl['authCalls'])==1,f'{w} real signOut transport once');ck(await t.evaluate('localStorage.getItem("sb-controlled-auth-auth-token")') is None,f'{w} session removed');ck(await t.locator('.product-navbar').count()==0,f'{w} logout reaches landing, not product navbar')
    ck(not ctl['errors'],f'{w} {mode} no JS errors');traces.append(dict(viewport=[w,h],state=mode,accessRequests=ctl['accessCalls'],authRequests=ctl['authCalls']));await c.close()
  # Actual existing account routes, with controlled session and settings/profile responses.
  for path,selector in [('/profile','main h1'),('/settings','#settings-security'),('/settings#settings-subscription','#settings-subscription'),('/pricing','.pass-pro')]:
   c,t,ctl=await setup(b,390,844,auth=True);await t.goto(BASE+ROLE);await t.get_by_label('Profile menu',exact=True).click();await t.locator('.product-account-panel a[href="'+path+'"]').click();await t.wait_for_url(BASE+path);await t.locator(selector).wait_for();ck(True,'existing destination '+path+' rendered');
   if path=='/pricing':ck(await t.locator('.pass-pro button').is_disabled(),'pricing purchases remain disabled')
   await t.screenshot(path=str(OUT/('controlled-route-'+path.split('#')[0].strip('/')+('-subscription' if '#' in path else '')+'.png')));ck(not ctl['errors'],'route '+path+' no JS errors');await c.close()
  # Sign in uses the existing form and mocked authentication transport, not a new UI bypass.
  c,t,ctl=await setup(b,390,844);await t.goto(BASE+'/login?redirect='+ROLE);await t.locator('input[type=email]').fill('controlled@example.invalid');await t.locator('input[type=password]').first.fill('Controlled#Only123');await t.get_by_role('button',name='Log in',exact=True).click();await t.wait_for_url(BASE+ROLE);await t.get_by_label('Profile menu',exact=True).wait_for();ck(sum('/token' in q['path'] and q['method']=='POST' for q in ctl['authCalls'])==1,'existing sign-in form submits once');ck(not ctl['errors'],'controlled sign-in no JS errors');await c.close();await b.close()
 OUT.joinpath('controlled-auth-verification.json').write_text(json.dumps(dict(checks=checks,traces=traces),indent=2));print(len(checks),'controlled-auth checks passed; no live authentication/database requests')
asyncio.run(main())
