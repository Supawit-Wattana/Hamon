import {storageAbsolute,sameWorkspaceValue} from '../../overdrive/scripts/workspace-paths.mjs';
import {randomUUID} from 'node:crypto';
import {realpathSync,readdirSync,lstatSync} from 'node:fs';
import {rename,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {withDelegationControl} from '../../overdrive/scripts/workspace-lock.mjs';
import {directories} from '../../overdrive/scripts/render-review.mjs';
import {immutableJson} from '../../overdrive/scripts/requirements-evidence.mjs';
import {repoJson,proof,sha256,assertText,verifyProof} from '../../overdrive/scripts/repo-evidence.mjs';
import {recordId} from '../../overdrive/scripts/milestone-model.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';
import {verifyWorkerScope} from '../../overdrive/scripts/worker-scope.mjs';
import {validateAssignment,verifyDelegationResult,verifyDispatchContext} from './delegation-packet.mjs';

const digest=value=>sha256(JSON.stringify(value));
const folder=a=>'.hamon/coordination/assignments/'+a.sha256;
const writerPath='.hamon/runtime/delegated-writer.json';
const transitions={
 prepared:['dispatch-intent','cancel-requested'],
 'dispatch-intent':['dispatch-unknown','dispatched','ready','cancel-requested'],
 'dispatch-unknown':['dispatched','ready','cancel-requested'],
 dispatched:['ready','cancel-requested'],
 ready:['returned','cancel-requested'],
 returned:['verified','cancel-requested'],
 verified:['incorporated','cancel-requested'],
 'cancel-requested':['stopped-cancelled']
};
function packet(root,a){
 if(a?.schemaVersion!==2)throw new Error('Controlled execution requires assignment version 2');
 validateAssignment(root,a,{fresh:false});
}
function optionalJson(root,path){
 try{return repoJson(root,path);}catch(e){if(e.code!=='ENOENT')throw e;return null;}
}
function listDirectory(root,relative){
 let directory=root;
 const absolute=storageAbsolute(root,relative);
 for(const part of absolute.slice(root.length+1).split('/')){
  directory=join(directory,part);
  const stat=lstatSync(directory,{throwIfNoEntry:false});
  if(!stat)return [];
  if(!stat.isDirectory())throw new Error('Expected direct lifecycle directory');
 }
 return readdirSync(directory);
}
export function listAssignments(root,filter={}){
 const base='.hamon/coordination/assignments',found=[];
 for(const id of listDirectory(root,base).sort()){
  if(!/^[0-9a-f]{64}$/.test(id))continue;
  const path=base+'/'+id+'/assignment.json',assignment=optionalJson(root,path);
  if(!assignment)continue;
  if(assignment.sha256!==id)throw new Error('Assignment folder identity differs');
  if(['domain','role','scope','candidate'].some(key=>key in filter&&!sameWorkspaceValue(assignment[key]??null,filter[key]===undefined?null:JSON.parse(JSON.stringify(filter[key])))))continue;
  const history=inspectAssignment(root,assignment);
  if(history.head)found.push({assignment,assignmentProof:proof(root,path),headProof:proof(root,base+'/'+id+'/events/'+eventName(history.events.length-1)),...history});
 }
 return found;
}
export function inspectAssignment(root,a){
 packet(root,a);
 const files=listDirectory(root,folder(a)+'/events').filter(name=>!name.startsWith('.pending-')).sort(),events=[];
 if(files.length){
  if(!isDeepStrictEqual(repoJson(root,folder(a)+'/assignment.json'),JSON.parse(JSON.stringify(a))))throw new Error('Retained assignment differs');
  for(const [index,name] of files.entries()){
   if(name!==eventName(index))throw new Error('Discontinuous lifecycle history');
   const {sha256:hash,...body}=repoJson(root,folder(a)+'/events/'+name);
   if(hash!==digest(body)||digest(body.payload)!==body.payloadSha256||body.assignmentSha256!==a.sha256||body.previous!==(events.at(-1)?.sha256??null))throw new Error('Invalid lifecycle event history');
   events.push({...body,sha256:hash});
  }
 }
 return {assignmentSha256:a.sha256,head:events.at(-1)??null,events};
}
const eventName=index=>String(index).padStart(12,'0')+'.json';
function matchOwner(owner,a,attemptId){
 return owner?.assignmentSha256===a.sha256&&owner.attemptId===attemptId&&owner.milestoneId===a.scope.milestoneId&&owner.taskId===a.scope.taskId&&owner.epoch===a.scope.epoch;
}
async function saveOwner(root,owner){
 const dir=await directories(root,'.hamon/runtime',true);
 const tmp=join(dir,'.delegated-writer-'+randomUUID());
 await writeFile(tmp,JSON.stringify(owner)+'\n',{mode:0o600,flag:'wx'});
 try{await rename(tmp,join(dir,'delegated-writer.json'));}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
// The immutable claim is authoritative. A crash can leave its runtime projection
// missing or one event behind; rebuild it under the same lock as every claim.
const writerHistories=root=>listAssignments(root).filter(entry=>entry.assignment.action==='write'&&entry.events[0]?.writerToken);
const pending=entry=>!entry.events.some(event=>event.drained===true);
export function pendingWriterClaims(root){return writerHistories(root).filter(pending);}

async function bindWriterIdentity(root,a,attemptId,actor,{terminal=false}={}){
 const key=digest([actor.harness,actor.sessionId,actor.agentId]);
 const path='.hamon/coordination/workers/writer-identities/'+key+'.json';
 const binding={schemaVersion:1,kind:'hamon-writer-identity',nativeActor:actor,assignmentSha256:a.sha256,attemptId};
 const prior=optionalJson(root,path);
 if(prior&&!isDeepStrictEqual(prior,binding)){
  // A resumed old child can be stopped, but can never acquire a new lease.
  if(terminal)return;
  throw new Error('Native writer actor reused across assignment lifetimes');
 }
 await immutableJson(root,path,binding);
}
async function reconcileWriter(root){
 const histories=writerHistories(root),claims=histories.filter(pending);
 if(claims.length>1)throw new Error('Conflicting durable writer claims require inspection');
 const owner=optionalJson(root,writerPath),current=claims[0];
 if(owner&&!histories.some(entry=>matchOwner(owner,entry.assignment,entry.head.attemptId)&&entry.events[0].writerToken===owner.token))throw new Error('Unknown writer reservation requires inspection');
 if(!current){
  if(owner)await unlink(join(await directories(root,'.hamon/runtime'),'delegated-writer.json'));
  return null;
 }
 const {assignment:a,head,events}=current;
 if(a.worktree!==realpathSync(root))throw new Error('Outstanding writer claim from another worktree requires reconciliation');
 const cancelled=optionalJson(root,folder(a)+'/cancelled.json');
 const state=cancelled||head.state==='cancel-requested'?'cancel-requested':head.state==='ready'?'active':'reserved';
 const required={schemaVersion:1,kind:'hamon-delegated-writer',assignmentSha256:a.sha256,milestoneId:a.scope.milestoneId,taskId:a.scope.taskId,epoch:a.scope.epoch,attemptId:head.attemptId,token:events[0].writerToken,state,nativeActor:head.nativeActor};
 if(!isDeepStrictEqual(owner,required))await saveOwner(root,required);
 return required;
}
async function observe(root,a,input,action,head){
 if(!input.observation)throw new Error('Capability observation required for '+action);
 const {validateCapabilities}=await import('./delegation-capabilities.mjs');
 const resultSha256=action==='result'?digest(input.result):undefined;
 const observation=await validateCapabilities(root,a,input.observation,{action,resultSha256,attemptId:input.attemptId,nativeHandle:head?.nativeHandle??undefined,launchRequestId:head?.launchRequestId??undefined});
 if(action!=='dispatch'){
  if(!head?.launchRequestId)throw new Error('Missing retained native launch correlation');
  if(!observation.nativeHandle||!observation.nativeActor?.agentId||observation.attemptId!==input.attemptId)throw new Error('Observed child handle, identity and attempt required');
  if(head?.nativeHandle&&head.nativeHandle!==observation.nativeHandle||head?.nativeActor&&!isDeepStrictEqual(head.nativeActor,observation.nativeActor))throw new Error('Native actor/handle changed');
 }
 return observation;
}
export async function recordAssignmentEvent(root,a,input){
 packet(root,a);
 if(realpathSync(root)!==a.worktree)throw new Error('Assignment belongs to another worktree');
 recordId(input.requestId);recordId(input.attemptId);
 await requireWritableWorkspace(root);
 return withDelegationControl(root,async()=>{
  const owner=await reconcileWriter(root);
  const {head,events}=inspectAssignment(root,a);
  const payloadSha256=digest(input),old=events.find(e=>e.requestId===input.requestId);
  if(old){
   if(old.payloadSha256!==payloadSha256)throw new Error('Lifecycle request payload conflict');
   return old.state==='dispatch-intent'?{...old,dispatchDisposition:'reconcile-only'}:old;
  }
  const {state,attemptId}=input;
  if(input.expectedEvent!==(head?.sha256??null))throw new Error('Stale expected lifecycle event');
  if(head?(!transitions[head.state]?.includes(state)||head.attemptId!==attemptId):!['prepared','cancel-requested'].includes(state))throw new Error('Invalid lifecycle transition or attempt');
  const cancelled=optionalJson(root,folder(a)+'/cancelled.json');
  if(cancelled&&!['cancel-requested','stopped-cancelled'].includes(state))throw new Error('Assignment was cancelled');
  const body={schemaVersion:1,kind:'hamon-assignment-event',assignmentSha256:a.sha256,requestId:input.requestId,payloadSha256,payload:JSON.parse(JSON.stringify(input)),previous:input.expectedEvent,attemptId,state,nativeActor:head?.nativeActor??null,nativeHandle:head?.nativeHandle??null,launchRequestId:head?.launchRequestId??null};
  if(state==='dispatched'||state==='dispatch-unknown'&&input.nativeHandle!==undefined){
   assertText(input.nativeHandle,'acknowledged native handle');
   if(head.nativeHandle&&head.nativeHandle!==input.nativeHandle)throw new Error('Acknowledged native handle changed');
   body.nativeHandle=input.nativeHandle;
  }
  if(!head)await immutableJson(root,folder(a)+'/assignment.json',a);
  if(state==='prepared'&&a.action==='write'){
   validateAssignment(root,a);verifyWorkerScope(root,a.scope,{implementation:true});
   if(owner)throw new Error('Another delegated writer owns this worktree');
   body.writerToken=randomUUID();
  }
  if(['dispatch-intent','ready'].includes(state)){
   verifyDispatchContext(root,a);
   const observation=await observe(root,a,input,state==='ready'?'ready':'dispatch',head);
   if(a.action==='write'&&(!matchOwner(owner,a,attemptId)||owner.state!=='reserved'))throw new Error('Writer reservation required');
   if(state==='dispatch-intent')body.launchRequestId=randomUUID();
   if(state==='ready'){
    const actor=observation.nativeActor;
    if(a.action==='write')await bindWriterIdentity(root,a,attemptId,actor);
    Object.assign(body,{nativeActor:actor,nativeHandle:observation.nativeHandle});
   }
  }
  if(state==='returned'){
   const observed=await observe(root,a,input,'result',head);
   if(input.result?.workerId!==observed.nativeActor.agentId)throw new Error('Result worker differs from observed native actor');
   if(a.action==='write'&&(!matchOwner(owner,a,attemptId)||owner.state!=='active'||!observed.terminal))throw new Error('Writer return requires active ownership and observed terminal drain');
   body.result=await immutableJson(root,folder(a)+'/results/'+digest(input.result)+'.json',input.result);
   body.drained=observed.terminal===true;
  }
  if(state==='verified'||state==='incorporated'){
   const returned=events.find(e=>e.state==='returned');
   const result=JSON.parse(verifyProof(root,returned.result));
   if(state==='verified'){
    await observe(root,a,{...input,result,observation:returned.observation},'result',returned);
    const checked=verifyDelegationResult(root,a,result);
    if(checked.outcome!=='completed')throw new Error('Only a completed result can be verified');
    if(a.independentOf){const {verifyIndependentReview}=await import('./delegation-domain-receipt.mjs');verifyIndependentReview(root,a,result);}
   }
   if(state==='incorporated'){
    const {validateIncorporation}=await import('./delegation-domain-receipt.mjs');
    // A domain mutation may have advanced the checkpoint. Its receipt must
    // prove it consumed this verified event and exact immutable result.
    body.domainReceipt=await validateIncorporation(root,a,returned.result,input.domainReceipt,head);
    if(!body.domainReceipt)throw new Error('Missing validated domain receipt');
   }
   body.result=returned.result;
  }
  if(state==='cancel-requested'){
   for(const field of ['by','reason','reference'])assertText(input.decision?.[field],'cancellation '+field);
   body.cancellation=await immutableJson(root,folder(a)+'/cancelled.json',{schemaVersion:1,kind:'hamon-assignment-cancellation',assignmentId:a.id,assignmentSha256:a.sha256,by:input.decision.by,reference:input.decision.reference,reason:input.decision.reason});
  }
  if(state==='stopped-cancelled'){
   if(events.some(e=>e.state==='dispatch-intent')){
    const observed=await observe(root,a,input,'terminal',head);
    if(observed.terminal!==true)throw new Error('Native terminal drain required before release');
    if(a.action==='write')await bindWriterIdentity(root,a,attemptId,observed.nativeActor,{terminal:true});
    Object.assign(body,{nativeActor:observed.nativeActor,nativeHandle:observed.nativeHandle});
   }
   body.drained=true;
  }
  if(input.observation)body.observation=input.observation;
  const event={...body,sha256:digest(body)};
  await immutableJson(root,folder(a)+'/events/'+eventName(events.length),event);
  await reconcileWriter(root);
  return state==='dispatch-intent'?{...event,dispatchDisposition:'dispatch-once'}:event;
 });
}
