<script module lang="ts">
 import type {Layout as SavedLayout} from './types';
 type Camera={x:number,y:number,k:number};
 type Memory={topology:string,geometry:SavedLayout,prepared:boolean,manual:boolean,camera?:Camera,selected?:string,flowKey?:string};
 const viewMemory=new Map<string,Memory>();
 const signatures=new WeakMap<object,string>();
 function geometrySignature(value:SavedLayout){let key=signatures.get(value);if(!key){key=JSON.stringify([value.width,value.height,value.nodes.map(n=>[n.id,n.x,n.y,n.width,n.height]),value.edges.map(e=>[e.id,e.path])]);signatures.set(value,key);}return key;}
</script>
<script lang="ts">
 import {tick,untrack} from 'svelte';
 import Icon from './Icon.svelte';
 import {fallbackLayout} from '../../lib/graph-model.mjs';
 import type {GraphNode,GraphEdge,Layout,Flow} from './types';
 let {nodes,edges,layout,selected,onselect,flow,flowKey,viewKey,layoutState='idle',preparationControls=false}:{
  nodes:GraphNode[],edges:GraphEdge[],layout?:Layout,selected?:string,onselect:(id:string)=>void,
  flow?:Flow,flowKey?:string,viewKey:string,layoutState?:'idle'|'loading'|'ready'|'fallback',preparationControls?:boolean
 }=$props();
 let viewport=$state<HTMLDivElement|null>(null);
 let camera=$state<Camera>({x:0,y:0,k:1});
 let displayed=$state.raw<Layout|null>(null);
 let displayedPrepared=$state(false);
 let pendingLayout=$state.raw<Layout|null>(null);
 const preparedMessage = 'Prepared layout ready.';
 const layoutMessage=$derived(pendingLayout?preparedMessage:layoutState==='loading'&&!displayedPrepared?'Preparing map…':'');
 let drag:{x:number,y:number,camera:Camera}|null=null;
 let shown='';let entry:Memory|undefined;let generation=0;
 const fallback=$derived(fallbackLayout(nodes,edges));
 const geometry=$derived(displayed??layout??fallback);
 const topology=$derived(JSON.stringify([nodes.map(n=>n.id),edges.map(e=>[e.id,e.from,e.to])]));
 const boxes=$derived(new Map(geometry.nodes.map(box=>[box.id,box])));
 const edgeById=$derived(new Map(edges.map((edge,index)=>[edge.id,{...edge,index}])));
 const paths=$derived(geometry.edges.map((edge,index)=>({...edge,...edgeById.get(edge.id),index:edgeById.get(edge.id)?.index??index})));
 const current=$derived(flow?.nodes[flow.index]);const next=$derived(flow?.nodes[flow.index+1]);
 const routeEdges=$derived(new Set(flow?.transitions??[]));const earlierEdges=$derived(new Set(flow?.transitions.slice(0,flow.index)??[]));const nextEdge=$derived(flow?.transitions[flow.index]);
 function markManual(){if(entry){entry.manual=true;entry.camera={...camera};}}
 function fitScale(){return viewport?Math.min(viewport.clientWidth/Math.max(geometry.width,1),viewport.clientHeight/Math.max(geometry.height,1),1):1;}
 function setCamera(value:Camera){camera=value;if(entry)entry.camera={...value};}
 function fit(){if(!viewport)return;const k=fitScale();setCamera({x:(viewport.clientWidth-geometry.width*k)/2,y:(viewport.clientHeight-geometry.height*k)/2,k});}
 function manualFit(){markManual();fit();}
 function zoom(factor:number,cx=viewport?.clientWidth/2,cy=viewport?.clientHeight/2){if(!viewport)return;markManual();const k=Math.max(Math.min(.08,fitScale()),Math.min(2.5,camera.k*factor));setCamera({x:cx-(cx-camera.x)*k/camera.k,y:cy-(cy-camera.y)*k/camera.k,k});}
 function reveal(id:string,readable=false){const box=boxes.get(id);if(!box||!viewport||viewport.clientWidth<16||viewport.clientHeight<16)return;const k=readable?Math.min(Math.max(1,camera.k),(viewport.clientWidth-16)/box.width,(viewport.clientHeight-16)/box.height):camera.k;
  let left=box.x,right=box.x+box.width,top=box.y,bottom=box.y+box.height;const following=id===current?boxes.get(next):null;
  if(following){const l=Math.min(left,following.x),r=Math.max(right,following.x+following.width),t=Math.min(top,following.y),b=Math.max(bottom,following.y+following.height);if((r-l)*k<=viewport.clientWidth-16&&(b-t)*k<=viewport.clientHeight-16){left=l;right=r;top=t;bottom=b;}}
  if(k===camera.k&&left*k+camera.x>=8&&right*k+camera.x<=viewport.clientWidth-8&&top*k+camera.y>=8&&bottom*k+camera.y<=viewport.clientHeight-8)return;
  setCamera({x:viewport.clientWidth/2-(left+right)/2*k,y:viewport.clientHeight/2-(top+bottom)/2*k,k});
 }
 function select(id:string){markManual();onselect(id);reveal(id,id===current);}
 function focusNode(id:string){markManual();reveal(id,id===current);}
 function wheel(event:WheelEvent){if(!viewport)return;event.preventDefault();markManual();const rect=viewport.getBoundingClientRect();if(!event.ctrlKey&&event.deltaMode===0&&(Math.abs(event.deltaX)>0||Math.abs(event.deltaY)<40))setCamera({...camera,x:camera.x-event.deltaX,y:camera.y-event.deltaY});else zoom(Math.exp(-event.deltaY*(event.ctrlKey ? .01 : .0018)),event.clientX-rect.left,event.clientY-rect.top);}
 function pointerDown(event:PointerEvent){if(event.button!==0||(event.target as Element).closest('button'))return;markManual();viewport.setPointerCapture(event.pointerId);drag={x:event.clientX,y:event.clientY,camera:{...camera}};}
 function pointerMove(event:PointerEvent){if(drag)setCamera({...drag.camera,x:drag.camera.x+event.clientX-drag.x,y:drag.camera.y+event.clientY-drag.y});}
 function key(event:KeyboardEvent){if(event.target!==viewport)return;const movement:Record<string,number[]>={ArrowLeft:[64,0],ArrowRight:[-64,0],ArrowUp:[0,64],ArrowDown:[0,-64]};if(movement[event.key]){markManual();const [x,y]=movement[event.key];setCamera({...camera,x:camera.x+x,y:camera.y+y});}else if(['+','='].includes(event.key))zoom(1.25);else if(event.key==='-')zoom(.8);else if(event.key==='Home')manualFit();else return;event.preventDefault();}
 function applyLayout(){const proposed=pendingLayout;if(!proposed||!entry||drag)return;const previous=boxes.get(selected);const k=camera.k;const anchor=previous?{x:(previous.x+previous.width/2)*k+camera.x,y:(previous.y+previous.height/2)*k+camera.y}:null;
  displayed=proposed;entry.geometry=proposed;entry.prepared=true;displayedPrepared=true;pendingLayout=null;
  const nextBox=proposed.nodes.find(n=>n.id===selected);if(anchor&&nextBox)setCamera({x:anchor.x-(nextBox.x+nextBox.width/2)*k,y:anchor.y-(nextBox.y+nextBox.height/2)*k,k});
 }
 $effect(()=>{const element=viewport;if(!element)return;element.addEventListener('wheel',wheel,{passive:false});return()=>element.removeEventListener('wheel',wheel);});
 $effect(()=>{const key=viewKey,model=topology,candidate=layout??fallback,ready=layoutState==='ready'||layoutState==='idle'&&Boolean(layout);const element=viewport;if(!element)return;const sequence=++generation;
  untrack(()=>{let saved=viewMemory.get(key);if(!saved||saved.topology!==model){saved={topology:model,geometry:candidate,prepared:ready,manual:false,selected,flowKey};viewMemory.set(key,saved);if(viewMemory.size>128)viewMemory.delete(viewMemory.keys().next().value);}
   const newView=shown!==key||entry!==saved;entry=saved;shown=key;let reset=false;
   if(newView){displayed=saved.geometry;displayedPrepared=saved.prepared;pendingLayout=null;drag=null;camera=saved.camera?{...saved.camera}:{x:0,y:0,k:1};}
   const same=geometrySignature(candidate)===geometrySignature(saved.geometry);
   if(same){if(ready){saved.prepared=true;displayedPrepared=true;}pendingLayout=null;}
   else if(ready||!saved.prepared){if(saved.manual){if(ready)pendingLayout=candidate;}else{saved.geometry=candidate;saved.prepared=ready;displayed=candidate;displayedPrepared=ready;pendingLayout=null;reset=true;}}
   if(reset||!saved.camera)void tick().then(()=>{
    if(sequence!==generation||entry!==saved||saved.manual)return;
    camera={x:0,y:0,k:1};
    if(!flow&&fitScale()>=.9)fit();else reveal(selected??nodes[0]?.id,Boolean(flow));
    saved.camera={...camera};
   });
  });
 });
 $effect(()=>{
  const id=selected, context=flowKey, key=viewKey, model=topology;
  if(!viewport)return;
  untrack(()=>{
   const saved=entry;
   if(!saved||shown!==key||saved.topology!==model||saved.selected===id&&saved.flowKey===context)return;
   saved.selected=id;
   saved.flowKey=context;
   if(!id)return;
   saved.manual=true;
   void tick().then(()=>{
    if(entry===saved&&viewKey===key&&selected===id&&flowKey===context)reveal(id,id===current);
   });
  });
 });
 function flowRole(id:string){if(!flow)return undefined;return id===current?'current':id===next?'next':flow.nodes.slice(0,flow.index).includes(id)?'earlier':flow.nodes.includes(id)?'route':'context';}
