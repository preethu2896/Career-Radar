from playwright.sync_api import sync_playwright
from pathlib import Path
import json
checks=[]
def ck(v,n):checks.append(dict(check=n,passed=bool(v)));assert v,n
script='''window.activeTimers=new Set;window.activeFrames=new Set;let st=window.setTimeout,ct=window.clearTimeout,raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame;window.setTimeout=(fn,d,...args)=>{let id=st(()=>{activeTimers.delete(id);fn(...args)},d);activeTimers.add(id);return id};window.clearTimeout=id=>{activeTimers.delete(id);ct(id)};window.requestAnimationFrame=fn=>{let id=raf(t=>{activeFrames.delete(id);fn(t)});activeFrames.add(id);return id};window.cancelAnimationFrame=id=>{activeFrames.delete(id);caf(id)};'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium')
 for mode in ['signin','signup']:
  c=b.new_context(viewport=dict(width=390,height=300),device_scale_factor=3);t=c.new_page();t.add_init_script(script);t.goto('http://localhost:3000/f9-auth/interactive/?mode='+mode+'&motion=subtle');t.wait_for_function('()=>document.querySelector("canvas").dataset.draws>0');t.wait_for_timeout(700);ck(t.evaluate('activeFrames.size')==0,mode+' no continuous rAF');t.locator('.fine-print').scroll_into_view_if_needed();t.wait_for_timeout(200);ck(t.evaluate('activeTimers.size')==0,mode+' offscreen timer suspended');n=t.locator('canvas').get_attribute('data-draws');t.wait_for_timeout(500);ck(t.locator('canvas').get_attribute('data-draws')==n,mode+' offscreen no draws');t.evaluate('scrollTo(0,0)');t.wait_for_timeout(200);t.locator('.review-tools summary').click();t.get_by_label('Preview motion').select_option('static');t.wait_for_timeout(250);ck(t.locator('canvas').evaluate('e=>e.width===0&&e.height===0'),mode+' backing released');ck(t.evaluate('activeFrames.size===0&&activeTimers.size===0'),mode+' scheduler cleaned up');c.close()
 b.close()
Path('/workspace/shared/F0/f9-auth/lifecycle-verification.json').write_text(json.dumps(checks,indent=2));print(len(checks),'lifecycle checks passed')
