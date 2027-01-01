"""Capture real Chromium frames. Preserve browser frame timestamps."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import base64,tempfile,subprocess
out=Path('/workspace/shared/F0/f9c')
with tempfile.TemporaryDirectory(dir="/dev/shm") as d,sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(viewport=dict(width=1440,height=900))
 c=p.context.new_cdp_session(p);frames=[]
 def frame(e):
    c.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
    f=Path(d)/f'{len(frames)}.jpg'
    f.write_bytes(base64.b64decode(e['data']))
    frames.append((f,e['metadata']['timestamp']))
 c.on('Page.screencastFrame',frame)
 c.send('Page.startScreencast',dict(format='jpeg',quality=92,everyNthFrame=2))
 p.goto('http://localhost:3000/f9c/interactive/')
 p.wait_for_selector('.troupe[data-phase=entrance]')
 p.wait_for_timeout(11100)
 for a in p.locator('canvas').all():
    a.hover()
    p.wait_for_timeout(3090)
    p.mouse.move(810,565,steps=10)
 p.locator('.switch button').click()
 p.wait_for_timeout(2500)
 p.locator('[name=givenName]').press_sequentially('Preetham',delay=125)
 p.locator('.talk').filter(has_text='Preetham').wait_for()
 p.wait_for_timeout(5100)
 p.locator('#password').focus()
 p.wait_for_timeout(4800)
 p.locator('#confirmPassword').focus()
 p.wait_for_timeout(480)
 p.locator('[name=email]').focus()
 p.wait_for_timeout(5150)
 p.locator('.switch button').click()
 p.wait_for_timeout(1200)
 c.send('Page.stopScreencast')
 b.close()
 print(len(frames),frames[-1][1]-frames[0][1])
 listing=Path(d)/'video.txt'
 listing.write_text(''.join(f"file '{f}'\nduration {max(0.001,nt-t)}\n" for (f,t),(_,nt) in zip(frames,frames[1:]))+f"file '{frames[-1][0]}'\n")
 subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',str(listing),'-r','30','-profile:v','main','-level','4.1','-threads','3','-vf','scale=in_range=full:out_range=tv,format=yuv420p','-color_range','tv','-pix_fmt','yuv420p','-c:v','libx264','-preset','fast','-crf','18','-movflags','+faststart',str(out/'meadow.mp4')],check=True)
