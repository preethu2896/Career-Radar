// @ts-nocheck
import { journeyProgress, backingHeight, gazeAt, motionWork } from "./mascotJourney.js";
// Approved layered canvas rig. React owns the mount and cleanup lifecycle.
export function mountHero(hero: HTMLElement, handUrl: string) {
let disposed=false
const timers=[], intervals=[], observers=[], listeners=[]
const later=(fn,delay)=>{const id=window.setTimeout(()=>{if(!disposed)fn()},delay);timers.push(id);return id}
const every=(fn,delay)=>{const id=window.setInterval(fn,delay);intervals.push(id);return id}
const listen=(el,type,fn)=>{el.addEventListener(type,fn);listeners.push(()=>el.removeEventListener(type,fn))}
const observe=(Observer,fn,el)=>{const ob=new Observer(fn);ob.observe(el);observers.push(ob)}
const hand=document.querySelector('.career-final-hand')
if(hand){const lazyHand=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){hand.style.backgroundImage=`url(${handUrl})`;lazyHand.disconnect()}},{rootMargin:'800px'});lazyHand.observe(hand);observers.push(lazyHand)}
hero.id='scene' 
const mobile=innerWidth<=600
// Select one variant per texture. Keep the transient layers compact.
const dense=mobile&&innerWidth*.35*devicePixelRatio>324
const source=key=>'/hero/'+(mobile&&!(dense&&['Stack','book','Glide'].includes(key))?'m':'')+key+'.webp'
const fine=matchMedia('(hover:hover) and (pointer:fine)')
const video=document.createElement('video')
video.muted=video.defaultMuted=video.loop=video.playsInline=true
video.setAttribute('aria-hidden','true')
video.preload='none'
hero.prepend(video)
let ready=false,failed=false
function syncFilm(){
 if(!ready||failed||paused||reduced||!visible||document.hidden){video.pause();return}
 if(!video.src)video.src=mobile?'/hero/phone.mp4':'/hero/wind.mp4'
 video.play().catch(e=>{if(e.name!=='AbortError')fallback()})
}
function fallback(){failed=true;video.classList.remove('playing');video.pause()}
video.onerror=fallback
video.onplaying=()=>video.classList.add('playing')
const still=document.createElement('button')
still.id='motion-access';hero.prepend(still)
const access=still.cloneNode()
access.id='motion-setting'
document.querySelector('.landing-footer').append(access)
access.onclick=()=>still.click()