</script>
<div class="ov-map-tools" data-part="map-tools" role="group" aria-label="Map navigation">
 <button class="ov-button ov-icon-label" data-map-control="fit" onclick={manualFit}><Icon name="maximize"/>Fit map</button>
 <button class="ov-button ov-icon-label" data-map-control="out" onclick={()=>zoom(1/1.2)}><Icon name="zoom-out"/>Zoom out</button>
 <button class="ov-button ov-icon-label" data-map-control="in" onclick={()=>zoom(1.2)}><Icon name="zoom-in"/>Zoom in</button>
 {#if flow}<div class="ov-flow-key" data-part="flow-key" role="group" aria-label="Flow map highlights"><span data-part="flow-key-current">Current step</span><span data-part="flow-key-next">Next step</span></div>{/if}
 <div class="ov-map-status">
  {#if preparationControls}
   <div class="ov-map-preparation">
    <span aria-hidden="true" class="ov-map-preparation-reserve">{preparedMessage}</span>
    <span role="status">{layoutMessage}</span>
   </div>
   <button type="button" class="ov-button ov-map-apply" class:ov-map-preparation-reserve={!pendingLayout}
     disabled={!pendingLayout} aria-label="Apply prepared layout" onclick={applyLayout}>Apply</button>
  {/if}
  <output class="ov-time" data-map-zoom aria-label="Map zoom">{Math.round(camera.k*100)}%</output>
 </div>
</div>
<div data-part="snapshot-body">
 <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Custom map viewport supports keyboard pan and zoom.) -->
 <div class="ov-map-viewport" bind:this={viewport} role="application" aria-label="Review map viewport" aria-busy={layoutState==='loading'} tabindex="0" onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={()=>drag=null} onlostpointercapture={()=>drag=null} onkeydown={key}>
  <div class="ov-graph is-ready" class:ov-flow-map={Boolean(flow)} style:width={geometry.width+'px'} style:height={geometry.height+'px'} style:transform={`translate(${camera.x}px,${camera.y}px) scale(${camera.k})`}>
   <svg class="ov-map-edges" aria-hidden="true"><defs><marker id="svelte-map-arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8z" fill="context-stroke"/></marker></defs>
    {#each paths as edge (edge.id)}<g class="ov-map-edge" data-kind={edge.kind} data-change={edge.change} class:is-related={edge.from===selected||edge.to===selected} class:is-flow-route={routeEdges.has(edge.index)} class:is-visited={earlierEdges.has(edge.index)} class:is-next={edge.index===nextEdge}><title>{edge.label??`${edge.from} → ${edge.to}`}</title><path class="ov-map-trace" class:ov-flow-line={edge.index===nextEdge} d={edge.path} marker-end="url(#svelte-map-arrow)"/>{#if edge.index===nextEdge}<circle class="ov-flow-signal" r="4"><animateMotion dur="1.4s" repeatCount="indefinite" path={edge.path}/></circle>{/if}</g>{/each}
   </svg>
   {#each nodes as node (node.id)}{@const box=boxes.get(node.id)}{#if box}<button class="ov-node" data-node={node.id} data-map-card={node.id} data-change={node.change} data-flow-role={flowRole(node.id)} aria-current={node.id===current?'step':undefined} aria-pressed={node.id===selected} aria-label={[node.name??node.id,node.path??(node.id!==node.name?node.id:''),node.summary??node.note??''].filter(Boolean).join(' · ')} onclick={()=>select(node.id)} onfocus={()=>focusNode(node.id)} style:left={box.x+'px'} style:top={box.y+'px'} style:width={box.width+'px'} style:height={box.height+'px'}><span class="ov-icon-label"><Icon name={node.path?'file-code':'boxes'}/><strong>{node.name??node.id}</strong></span>{#if node.path||node.id!==node.name}<code>{node.path??node.id}</code>{/if}{#if node.summary||node.note}<span class="ov-node-summary">{node.summary??node.note}</span>{/if}{#if node.change}<span class="ov-pill ov-change-badge">{node.change[0].toUpperCase()+node.change.slice(1)}</span>{/if}{#if node.state&&node.state.toLowerCase()!==node.change}<span class="ov-pill">{node.state}</span>{/if}</button>{/if}{/each}
  </div>
 </div>
 {#if !displayedPrepared&&layoutState!=='loading'&&!pendingLayout}<p class="ov-time ov-layout-notice">Prepared layout unavailable. Showing a deterministic map; all cards remain inspectable.</p>{/if}
</div>
