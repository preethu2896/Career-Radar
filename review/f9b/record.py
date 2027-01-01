"""Capture real Chromium frames. Preserve browser frame timestamps."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import base64,tempfile,subprocess
out=Path('/workspace/shared/F0/f9b')
with tempfile.TemporaryDirectory(dir="/dev/shm") as d,sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(viewport=dict(width=1280,height=800))
 c=p.context.new_cdp_session(p);frames=[]
 def frame(e):
    c.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
    f=Path(d)/f'{len(frames)}.jpg'
    f.write_bytes(base64.b64decode(e['data']))
    frames.append((f,e['metadata']['timestamp']))
 c.on('Page.screencastFrame',frame)
 p.goto('http://localhost:3000/f9b/interactive/?mode=signup')
 p.wait_for_selector('.troupe[data-phase]')
 p.locator('summary').click()
 p.get_by_text('Replay entrance').click()
 p.locator('summary').click()
 c.send('Page.startScreencast',dict(format='jpeg',quality=89,everyNthFrame=2))
 p.wait_for_timeout(10800)
 p.locator('canvas').last.hover()
 p.wait_for_timeout(1300)
 p.locator('[name=givenName]').fill('Preetham')
 p.wait_for_timeout(500);p.keyboard.press('Tab')
 p.wait_for_timeout(3040);p.screenshot(path=out/'demo-name.png')
 p.wait_for_timeout(4200)
 p.locator('#password').focus();p.wait_for_timeout(500);p.screenshot(path=out/'demo-privacy.png')
 p.wait_for_timeout(2020)
 p.locator('#confirmPassword').focus();p.wait_for_timeout(450)
 p.locator('[name=email]').focus();p.wait_for_timeout(3000)
 c.send('Page.stopScreencast')
 b.close()
 print(len(frames),frames[-1][1]-frames[0][1])
 listing=Path(d)/'video.txt'
 listing.write_text(''.join(f"file '{f}'\nduration {max(0.001,nt-t)}\n" for (f,t),(_,nt) in zip(frames,frames[1:]))+f"file '{frames[-1][0]}'\n")
 subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',str(listing),'-r','30','-threads','3','-pix_fmt','yuv420p','-c:v','libx264','-preset','fast','-crf','18','-movflags','+faststart',str(out/'meadow.mp4')],check=True)