hero.querySelector('h1').innerHTML='Find the signal <span>behind the</span><em aria-hidden="true">job.</em>'
hero.querySelector('h1').setAttribute('aria-label','Find the signal behind the job.')
hero.insertAdjacentHTML('beforeend','<canvas aria-hidden="true" id="trail"></canvas><div id="cast">'+['Stack','Mark','Glide'].map(n=>'<button aria-label="Animate '+n+'"><img alt="" src="'+source(n)+'"></button>').join('')+'</div>')
let floorLine=0,visible=true,word=0
// C1 • native canvas cutout rig. All coordinates in source pixels.
const $=id=>document.getElementById(id), scene=$('scene'), buttons=[...$('cast').children], go=$('go'), mq=matchMedia('(prefers-reduced-motion: reduce)')
const names=['Stack','Mark','Glide'],verbs=['Shuffle','Study','Fly'], roles=['Discover','Review','Apply'],titles=['Discover <i>jobs.</i>','Review <i>opportunities.</i>','Continue to <i>apply.</i>'],details=['Search and filter public listings to find roles worth reading.','Read the job description and check the employer information.','When you have access, follow the application link to the employer’s official site.']
const widths=[766,586,760], eyes=[[[400,285,51,427,278],[497,264,49,524,254]],[[198,258,46,219,236],[324,226,44,343,204]],[[323,245,55,355,221],[405,215,48,430,195]]]
let ink=false,mode='',which=0,page=0,w,h,small,paused=false,reduced=mq.matches,time=0,prev=0,frame,progress=0,mouse,serial=0
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),ease=x=>clamp(x)**2*(3-2*clamp(x)),sin=Math.sin,pi=Math.PI
const imgs={},load=async key=>{let a=imgs[key]=new Image;a.src=source(key);await a.decode()}
const actors=buttons.map((b,i)=>({b,i,x:0,y:0,action:'',start:-10,next:1+i*.86,blink:-5}))
for(let a of actors){a.shadow=document.createElement('div');a.shadow.className='shade';hero.insertBefore(a.shadow,$('cast'))}
function refresh(){
 hero.dataset.motionPaused=String(paused)
 syncFilm()
 hero.classList.toggle('quiet',paused||!visible||document.hidden)
 still.textContent=access.textContent=paused?'Resume motion':'Pause motion';still.setAttribute('aria-label',paused?'Resume motion':'Pause motion')
}
still.onclick=()=>{paused=!paused;mouse=null;seatDirty=travelDirty=true;refresh();wake()}
refresh()
function act(a,key,delay=0){
 if(reduced||paused||time<3.11)return

 a.action=key;a.start=time+delay
 if(key==='Blink')a.blink=a.start
 if(key==='Idle'||key==='Reset'){a.action='';mouse=null;a.blink=-5;a.next=time+3;if(key==='Reset')a.x=a.y=0}
 wake()
}
const destinations = Array.from(document.querySelectorAll<HTMLElement>('#how-it-works .source-art'))
const perch=document.querySelector('.signals-perch')
const seated=Array.from(perch.querySelectorAll('canvas'),(el,i)=>({
 i,c:el.getContext('2d'),x:0,y:0,next:1+i*.86,blink:-5
}))
let groupVisible=false,seatTime=0,seatDirty=true,travelDirty=true
function sizeSurface(a,height){
 const el=a.c.canvas, width=Math.round(height*widths[a.i]/724)
 if(el.height===height&&el.width===width)return
 el.width=width;el.height=height
 a.clean=false
 a.c.imageSmoothingEnabled=true
 a.c.imageSmoothingQuality='high'
}
let anchors=[], centers=[], origin=0, distance=0
function resize(){
 const box=scene.getBoundingClientRect()
 origin=box.top+scrollY
 anchors=destinations.map(el=>{
   const r=el.getBoundingClientRect()
   return {x:r.left-box.left+r.width/2,y:r.top-box.top+r.height/2,height:r.height}
 })
 centers=anchors.map(r=>r.y)
 w=scene.clientWidth;h=scene.clientHeight;small=w<601;floorLine=hero.querySelector(".hero-actions").getBoundingClientRect().bottom-hero.getBoundingClientRect().top+10
 // Preserve the original CSS aspect rounding independently of render density.
 const original=Math.min(mobile?324:532,Math.round(innerHeight*.35*Math.min(devicePixelRatio,2)+55))
 const seatWidth=perch.firstElementChild.getBoundingClientRect().width
 actors.forEach((a,i)=>{
   const cap=imgs[i===1?'book':names[i]].naturalHeight
   const ratio=Math.round(widths[i]*original/724)/original
   a.c.canvas.style.aspectRatio=String(ratio)
   const target=Math.max(anchors[i].height,Math.min(w*.355,h*.342,414))
   sizeSurface(a,backingHeight(target,devicePixelRatio,cap))
   sizeSurface(seated[i],backingHeight(seatWidth*[.96,1,.97][i],devicePixelRatio,cap))
 })
 seatDirty=travelDirty=true
 $('trail').width=960;$('trail').height=420;$('trail').style.width='480px';$('trail').style.height='210px';wake()
}
function eye(c,i,e,a,lid){
 const [x,y,r,px,py]=e
 c.save();c.translate(x,y);c.beginPath();c.ellipse(0,0,r,r*.985,0,0,2*pi);c.clip()
 // Directional warm fill, reflected light, lid occlusion
 let g=c.createRadialGradient(-.36*r,-.54*r,0,0,0,r*1.08)
 ;['#fffef5','#fff4de','#f0d4a7','#ac743d'].forEach((col,k)=>g.addColorStop([0,.46,.81,1][k],col))
 c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r)
 c.save();c.translate(r*(.07+a.x*.43),r*(-.1+a.y*.39))
 c.rotate(-.4);c.beginPath();c.ellipse(0,0,r*.403,r*.468,0,0,pi*2);c.clip();c.rotate(.4)
 const s=i===0?25:i===1?20:22
 const factor=imgs[names[i]].naturalHeight/724
 c.drawImage(imgs[names[i]],(px-s)*factor,(py-s)*factor,s*2*factor,s*2*factor,-r*.51,-r*.51,1.02*r,1.02*r)
 c.restore()
 if(lid>0){
 let m=r*(1-lid),shade=c.createLinearGradient(0,-r,0,r);shade.addColorStop(0,'#f2d9aa');shade.addColorStop(.5,'#d1a477');shade.addColorStop(1,'#985a27')
 c.fillStyle=shade;c.strokeStyle='#482e1a';c.lineWidth=4
 for(let j of [-1,1]){c.beginPath();c.moveTo(-r,j*m+6);c.quadraticCurveTo(0,j*m-12,r,j*m+6);c.lineTo(r,j*r*2);c.lineTo(-r,j*r*2);c.fill();if(j===-1)c.stroke()}
 }
 c.restore()
}
function draw(a,dt){
 const {b,i,c}=a,W=widths[i],u=time-a.start,run=u>=0&&u<2.5, k=run?a.action:'',solo=mode==='solo',story=mode==='story'
 let m=reduced||paused?0:1-ease(distance/(h*.09)), t=time*(1.45+i*.13)+i*2, q=story?(reduced?+(page===i+1):ease(1-Math.abs(progress-i-1))):0
 let active=story?(reduced?+!!page:ease(progress)):0
 const pulse=paused||reduced?0:ease(u/.39)*(1-ease((u-1.05)/.85)),move=k==='Move'?pulse:0,tilt=k==='Curious'?pulse:k==='React'?sin(pi*clamp(u/1.18)):0
 const goal=Math.min(w*(w<355?.338:w<410?.35:.355),h*.342,414)*(small?[.892,.986,.88]:[.87,1,.89])[i]
 const tx=w*.5+(small?w*.328:Math.min(w*.31,h*.374))*(i-1)
 const ty=h*(small?[.817,.802,.793]:[.793,.771,.732])[i]
 const elapsed=reduced?10:time
 const p=clamp((elapsed-[0,.24,.56][i])/[2.0,2.26,2.55][i]),travel=ease(p),air=i===2&&p<1
 const entry=i===2||i===0?-goal*.63:w+goal*.64
 const beat=travel*(i===0?6:8)*pi,weight=sin(beat),energy=sin(pi*p)**.55
 const lift=weight*weight*energy
 const f=0,arc=0
 let H=goal,x=entry+(tx-entry)*travel,y=ty
 if(i<2){
  x+=weight*energy*goal*.025
  y-=lift*goal*.029
 }else{
  // A single diagonal arc, extended beyond the top-left corner.
  const lead=.72*H/Math.min(tx,ty)
  const u=travel*(1+lead)-lead
  x=tx*u
  y=ty*u-H*.16*u*(1-u)
  y-=m*H*.032*move
 }
 const settle=clamp((elapsed-[2,2.5,3.11][i])/.58)
 const rock=sin(settle*2*pi)*(1-settle)**2
 let gx=.12+.12*sin(t*.64),gy=-.12
 const tracking=mouse&&time-mouse.t<2.2&&fine.matches&&!paused&&!reduced&&distance<=h*.09
 if(tracking){
   const gaze=gazeAt(mouse.x-x,mouse.y-y,H,i===2)
   gx=gaze.x;gy=gaze.y
 }
 if(move&&i<2)gy-=move*(gy+.74)
 let target=tracking&&i===2&&!air?clamp((mouse.y-y)/H,-1,1)*4*clamp(1-Math.abs(mouse.x-x)/(H*1.8)):0
 a.bank=(a.bank||0)+(target-(a.bank||0))*(1-Math.exp(-dt*5))
 if(k.startsWith('Look')){gx=k==='Look left'?-1:1;gy=0}
 if(reduced&&k==='Move'){gx=-.82;gy=-.52}
 if(tilt){gy=-.8;gx=.8}
 if(paused||reduced){gx=.12;gy=-.12}
 let damp=paused||reduced?1:1-Math.exp(-dt*11)
 a.x+=(gx-a.x)*damp;a.y+=(gy-a.y)*damp
 if(time>a.next&&!reduced){a.blink=time;a.next=time+3.25+Math.random()*2.2}
 let l=time-a.blink,lid=reduced?+(k==='Blink'):ease(l/.083)*(1-ease((l-.10)/.125))
 if(paused)lid=0
 if(i===1)lid=Math.max(lid,.22*move)
 let roll=rock*3+(air?energy*(7*Math.cos(2*pi*p)-4):weight*energy*5)+m*(sin(t)*.72+tilt*(i===1?7:-6)+move*[2,5,-5][i]+a.bank+(i===2?arc*13*sin(2*pi*f):0))
 y-=m*H*((i===2?.025*(air?0:1):.002)*sin(t)+.034*tilt)
 if(air)roll=(25+Math.atan2(ty,tx)*180/pi)*(1-ease((p-.54)/.46))+energy*4*Math.sin(3*pi*p)
 if(i===2&&!air)y=Math.max(floorLine+H*.53,y)
 // Interpolate this same canvas from its original pose into the reserved slot.
 const anchor=anchors[i]
 const progressY=journeyProgress(distance,h,centers,i)
 const path=paused||reduced ? Number(distance>h*.66) : progressY
 const bend=sin(pi*path)
 if(path>0){
   const desktop=w>720
   const direction=i===1?-1:1
   const arcWidth=desktop ? (i===2?.15:.25)*Math.min(w,1024) : w*.085
   x+= (anchor.x-x)*path + direction*arcWidth*bend
   y+= (anchor.y-y)*path
   H+=(anchor.height-H)*path
   roll=roll*(1-path)+bend*(i===2?14:direction*5)
 }
 b.inert=path>0
 const ground=i===2?h*(small?.874:.923):ty+goal*(i===0?.422:.46)
 const density=i===2?H/goal*.49:1-lift*.3
 a.shadow.style.opacity=density*(1-ease(path*6))
 a.shadow.style.transform='translate('+(x-H*.395+4)+'px,'+(ground-H*.059)+'px) scale('+H*.84/180+','+H*.122/36+')'
 b.dataset.phase=p<1?'enter':'idle'

 b.style.width=H*W/724+'px';b.style.transform='translate3d('+(x-H*W/1448)+'px,'+(y-H/2)+'px,0) rotate('+roll+'deg)'
 // The blurred copy backdrop is at level 3, even across the mobile meadow.
 b.style.zIndex=air||bend>.001?'5':'4'
 b.style.pointerEvents=path>0||air?'none':''
 if(i===2)b.style.transformOrigin=air?'50% 50%':'50% 95%'
 paint(a,lid,{p,move,bend,m,lift,weight,energy,u,beat,rock,tilt,path})
 if(i===2&&y>floorLine&&x>H*.39&&(air||f>0&&f<1))stitch(x-H*.3,y+H*.19,H,f||p)
}
// Both groups share decoded layers and a single eye and textile renderer.
function paint(a,lid,{p=1,move=0,bend=0,m=0,lift=0,weight=0,energy=0,u=0,beat=0,rock=0,tilt=0,path=1,greet=0,beatTime=0}){
 const {c,i}=a,W=widths[i]
 c.setTransform(c.canvas.width/W,0,0,c.canvas.height/724,0,0);c.save()
 if(a.clean&&p===1&&!move&&i!==1&&path===0){c.beginPath();c.rect(i===0?342:260,150,230,195);c.clip()}
 a.clean=p===1&&!move&&path===0;c.clearRect(0,0,W,724)
 function part(name,X=0,Y=0,R=0,ox=W/2,oy=640){
  c.save();c.translate(ox+X,oy+Y);c.rotate(R*pi/180);c.drawImage(imgs[name],-ox,-oy,W,724);c.restore()
 }
 if(i===0&&(move||p<1||bend>.001||greet>0)){
 let s=greet*.46+move*m+lift*.36+bend*.25,mid=move*sin(4*u)+weight*energy*.55+bend*.55
 part('gingham',-12*s,-35*s,-2*s);part('rust',4*s,-11*s-9*mid,1.4*mid);c.translate(8*s,5*s);part('face')
 }else if(i===1){
 let lag=greet*8*sin(beatTime*4)+bend*6+m*(sin(time*.86-.87)*2.4+energy*sin(beat-1.2)*7+rock*4+move*10*sin(6*u-1)+tilt*8*sin(6*u))
 part('tassel',0,-1,lag,435,201);part('book')
 }else part(names[i])
 for(let e of eyes[i].slice().reverse())eye(c,i,e,a,lid)
 c.restore()
}
function drawSeat(a){
 const {i,c}=a
 const still=paused||reduced
 const beatTime=(seatTime+9-i*.54)%9
 const greet=!still&&beatTime<1.65 ? sin(pi*beatTime/1.65)**2 : 0
 if(seatTime>a.next&&!still){a.blink=seatTime;a.next=seatTime+3.25+Math.random()*2.2}
 const l=seatTime-a.blink
 const lid=still?0:ease(l/.083)*(1-ease((l-.10)/.125))
 if(!seatDirty&&!lid&&!greet&&!a.active)return
 a.active=!!(lid||greet)
 a.x=[.23,-.16,-.24][i]+greet*[.45,.65,-.35][i]
 a.y=-.08-greet*.2
 c.canvas.style.transform='rotate('+greet*[-1.6,1.8,-2.6][i]+'deg)'
 paint(a,lid,{greet,beatTime})
}
function stitch(x,y,H,f){
 ink=true;const c=$('trail').getContext('2d'),len=Math.min(x-3,H*.98)
 c.canvas.style.transform='translate3d('+(x-464)+'px,'+(y-24)+'px,0)';c.save();c.scale(2,2);c.translate(464,24);c.scale(len/300,H/300);c.lineCap='round';c.strokeStyle='#fff6dd';c.shadowColor='#594123';c.shadowBlur=3;c.lineWidth=4;c.setLineDash([7,7]);c.lineDashOffset=100*(1-f)
 c.globalAlpha=mode==='story'?1:clamp(sin(pi*f)*3)
 c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-112,72,-185,-18,-300,44);c.stroke();c.restore()
}
function wake(){if(!disposed&&!frame&&!document.hidden&&actors[0].c)frame=requestAnimationFrame(tick)}
function tick(now){
 frame=0;let dt=prev?Math.min(.28,(now-prev)/1000):0;prev=now
 if(document.hidden)return
 distance=Math.max(0,scrollY-origin)
 const work=motionWork(visible,groupVisible,paused||reduced,document.hidden)
 if(work.hero)time+=dt
 if(work.group)seatTime+=dt
 // Finish the opening once, even on a deep link or a rapid first scroll.
 time=Math.max(time,4*clamp(distance/(h*.32)))
 if(paused||reduced)time=Math.max(time,4)

 if(ink){$('trail').getContext('2d').clearRect(0,0,960,420);ink=false}
 if(travelDirty||work.hero)actors.forEach(a=>{if(!a.b.hidden)draw(a,dt)})
 if(seatDirty||work.group)seated.forEach(drawSeat)
 seatDirty=travelDirty=false
 if(work.hero||work.group)wake()
}
Promise.all([...names,'book','tassel','rust','gingham','face'].map(load)).then(()=>{
 if(disposed)return
 actors.forEach(a=>{
 const el=document.createElement('canvas')
 a.c=el.getContext('2d')
 a.b.replaceChildren(el);a.b.style.top=a.b.style.left='0';a.b.onkeydown=e=>{if(!e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();act(a,'Move')}}
 a.b.onpointerenter=e=>{
  if(!fine.matches||e.pointerType!=='mouse'||a.inside||time<3.11||time<(a.cool||0))return
  a.inside=true;a.cool=time+2;act(a,'Move')
  if(a.i===2&&!paused&&!reduced){a.blink=time+.12;a.next=time+3.5}
 }
 a.b.onpointerleave=()=>a.inside=false
 })
 hero.onpointermove=e=>{if(!fine.matches||e.pointerType!=='mouse'||reduced||paused)return;mouse={x:e.clientX,y:e.clientY+scrollY,t:time}}
 hero.onpointerleave=()=>mouse=null
 document.fonts.ready.then(()=>{later(()=>{ready=true;syncFilm()},3300)})
 observe(ResizeObserver,resize,scene)
 observe(ResizeObserver,resize,perch.closest('.company-signals'))
 observe(IntersectionObserver,([e])=>{groupVisible=e.isIntersecting;prev=0;wake()},perch)
 observe(ResizeObserver,resize,document.getElementById('how-it-works'))
 document.fonts.ready.then(()=>{if(!disposed)resize()})
 listen(window,'pageshow',resize)
 listen(window,'scroll',()=>{if(scrollY-origin<centers[2]||distance<centers[2]){travelDirty=true;wake()}})
 listen(window,"resize",resize)
 if(window.visualViewport)listen(window.visualViewport,'resize',resize)
 observe(IntersectionObserver,([e])=>{prev=0;visible=e.isIntersecting;refresh();if(visible)wake()},scene)
 listen(document,'visibilitychange',()=>{prev=0;refresh();wake()})
 mq.onchange=()=>{reduced=mq.matches;mouse=null;seatDirty=travelDirty=true;time=Math.max(4,time);refresh();wake()};if(reduced)time=4
 resize()
})
.catch(()=>{for(const a of actors)a.b.dataset.phase="fallback"})
let em=hero.querySelector('h1 em')
every(()=>{if(paused||!visible||document.hidden||mq.matches)return
 em.animate([{opacity:1},{opacity:0,transform:'translateY(-24%)'}],200).onfinish=()=>{
 em.textContent=['job','role','company','opportunity'][++word%4]+'.'
 em.animate([{opacity:0,transform:'translateY(28%)'},{opacity:1,transform:'none'}],350)
 }
},3000)
return ()=>{
 disposed=true
 cancelAnimationFrame(frame)
 timers.forEach(clearTimeout);intervals.forEach(clearInterval)
 observers.forEach(o=>o.disconnect());listeners.forEach(fn=>fn())
 mq.onchange=null
 hero.onpointermove=hero.onpointerleave=null
 video.pause();video.removeAttribute('src');video.load();video.remove()
 for(const a of actors)a.shadow.remove()
 for(const a of seated){a.c.canvas.width=0;a.c.canvas.style.transform=''}
 for(const image of Object.values(imgs))image.removeAttribute('src')
 access.remove();still.remove();$('cast')?.remove();$('trail')?.remove()
 hero.querySelectorAll('h1 em').forEach(el=>el.getAnimations().forEach(a=>a.cancel()))
}
}
