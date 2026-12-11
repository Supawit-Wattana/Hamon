import {canonicalWorkspacePath, legacyWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from '../../overdrive/scripts/workspace-paths.mjs';
import {milestoneReviewActions,applyMilestoneReviewAction,recoverMilestoneReviewAction} from './milestone-review-actions.mjs';

import {join} from 'node:path';
import {proof,repoJson,sha256,verifyProof,embeddedSnapshot,reviewedRoadmap,reviewedTermsDigest,reviewedPlanDocument,checkApprovals,designReviewers,frozenDesign} from '../../overdrive/scripts/evidence.mjs';
import {readCommunicationEvidence} from '../../overdrive/scripts/communication-review.mjs';
import {saveRoadmapAcceptance,readRoadmapDraft,roadmapReviewBlocker,verifyRoadmapProgression} from '../../overdrive/scripts/roadmap-state.mjs';
import {readWorkflowRecords} from '../../overdrive/scripts/roadmap-state.mjs';
import {acceptRequirements,verifyRequirementsBinding} from '../../overdrive/scripts/requirements-evidence.mjs';
import {recordPlanApproval} from '../../overdrive/scripts/review-records.mjs';
import {directories,writeReview} from '../../overdrive/scripts/render-review.mjs';
import {workspaceData} from './workspace-review.mjs';

export class ReviewError extends Error {
  constructor(message,status=422){super(message);this.status=status;}
}
const labels={'requirements.accept':'Accept requirements','roadmap.accept':'Accept roadmap','plan.approve':'Approve plan','design.approve':'Approve design','quality.approve':'Approve Quality','review.requestChanges':'Request changes'};
const oneOwner=rules=>{const owners=[...new Set((rules??[]).map(r=>r.decider).filter(Boolean))];return owners.length===1?owners[0]:null;};
export async function listReviewActions(root,{snapshot}={}) {
  const actions=[];
  const add=(kind,domain,title,target,owner,expected,detail,reason,context={})=>{
    const action={id:kind+':'+sha256(context.unitKind==='milestone'?JSON.stringify([kind,context.decisionKind,context.unitKind,context.milestoneId,context.taskId??null,target.path]):(kind==='review.requestChanges'?context.decisionKind+'|':'')+target.path),kind,domain,label:labels[kind],title,target,owner,expected:{target,...expected},detail,
      eligible:Boolean(owner)&&!reason,reason:reason??(!owner?'The owning workflow must identify the decision owner.':null),context:{decisionKind:kind,...context}};
    actions.push(action);
    if(kind!=='review.requestChanges')actions.push({...action,id:'review.requestChanges:'+sha256(kind+'|'+target.path),kind:'review.requestChanges',label:labels['review.requestChanges'],eligible:Boolean(owner),reason:owner?null:action.reason});
  };
  const communication=await readCommunicationEvidence(root,[]);
  for(const view of communication.requirements)if(view.status!=='Unverified') {
    const historical=communication.requirements.find(v=>v.stream===view.stream)?.id!==view.id;
    add(view.accepted?'review.requestChanges':'requirements.accept','hamon',view.title,view.revisionProof,view.owner,{},view,null,{historical,decisionKind:'requirements.accept'});
  }
  const data=snapshot??await workspaceData(root);
  for(const view of data.roadmap??[])try {
    const target=proof(root,view.id);const draft=readRoadmapDraft(root,target);const model=draft.model;
    verifyRoadmapProgression(root,draft);
    const expected={source:model.sourceProof};
    if(model.requirements)expected.requirements=model.requirements;
    add(view.status==='Accepted'?'review.requestChanges':'roadmap.accept','overdrive',model.title,target,oneOwner(model.gates?.approve),expected,model,view.status==='Accepted'?null:roadmapReviewBlocker(model),{...(model.kind==='milestone-roadmap'?{roadmapUnitKind:'milestone'}:{}),decisionKind:'roadmap.accept',historical:data.roadmap.find(v=>v.group===view.group)?.id!==view.id});
  }catch { /* Unverified artifacts cannot offer a decision. */ }
  const records=await readWorkflowRecords(root,[]);
  for(const [path,record] of records)if(record?.plan?.source)try {
    const road=reviewedRoadmap(root,record.roadmap);
    const owner=oneOwner(road.gates?.approve?.filter(r=>!r.tasks?.length||r.tasks.includes(record.task)));
    const termsSha256=reviewedTermsDigest(root,record);
    const preview=structuredClone(record);preview.plan.approval={by:owner??'Unassigned',reference:'Decision eligibility only',sha256:record.plan.source.sha256,roadmapSha256:record.roadmap.source.sha256,termsSha256};
    checkApprovals(root,preview);
    add(record.plan.approval?'review.requestChanges':'plan.approve','overdrive',record.task+' · '+record.plan.id,proof(root,path),owner,
      {source:record.plan.source,roadmap:record.roadmap,termsSha256},{...record,document:reviewedPlanDocument(root,record.task,record.plan)},null,{workflow:path,decisionKind:'plan.approve'});
  }catch { /* Invalid terms remain a domain finding, never an approval action. */ }
  for(const view of data.design??[])if(view.unitKind!=='milestone')try {
    const target=proof(root,view.id);const saved=frozenDesign(repoJson(root,target.path),view.task,view.version);
    const road=embeddedSnapshot(verifyProof(root,{path:saved.design.roadmapArtifact,sha256:saved.design.roadmapSha256}),'roadmap-data');
    const owner=designReviewers(road).get(view.task);if(!owner)continue;
    const pending=view.status==='In review';
    if(pending)verifyProof(root,saved.design.sourceProof);
    add(pending?'design.approve':'review.requestChanges','overdrive',view.label??view.task,target,owner,{source:saved.design.sourceProof,roadmap:{path:saved.design.roadmapArtifact,sha256:saved.design.roadmapSha256}},
      {...saved,reviewStatus:view.status,decision:view.decision},null,{task:view.task,revision:view.version,decisionKind:'design.approve'});
  }catch { /* Only verified domain Design decisions are offered. */ }
  // Quality eligibility is intentionally obtained from Overdrive, not UI badges.
  const {qualityReviewActions}=await import('../../overdrive/scripts/quality-decision.mjs');
  for(const action of await qualityReviewActions(root,records))add(...action);
  for(const action of await milestoneReviewActions(root,data))add(...action);
  for(const action of actions){
    const views=action.domain==='hamon'?communication.requirements:action.context.workflow?data.plan:action.context.task?data.design:data.roadmap;
    const index=views.findIndex(v=>canonicalWorkspacePath(v.id)===canonicalWorkspacePath(action.target.path));const selected=views[index];
    const previous=index>=0?views.slice(index+1).find(v=>action.domain==='hamon'?v.stream===selected.stream:action.kind.startsWith('plan')?v.task===selected.task:v.group===selected.group):null;
    if(previous){
      const changes=[];for(const key of ['scope','requirements','direction','nodes','gates','body','fields'])if(!isDeepStrictEqual(selected[key],previous[key]))changes.push(key==='nodes'?'Tasks and criteria':key==='fields'?'Review terms':key[0].toUpperCase()+key.slice(1));
      action.comparison={previous:previous.id,label:previous.revision??previous.version,changes:changes.length?changes:['No displayed terms changed']};
    }
  }
  return actions;
}
// Action links are location identities. Accept both storage spellings without
// changing frozen targets or the exact request payload used for retry digests.
function matchesReviewActionId(action, id) {
  if (action.id === id) return true;
  const {kind, context} = action;
  return [canonicalWorkspacePath(action.target.path), legacyWorkspacePath(action.target.path)].some(path => {
    const value = context.unitKind === 'milestone' ?
      JSON.stringify([kind, context.decisionKind, context.unitKind, context.milestoneId, context.taskId ?? null, path]) :
      (kind === 'review.requestChanges' ? context.decisionKind + '|' : '') + path;
    return id === kind + ':' + sha256(value) ||
      (kind === 'review.requestChanges' && id === kind + ':' + sha256(context.decisionKind + '|' + path));
  });
}
export async function prepareReviewAction(root,id) {
  const action=(await listReviewActions(root)).find(a=>matchesReviewActionId(a,id));
  if(!action)throw new ReviewError('The reviewed target changed or no longer offers this action. Reload and review it.',409);
  return action;
}
export async function applyReviewAction(root,action,request,reference) {
  if(action.context.unitKind==='milestone')return applyMilestoneReviewAction(root,action,request,reference);
  const decision={by:request.by,reference};
  if(action.kind==='review.requestChanges')return {feedback:{domain:action.domain,owner:action.owner,target:action.target,by:request.by,reference,comment:request.comment,status:'awaiting-domain-review'}};
  if(action.kind==='requirements.accept')return acceptRequirements(root,action.target,decision);
  if(action.kind==='roadmap.accept')return saveRoadmapAcceptance(root,action.target.path,{...decision,sha256:action.expected.source.sha256,artifactSha256:action.target.sha256});
  if(action.kind==='plan.approve') {
    const file=reference.replace('/request.json','/domain-input.json');await directories(root,file.slice(0,file.lastIndexOf('/')),true);
    await writeReview(workspaceJoin(root,file),JSON.stringify({...decision,sha256:action.expected.source.sha256,roadmapSha256:action.expected.roadmap.source.sha256,termsSha256:action.expected.termsSha256})+'\n');
    return recordPlanApproval(root,action.target.path,file);
  }
  if(action.kind==='design.approve') {
    const {recordDesignDecision}=await import('../../overdrive/scripts/design-evidence.mjs');
    return recordDesignDecision(root,action.context.task,action.context.revision,{...decision,outcome:'approved',designSha256:action.target.sha256});
  }
  if(action.kind==='quality.approve') {
    const {recordQualityDecision}=await import('../../overdrive/scripts/quality-decision.mjs');
    return recordQualityDecision(root,action.context.workflow,{...action.context,...decision,outcome:'approved',requestId:request.requestId});
  }
  throw new ReviewError('Unsupported decision action',400);
}
export async function recoverReviewAction(root,action,request,reference) {
  try {
    if(action.context.unitKind==='milestone')return recoverMilestoneReviewAction(root,action,request,reference);
    if(action.kind==='review.requestChanges')return {feedback:{domain:action.domain,owner:action.owner,target:action.target,by:request.by,reference,comment:request.comment,status:'awaiting-domain-review'}};
    let path;
    if(action.kind==='requirements.accept') {
      path=action.target.path.replace('/requirements.json','/acceptance.json');const receipt=repoJson(root,path);
      if(canonicalWorkspacePath(receipt.reference)!==canonicalWorkspacePath(reference)||receipt.by!==request.by||!isDeepStrictEqual(receipt.requirements,action.target))return;
      const binding={revision:action.target,acceptance:proof(root,path)};verifyRequirementsBinding(root,binding);return binding;
    }
    if(action.kind==='roadmap.accept') {
      const model=embeddedSnapshot(verifyProof(root,action.target),'roadmap-data');const parts=canonicalWorkspacePath(action.target.path).split('/');
      path=parts.slice(0,4).join('/')+'/'+encodeURIComponent(model.version)+'-approval.json';const road=repoJson(root,path);
      if(canonicalWorkspacePath(road.approval?.reference)!==canonicalWorkspacePath(reference)||road.approval.by!==request.by)return;
      const {verifyRoadmapAcceptance}=await import('../../overdrive/scripts/roadmap-state.mjs');verifyRoadmapAcceptance(root,proof(root,path));
      return {roadmap:road,acceptance:proof(root,path)};
    }
    if(action.kind==='plan.approve') {
      const record=repoJson(root,action.target.path);
      if(canonicalWorkspacePath(record.plan?.approval?.reference)!==canonicalWorkspacePath(reference)||record.plan.approval.by!==request.by||record.plan.approval.termsSha256!==action.expected.termsSha256)return;
      checkApprovals(root,record);return {path:action.target.path,approval:record.plan.approval,record:proof(root,action.target.path)};
    }
    if(action.kind==='design.approve') {
      path='.hamon/evidence/design-review/'+action.context.task+'/decisions/'+action.context.revision+'.json';const receipt=repoJson(root,path);
      if(canonicalWorkspacePath(receipt.reference)!==canonicalWorkspacePath(reference)||receipt.by!==request.by||receipt.designSha256!==action.target.sha256)return;
      if(receipt.outcome!=='approved')throw new ReviewError('Canonical Design decision outcome conflicts with this approval request',409);
      verifyProof(root,action.target);return {decision:proof(root,path)};
    }
    if(action.kind==='quality.approve') {
      const {recoverQualityDecision}=await import('../../overdrive/scripts/quality-decision.mjs');
      return recoverQualityDecision(root,action.context.workflow,{...action.context,by:request.by,reference,requestId:request.requestId});
    }
  }catch(error){if(error.code==='ENOENT')return;throw error;}
}
