from bench import *
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 p=b.new_page(viewport=dict(width=390,height=844),has_touch=True,is_mobile=True)
 p.set_default_timeout(12000)
 delayed=[]
 p.route('**/worker-*.js',lambda r:delayed.append(r))
 p.goto(base+'?bench')
 p.locator('[type=file]').set_input_files('public/pdf/career.pdf')
 p.get_by_text('Ready to save').wait_for()
 p.locator('#consent').check()
 p.locator('[data-a=read]').click()
 p.locator('[data-pref]').first.fill('Researcher')
 p.locator('[data-a=finish]').click()
 p.wait_for_selector('.jobs-page')
 assert len(delayed)==1
 delayed[0].continue_()
 p.locator('.product-account summary').click()
 p.locator('[data-a=Profile]').click()
 p.get_by_text('Figma',exact=True).wait_for()
 assert p.evaluate("inspectState().historyData['Target roles'][0].source==='manual' && inspectState().historyData.Headline[0].source==='extracted'")
 print('PASS late arrival after navigating to Jobs preserves manual preference provenance')
