from flow import *
import sys
mobile='mobile' in sys.argv
import tempfile,subprocess,base64
with tempfile.TemporaryDirectory(dir="/dev/shm") as d,sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
 p=b.new_page(is_mobile=mobile,has_touch=mobile,viewport=dict(width=390 if mobile else 1440,height=844 if mobile else 900))
 c=p.context.new_cdp_session(p);frames=[]
 def frame(e):
    c.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
    f=Path(d)/f'{len(frames)}.jpg'
    f.write_bytes(base64.b64decode(e['data']))
    frames.append((f,e['metadata']['timestamp']))
 c.on('Page.screencastFrame',frame)
 c.send('Page.startScreencast',dict(format='jpeg',quality=92,everyNthFrame=1))
 run(p,True)
 c.send('Page.stopScreencast')
 b.close()
 print(len(frames),frames[-1][1]-frames[0][1])
 listing=Path(d)/'video.txt'
 listing.write_text(''.join(f"file '{f}'\nduration {max(0.001,nt-t)}\n" for (f,t),(_,nt) in zip(frames,frames[1:]))+f"file '{frames[-1][0]}'\n")
 subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',str(listing),'-r','30','-profile:v','main','-level','4.1','-threads','3','-vf','scale=in_range=full:out_range=tv,format=yuv420p','-color_range','tv','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','24','-movflags','+faststart',str(out/('mobile.mp4' if mobile else 'journey.mp4'))],check=True)
