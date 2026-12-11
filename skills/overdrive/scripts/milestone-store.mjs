import {workspaceJoin} from './workspace-paths.mjs';
import {join} from 'node:path';
import {sha256,proof,readRepoFile,repoJson,verifyProof} from './repo-evidence.mjs';
import {immutableBytes,immutableJson} from './requirements-evidence.mjs';
import {directories,writeReview} from './render-review.mjs';
import {withDelegationControl} from './workspace-lock.mjs';
import {withRevisionLock} from './review-revisions.mjs';
import {recordId,validateMilestoneState} from './milestone-model.mjs';
import {requireWritableWorkspace} from './workspace-layout.mjs';
export function stableJson(value){if(Array.isArray(value))return '['+value.map(stableJson).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stableJson(value[k])).join(',')+'}';return JSON.stringify(value);}
export const stableBytes=value=>Buffer.from(stableJson(value)+'\n');
export const milestoneStatePath=id=>'.hamon/delivery/milestones/'+recordId(id)+'.json';
export function readMilestoneRecord(root,id){const path=milestoneStatePath(id);try{const bytes=readRepoFile(root,path),state=validateMilestoneState(JSON.parse(bytes));if(state.milestoneId!==id)throw new Error('Milestone file identity mismatch');return {state,proof:{path,sha256:sha256(bytes)}};}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function optionalJson(root,path){try{return repoJson(root,path);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
const operationFolder=(id,request)=>'.hamon/evidence/milestone-operations/'+recordId(id)+'/'+recordId(request);
async function finishPending(root,current){const last=current?.state.lastOperation;if(!last)return;const folder=operationFolder(current.state.milestoneId,last.id);if(optionalJson(root,folder+'/result.json'))return;const prepared=optionalJson(root,folder+'/prepared.json');if(!prepared||prepared.intentSha256!==last.intentSha256||prepared.nextState.sha256!==current.proof.sha256)throw new Error('Interrupted milestone operation needs reconciliation');verifyProof(root,prepared.nextState);await immutableJson(root,folder+'/result.json',{intentSha256:prepared.intentSha256,result:prepared.result});}
async function publicationBindings(root,operation,next,input,previous){
 if(input.delegatedResults===undefined&&!(['quality','quality-decision','handoff'].includes(operation)&&next.findings))return;
 const {bindMilestoneResults,verifyMilestoneFindingLineage}=await import('../../spin/scripts/delegation-domain-receipt.mjs');
 const implicit=['quality','quality-decision','handoff'].includes(operation)&&next.findings?verifyMilestoneFindingLineage(root,next,previous):[];
 if(input.delegatedResults!==undefined||implicit.length)return bindMilestoneResults(root,operation,next,input,implicit);
}
export async function milestoneOperation(root,id,operation,input,change){
 await requireWritableWorkspace(root,{unitKind:'milestone'});recordId(id);recordId(input?.requestId);if(input.requestId.length>128||input.expected!==null&&!/^[a-f0-9]{64}$/.test(input.expected??''))throw new Error('Expected current milestone digest and bounded request ID');
 const folder=operationFolder(id,input.requestId),intentSha256=sha256(stableJson({operation,input}));
 return withRevisionLock(root,'milestone/'+id,()=>withDelegationControl(root,async()=>{
  let current=readMilestoneRecord(root,id);await finishPending(root,current);
  const result=optionalJson(root,folder+'/result.json');if(result){if(result.intentSha256!==intentSha256)throw new Error('Conflicting milestone request ID');verifyProof(root,result.result.state);return {...result.result,...(result.result.delegations?.length?{domainReceipt:proof(root,folder+'/result.json')}:{}),reused:true,...(current?{currentState:current.proof}:{})};}
  const pending=optionalJson(root,folder+'/prepared.json');if(pending&&pending.intentSha256!==intentSha256)throw new Error('Conflicting milestone request ID');
  if((current?.proof.sha256??null)!==input.expected)throw new Error('Milestone changed. Reload state before saving');
  let prepared=pending;
  if(!prepared){const update=await change(current?.state??null,current?.proof??null);const next=validateMilestoneState({...update.state,milestoneId:id,lastOperation:{id:input.requestId,operation,intentSha256}});
   const bindings=await publicationBindings(root,operation,next,input,current?.state);
   if(bindings!==undefined)update.delegations=bindings;
  const nextState=await immutableBytes(root,folder+'/state.json',stableBytes(next));const {state,...other}=update;prepared={intentSha256,nextState,...(other.delegations?.length?{request:{operation,input}}:{}),result:{...other,state:nextState,reused:false}};await immutableJson(root,folder+'/prepared.json',prepared);}
  const nextBytes=verifyProof(root,prepared.nextState),next=validateMilestoneState(JSON.parse(nextBytes));
  if(pending){
   const bindings=await publicationBindings(root,operation,next,input,current?.state);
   if(stableJson(bindings)!==stableJson(prepared.result.delegations))throw new Error('Prepared milestone delegation bindings changed');
  }
  await directories(root,'.hamon/delivery/milestones',true);await writeReview(workspaceJoin(root,milestoneStatePath(id)),nextBytes.toString(),{replace:true});
  current=readMilestoneRecord(root,id);await finishPending(root,current);return {...prepared.result,...(prepared.result.delegations?.length?{domainReceipt:proof(root,folder+'/result.json')}:{}),currentState:current.proof};
 }));
}
