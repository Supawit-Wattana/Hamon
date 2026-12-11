<script lang="ts">
 import {onMount,tick} from 'svelte';
 import WorkspaceViews from './WorkspaceViews.svelte';
 import DecisionDialog from './DecisionDialog.svelte';
 import Delivery from './Delivery.svelte';
 import Icon from './Icon.svelte';
 import type {Action,Artifact,Layout,Presentation,ReviewData,Route} from './types';
 import {actionInspectionTabs} from './workspace-model';
 const artifactKeys=['roadmap','plan','design','architecture','infrastructure'];
 const engineering=['roadmap','plan','design','architecture','infrastructure','traceability','changes'];
 function boot(id:string){return JSON.parse(document.getElementById(id)?.textContent??'{}');}
 const initial:ReviewData=boot('review-data');
 const initialPresentation:Presentation=boot('review-presentation');
 const token=document.querySelector<HTMLMetaElement>('meta[name="spin-review-token"]')?.content;
 const endpoint=document.querySelector<HTMLMetaElement>('meta[name="spin-review-state"]')?.content;
 const live=Boolean(token&&endpoint&&!initial.practice);
 let snapshot=$state.raw<ReviewData>(initial);let presentation=$state.raw<Presentation>(initialPresentation);
 let actions=$state.raw<Action[]>(initial.central?.actions??[]);let decisions=$state.raw<any[]>(initial.central?.decisions??[]);
 let version=initial.central?.version??'';let readAt=$state(initial.central?.readAt??initialPresentation.generatedAt??'');
 let route=$state.raw<Route>(parseRoute());let lastDelivery=$state('roadmap');
 let selectedAction=$state.raw<Action|null>(null);let notice=$state('');let fetching=false;
 let theme=$state('system-default');let root:HTMLDivElement;let viewport:HTMLElement;let themeButton:HTMLButtonElement;let themeMenu:HTMLDivElement;
 const scrollPositions=new Map<string,number>();
 let routeHash=location.hash;let restoringScroll=false;let routeGeneration=0;
 const themeKey=initial.practice?'hamon-overdrive-practice-theme':'hamon-overdrive-review-theme';
 const indexes=new Map<string,{id:string,digest:string}[]>();
 const artifacts=new Map<string,{digest:string|undefined,artifact:Artifact}>();
 const detailRequests=new Map<string,Promise<{artifact:Artifact,digest:string}>>();const layoutRequests=new Map<string,Promise<Layout|undefined>>();
 const section=$derived(engineering.includes(route.mode)?'delivery':route.mode);
 const generationLabel=$derived(readAt?new Date(readAt).toLocaleString():'');
 for(const key of artifactKeys)for(const item of initial[key]??[])artifacts.set(key+':'+item.id,{digest:initialPresentation.digests?.[key+':'+item.id],artifact:item});
 function parseRoute():Route{const [hash,query]=location.hash.slice(1).split('?');const mode=[...engineering,'overview','decisions','requirements','exchanges'].includes(hash)?hash:'overview';return {mode,query:new URLSearchParams(query)};}
 function keysFor(mode:string){const dependencies:Record<string,string[]>={overview:artifactKeys,traceability:artifactKeys,decisions:['roadmap'],roadmap:['roadmap'],plan:['plan','design','roadmap'],design:['design','plan','roadmap'],architecture:['architecture','design','plan','roadmap'],infrastructure:['infrastructure','plan','roadmap']};return dependencies[mode]??[];}
 function activeKeys(){return [...new Set([...keysFor(route.mode),...(selectedAction?actionInspectionTabs(selectedAction):[])])];}
 async function hydrate(keys:string[]){
  const updates=await Promise.all(keys.filter(key=>indexes.has(key)).map(async key=>{
   const index=indexes.get(key)!;
   if(index.length===(snapshot[key]??[]).length&&index.every((item,i)=>snapshot[key][i]?.id===item.id&&artifacts.get(key+':'+item.id)?.digest===item.digest))return null;
   const rows=await Promise.all(index.map(async item=>{const id=key+':'+item.id;const known=artifacts.get(id);if(known?.digest===item.digest)return {artifact:known.artifact,digest:item.digest};
    const requestKey=id+':'+item.digest;let request=detailRequests.get(requestKey);
    if(!request){request=(async()=>{const url=new URL('detail.json',location.href);url.searchParams.set('id',item.id);url.searchParams.set('tab',key);url.searchParams.set('digest',item.digest);const response=await fetch(url,{cache:'no-store',mode:'same-origin',redirect:'error'});if(!response.ok)throw new Error('Selected revision details are unavailable.');const result=await response.json();if(result.artifact?.id!==item.id||result.digest!==item.digest)throw new Error('Review detail identity changed.');return {artifact:result.artifact,digest:item.digest};})();detailRequests.set(requestKey,request);}
    try{return await request;}finally{detailRequests.delete(requestKey);}
   }));return indexes.get(key)===index?{key,rows,index}:null;
  }));
  const current=updates.filter(update=>update&&indexes.get(update.key)===update.index);
  if(current.length){const digests={...presentation.digests};const values={};for(const {key,rows} of current){values[key]=rows.map(({artifact,digest})=>{const id=key+':'+artifact.id;artifacts.set(id,{artifact,digest});digests[id]=digest;return artifact;});}snapshot={...snapshot,...values};presentation={...presentation,digests,layouts:Object.fromEntries(Object.entries(presentation.layouts??{}).filter(([key,layout])=>layout.digest===digests[key]))};}
 }
 async function syncRoute(initialVisit=false){
  const nextHash=location.hash;
  if(!initialVisit&&nextHash===routeHash)return;
  const generation=++routeGeneration;
  const saved=scrollPositions.get(nextHash);
  if(!initialVisit){
   if(!restoringScroll)scrollPositions.set(routeHash,viewport.scrollTop);
   restoringScroll=true;
   routeHash=nextHash;
   viewport.scrollTop=0;
   route=parseRoute();
  }
  if(engineering.includes(route.mode)&&route.mode!=='changes')lastDelivery=route.mode;
  void revealNavigation();
  await tick();
  if(generation!==routeGeneration)return;
  if(saved!==undefined)viewport.scrollTop=saved;
  restoringScroll=false;
  try{if(live)await hydrate(activeKeys());}catch(error){notice=(error as Error).message;}
 }
 async function revealNavigation(){await tick();root?.querySelector<HTMLElement>('.spin-central-nav [aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});root?.querySelector<HTMLElement>('.spin-delivery-nav [aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});}
 function navigate(hash:string){if(location.hash!==hash)history.pushState(null,'',hash);window.dispatchEvent(new HashChangeEvent('hashchange'));}
 function openDecision(action:Action){
  selectedAction=action;
  if(live)void hydrate(actionInspectionTabs(action)).catch(error=>{notice=(error as Error).message;});
 }
 async function refresh(fresh=false){if(!live||fetching)return;fetching=true;
  try{const url=new URL(endpoint!,location.href);url.searchParams.set('version',version);if(fresh)url.searchParams.set('fresh','1');const response=await fetch(url,{cache:'no-store',mode:'same-origin',redirect:'error'});if(response.status===204){await hydrate(activeKeys());if(notice.startsWith('Evidence refresh unavailable'))notice='Evidence details recovered. Your selected revision is preserved.';return;}const next=await response.json();if(!response.ok)throw new Error(next.error??'Review refresh unavailable.');
   if(next.version!==version){version=next.version;const incoming={...next.snapshot};
    if(next.indexed)for(const key of artifactKeys){indexes.set(key,incoming[key]??[]);incoming[key]=snapshot[key]??[];}
    snapshot={...snapshot,...incoming};actions=next.actions??[];decisions=next.decisions??[];readAt=next.readAt;
    await hydrate(activeKeys());notice='Review evidence updated. Your selected revision is preserved.';
   }
  }catch(error){notice='Evidence refresh unavailable · showing last-read state. '+(error as Error).message;}finally{fetching=false;}
 }
 async function needLayout(tab:string,artifact:Artifact):Promise<Layout|undefined>{const key=tab+':'+artifact.id;const digest=presentation.digests?.[key];const cached=presentation.layouts?.[key];if(cached&&(!digest||cached.digest===digest))return cached;if(!live||!digest)return undefined;
  const requestKey=key+':'+digest;let request=layoutRequests.get(requestKey);if(!request){request=(async()=>{const url=new URL('layout.json',location.href);url.searchParams.set('tab',tab);url.searchParams.set('id',artifact.id);url.searchParams.set('digest',digest);const response=await fetch(url,{cache:'no-store',mode:'same-origin',redirect:'error'});if(!response.ok)return undefined;const result=await response.json();if(result.layout?.digest!==digest)return undefined;if(presentation.digests?.[key]!==digest)return undefined;presentation={...presentation,layouts:{...presentation.layouts,[key]:result.layout}};return result.layout;})().catch(()=>undefined);layoutRequests.set(requestKey,request);}
  try{return await request;}finally{layoutRequests.delete(requestKey);}
 }
 function applyTheme(value:string){theme=value;document.documentElement.dataset.theme=value;try{if(value==='system-default')localStorage.removeItem(themeKey);else localStorage.setItem(themeKey,value);}catch{}}
 function closeThemes(){themeMenu?.hidePopover();themeButton?.focus();}
 function themeToggle(event:Event){if((event as ToggleEvent).newState==='open')themeMenu.querySelector<HTMLInputElement>('input:checked')?.focus();}
 onMount(()=>{try{const saved=localStorage.getItem(themeKey);if(saved==='dark'||saved==='light')theme=saved;}catch{}document.documentElement.dataset.theme=theme;
  const previousRestoration=history.scrollRestoration;history.scrollRestoration='manual';
  void syncRoute(true);const hash=()=>void syncRoute();window.addEventListener('hashchange',hash);const focus=()=>void refresh(true);const visibility=()=>{if(!document.hidden)void refresh(true);};
  if(live){window.addEventListener('focus',focus);document.addEventListener('visibilitychange',visibility);}
  const timer=live?setInterval(()=>{if(!document.hidden)void refresh();},5000):undefined;
  void tick().then(()=>document.getElementById('overdrive-review')?.dispatchEvent(new CustomEvent('spin:ready')));
  return()=>{history.scrollRestoration=previousRestoration;window.removeEventListener('hashchange',hash);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',visibility);if(timer)clearInterval(timer);};
 });
</script>
<div bind:this={root} id="overdrive-review" class="ovh" data-central="" data-ui="svelte" data-section={section}>
 <header class="ov-top">
  <div class="ov-brand"><span class="ov-mark" aria-hidden="true"></span><span class="ov-wordmark">{initial.practice?'Hamon':'Hamon Review'}</span><span data-part="practice-badge"></span></div>
  <nav class="ov-modes spin-central-nav" aria-label="Review navigation">
   {#each [['overview','Overview'],['decisions','Decisions'],['requirements','Requirements'],['delivery','Delivery'],['exchanges','Exchanges']] as [key,label]}<button type="button" data-central-delivery={key==='delivery'?'':undefined} data-mode={key==='delivery'?lastDelivery:key} aria-pressed={section===key} onclick={()=>navigate('#'+(key==='delivery'?lastDelivery:key))}>{label}</button>{/each}
  </nav>
  <div class="ov-header-tools"><details class="review-session"><summary aria-label={(live?'Live':'Snapshot')+' review status'}><span class="review-session-dot" aria-hidden="true">●</span>{live?'Live':'Snapshot'}<Icon name="chevron-down" size={12}/></summary><div class="review-session-popover"><strong>{live?'Local interactive review':'Standalone snapshot'}</strong>{#if generationLabel}<time>{generationLabel}</time>{/if}<p>{live?'Review data refreshes while this window is active. Decisions verify the exact evidence when submitted.':'Refresh after CLI updates. Regenerate this snapshot to load changed workspace records.'}</p></div></details><div class="ov-theme"><button class="ov-theme-trigger" bind:this={themeButton} id="ov-review-theme" aria-label="Theme" title={'Theme · '+(theme==='system-default'?'System default':theme==='light'?'Light':'Dark')} popovertarget="ov-theme-options"><Icon name={theme==='system-default'?'monitor':theme==='light'?'sun':'moon'}/><Icon name="chevron-down"/></button>
   <div class="ov-theme-menu" bind:this={themeMenu} id="ov-theme-options" popover="auto" ontoggle={themeToggle}>
    <fieldset aria-label="Color theme">{#each [['system-default','System default','monitor'],['light','Light','sun'],['dark','Dark','moon']] as [value,label,icon]}<label><input type="radio" name="ov-theme-choice" {value} checked={theme===value} onchange={()=>applyTheme(value)} onclick={event=>{if(event.detail>0)queueMicrotask(closeThemes);}} onkeydown={event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();applyTheme(value);closeThemes();}}}/><Icon name={icon}/><span>{label}</span><span class="ov-theme-check" aria-hidden="true"><Icon name="check"/></span></label>{/each}</fieldset>
   </div>
  </div>
 </div></header>
 {#if section==='delivery'}<nav class="ov-modes spin-delivery-nav" aria-label="Delivery navigation">{#each [['roadmap','Roadmap','route'],['plan','Plan','file-check'],['design','Design','panels-top-left'],['architecture','Architecture','boxes'],['infrastructure','Infrastructure','server'],['traceability','Traceability','list-checks'],['changes','Changes','file-diff']] as [key,label,icon]}<button class="ov-icon-label" data-mode={key} aria-label={key==='traceability'?'Delivery Traceability':undefined} aria-pressed={route.mode===key} onclick={()=>navigate('#'+key)}><Icon name={icon}/><span>{label}</span></button>{/each}</nav>{/if}
 <main bind:this={viewport} class="ov-inner" data-part="viewport"><div data-part="practice"></div>
  {#if notice}<div class="ov-time ov-live-notice" role="status"><span>{notice}</span><button type="button" class="ov-button" aria-label="Dismiss review notice" onclick={()=>notice=''}>Dismiss</button></div>{/if}
  {#if presentation.warnings?.length}<details class="ov-layout-warnings"><summary>Display preparation notices</summary><ul>{#each presentation.warnings as warning}<li>{warning}</li>{/each}</ul></details>{/if}
  <WorkspaceViews {snapshot} section={section==='delivery'?(route.mode==='changes'?'changes':'none'):section} {actions} {decisions} {live} ondecision={openDecision} onnavigate={navigate} {readAt}/>
  <Delivery {snapshot} {route} {presentation} {live} {actions} ondecision={openDecision} onnavigate={navigate} onneedlayout={needLayout}/>
 </main>
 {#if selectedAction}{#key selectedAction.id}<DecisionDialog action={selectedAction} {actions} {snapshot} {live} {token} onclose={()=>selectedAction=null} onrecorded={()=>refresh(true)}/>{/key}{/if}
</div>
