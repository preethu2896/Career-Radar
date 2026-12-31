import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Search,MapPin,SlidersHorizontal,X,ArrowRight,ChevronLeft,ChevronRight,Building2,Check,AlertCircle} from 'lucide-react';
import {SiteHeader} from '/workspace/production-landing/src/ui/SiteHeader.tsx';
import {PublicFooter} from '/workspace/production-landing/src/ui/PublicFooter.tsx';
import {CompanyLogo} from '/workspace/production-landing/src/ui/CompanyLogo.tsx';
import {ROLE_TITLES,searchSuggestions} from '/workspace/production-landing/src/services/careerCatalog.ts';
import '/workspace/production-landing/src/ui/app.css';
import './review.css';
const state=new URLSearchParams(location.search).get('state')||'default';
const blank={posted:'',company:'',workplace:'',location:'',experience:''};
const names={posted:'Date posted',company:'Company',workplace:'Workplace',location:'Location',experience:'Freshers or internships'};
const labels={'7':'Last 7 days','30':'Last 30 days','1':'Last 24 hours',freshers:'Accepts freshers',internship:'Internships'};
function App(){
const [query,setQuery]=useState(state==='autocomplete'?'Software':'');
const [place,setPlace]=useState('');
const [applied,setApplied]=useState(state==='active'?{...blank,workplace:'Remote',posted:'7'}:blank);
const [draft,setDraft]=useState(applied);
const [open,setOpen]=useState(false),[suggest,setSuggest]=useState(state==='autocomplete');
const [active,setActive]=useState(-1),[recent,setRecent]=useState([]),[sort,setSort]=useState('checked');
const [status,setStatus]=useState(''),[retrying,setRetrying]=useState(false),[page,setPage]=useState(state==='pagination'?6:1);
const [compact,setCompact]=useState(()=>matchMedia('(max-width:600px)').matches);
useEffect(()=>{const q=matchMedia('(max-width:600px)');const sync=()=>setCompact(q.matches);q.addEventListener('change',sync);return()=>q.removeEventListener('change',sync)},[]);
const dialog=useRef(null),search=useRef(null);
const options=searchSuggestions(query,ROLE_TITLES,[],4);
useEffect(()=>{if(state==='sheet')setOpen(true);if(state==='autocomplete')search.current?.focus()},[]);
useEffect(()=>{
 if(!open){if(dialog.current?.open)dialog.current.close();return}
 dialog.current.showModal();
 const before=document.body.style.overflow;document.body.style.overflow='hidden';
 return()=>{document.body.style.overflow=before;if(dialog.current?.open)dialog.current.close()}
},[open]);
const notify=(message)=>setStatus(message);
const submit=()=>{setSuggest(false);if(query.trim())setRecent(p=>[query.trim(),...p.filter(x=>x!==query.trim())].slice(0,5));notify('Search preview updated. No catalogue request was sent.')};
const pick=(text)=>{setQuery(text);setSuggest(false);setActive(-1);search.current?.focus()};
const apply=()=>{setApplied({...draft});setOpen(false);notify('Filters applied together in this review. No catalogue request was sent.')};
const isLoading=state==='loading';
const filterFields=<>
<fieldset><legend>Date posted</legend><div className="date-options">{[['','Any time'],['1','Last 24 hours'],['7','Last 7 days'],['30','Last 30 days']].map(([v,l])=><label key={v}><input type="radio" name={open?'posted-sheet':'posted-side'} checked={draft.posted===v} onChange={()=>setDraft({...draft,posted:v})}/><span>{l}</span></label>)}</div></fieldset>
<label className="filter-field">Company<input placeholder="Search verified companies" value={draft.company} onChange={e=>setDraft({...draft,company:e.target.value})}/><small>Company suggestions require catalogue evidence.</small></label>
<label className="filter-field">Workplace<select value={draft.workplace} onChange={e=>setDraft({...draft,workplace:e.target.value})}><option value="">Any workplace</option><option>Remote</option><option>Hybrid</option><option>Onsite</option></select></label>
<label className="filter-field">Location<input placeholder="City, region or country" value={draft.location} onChange={e=>setDraft({...draft,location:e.target.value})}/></label>
<label className="filter-field">Freshers or internships<select value={draft.experience} onChange={e=>setDraft({...draft,experience:e.target.value})}><option value="">Any opportunity</option><option value="freshers">Accepts freshers</option><option value="internship">Internships</option></select></label>
</>;
function pages(){
const demonstration=state==='pagination';
const list=demonstration?(page<=3?(compact?[1,2,3,'…']:[1,2,3,'…',6]):(compact?[1,'…',page===6?5:page,page===6?6:page+1]:[1,'…',4,5,6])):[1,2,3];
return <><nav className="number-pages" aria-label="Job result pages">
<button aria-label="Previous page" disabled={!demonstration||page===1} onClick={()=>setPage(p=>Math.max(1,p-1))}><ChevronLeft size={16}/><span>Previous</span></button>
{list.map((n,i)=>n==='…'?<span key={'dots'+i} aria-hidden="true" className="ellipsis">…</span>:<button key={n} aria-label={'Page '+n} aria-current={page===n?'page':undefined} disabled={isLoading||(!demonstration&&n!==1)} onClick={()=>{setPage(n);notify('Illustrative visited-page selection. No data fetched.')}}>{n}</button>)}
<button aria-label="Next page" disabled={!demonstration||page>=6||isLoading} onClick={()=>setPage(p=>Math.min(6,p+1))}><span>Next</span><ChevronRight size={16}/></button>
</nav><p className="pagination-note">{demonstration?'Visited-page illustration only. No catalogue page count is represented.':'Pagination structure only. Page availability requires a valid cursor response.'}</p></>}
return <div className="cr-site-shell cr-product-type">
<div onClick={e=>{const a=e.target.closest('a');if(a){e.preventDefault();notify('Existing navigation preserved for review. Product routes are not connected here.')}}}>
<SiteHeader path="/jobs" navigate={()=>notify('Product navigation is not connected in this review.')}/></div>
<main className="jobs-review">
<header className="jobs-intro"><div><h1>Find a role. See a way in.</h1><p>Explore sourced openings and the companies behind them.</p></div><img src="/hero/mStack.webp" width="88" height="88" alt="" aria-hidden="true"/></header>
<div className="structural-note" id="review-note"><span/>Structural preview · No live job records, totals or page counts.</div>
<form className="search-row" onSubmit={e=>{e.preventDefault();submit()}}>
<div className="search-unit" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setSuggest(false)}}>
<label htmlFor="job-query">Search jobs</label><div className="input-line"><Search size={19} aria-hidden="true"/>
<input ref={search} id="job-query" placeholder="Job title, company or keyword" value={query} role="combobox" aria-autocomplete="list" aria-expanded={suggest} aria-controls={suggest?'suggestions':undefined} aria-activedescendant={suggest&&active>=0?'term-'+active:undefined} autoComplete="off" onFocus={()=>setSuggest(true)} onChange={e=>{setQuery(e.target.value);setSuggest(true);setActive(-1)}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setSuggest(false)}if(['ArrowDown','ArrowUp'].includes(e.key)&&options.length){e.preventDefault();setSuggest(true);setActive(a=>(a+(e.key==='ArrowDown'?1:options.length-1)+options.length)%options.length)}if(e.key==='Enter'&&suggest&&active>=0){e.preventDefault();pick(options[active])}}}/>
</div>
{suggest&&<div className="suggestions" id="suggestions" role="listbox" aria-label="Search suggestions">{query.trim()?<><div className="suggest-group">Roles</div>{options.length?options.map((t,i)=><button id={'term-'+i} role="option" aria-selected={active===i} type="button" key={t} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(t)}><span>{t}</span><small>Role</small></button>):<p>No matching suggested terms. You can still search your text.</p>}<div className="suggest-group">Companies</div><p>Verified company suggestions appear when catalogue data is connected.</p></>:<><div className="suggest-group">Recent searches</div>{recent.length?recent.map(t=><button type="button" role="option" aria-selected="false" key={t} onClick={()=>pick(t)}>{t}</button>):<p>Your recent searches will appear here.</p>}</>}<div className="suggest-foot">Suggested search terms are not job listings.</div></div>}
</div>
<div className="search-unit location-unit"><label htmlFor="job-location">Location</label><div className="input-line"><MapPin size={18} aria-hidden="true"/><input id="job-location" value={place} onChange={e=>setPlace(e.target.value)} placeholder="City, region or country"/></div></div>
<button className="search-button" type="submit"><Search size={18}/><span>Search jobs</span></button>
</form>
<div className="jobs-layout">
<aside className="review-sidebar" aria-label="Job filters"><div className="filter-heading"><h2>Filters</h2><button onClick={()=>setDraft({...blank})}>Clear</button></div>{!open&&filterFields}<button className="apply" onClick={apply}>Apply filters<ArrowRight size={16}/></button></aside>
<section className="job-results" aria-labelledby="result-heading">
<div className="result-tools"><div><h2 id="result-heading">Opportunities</h2><p>24 jobs per page · Verified result count appears here.</p></div><button className="open-filters" onClick={()=>{setDraft({...applied});setOpen(true)}} aria-haspopup="dialog" aria-expanded={open}><SlidersHorizontal size={17}/>Filters{Object.values(applied).filter(Boolean).length>0&&<span>{Object.values(applied).filter(Boolean).length}</span>}</button><label className="sort-control"><span>Sort by</span><select aria-label="Sort jobs" value={sort} onChange={e=>{setSort(e.target.value);notify('Sort preview updated. No request sent.')}}><option value="checked">Recently checked</option><option value="posted">Newest posted</option><option value="company">Company name</option></select></label></div>
{Object.values(applied).some(Boolean)&&<div className="active-chips" aria-label="Active filters">{Object.entries(applied).filter(([,v])=>v).map(([k,v])=><button key={k} onClick={()=>{setApplied({...applied,[k]:''});setDraft({...draft,[k]:''})}} aria-label={'Remove '+names[k]+' '+v}>{labels[v]||v}<X size={14}/></button>)}<button className="clear-all" onClick={()=>{setApplied({...blank});setDraft({...blank})}}>Clear all</button></div>}
{state==='empty'?<div className="result-state"><img src="/hero/mMark.webp" width="90" height="100" alt="" aria-hidden="true"/><h3>No matching jobs</h3><p>Try a different title or location, or clear a filter to broaden your search.</p><button onClick={()=>{setApplied({...blank});setDraft({...blank});setQuery('');setPlace('');notify('Search and filters cleared in the preview.')}}>Clear search and filters<ArrowRight size={16}/></button><small>Zero-match state illustration.</small></div>:state==='error'?<div className="result-state request-error" role="alert"><AlertCircle size={26}/><h3>We couldn't load jobs</h3><p>The catalogue is temporarily unavailable. Your search and filters are kept.</p><button disabled={retrying} onClick={()=>{setRetrying(true);setTimeout(()=>{setRetrying(false);notify('Retry state preview only. No network request was sent.')},650)}}>{retrying?'Trying again…':'Try again'}<ArrowRight size={16}/></button><small>Request-failure state illustration.</small></div>:isLoading?<div className="card-stack" role="status" aria-label="Loading jobs">{[0,1,2].map(i=><div className="job-skeleton" key={i}><span className="skeleton-square"/><span className="skeleton-title"/><span className="skeleton-copy"/><span className="skeleton-detail"/><p>Loading opportunities…</p></div>)}</div>:<div className="card-stack">{[0,1,2].map(i=><article className="review-job" key={i} aria-describedby="review-note"><div className="review-card-head"><CompanyLogo name="Company name"/><div><h3>Job title</h3><p>Company name</p></div></div><p className="card-location"><MapPin size={15}/>Location from employer</p><div className="fact-tags"><span>Workplace, if stated</span><span>Employment type, if stated</span>{i===0&&<span>Salary, if supplied</span>}</div><div className="review-card-bottom"><p>Posted — <span>·</span> Checked —</p><button disabled aria-label="View role, unavailable in structural preview">View role<ArrowRight size={16}/></button></div></article>)}</div>}
{state==='end'?<div className="end-state"><img src="/hero/mGlide.webp" width="66" height="60" alt="" aria-hidden="true"/><div><h3>You're at the end of available results</h3><p>Adjust your search or filters to explore more.</p><small>End-state illustration. No result total is represented.</small></div></div>:pages()}
<p className="discovery-note">Explore freely. Application links remain protected.</p>
</section></div>
<p className="review-status" role="status" aria-live="polite">{status}</p>
</main>
<div onClick={e=>{if(e.target.closest('a')){e.preventDefault();notify('Existing footer preserved. Product destinations are not connected in this review.')}}}><PublicFooter/></div>
<dialog ref={dialog} className="filter-sheet" aria-labelledby="sheet-title" onCancel={e=>{e.preventDefault();setOpen(false)}} onClick={e=>{if(e.target===dialog.current){const r=dialog.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setOpen(false)}}}>
<div className="sheet-top"><h2 id="sheet-title">Filters</h2><button aria-label="Close filters" autoFocus onClick={()=>setOpen(false)}><X size={20}/></button></div>
<div className="sheet-content">{open&&filterFields}</div>
<div className="sheet-actions"><button onClick={()=>setDraft({...blank})}>Clear filters</button><button className="apply" onClick={apply}>Apply filters<Check size={16}/></button></div>
</dialog>
</div>
}
createRoot(document.getElementById('root')).render(<App/>);
