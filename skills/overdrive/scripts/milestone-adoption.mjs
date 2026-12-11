import {sameWorkspaceValue as same,workspaceLockFolder,assertStorageWritable} from './workspace-paths.mjs';
import {mkdir,rm} from 'node:fs/promises';import {join} from 'node:path';
import {currentTaskCheckpoint} from './task-checkpoint.mjs';
import {taskCommunicationState} from './communication-state.mjs';
import {readMilestoneRecord,stableBytes} from './milestone-store.mjs';
import {governingMilestonePlan,milestonePlanFolder} from './milestone-plan.mjs';
import {recordId,text,wholeProof} from './milestone-model.mjs';
import {repoJson,proof,verifyProof,readRepoFile,sha256} from './repo-evidence.mjs';
import {verifyRequirementsBinding,immutableBytes} from './requirements-evidence.mjs';
import {withRevisionLock} from './review-revisions.mjs';import {directories} from './render-review.mjs';import {requireWritableWorkspace} from './workspace-layout.mjs';
const folder='.hamon/evidence/milestone-adoptions';
function optional(root,path){try{return repoJson(root,path);}catch(e){if(e.code==='ENOENT')return;throw e;}}
export function readLegacyAdoption(root,legacyTask){
 if(typeof legacyTask!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(legacyTask))throw new Error('Supply an exact filename-safe task ID');recordId(legacyTask);const data=optional(root,folder+'/legacy/'+legacyTask+'.json');if(!data)return;
 if(data.schemaVersion!==1||data.kind!=='legacy-milestone-adoption'||data.legacyTask!==legacyTask)throw new Error('Invalid legacy adoption');
 const source=JSON.parse(verifyProof(root,wholeProof(data.context)));if(source.id!==legacyTask||source.source.sha256!==data.expectedLegacy)throw new Error('Adoption original context differs');verifyProof(root,source.frozen);
 const milestone=readMilestoneRecord(root,data.milestoneId);if(!milestone)throw new Error('Transferred milestone is missing');
 const approved=governingMilestonePlan(root,{milestoneId:data.milestoneId,governing:data.governing},{historical:true});
 verifyRequirementsBinding(root,approved.plan.requirements);
 if(data.by!==JSON.parse(verifyProof(root,approved.approval)).by||!data.reference)throw new Error('Unverified adoption owner');
 const mirror=optional(root,folder+'/milestones/'+data.milestoneId+'.json');if(!same(mirror,data))throw new Error('Adoption requires reconciliation before resuming either route');return data;
}
export async function adoptLegacyTask(root,legacyTask,input){
 await requireWritableWorkspace(root,{unitKind:'milestone'});recordId(legacyTask);recordId(input.milestoneId);recordId(input.requestId);text(input.reference,'explicit transfer decision');
 const scratch=await directories(root,workspaceLockFolder(root),true),lock=join(scratch,'.'+legacyTask.toLowerCase()+'.checkpoint-lock');
 return withRevisionLock(root,'milestone-adoption',async()=>{
  await mkdir(lock);try{assertStorageWritable(root);
   const old=currentTaskCheckpoint(root,legacyTask);if(!old||!old.stage||old.stage==='done'||old.closure)throw new Error('Choose one unfinished legacy task');
   const original=proof(root,old.path);if(original.sha256!==input.expectedLegacy)throw new Error('Legacy checkpoint changed');
   const sourcePath=folder+'/legacy/'+legacyTask+'.json',targetPath=folder+'/milestones/'+input.milestoneId+'.json',source=optional(root,sourcePath),target=optional(root,targetPath);
   if(source&&source.milestoneId!==input.milestoneId)throw new Error('Legacy task was already adopted into another milestone');
   if(target&&target.legacyTask!==legacyTask)throw new Error('One-to-one adoption cannot consolidate multiple legacy tasks');
   const prior=source??target;
   if(prior){
    if(prior.expectedLegacy!==input.expectedLegacy||prior.expectedMilestone!==input.expectedMilestone||prior.by!==input.by||prior.reference!==input.reference||prior.requestId!==input.requestId||source&&target&&!same(source,target))throw new Error('Conflicting adoption retry');
    verifyProof(root,prior.context);const authority=governingMilestonePlan(root,{milestoneId:prior.milestoneId,governing:prior.governing},{historical:true});if(JSON.parse(verifyProof(root,authority.approval)).by!==input.by)throw new Error('Unverified adoption owner');
    const bytes=stableBytes(prior);if(!source)await immutableBytes(root,sourcePath,bytes);if(!target)await immutableBytes(root,targetPath,bytes);
    return {artifact:proof(root,sourcePath),milestoneId:input.milestoneId,reused:true,href:'.hamon/review/index.html#plan?revision='+encodeURIComponent(prior.governing.plan.path)};
   }

   const current=readMilestoneRecord(root,input.milestoneId);if(!current||current.proof.sha256!==input.expectedMilestone)throw new Error('Milestone checkpoint changed');
   const approved=governingMilestonePlan(root,current.state),owner=JSON.parse(verifyProof(root,approved.approval)).by;
   if(input.by!==owner||old.workflow&&repoJson(root,old.workflow).plan?.approval?.by!==input.by||!old.workflow&&old.owner!==input.by)throw new Error('Adoption requires the actual legacy and milestone decision owner');
   const active=optional(root,'.hamon/runtime/guardrail.json');if(active?.unitKind!=='milestone'&&active?.task===legacyTask)throw new Error('Release the active legacy guardrail before transfer');
   if(current.state.activeTask||Object.values(current.state.tasks).some(p=>p.status==='done'))throw new Error('Adopt remaining work before milestone execution');
   if(['blocked','paused'].includes(old.status)||taskCommunicationState(root,legacyTask).issues.length)throw new Error('Resolve or explicitly adopt legacy holds before transfer');
   const existing=optional(root,folder+'/milestones/'+input.milestoneId+'.json');if(existing&&existing.legacyTask!==legacyTask)throw new Error('One-to-one adoption cannot consolidate multiple legacy tasks');
   const frozen=await immutableBytes(root,folder+'/context/'+legacyTask+'-'+original.sha256+'.bin',readRepoFile(root,old.path));
   const contextBytes=stableBytes({id:legacyTask,source:original,frozen}),context=await immutableBytes(root,folder+'/context/'+legacyTask+'-'+sha256(contextBytes)+'.json',contextBytes);
   const data={schemaVersion:1,kind:'legacy-milestone-adoption',legacyTask,milestoneId:input.milestoneId,expectedLegacy:input.expectedLegacy,expectedMilestone:input.expectedMilestone,governing:current.state.governing,context,by:input.by,reference:input.reference,requestId:input.requestId};
   const bytes=stableBytes(data);const artifact=await immutableBytes(root,sourcePath,bytes);await immutableBytes(root,targetPath,bytes);
   return {artifact,milestoneId:input.milestoneId,reused:Boolean(existing),href:'.hamon/review/index.html#plan?revision='+encodeURIComponent(approved.source.path)};
  }finally{await rm(lock,{recursive:true});}
 });
}
