import {canonicalWorkspacePath} from './workspace-paths.mjs';
import {milestoneCommunicationState,verifyMilestoneExchangeIncorporation} from './milestone-communication.mjs';
import {proof,repoJson} from './repo-evidence.mjs';
import {requirementsFolder,requirementsRevision,verifyRequirementsBinding,evidenceId} from './requirements-evidence.mjs';
import {spinFolder,readExchange,inspectExchanges} from './spin-evidence.mjs';
import {verifyExchangeIncorporation,affectedExchangeTasks} from './communication-state.mjs';
import {evidenceEntries} from './render-review.mjs';

function reviewFeatures(features){
 if(!Array.isArray(features))return [];
 const textKeys=['id','name','title','behavior','summary','description','origin','scope'];
 const listKeys=['requirements','requirementIds','criterionIds'];
 return features.flatMap(feature=>{
  if(typeof feature==='string'&&feature.trim())return [feature];
  if(!feature||typeof feature!=='object'||Array.isArray(feature))return [];
  const summary={};
  for(const key of textKeys)if(typeof feature[key]==='string'&&feature[key].trim())summary[key]=feature[key];
  for(const key of listKeys)if(Array.isArray(feature[key]))summary[key]=feature[key].filter(value=>typeof value==='string'&&value.trim());
  if(typeof feature.priority==='string'||Number.isFinite(feature.priority))summary.priority=feature.priority;
  return Object.keys(summary).length?[summary]:[];
 });
}

export async function readCommunicationEvidence(root,warnings=[]){
 const requirements=[];const exchanges=[];
 for(const stream of await evidenceEntries(root,requirementsFolder,warnings)){
  if(!stream.isDirectory()||!evidenceId(stream.name))continue;
  const folder=requirementsFolder+'/'+stream.name;
  for(const revision of await evidenceEntries(root,folder,warnings)){
   if(!revision.isDirectory()||!evidenceId(revision.name))continue;
   const path=folder+'/'+revision.name+'/requirements.json';let view={id:path,stream:stream.name,revision:revision.name,title:revision.name,status:'Unverified',accepted:false};
   try{
    const revisionProof=proof(root,path);const model=requirementsRevision(root,revisionProof);
    const features=reviewFeatures(model.features);
    view={...view,title:model.title,owner:model.owner,problem:model.problem,outcome:model.outcome,
      users:model.users,successMeasures:model.successMeasures,assumptions:model.assumptions,scope:model.scope,
      requirements:model.requirements,direction:model.direction,decisions:model.decisions,revisionProof,status:'Draft',
      ...(typeof model.directionDisposition==='string'?{directionDisposition:model.directionDisposition}:{}),
      ...(features.length?{features}:{})};
    const acceptancePath=folder+'/'+revision.name+'/acceptance.json';
    try{const acceptance=repoJson(root,acceptancePath);const binding={revision:acceptance.requirements,acceptance:proof(root,acceptancePath)};verifyRequirementsBinding(root,binding);view={...view,binding,accepted:true,status:'Accepted',acceptanceReference:acceptance.reference};}catch(error){if(error.code!=='ENOENT')throw error;}
   }catch(error){view={...view,status:'Unverified',accepted:false,issue:error.message};warnings.push('Requirements evidence '+path+': '+error.message);}
   requirements.push(view);
  }
 }
 for(const view of inspectExchanges(root)){
  try{
   if(view.status==='unverified')throw new Error(view.issue);
   if(view.request.schemaVersion===2){const affected=view.request.affectedWork.flatMap(w=>w.taskIds?.length?w.taskIds.map(taskId=>({milestoneId:w.milestoneId,taskId})):[{milestoneId:w.milestoneId}]);if(view.status==='incorporated')for(const work of affected)verifyMilestoneExchangeIncorporation(root,view.resolution,work);const pendingWork=affected.filter(work=>milestoneCommunicationState(root,work).holds.some(ref=>canonicalWorkspacePath(ref.path)===canonicalWorkspacePath(view.requestPath)));exchanges.push({...view,affectedWork:view.request.affectedWork,pendingWork,effectiveBlocking:view.blocking&&(view.status!=='cancelled'||!affected.length||pendingWork.length>0)});continue;}
   const affected=await affectedExchangeTasks(root,view);
   if(view.status==='incorporated')for(const task of affected)verifyExchangeIncorporation(root,view.resolution,{id:task},{historical:true});
   const pending=affected.filter(task=>!view.dispositions?.some(d=>d.task===task));
   exchanges.push({...view,affectedTasks:affected,effectiveBlocking:view.blocking&&(view.status!=='cancelled'||!affected.length||pending.length>0),pendingTasks:pending});
  }catch(error){warnings.push('Spin exchange '+view.id+': '+error.message);exchanges.push({...view,status:'unverified',issue:error.message});}
 }
 requirements.sort((a,b)=>a.stream.localeCompare(b.stream)||b.revision.localeCompare(a.revision,undefined,{numeric:true}));exchanges.sort((a,b)=>a.id.localeCompare(b.id));
 return {requirements,exchanges};
}
export function communicationSummary(view,{limit=10}={}){
 const outstanding=view.exchanges.filter(x=>x.status!=='incorporated'&&(x.status!=='cancelled'||(x.effectiveBlocking??x.blocking)));
 return {requirementCount:view.requirements.length,exchangeCount:view.exchanges.length,outstandingCount:outstanding.length,
  requirements:view.requirements.slice(0,limit).map(x=>({id:x.id,stream:x.stream,revision:x.revision,title:x.title,status:x.status,accepted:x.accepted,issue:x.issue})),
  exchanges:outstanding.slice(0,limit).map(x=>({id:x.id,status:x.status,owner:x.nextOwner??x.request?.owner,affectedTasks:x.affectedTasks,blocking:x.blocking,issue:x.issue})),
  nextOwners:[...new Set(outstanding.map(x=>x.nextOwner??x.request?.owner).filter(Boolean))].sort()};
}
