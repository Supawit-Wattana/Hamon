import {canonicalWorkspacePath, sameWorkspaceValue as same} from './workspace-paths.mjs';
export {milestoneCommunicationState} from './milestone-communication.mjs';

import {repoJson,verifyProof} from './repo-evidence.mjs';
import {verifyRequirementsBinding,requirementsRevision} from './requirements-evidence.mjs';
import {readExchange,inspectExchanges} from './spin-evidence.mjs';
import {currentTaskCheckpoint,taskCheckpoints} from './task-checkpoint.mjs';
import {verifyRoadmapAcceptance} from './roadmap-state.mjs';
import {checkApprovals} from './evidence.mjs';
const deliveryStages=new Set(['implementation','review','quality','handoff','done']);
function selected(root,task){return typeof task==='string'?(currentTaskCheckpoint(root,task)??{id:task}):task;}
export function communicationTask(root,task){
 const active={...(selected(root,task)??{})};
 if(!active.requirementLinks){
  try{
   const model=active.roadmap?verifyRoadmapAcceptance(root,active.roadmap).model:active.workflow?checkApprovals(root,repoJson(root,active.workflow)).roadmapModel:undefined;
   if(model){active.requirementLinks=model.tasks.find(t=>t.id===active.id)?.requirementLinks;active.requirements??=model.requirements;}
  }catch{ /* Approval and binding errors remain owned by their delivery verifier. */ }
 }
 return active;
}
export function exchangeAffectsTask(request,active){
 if(!request||request.schemaVersion===2)return false;
 if(Array.isArray(request.affectedTasks)&&request.affectedTasks.includes(active.id)||request.origin?.task===active.id)return true;
 if(!active.requirements||!same(request.requirements?.revision,active.requirements.revision)||request.affectedTasks?.length)return false;
 const reqs=Array.isArray(request.requirementIds)?request.requirementIds:[];const criteria=Array.isArray(request.criterionIds)?request.criterionIds:[];const direction=Array.isArray(request.directionIds)?request.directionIds:[];
 return (active.requirementLinks??[]).some(link=>reqs.includes(link.requirement)||link.criteria?.some(id=>criteria.includes(id))||link.direction?.some(id=>direction.includes(id)));
}
export async function affectedExchangeTasks(root,view){
 if(view.request.schemaVersion===2)return [];
 const ids=new Set(view.request.affectedTasks);
 if(view.request.origin.task)ids.add(view.request.origin.task);
 for(const [id,task] of await taskCheckpoints(root,[]))if(exchangeAffectsTask(view.request,communicationTask(root,task)))ids.add(id);
 return [...ids];
}
function acceptedDescendant(root,binding,replacement){
 if(same(binding,replacement))return true;
 if(!binding)return false;
 let model=verifyRequirementsBinding(root,binding);const seen=new Set();
 while(model.supersedes&&!seen.has(canonicalWorkspacePath(model.supersedes.path))){
  if(same(model.supersedes,replacement.revision))return true;
  seen.add(canonicalWorkspacePath(model.supersedes.path));model=requirementsRevision(root,model.supersedes);
 }
 return false;
}
export function verifyExchangeIncorporation(root,resolution,task,{historical=false}={}){
 const active=selected(root,task);const exchangeId=canonicalWorkspacePath(resolution.request.path).split('/').at(-2);const view=readExchange(root,exchangeId);
 if(!same(view.request.proof,resolution.request))throw new Error('Incorporation request binding does not match');
 const response=view.responses.at(-1);
 if(!response||!same(response.proof,resolution.response)||response.disposition==='unresolved')throw new Error('A usable exact response is required for incorporation');
 if(response.disposition!=='proposed-change'){
  if(response.disposition==='existing-intent'&&active?.requirements&&!historical&&!same(active.requirements,view.request.requirements))throw new Error('Existing intent cannot replace the adopted requirements binding');
  return;
 }
 const replacement=response.replacement;if(!replacement?.acceptance)throw new Error('Replacement requirements need acceptance');verifyRequirementsBinding(root,replacement);
 if(!historical&&(!active||!same(active.requirements,replacement)))throw new Error('Adopt the accepted requirements binding before incorporating its change');
 let roadmap;
 for(const ref of resolution.evidence){try{const accepted=verifyRoadmapAcceptance(root,ref);if(same(accepted.model.requirements,replacement)&&accepted.nodes.some(t=>t.id===active?.id))roadmap=accepted;}catch{}}
 if(!roadmap)throw new Error('Incorporation needs the adopting accepted roadmap proof');
 const requiresPlan=deliveryStages.has(historical?view.request.origin.stage:active?.stage);
 if(requiresPlan){
  let adopted=false;
  for(const ref of resolution.evidence){
   try{const record=JSON.parse(verifyProof(root,ref));if(record.task===active?.id&&same(record.plan?.requirements,replacement)&&canonicalWorkspacePath(record.roadmap?.artifact?.path)===canonicalWorkspacePath(roadmap.roadmap.artifact.path)){checkApprovals(root,record);if(historical)adopted=true;else if(active.workflow){const live=repoJson(root,active.workflow);checkApprovals(root,live);if(live.task===record.task&&live.plan.id===record.plan.id&&live.plan.approval.termsSha256===record.plan.approval.termsSha256)adopted=true;}}}catch{}
  }
  if(!adopted)throw new Error('Incorporation needs the exact adopting approved plan');
 }
}
export function taskCommunicationState(root,task){
 const active=communicationTask(root,task);const holds=[];const issues=[];const nextOwners=new Set();
 if(active.closure)return {holds,issues,nextOwners:[]};
 const exchanges=inspectExchanges(root);
 for(const view of exchanges){
  const request=view.request;
  const recorded=(active.spinHolds??[]).some(ref=>canonicalWorkspacePath(ref.path)===canonicalWorkspacePath(view.requestPath)||same(ref,request?.proof));
  if(!recorded&&!exchangeAffectsTask(request,active))continue;
  if(!view.blocking&&!recorded)continue;
  if(view.status==='cancelled'&&view.dispositions?.some(d=>d.task===active.id))continue;
  if(view.status==='incorporated'){
   try{
    verifyExchangeIncorporation(root,view.resolution,active,{historical:true});
    const response=view.responses.at(-1);
    if(response.disposition==='proposed-change'){
     if(!acceptedDescendant(root,active.requirements,response.replacement))throw new Error('Adopt the accepted replacement before resuming affected delivery');
     if(deliveryStages.has(active.stage)){
      if(!active.workflow)throw new Error('Adoption needs the active approved plan');
      const current=repoJson(root,active.workflow);checkApprovals(root,current);
      if(!same(current.plan.requirements,active.requirements))throw new Error('Active approved plan does not adopt the replacement');
     }
    }
    continue;
   }catch(error){issues.push(error.message);}
  }
  const reference=request?.proof??(active.spinHolds??[]).find(ref=>canonicalWorkspacePath(ref.path)===canonicalWorkspacePath(view.requestPath));
  if(reference)holds.push(reference);
  nextOwners.add(view.nextOwner??request?.owner??'Evidence owner');
  issues.push(view.status==='unverified'?'Unverifiable exchange '+view.id+': '+view.issue:view.status==='cancelled'?'Cancelled blocking exchange needs a disposition for affected work: '+view.id:'Unresolved exchange '+view.id+' blocks task '+active.id);
 }
 for(const ref of active.spinHolds??[]){try{verifyProof(root,ref);if(!exchanges.some(view=>canonicalWorkspacePath(view.requestPath)===canonicalWorkspacePath(ref.path)||same(view.request?.proof,ref)))throw new Error('Unknown recorded exchange');}catch(error){issues.push('Invalid Spin hold: '+error.message);}}
 return {holds,issues,nextOwners:[...nextOwners].filter(Boolean).sort()};
}
