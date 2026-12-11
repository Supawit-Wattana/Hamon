// @ts-check
import {sameWorkspaceValue as same} from '../../overdrive/scripts/workspace-paths.mjs';

import {proof,repoJson,verifyProof} from '../../overdrive/scripts/repo-evidence.mjs';
import {capture} from '../../overdrive/scripts/evidence.mjs';
import {readMilestonePlan,approveMilestonePlan,milestonePlanFolder} from '../../overdrive/scripts/milestone-plan.mjs';
import {readMilestoneRecord} from '../../overdrive/scripts/milestone-store.mjs';
import {milestoneFromRoadmap} from '../../overdrive/scripts/milestone-roadmap.mjs';
import {verifyMilestoneBoundary,recordMilestoneQualityDecision} from '../../overdrive/scripts/milestone-quality.mjs';
import {verifyLocalCandidate} from '../../overdrive/scripts/local-candidate.mjs';
import {recordMilestoneDesignDecision,milestoneDesignDecisions} from '../../overdrive/scripts/milestone-artifacts.mjs';

export async function milestoneReviewActions(root,data){
 /** @type {import('../ui/src/review-contracts').MilestoneActionInput[]} */
 const actions=[];
 for(const view of data.plan??[])if(view.unitKind==='milestone')try{
  const source=proof(root,view.id),{plan,termsSha256}=readMilestonePlan(root,source),accepted=milestoneFromRoadmap(root,plan.roadmap,plan.milestoneId),owners=[...new Set(accepted.model.gates.approve.filter(r=>!r.milestones.length||r.milestones.includes(plan.milestoneId)).map(r=>r.decider))];
  const state=readMilestoneRecord(root,plan.milestoneId);
  /** @type {import('../ui/src/review-contracts').MilestoneDecisionView['context']} */
  const context={unitKind:'milestone',milestoneId:plan.milestoneId,decisionKind:'plan.approve'};
  actions.push([view.status==='Approved'?'review.requestChanges':'plan.approve','overdrive',plan.milestoneId+' · '+plan.id,source,owners.length===1?owners[0]:null,{source,termsSha256,checkpoint:state?.proof??null,roadmap:plan.roadmap,requirements:plan.requirements},plan,null,context]);
 }catch{}
 for(const milestone of data.milestones??[])if(milestone.stage==='quality')try{
  const {state,proof:checkpoint}=readMilestoneRecord(root,milestone.milestoneId),{plan,approved}=verifyMilestoneBoundary(root,state,'quality');
  if(!plan.quality.decisionBy)continue;
  const current=verifyLocalCandidate(root,state.candidate),live=capture(root,plan.scope,undefined,current.manifest.inventory.format);
  if(live.base!==current.base||!same(live.files,current.files))continue;
  const hasDecision=state.qualityDecision&&JSON.parse(verifyProof(root,state.qualityDecision)).outcome==='approved';
  actions.push([hasDecision?'review.requestChanges':'quality.approve','overdrive',state.milestoneId+' · Quality',approved.source,plan.quality.decisionBy,{checkpoint,candidate:state.candidate,checks:state.checks,taskSet:state.taskSet,termsSha256:approved.termsSha256},{milestoneId:state.milestoneId,stage:state.stage,taskSet:state.taskSet,plan:{id:plan.id,scope:plan.scope,endpoint:plan.endpoint.description},quality:plan.quality,candidate:state.candidate.sha256,candidateProof:state.candidate,checks:repoJson(root,state.checks.path).checks},null,{unitKind:'milestone',milestoneId:state.milestoneId,candidate:state.candidate.sha256,decisionKind:'quality.approve'}]);
 }catch{}
 for(const view of data.design??[])if(view.unitKind==='milestone')try{
  const target=proof(root,view.id),design=JSON.parse(verifyProof(root,target)),accepted=milestoneFromRoadmap(root,design.roadmap,design.milestoneId),owners=[...new Set(accepted.model.gates.approve.filter(r=>r.designApproval&&(!r.milestones.length||r.milestones.includes(design.milestoneId))).map(r=>r.decider))];
  actions.push([view.status==='Approved'?'review.requestChanges':'design.approve','overdrive',design.milestoneId+' · Design',target,owners.length===1?owners[0]:null,{roadmap:design.roadmap,decision:milestoneDesignDecisions(root,target).head?.proof??null},design,null,{unitKind:'milestone',milestoneId:design.milestoneId,decisionKind:'design.approve'}]);
 }catch{}
 return actions;
}
export async function applyMilestoneReviewAction(root,action,request,reference){
 const {milestoneId,decisionKind}=action.context;
 const input={expected:action.expected.checkpoint?.sha256??null,requestId:request.requestId,by:request.by,reference};
 if(decisionKind==='quality.approve')return recordMilestoneQualityDecision(root,milestoneId,{...input,candidate:action.expected.candidate,outcome:action.kind==='review.requestChanges'?'changes-requested':'approved'});
 if(decisionKind==='design.approve')return recordMilestoneDesignDecision(root,action.target.path,{...input,expected:action.expected.decision?.sha256??null,outcome:action.kind==='review.requestChanges'?'changes-requested':'approved',designSha256:action.target.sha256});
 if(action.kind==='review.requestChanges')return {feedback:{domain:action.domain,owner:action.owner,target:action.target,context:action.context,by:request.by,reference,comment:request.comment,status:'awaiting-domain-review'}};
 if(decisionKind==='plan.approve')return approveMilestonePlan(root,action.target.path,{...input,planSha256:action.target.sha256,termsSha256:action.expected.termsSha256});

 throw new Error('Unknown milestone review action');
}
export async function recoverMilestoneReviewAction(root,action,request,reference){
 if(action.kind==='review.requestChanges'&&!['quality.approve','design.approve'].includes(action.context.decisionKind))return applyMilestoneReviewAction(root,action,request,reference);
 const mid=action.context.milestoneId;
 if(action.context.decisionKind==='design.approve'){
  const data=repoJson(root,action.target.path),path=milestonePlanFolder(mid,data.planId)+'/design-decisions/'+request.requestId+'.json';try{repoJson(root,path);}catch(error){if(error.code==='ENOENT')return;throw error;}
  return applyMilestoneReviewAction(root,action,request,reference);
 }
 try{repoJson(root,'.hamon/evidence/milestone-operations/'+mid+'/'+request.requestId+'/prepared.json');}catch(e){if(e.code==='ENOENT')return;throw e;}
 if(action.context.decisionKind==='quality.approve'){
  const current=readMilestoneRecord(root,mid)?.state;if(current?.qualityDecision){const saved=JSON.parse(verifyProof(root,current.qualityDecision));if(saved.outcome==='changes-requested'&&action.kind!=='review.requestChanges'&&same(saved.candidate,action.expected.candidate))throw Object.assign(new Error('Canonical Quality rejection supersedes this approval request'),{status:409});}
 }
 return applyMilestoneReviewAction(root,action,request,reference);
}
