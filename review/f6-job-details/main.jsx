import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowLeft,ArrowRight,LockKeyhole,ExternalLink,AlertCircle,Check} from 'lucide-react';
import {SiteHeader} from '../../src/ui/SiteHeader.tsx';
import {PublicFooter} from '../../src/ui/PublicFooter.tsx';
import '../../src/ui/app.css';
import './preview.css';
const OPTIONS=[['signed-out','Signed out'],['setup','Onboarding required'],['free','Free unlock available'],['exhausted','Free allowance exhausted'],['unlocked','Previously unlocked'],['paid','Active paid entitlement'],['expired','Expired / stale role'],['access-error','Application access failure'],['checking','Checking application access'],['long','Long source description'],['missing','Missing optional information'],['related','Same-company roles'],['related-error','Related roles failed'],['related-empty','No other company roles'],['loading','Page loading'],['error','Page request failed'],['unavailable','Role unavailable']];
const ACCESS={
 'signed-out':{label:'Sign in to unlock',title:'A direct route to apply.',copy:'Sign in and complete your account setup to use your free application unlocks.',note:'3 distinct application links in total. Reopening an unlocked role uses no additional unlock.'},
 setup:{label:'Complete account setup',title:'Finish setting up your account.',copy:'Complete the required setup before unlocking an application link.',note:'Reading this job description remains free.'},
 free:{label:'Unlock application link',title:'Ready for your next move?',copy:'3 free application unlocks remaining.',note:'This uses one unlock. Reopening this role will not use another.'},
 exhausted:{label:'View Pro access',title:'Your free unlocks are used.',copy:'You can keep browsing jobs and reading descriptions for free.',note:'Pro access is coming soon. Purchases are not available.'},
 unlocked:{label:'Apply on employer site',title:'This role is already unlocked.',copy:'Continue to the employer’s original application.',note:'Reopening this role uses no additional unlock.'},
 paid:{label:'Apply on employer site',title:'Your Pro access is active.',copy:'Continue to the employer’s original application.',note:'Application access is included in your active paid entitlement.'},
 expired:{label:'Application unavailable',title:'This role is no longer available.',copy:'It may have closed or need a fresh source check.',note:'Explore other roles while availability is confirmed.',disabled:true},
 'access-error':{label:'Retry access check',title:'We couldn’t check your access.',copy:'Your job description is still available to read.',note:'Try again before continuing to the application.'},
 checking:{label:'Checking access…',title:'Checking application access.',copy:'Your job description is still available to read.',note:'No application link is shown until access is confirmed.',disabled:true},
};
const bodyStates=['long','missing','related','related-error','related-empty'];
const base=import.meta.env.BASE_URL;
function Lines({count=3,short=false}){return <div className={'source-lines'+(short?' short':'')} aria-hidden="true">{Array.from({length:count},(_,i)=><i key={i}/>)}</div>}
function SourceSection({title,rows=3}){return <section className="source-section"><h3>{title}</h3><p className="slot-label">Employer-provided source content</p><Lines count={rows}/></section>}
function App(){
 const initial=new URLSearchParams(location.search).get('state');
 const [state,setState]=useState(OPTIONS.some(([v])=>v===initial)?initial:'free');
 const [notice,setNotice]=useState('');const [cardVisible,setCardVisible]=useState(true),[footerVisible,setFooterVisible]=useState(false),[seen,setSeen]=useState(false);
 const card=useRef(null),footer=useRef(null);
 const accessState=bodyStates.includes(state)?'free':state;
 const access=ACCESS[accessState]||ACCESS.free;
 const missing=state==='missing',loading=state==='loading',failure=['error','unavailable'].includes(state);
 const normal=!loading&&!failure;
 const action=()=>setNotice('Design preview only. No sign-in, unlock, payment or external application request was made.');
 useEffect(()=>{
  setSeen(false);setCardVisible(true);setFooterVisible(false);
  if(!normal)return;
  const observer=new IntersectionObserver(entries=>{for(const e of entries){if(e.target===card.current){setCardVisible(e.isIntersecting);if(e.isIntersecting)setSeen(true)}else setFooterVisible(e.isIntersecting)}},{threshold:0});
  if(card.current)observer.observe(card.current);if(footer.current)observer.observe(footer.current);
  return()=>observer.disconnect();
 },[state]);
 const switchState=value=>{setState(value);setNotice('');history.replaceState({},'',base+'?state='+value);scrollTo({top:0,behavior:'instant'})};
 const stopLinks=e=>{const a=e.target.closest('a');if(a){e.preventDefault();action()}};
 const application=<><div className="access-eyebrow"><LockKeyhole size={15} aria-hidden="true"/><span>Application access</span></div><h2 id="access-title">{access.title}</h2><p>{access.copy}</p><button className="detail-action" disabled={access.disabled} onClick={action}>{access.label}{['paid','unlocked'].includes(accessState)?<ExternalLink size={17} aria-hidden="true"/>:<ArrowRight size={17} aria-hidden="true"/>}</button><p className="access-note">{access.note}</p><div className="access-assurance"><Check size={14} aria-hidden="true"/>Apply on the employer’s own website</div></>;
 return <div className="cr-site-shell cr-product-type f6-review-shell">
  <div className="review-tools"><a href="/f6-job-details/">F6 · Design gallery</a><span>Structural placeholders · No live data</span><label>Preview state<select value={state} onChange={e=>switchState(e.target.value)}>{OPTIONS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div>
  <div onClick={stopLinks}><SiteHeader path="/jobs" navigate={action}/></div>
  <main className={'detail-preview'+(normal?' has-role':'')} id="detail-main">
   <a href="/jobs" className="back-to-jobs" onClick={e=>{e.preventDefault();action()}}><ArrowLeft size={16} aria-hidden="true"/>Back to jobs</a>
   {loading?<div className="detail-layout loading" role="status" aria-label="Loading job details"><div><div className="skeleton-brand"/><Lines count={2}/><div className="skeleton-meta"/><SourceSection title="Loading role details" rows={6}/></div><aside><div className="access-card"><Lines count={4}/><div className="skeleton-button"/></div></aside></div>:failure?<section className="detail-failure" aria-live="polite"><AlertCircle size={26} aria-hidden="true"/><p className="small-kicker">{state==='error'?'Something went wrong':'Role unavailable'}</p><h1>{state==='error'?'We couldn’t load this role.':'This role is unavailable.'}</h1><p>{state==='error'?'Try again in a moment.':'It may have closed or been removed from the catalogue.'}</p><button className="detail-action" onClick={action}>{state==='error'?'Try again':'Explore jobs'}<ArrowRight size={17}/></button></section>:
   <div className="detail-layout">
    <header className="job-header">
     <div className="f6-company-identity"><span className="source-logo" aria-hidden="true">C</span><a href="/companies/source-company" onClick={e=>{e.preventDefault();action()}}>Company name<ArrowRight size={14} aria-hidden="true"/></a></div>
     <h1>{state==='long'?'Long source job title that wraps naturally without hiding important role information':'Job title from source'}</h1>
     {!missing&&<><div className="role-meta"><span>Source location</span><span>Hybrid</span><span>Full-time</span></div><p className="posted"><time dateTime="2026-12-28T12:00:00Z">Posted 3 days ago</time></p></>}
    </header>
    <aside className="details-side" aria-label="Application and company information">
     <section className={'access-card '+(accessState==='access-error'?'access-failed':'')} ref={card} aria-labelledby="access-title">{application}</section>
     <section className="company-context"><h2>About the company</h2><p className="company-name">Company name</p>{!missing&&<><p className="slot-label">Company overview from source</p><Lines count={3} short/></>}<a href="/companies/source-company" onClick={e=>{e.preventDefault();action()}}>Explore company profile<ArrowRight size={16} aria-hidden="true"/></a></section>
    </aside>
    <div className="job-body">
     <section className="description"><h2>About this role</h2>{missing?<p>The source did not provide a description for this role.</p>:<><p className="slot-label">Original employer description · structural text slots</p><Lines count={4}/><SourceSection title="Responsibilities" rows={4}/><SourceSection title="Requirements" rows={4}/>{state==='long'&&Array.from({length:5},(_,i)=><SourceSection title={'Additional source section '+(i+1)} rows={5} key={i}/>)}</>}</section>
     {!missing&&<section className="additional-info"><h2>Additional role information</h2><dl><div><dt>Experience</dt><dd>Experience stated by source</dd></div><div><dt>Skills</dt><dd>Skills supplied by source</dd></div></dl></section>}
     {state==='related-error'?<section className="related-roles"><h2>More roles at this company</h2><p>We couldn’t load other roles.</p><button className="text-button" onClick={action}>Try again<ArrowRight size={16}/></button></section>:state==='related-empty'?<section className="related-roles"><h2>More roles at this company</h2><p>No other roles from this company are available here.</p></section>:!missing&&<section className="related-roles"><h2>More roles at this company</h2><div className="related-list">{[1,2].map(i=><article key={i}><span className="source-logo small" aria-hidden="true">C</span><div><h3>Related role title from source</h3><p>Company name · Source location</p></div><button aria-label={'View related role '+i} onClick={action}><ArrowRight size={18} aria-hidden="true"/></button></article>)}</div></section>}
    </div>
   </div>}
   <p className="review-feedback" role="status" aria-live="polite">{notice}</p>
  </main>
  {normal&&<div className="mobile-application" data-visible={seen&&!cardVisible&&!footerVisible&&!access.disabled?'true':'false'} inert={seen&&!cardVisible&&!footerVisible&&!access.disabled?undefined:''}><span>{accessState==='free'?'3 free unlocks left':accessState==='paid'?'Pro access active':accessState==='unlocked'?'Already unlocked':'Application access'}</span><button className="detail-action" disabled={access.disabled} onClick={action}>{access.label}<ArrowRight size={16} aria-hidden="true"/></button></div>}
  <div ref={footer} onClick={stopLinks}><PublicFooter/></div>
 </div>
}
createRoot(document.getElementById('root')).render(<App/>);
