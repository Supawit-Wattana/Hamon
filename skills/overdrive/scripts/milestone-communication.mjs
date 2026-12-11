import {canonicalWorkspacePath, sameWorkspaceValue as same} from './workspace-paths.mjs';
import {replacementLeaves} from './milestone-model.mjs';

import {readMilestoneRecord} from './milestone-store.mjs';
import {governingMilestonePlan} from './milestone-plan.mjs';
import {readTaskSet,effectiveTasks} from './milestone-tasks.mjs';
import {verifyProof} from './repo-evidence.mjs';
import {verifyRequirementsBinding} from './requirements-evidence.mjs';
import {inspectExchanges,readExchange} from './spin-evidence.mjs';
import {verifyRoadmapAcceptance} from './roadmap-state.mjs';

export function milestoneRelatedTaskIds(set,id){
 const seen=new Set(),pending=[id];
 for(const current of pending){if(seen.has(current))continue;seen.add(current);
  for(const group of set.replacements)if(group.children.includes(current))pending.push(group.from);
  const task=set.tasks.find(t=>t.id===current);for(const dep of task?.dependencies??[])pending.push(dep,...replacementLeaves(set,dep));
 }
 return [...seen];
}
function taskContext(ctx,taskId){
 const relatedTaskIds=ctx.set?milestoneRelatedTaskIds(ctx.set,taskId):[taskId],obligationIds=new Set((ctx.set?.tasks??[]).filter(t=>relatedTaskIds.includes(t.id)).flatMap(t=>t.obligationIds));
 return {...ctx,taskId,relatedTaskIds,requirementLinks:ctx.approved?.plan.obligations.filter(o=>obligationIds.has(o.id)).flatMap(o=>o.requirementLinks)??[]};
}
export function milestoneExchangeContext(root,work){
 const saved=readMilestoneRecord(root,work.milestoneId);if(!saved)return {...work};
 const approved=governingMilestonePlan(root,saved.state),set=readTaskSet(root,saved.state.taskSet,approved);
 const ctx={...work,state:saved.state,approved,set,requirements:approved.plan.requirements,requirementLinks:approved.plan.obligations.flatMap(o=>o.requirementLinks)};
 return work.taskId?taskContext(ctx,work.taskId):ctx;
}
export function exchangeAffectsMilestone(request,work){
 if(request?.schemaVersion!==2)return false;
 if(request.affectedWork?.length)return request.affectedWork.some(w=>w.milestoneId===work.milestoneId&&(!work.taskId||!w.taskIds?.length||w.taskIds.some(id=>(work.relatedTaskIds??[work.taskId]).includes(id))));
 if(!same(request.requirements,work.requirements))return false;
 return (work.requirementLinks??[]).some(l=>request.requirementIds.includes(l.requirement)||l.criteria.some(c=>request.criterionIds.includes(c))||l.direction.some(d=>request.directionIds.includes(d)));
}
function disposed(view,work){return view.dispositions?.some(d=>d.schemaVersion===2&&d.work.milestoneId===work.milestoneId&&(!d.work.taskId||(work.relatedTaskIds??[work.taskId]).includes(d.work.taskId)));}
export function verifyMilestoneExchangeIncorporation(root,resolution,work){
 const view=readExchange(root,canonicalWorkspacePath(resolution.request.path).split('/').at(-2)),response=view.responses.at(-1),ctx=milestoneExchangeContext(root,work);
 if(!same(view.request.proof,resolution.request)||!same(response?.proof,resolution.response)||response.disposition==='unresolved')throw new Error('Exact usable Spin response required');
 if(response.disposition!=='proposed-change')return;
 verifyRequirementsBinding(root,response.replacement);
 if(!same(ctx.requirements,response.replacement))throw new Error('Adopt accepted replacement requirements before resuming milestone work');
 const adoptedRoadmap=resolution.evidence.some(ref=>{try{const accepted=verifyRoadmapAcceptance(root,ref);return accepted.model.kind==='milestone-roadmap'&&accepted.model.milestones.some(m=>m.id===work.milestoneId)&&same(accepted.model.requirements,response.replacement)&&same(ctx.approved.plan.roadmap,ref);}catch{return false;}});
 if(!adoptedRoadmap||!resolution.evidence.some(ref=>same(ref,ctx.approved.source)))throw new Error('Incorporation needs the exact adopting accepted roadmap and approved milestone plan');
}
export function milestoneCommunicationState(root,work){
 const ctx=milestoneExchangeContext(root,work),holds=[],issues=[],nextOwners=new Set();
 for(const view of inspectExchanges(root)){
  if(!view.blocking||!exchangeAffectsMilestone(view.request,ctx))continue;
  if(view.status==='cancelled'){const scopes=work.taskId?[ctx]:(ctx.set?effectiveTasks(ctx.set).map(task=>taskContext(ctx,task.id)).filter(task=>exchangeAffectsMilestone(view.request,task)):[]);if(scopes.length?scopes.every(scope=>disposed(view,scope)):disposed(view,ctx))continue;}
  if(view.status==='incorporated'){try{verifyMilestoneExchangeIncorporation(root,view.resolution,work);continue;}catch(error){issues.push(error.message);}}
  if(view.request?.proof)holds.push(view.request.proof);
  issues.push(view.status==='unverified'?'Unverifiable scoped exchange '+view.id+': '+view.issue:'Unresolved scoped exchange '+view.id);
  nextOwners.add(view.nextOwner??view.request?.owner??'Requirement owner');
 }
 return {holds,issues,nextOwners:[...nextOwners]};
}
