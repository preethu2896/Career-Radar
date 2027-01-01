const frame=document.getElementById('virtual-desktop'),pad=document.getElementById('pad')
const resize=()=>frame.style.transform='scale('+frame.parentElement.clientWidth/1440+')'
new ResizeObserver(resize).observe(frame.parentElement)
resize()
const params=new URLSearchParams(location.search)
const buttons=[...document.querySelectorAll('button')]
let wait,leave
function select(mode){for(const id of ['signin','signup'])document.getElementById(id).setAttribute('aria-pressed',String(id===mode))}
function load(mode,demo='',still=false){
 select(mode)
 buttons.forEach(b=>b.disabled=true)
 frame.src='../interactive/?mode='+mode+(demo?'&demo='+demo:'')+(still?'&still=1':'')
}
frame.onload=()=>buttons.forEach(b=>b.disabled=false)
const emit=detail=>frame.contentWindow.dispatchEvent(new CustomEvent('review',{detail}))
function act(id){
 clearTimeout(wait)
 const doc=frame.contentDocument
 const mode=doc.querySelector('[name=givenName]')?'signup':'signin'
 if(id==='reset'||id==='still'){load(id==='reset'?'signin':mode,'',id==='still'&&!frame.src.includes('still=1'));return}
 if(['signin','signup'].includes(id)){select(id);emit(id);return}
 if(id==='privacy'||id==='open'){emit(id);return}
 if(id==='sample'||id==='name'){select('signup');if(mode!=='signup')emit('signup')}
 emit('release')
 wait=setTimeout(()=>{
 const i=['stack','mark','glide'].indexOf(id)
 if(i<0){emit(id);return}
 const actor=doc.querySelectorAll('.actor')[i]
 if(!actor)return
 actor.dispatchEvent(new PointerEvent('pointerenter'))
 clearTimeout(leave)
 leave=setTimeout(()=>actor.dispatchEvent(new PointerEvent('pointerleave')),880)
 },170)
}
buttons.forEach(b=>b.onclick=()=>act(b.id))
function gaze(e){
 const r=pad.getBoundingClientRect()
 frame.contentWindow.dispatchEvent(new PointerEvent('pointermove',{clientX:(e.clientX-r.left)*748/r.width,clientY:(e.clientY-r.top)*900/r.height}))
}
pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);gaze(e)}
pad.onpointermove=gaze
const demo=['privacy','name','chat'].find(v=>params.get('demo')===v)
load(demo==='name'||params.get('mode')==='signup'?'signup':'signin',demo)
