import {workspaceLockFolder, assertStorageWritable, storageRelative, canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from './workspace-paths.mjs';
import {requireWritableWorkspace} from './workspace-layout.mjs';
import {decisionTriage,unverifiedDecisionBlocking} from './decision-triage.mjs';
import {lstatSync,readdirSync} from 'node:fs';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

import {assertText,proof,repoJson,verifyProof,readRepoFile,sha256} from './repo-evidence.mjs';
import {evidenceId,wholeProof,requirementsRevision,verifyRequirementsBinding,requireFeatureWorkspace,immutableJson,immutableBytes} from './requirements-evidence.mjs';
import {directories} from './render-review.mjs';
export const spinFolder='.hamon/coordination/exchanges';
function id(value){if(!evidenceId(value))throw new Error('Invalid exchange identity');return value;}
function list(value,label){if(!Array.isArray(value)||new Set(value).size!==value.length||value.some(x=>typeof x!=='string'||!x.trim()))throw new Error('Expected distinct '+label);return value;}
function same(a,b){return isDeepStrictEqual(a,b);}
const proofKey=ref=>JSON.stringify([canonicalWorkspacePath(ref.path),ref.sha256]);
function prefix(exchange){return `${spinFolder}/${id(exchange)}`;}
function verifyReferences(root,refs){if(!Array.isArray(refs))throw new Error('Missing evidence references');for(const ref of refs)verifyProof(root,wholeProof(ref));}
function validateRequest(root,request){
 if(![1,2].includes(request?.schemaVersion))throw new Error('Unsupported exchange request schema');id(request.id);
 if(!['handoff','clarification','feedback'].includes(request.kind)||!['hamon','overdrive'].includes(request.from)||!['hamon','overdrive'].includes(request.to)||request.from===request.to)throw new Error('Invalid exchange direction or kind');
 for(const key of ['owner','question','rationale','expectedResponse'])assertText(request[key],key);
 if(typeof request.blocking!=='boolean')throw new Error('Exchange blocking must be boolean');
 decisionTriage(request,{legacyBlocking:request.blocking});
 const model=request.kind==='feedback'&&!request.requirements?.acceptance?requirementsRevision(root,request.requirements?.revision):verifyRequirementsBinding(root,request.requirements);
 if(request.kind==='handoff'&&(request.from!=='hamon'||request.to!=='overdrive'))throw new Error('Accepted handoff must go from Hamon to Overdrive');
 const knownReq=new Set(model.requirements.map(r=>r.id));const knownCriteria=new Set(model.requirements.flatMap(r=>r.acceptance.map(c=>c.id)));const knownDirection=new Set(model.direction.map(d=>d.id));
 for(const [key,known] of [['requirementIds',knownReq],['criterionIds',knownCriteria],['directionIds',knownDirection]])for(const value of list(request[key],key))if(!known.has(value))throw new Error('Unknown '+key+' '+value);
 if(request.schemaVersion===1){for(const task of list(request.affectedTasks,'affected tasks'))id(task);}
 else{if(request.affectedTasks!==undefined||!Array.isArray(request.affectedWork)||!request.triage)throw new Error('Typed exchange needs affectedWork and triage');const keys=new Set();for(const work of request.affectedWork){id(work.milestoneId);if(keys.has(work.milestoneId))throw new Error('Duplicate affected milestone');keys.add(work.milestoneId);if(work.taskIds!==undefined)for(const task of list(work.taskIds,'task IDs'))id(task);}}
 if(!request.origin||typeof request.origin!=='object'||Array.isArray(request.origin))throw new Error('Missing exchange origin');
 if(request.schemaVersion===2){if(request.origin.unitKind!=='milestone'||request.origin.task!==undefined)throw new Error('Typed milestone origin required');id(request.origin.milestoneId);const checkpoint=JSON.parse(verifyProof(root,wholeProof(request.origin.checkpoint)));if(checkpoint.kind!=='milestone-checkpoint'||checkpoint.milestoneId!==request.origin.milestoneId||checkpoint.stage!==request.origin.stage||!same(checkpoint.governing?.plan,request.origin.plan)||!same(checkpoint.taskSet,request.origin.taskSet))throw new Error('Origin differs from frozen milestone checkpoint');if(request.origin.taskId!==undefined){id(request.origin.taskId);if(checkpoint.activeTask?.id!==request.origin.taskId||checkpoint.activeTask?.epoch!==request.origin.epoch||!same(checkpoint.tasks[request.origin.taskId].baseline,request.origin.baseline))throw new Error('Origin differs from active task/epoch/baseline');}for(const key of ['plan','taskSet','baseline'])if(request.origin[key])verifyProof(root,wholeProof(request.origin[key]));}
 if(request.origin.task!==undefined)id(request.origin.task);
 if(request.origin.stage!==undefined&&!['groom','grind','plan','implementation','review','quality','handoff','done'].includes(request.origin.stage))throw new Error('Invalid origin stage');
 for(const key of ['roadmap','workflow'])if(request.origin[key]!==undefined)verifyProof(root,wholeProof(request.origin[key],key));
 if(request.origin.candidate!==undefined&&!/^[a-f0-9]{64}$/.test(request.origin.candidate))throw new Error('Invalid origin candidate');
 return request;
}
function validateResponse(root,response,request){
 if(response?.schemaVersion!==1)throw new Error('Unsupported exchange response schema');id(response.id);
 if(!same(response.request,request.proof))throw new Error('Response does not match the same request revision');
 if(!['existing-intent','technical-feedback','proposed-change','unresolved'].includes(response.disposition))throw new Error('Invalid response disposition');
 for(const key of ['answer','by','reference'])assertText(response[key],key);
 verifyReferences(root,response.evidence);
 if(response.previous)wholeProof(response.previous,'previous response');
 if(response.replacement){if(response.replacement.acceptance)verifyRequirementsBinding(root,response.replacement);else requirementsRevision(root,response.replacement.revision);}
 if(response.disposition==='existing-intent'&&(!response.evidence.some(ref=>same(ref,request.requirements.revision))||response.replacement))throw new Error('Existing intent must cite the governing requirements and cannot replace them');
 return response;
}
function validateResolution(root,resolution,request,responses){
 if(resolution?.schemaVersion!==1||!same(resolution.request,request.proof)||!['incorporated','no-change','cancelled'].includes(resolution.outcome))throw new Error('Invalid exchange resolution');
 for(const key of ['by','reference','reason'])assertText(resolution[key],key);verifyReferences(root,resolution.evidence);
 if(resolution.outcome==='cancelled'){if(resolution.by!==request.owner)throw new Error('Cancellation requires the named exchange owner');return;}
 const response=responses.at(-1);
 if(!response||!same(response.proof,resolution.response))throw new Error('Incorporation must match the latest response');
 if(response.disposition==='unresolved')throw new Error('Unresolved answer cannot be incorporated');
 if(response.disposition==='proposed-change'){
  if(!response.replacement?.acceptance)throw new Error('A proposed change needs accepted replacement requirements before incorporation');
  verifyRequirementsBinding(root,response.replacement);
 }
}
function optionalJson(root,path){try{return repoJson(root,path);}catch(error){if(error.code==='ENOENT')return undefined;throw error;}}
export function readExchange(root,exchangeId){
 const base=prefix(exchangeId);const requestPath=base+'/request.json';const raw=validateRequest(root,repoJson(root,requestPath));
 if(raw.id!==exchangeId)throw new Error('Exchange request identity does not match path');
 const request={...raw,proof:proof(root,requestPath)};
 const responseFolder=workspaceJoin(root,base,'responses');let names=[];
 try{if(!lstatSync(responseFolder).isDirectory())throw new Error('Expected direct response directory');names=readdirSync(responseFolder).filter(x=>x.endsWith('.json'));}catch(error){if(error.code!=='ENOENT')throw error;}
 const records=names.map(name=>{const path=base+'/responses/'+name;const data=validateResponse(root,repoJson(root,path),request);if(name!==data.id+'.json')throw new Error('Response identity does not match path');return {...data,proof:proof(root,path)};});
 const next=new Map();for(const response of records){const key=response.previous?proofKey(response.previous):'root';if(next.has(key))throw new Error('Forked response chain');next.set(key,response);}
 const responses=[];let response=next.get('root');while(response){if(responses.includes(response))throw new Error('Circular response chain');responses.push(response);response=next.get(proofKey(response.proof));}
 if(responses.length!==records.length)throw new Error('Broken response chain or missing previous response');
 const saved=optionalJson(root,base+'/resolution.json');let resolution;
 if(saved){validateResolution(root,saved,request,responses);resolution={...saved,proof:proof(root,base+'/resolution.json')};}
 const dispositionFolder=workspaceJoin(root,base,'dispositions');let dispositionNames=[];
 try{if(!lstatSync(dispositionFolder).isDirectory())throw new Error('Expected direct disposition directory');dispositionNames=readdirSync(dispositionFolder).filter(x=>x.endsWith('.json'));}catch(error){if(error.code!=='ENOENT')throw error;}
 const dispositions=dispositionNames.map(name=>{const path=base+'/dispositions/'+name;const data=repoJson(root,path);validateDisposition(root,data,request,resolution);if(name!==dispositionId(data)+'.json')throw new Error('Disposition task does not match its path');return {...data,proof:proof(root,path)};});
 const latest=responses.at(-1);const status=resolution?(resolution.outcome==='cancelled'?'cancelled':'incorporated'):latest?(latest.disposition==='unresolved'?'waiting':'responded'):'open';
 return {id:exchangeId,requestPath:requestPath,request,responses,resolution,dispositions,status,nextOwner:['open','waiting'].includes(status)?request.owner:status==='responded'?request.from:undefined,affectedTasks:request.affectedTasks??[],affectedWork:request.affectedWork,blocking:request.blocking};
}
export function inspectExchanges(root){
 const folder=workspaceJoin(root,spinFolder);let names;
 try{if(!lstatSync(folder).isDirectory())throw new Error('Expected direct exchange directory');names=readdirSync(folder);}catch(error){if(error.code==='ENOENT')return [];throw error;}
 return names.filter(evidenceId).sort().map(name=>{
  try{return readExchange(root,name);}catch(error){
   const requestPath=prefix(name)+'/request.json';let request;
   try{request={...repoJson(root,requestPath),proof:proof(root,requestPath)};}catch{}
   return {id:name,requestPath,request,status:'unverified',issue:error.message,blocking:unverifiedDecisionBlocking(request),affectedTasks:request?.affectedTasks??[],nextOwner:request?.owner};
  }
 });
}
export function listExchanges(root){
 const views=inspectExchanges(root);const failed=views.find(view=>view.status==='unverified');
 if(failed)throw new Error('Unverifiable exchange '+failed.id+': '+failed.issue);return views;
}
function dispositionId(data){return data.schemaVersion===2?'work-'+sha256(JSON.stringify([data.work?.milestoneId,data.work?.taskId??null])):data.task;}
function validateDisposition(root,data,request,cancellation){
 if(![1,2].includes(data?.schemaVersion)||(data.schemaVersion===1?!evidenceId(data.task):request.schemaVersion!==2||!evidenceId(data.work?.milestoneId)||data.work.taskId!==undefined&&!evidenceId(data.work.taskId))||data.outcome!=='no-longer-blocking'||cancellation?.outcome!=='cancelled'||!same(data.request,request.proof)||!same(data.cancellation,cancellation.proof))throw new Error('Disposition needs the exact task, request and cancellation');
 if(data.by!==request.owner)throw new Error('Disposition requires the named exchange owner');
 assertText(data.reference,'disposition decision reference');assertText(data.reason,'disposition reason');verifyRequirementsBinding(root,data.requirements);verifyReferences(root,data.evidence);
}
export async function disposeExchange(root,exchangeId,data){
 return locked(root,exchangeId,async()=>{
  const view=readExchange(root,exchangeId);if(view.request.schemaVersion===2)await requireWritableWorkspace(root,{unitKind:'milestone'});data={...data,evidence:await captureReferences(root,exchangeId,data.evidence,optionalJson(root,prefix(exchangeId)+'/dispositions/'+dispositionId(data)+'.json')?.evidence)};validateDisposition(root,data,view.request,view.resolution);
  const path=prefix(exchangeId)+'/dispositions/'+dispositionId(data)+'.json';
  if(optionalJson(root,path))return immutableJson(root,path,data);
  if(data.schemaVersion===2){const {milestoneExchangeContext,exchangeAffectsMilestone}=await import('./milestone-communication.mjs');const ctx=milestoneExchangeContext(root,data.work);if(!exchangeAffectsMilestone(view.request,ctx)||!same(ctx.requirements,data.requirements))throw new Error('Disposition must match affected milestone work');return immutableJson(root,path,data);}
  const {communicationTask,exchangeAffectsTask}=await import('./communication-state.mjs');const active=communicationTask(root,data.task);
  if(!exchangeAffectsTask(view.request,active)||!same(active.requirements,data.requirements))throw new Error('Disposition must match the affected active task requirements');
  return immutableJson(root,path,data);
 });
}
async function locked(root,exchangeId,operation){
 await requireFeatureWorkspace(root);const lockFolder=workspaceLockFolder(root);await directories(root,lockFolder,true);
 const lock=workspaceJoin(root,lockFolder+'/.spin-'+id(exchangeId)+'.lock');const recovery=lock+'.recovery';
 const owner={pid:process.pid,token:randomUUID()};let acquired=false;let recorded=false;
 const busy=()=>new Error('Another exchange update is in progress; inspect its owner before retrying');
 const record=async()=>{await writeFile(join(lock,'owner.json'),JSON.stringify(owner),{flag:'wx'});recorded=true;};
 try{
  try{await mkdir(lock);acquired=true;}catch(error){
   if(error.code!=='EEXIST')throw error;
   try{await mkdir(recovery);}catch{throw busy();}
   try{
    if(!lstatSync(lock).isDirectory())throw busy();
    const ownerPath=lockFolder+'/.spin-'+exchangeId+'.lock/owner.json';let prior;
    try{prior=repoJson(root,ownerPath);}catch{throw busy();}
    if(!Number.isSafeInteger(prior.pid)||prior.pid<1)throw busy();
    try{process.kill(prior.pid,0);throw busy();}catch(probe){if(probe.code!=='ESRCH')throw busy();}
    const reference=proof(root,ownerPath);if(!same(repoJson(root,ownerPath),prior))throw busy();verifyProof(root,reference);
    await rm(lock,{recursive:true});await mkdir(lock);acquired=true;await record();
   }finally{await rm(recovery,{recursive:true,force:true});}
  }
  assertStorageWritable(root);
  if(!recorded)await record();
  return await operation();
 }finally{
  if(acquired){
   let current;try{current=JSON.parse(readRepoFile(root,lockFolder+'/.spin-'+exchangeId+'.lock/owner.json'));}catch{}
   if(!recorded||same(current,owner))await rm(lock,{recursive:true,force:true});
   else throw new Error('Exchange lock ownership changed; preserve the replacement lock for inspection');
  }
 }
}
async function captureContext(root,exchangeId,reference,prior){
 wholeProof(reference);
 if(['requirements','spin','roadmap-review','plan-source','architecture-review','design-review','infrastructure-review'].some(folder=>canonicalWorkspacePath(reference.path).startsWith(canonicalWorkspacePath('.hamon/evidence/'+folder+'/'))))return reference;
 const path=prefix(exchangeId)+'/context/'+reference.sha256+'.json';const physical={path:storageRelative(root,path),sha256:reference.sha256};
 // Only generated snapshot references reuse their original spelling on retry.
 // Supplied durable references and all other request bytes stay exact.
 const captured=prior&&same(prior,physical)?prior:physical;
 try{verifyProof(root,captured);return captured;}catch(error){if(error.code!=='ENOENT')throw error;}
 await immutableBytes(root,path,verifyProof(root,reference));return captured;
}
async function captureReferences(root,exchangeId,refs,prior){
 if(!Array.isArray(refs))throw new Error('Missing evidence references');
 return Promise.all(refs.map((ref,index)=>captureContext(root,exchangeId,ref,prior?.[index])));
}
export async function openExchange(root,request){
 if(request?.schemaVersion===2)await requireWritableWorkspace(root,{unitKind:'milestone'});
 return locked(root,request?.id,async()=>{
  const path=prefix(request.id)+'/request.json',prior=optionalJson(root,path);
  const normalized={...request,origin:{...request.origin}};
  if(normalized.schemaVersion===2&&normalized.origin.checkpoint)normalized.origin.checkpoint=await captureContext(root,request.id,normalized.origin.checkpoint,prior?.origin?.checkpoint);
  if(normalized.origin.workflow){normalized.origin.workflowSource??=normalized.origin.workflow.path;normalized.origin.workflow=await captureContext(root,request.id,normalized.origin.workflow,prior?.origin?.workflow);}
  validateRequest(root,normalized);return immutableJson(root,prefix(request.id)+'/request.json',normalized);
 });
}
export async function respondExchange(root,exchangeId,response){
 return locked(root,exchangeId,async()=>{
  const view=readExchange(root,exchangeId);if(view.request.schemaVersion===2)await requireWritableWorkspace(root,{unitKind:'milestone'});
  const path=prefix(exchangeId)+'/responses/'+id(response.id)+'.json',prior=optionalJson(root,path);
  response={...response,evidence:await captureReferences(root,exchangeId,response.evidence,prior?.evidence)};validateResponse(root,response,view.request);
  if(optionalJson(root,path))return immutableJson(root,path,response);
  if(view.resolution)throw new Error('Exchange is already resolved');
  if(!same(response.previous,view.responses.at(-1)?.proof))throw new Error('Response previous must match the latest chain head');
  return immutableJson(root,path,response);
 });
}
export async function resolveExchange(root,exchangeId,resolution){
 return locked(root,exchangeId,async()=>{
  const view=readExchange(root,exchangeId);if(view.request.schemaVersion===2)await requireWritableWorkspace(root,{unitKind:'milestone'});resolution={...resolution,evidence:await captureReferences(root,exchangeId,resolution.evidence,view.resolution?.evidence)};validateResolution(root,resolution,view.request,view.responses);
  if(view.resolution)return immutableJson(root,prefix(exchangeId)+'/resolution.json',resolution);
  if(resolution.outcome!=='cancelled'&&view.request.schemaVersion===2){const {verifyMilestoneExchangeIncorporation}=await import('./milestone-communication.mjs');if(!view.request.affectedWork.length&&view.responses.at(-1)?.disposition==='proposed-change')throw new Error('Changed intent requires explicit affected milestone scope');for(const work of view.request.affectedWork){if(work.taskIds?.length)for(const taskId of work.taskIds)verifyMilestoneExchangeIncorporation(root,resolution,{milestoneId:work.milestoneId,taskId});else verifyMilestoneExchangeIncorporation(root,resolution,work);}}
  if(resolution.outcome!=='cancelled'&&view.request.schemaVersion===1){
   const {verifyExchangeIncorporation,affectedExchangeTasks}=await import('./communication-state.mjs');
   for(const task of await affectedExchangeTasks(root,view))await verifyExchangeIncorporation(root,resolution,task);
  }
  return immutableJson(root,prefix(exchangeId)+'/resolution.json',resolution);
 });
}
