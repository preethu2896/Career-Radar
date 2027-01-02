from pathlib import Path
from playwright.sync_api import sync_playwright
import socket,json,statistics
base='http://'+socket.gethostbyname(socket.gethostname())+':3000/story2/'
out=Path('evidence')
out.mkdir(exist_ok=True)
if __name__=='__main__':
 expected=json.load(open('public/expected.json')); rows=[]
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-proxy-server'])
  for width in [1440,390]:
   p=b.new_page(viewport=dict(width=width,height=900),is_mobile=width<500,has_touch=width<500)
   p.goto(base+'?bench');p.wait_for_function('!!window.engine')
   for mode in ['baseline','without','extended']:
    for key,goal in expected.items():
     r=p.evaluate("""async ([key,mode])=>{const f=new File([await(await fetch('./pdf/'+key+'.pdf')).blob()],key+'.pdf',{type:'application/pdf'});const t=performance.now();const v=await engine.extract(f,mode);return {...v,ms:Math.round(performance.now()-t)}}""",[key,mode])
     fields={}
     if 'facts' in r and r['facts']:
      a=r['facts']
      for k,v in {'Name':['candidateName'],'Phone':['phone'],'Email':['email'],'Links':['linkedin','github','portfolio'],'Skills':['skills'],'Experience':['experience'],'Education':['education']}.items():
       fields[k]=[str(x) for prop in v if prop in a for x in (a[prop] if type(a[prop])==list else [a[prop]])]
     else:
      for i in r.get('items',[]):fields.setdefault(i['k'],[]).append(i['v'])
     miss=[v for k in goal for v in goal[k] if not any(v.casefold() in x.casefold() for x in fields.get(k,[]))]
     extra=[(k,x) for k in fields for x in fields[k] if not any(v.casefold() in x.casefold() for v in goal.get(k,[]))]
     rows.append(dict(width=width,mode=mode,pdf=key,status=r['status'],ms=r['ms'],missing=miss,unmatched=extra,output=fields))
    z=rows[-len(expected):];print(width,mode,sum(len(a['missing']) for a in z),[a['status'] for a in z],statistics.median(a['ms'] for a in z),flush=True)
   p.close()
  b.close()
 (out/'benchmark.json').write_text(json.dumps(rows,ensure_ascii=False,indent=1))
