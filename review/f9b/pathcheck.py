from playwright.sync_api import sync_playwright
import json
from pathlib import Path
out=Path('/workspace/shared/F0/f9c')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 results=[]
 for w,h in [(1000,560),(1000,700),(1280,800),(1440,900),(1920,1080)]:
    p=b.new_page(viewport=dict(width=w,height=h))
    p.add_init_script("""window.test={hits:0,frames:0};requestAnimationFrame(function tick(){
    const copy=document.querySelector('.editorial'),troupe=document.querySelector('.troupe')
    if(copy&&troupe?.dataset.phase==='entrance'){
     test.frames++
     const rng=document.createRange()
     rng.selectNodeContents(copy)
     const boxes=Array.from(rng.getClientRects()).filter(r=>r.width<copy.clientWidth-1)
     for(const canvas of document.querySelectorAll('canvas')){
      const a=canvas.getBoundingClientRect()
      if(boxes.some(r=>a.x<r.right&&a.right>r.x&&a.y<r.bottom&&a.bottom>r.y)) test.hits++
     }
    }
    if(troupe?.dataset.phase!=='settled')requestAnimationFrame(tick)
    })""")
    p.goto('http://localhost:3000/f9c/interactive/')
    p.wait_for_selector('.troupe[data-phase="settled"]')
    metrics=p.evaluate('test')
    print(w,metrics,flush=True)
    assert metrics['frames']>0 and not metrics['hits']
    results.append([w,h,metrics])
    p.close()
 b.close()
(out/'paths.json').write_text(json.dumps(results))
