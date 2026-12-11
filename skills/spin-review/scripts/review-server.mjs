import {workspaceJoin} from '../../overdrive/scripts/workspace-paths.mjs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {realpath} from 'node:fs/promises';
import {watch,statSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {git} from '../../overdrive/scripts/evidence.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';
import {worktreeChanges,worktreeFileDiff} from '../../overdrive/scripts/worktree-changes.mjs';
import {loadReviewPage} from './review-page.mjs';
import {readCentralState,publicCentralState,invalidateCentralState} from './review-state.mjs';
import {submitReviewDecision} from './review-decisions.mjs';
import {closeLayoutWorker, prepareReviewLayouts, reviewArtifactDigest} from './review-layout.mjs';
import {GRAPH_TABS} from '../lib/graph-model.mjs';

const artifactTabs = [...GRAPH_TABS, 'plan'];
let openServers = 0;

function exactArtifactIdentity(params, tabs) {
  const tab = params.get('tab');
  const id = params.get('id');
  const digest = params.get('digest');
  if (params.size === 3 && tabs.includes(tab) && id && /^[0-9a-f]{64}$/.test(digest ?? '')) return {tab,id,digest};
}

async function liveLayout(root, params) {
  const identity = exactArtifactIdentity(params, GRAPH_TABS);
  if (!identity) return {status:404, body:{error:'Unknown map revision.'}};
  const {tab, id, digest} = identity;
  const readArtifact = async () => {
    const {snapshot} = await readCentralState(root, {fresh:true});
    return snapshot[tab].find(artifact => artifact.id === id);
  };
  const artifact = await readArtifact();
  if (!artifact) return {status:404, body:{error:'Unknown map revision.'}};
  if (reviewArtifactDigest(artifact) !== digest) {
    return {status:409, body:{error:'The map revision changed. Reopen the current evidence to retry.'}};
  }
  const presentation = await prepareReviewLayouts(root, {[tab]:[artifact]});
  const latest = await readArtifact();
  if (!latest || reviewArtifactDigest(latest) !== digest) {
    return {status:409, body:{error:'Evidence changed while preparing the map. Reopen the current evidence to retry.'}};
  }
  const layout = presentation.layouts[tab + ':' + id];
  return layout ? {status:200, body:{layout}} :
    {status:422, body:{error:presentation.warnings[0] ?? 'There is no prepared map for this revision.'}};
}

function readBody(request){return new Promise((resolve,reject)=>{
 let bytes=0;let data='';let failed=false;request.setEncoding('utf8');
 request.on('data',chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>32768){if(!failed){failed=true;reject(Object.assign(new Error('Decision body exceeds 32 KiB'),{status:413}));}return;}if(!failed)data+=chunk;});
 request.on('end',()=>{if(failed)return;try{resolve(JSON.parse(data));}catch{reject(Object.assign(new Error('Malformed JSON request'),{status:400}));}});
 request.on('error',reject);
});}
export async function serveReviewServer(cwd){
 const root=await realpath(cwd);await requireWritableWorkspace(root);const token=randomBytes(32).toString('hex');
 const route='/review/'+randomBytes(16).toString('hex')+'/';const host='127.0.0.1';
 const render=await loadReviewPage({live:{route,token}});
 let authority,origin;
 // Git may keep its index/HEAD outside the project in a linked worktree.
 // Poll only their metadata; do not rescan all evidence on an unchanged poll.
 let gitPaths;let lastGitStamp;
 function checkGitInputs(){
  if(!gitPaths)try{gitPaths=['index','HEAD','packed-refs','refs/heads'].map(name=>resolve(root,git(root,'rev-parse','--git-path',name).toString().trim()));}catch{gitPaths=[];}
  if(!gitPaths.length){try{statSync(workspaceJoin(root,'.git'));gitPaths=undefined;}catch{}return;}
  const paths=[...gitPaths];try{const ref=/^ref: (.+)\s*$/.exec(readFileSync(gitPaths[1],'utf8'))?.[1];if(ref)paths.push(resolve(root,git(root,'rev-parse','--git-path',ref).toString().trim()));}catch{}
  const stamp=JSON.stringify(paths.map(path=>{try{const s=statSync(path);return [path,s.ino,s.size,s.mtimeMs,s.ctimeMs];}catch{return [path,null];}}));
  if(stamp!==lastGitStamp){lastGitStamp=stamp;invalidateCentralState(root);}
 }
 const server=createServer(async(request,response)=>{
  response.setHeader('Cache-Control','no-store');response.setHeader('Referrer-Policy','no-referrer');response.setHeader('X-Content-Type-Options','nosniff');response.setHeader('X-Frame-Options','DENY');
  const json=(status,value)=>response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));
  try{
   if(!authority||request.headers.host!==authority)return response.writeHead(404).end();
   // An existing keep-alive socket may deliver a request after close() clears the address.
   if(!server.listening)return json(503,{error:'The local review session is closing.'});
   const url=new URL(request.url,origin);const path=url.pathname;
   if(!path.startsWith(route))return response.writeHead(404).end();
   const endpoint=path.slice(route.length);
   if(render.assets.has(endpoint)){
    if(request.method!=='GET')return response.writeHead(405,{Allow:'GET'}).end();
    const asset=render.assets.get(endpoint);response.setHeader('Cache-Control','private, max-age=31536000, immutable');
    return response.writeHead(200,{'Content-Type':asset.type}).end(asset.body);
   }

   if(endpoint==='decisions'){
    if(request.method!=='POST')return response.writeHead(405,{Allow:'POST'}).end();
    if(request.headers.origin!==origin||request.headers['x-spin-review-token']!==token||
      (request.headers['sec-fetch-site']&&!['same-origin','none'].includes(request.headers['sec-fetch-site'])))return json(403,{error:'Use the current local review session to submit a decision.'});
    if(request.headers['content-type']?.split(';')[0]!=='application/json')return json(400,{error:'Supply application/json'});
    const result=await submitReviewDecision(root,await readBody(request));invalidateCentralState(root);return json(200,result);
   }
   if(!['','state.json','detail.json','layout.json','changes.json','file-diff.json'].includes(endpoint))return response.writeHead(404).end();
   if(request.method!=='GET')return response.writeHead(405,{Allow:'GET'}).end();
   if(endpoint&&((request.headers.origin&&request.headers.origin!==origin)||
    (request.headers['sec-fetch-site']&&!['same-origin','none'].includes(request.headers['sec-fetch-site']))))return json(403,{error:'Read this evidence from the local review session.'});
   if(endpoint==='changes.json'){
    const changes=worktreeChanges(root);return json(changes?.files?200:503,changes);
   }
   if(endpoint==='file-diff.json'){
    const detail=url.searchParams.size===1&&await worktreeFileDiff(root,url.searchParams.get('path'));
    return detail?json(200,detail):response.writeHead(404).end();
   }
   if(endpoint==='state.json'){
    checkGitInputs();
    const state=await readCentralState(root,{fresh:url.searchParams.get('fresh')==='1'||!watcher});
    if(url.searchParams.get('version')===state.version)return response.writeHead(204).end();
    return json(200,publicCentralState(state));
   }
   if(endpoint==='detail.json'){
    const state=await readCentralState(root);const id=url.searchParams.get('id');
    if(url.searchParams.has('tab')||url.searchParams.has('digest')){
     const exact=exactArtifactIdentity(url.searchParams,artifactTabs);
     const selected=exact&&state.snapshot[exact.tab].find(artifact=>artifact.id===id);
     if(!selected)return response.writeHead(404).end();
     const digest=reviewArtifactDigest(selected);
     return digest===exact.digest?json(200,{artifact:selected,digest}):
      json(409,{error:'The revision changed. Refresh the evidence index and reopen this review.'});
    }
    const action=state.actions.find(a=>a.id===id);
    const artifact=Object.values(state.snapshot).filter(Array.isArray).flat().find(v=>v&&typeof v==='object'&&v.id===id);
    return action?json(200,{action}):artifact?json(200,{artifact}):response.writeHead(404).end();
   }
   if(endpoint==='layout.json'){
    const {status,body}=await liveLayout(root,url.searchParams);
    return json(status,body);
   }
   const state=await readCentralState(root,{fresh:true});
   const digests=Object.fromEntries(artifactTabs.flatMap(tab=>state.snapshot[tab].map(artifact=>
    [tab+':'+artifact.id,reviewArtifactDigest(artifact)])));
   const page=render({...state.snapshot,central:publicCentralState(state,{bootstrap:true})},{digests});
   response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page);
  }catch(error){if(!response.headersSent)json(error.status??422,{error:error.message});else response.end();}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;
 let watcher;try{watcher=watch(root,{recursive:true},(_,file)=>{if(file&&!/^(?:\.git|(?:\.hamon|\.overdrive)[/\\](?:review|scratch|runtime)|node_modules)(?:[/\\]|$)/.test(String(file)))invalidateCentralState(root);});}catch { /* Polls re-read evidence when notifications are unavailable. */ }
 watcher?.on('error',()=>{watcher?.close();watcher=undefined;invalidateCentralState(root);});
 server.once('close',()=>{watcher?.close();invalidateCentralState(root);if(--openServers===0)void closeLayoutWorker();});
 const listening=once(server,'listening');server.listen(0,host);await listening;
 authority=host+':'+server.address().port;origin='http://'+authority;
 openServers++;
 return {server,url:origin+route};
}
