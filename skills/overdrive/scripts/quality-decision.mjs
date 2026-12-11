import {canonicalWorkspacePath, workspaceJoin} from './workspace-paths.mjs';
import {join} from 'node:path';
import {repoJson,proof,candidate,verifyProof} from './evidence.mjs';
import {verifyQualityDecision} from './delivery-evidence.mjs';
import {currentTaskCheckpoint} from './task-checkpoint.mjs';
import {qualityDecisionReadiness,saveWorkflowCheckpoint} from './workflow.mjs';
import {directories,writeReview,directFile} from './render-review.mjs';
import {requireWritableWorkspace} from './workspace-layout.mjs';

export function prepareQualityDecision(root,workflow,{candidate:expected,view='worktree',revision,by}={}){
 const record=repoJson(root,workflow);const owner=record.quality?.decisionBy;
 if(!owner||by!==owner)throw new Error('Quality decision requires the named reviewer');
 const checkpoint=currentTaskCheckpoint(root,record.task);
 const pendingHandoff=checkpoint?.stage==='handoff'&&checkpoint.status==='pending'&&view==='commit'&&checkpoint.commit===revision;
 if((checkpoint?.stage!=='quality'&&!pendingHandoff)||canonicalWorkspacePath(checkpoint.workflow)!==canonicalWorkspacePath(workflow))throw new Error('Quality decision requires its current Quality or pending commit handoff checkpoint');
 const current=candidate(root,record.inventory,view,{revision,adoptPreexisting:record.plan.adoptPreexisting});
 if(current.digest!==expected||checkpoint.candidate!==expected)throw new Error('Quality candidate changed');
 const checks=checkpoint.checks??workflow.replace(/\.json$/,'-checks.json');
 const result=qualityDecisionReadiness(root,record,repoJson(root,checks),view,revision,{workflow});
 return {record,checkpoint,checks,owner,candidate:result.candidate,view,revision};
}
async function linkDecision(root,prepared,decision){
 const current=currentTaskCheckpoint(root,prepared.record.task);
 if(canonicalWorkspacePath(current?.qualityDecision?.path)===canonicalWorkspacePath(decision.path)&&current.qualityDecision.sha256===decision.sha256)return {checkpointLinked:true};
 const recovery=reason=>({checkpointLinked:false,recovery:{owner:'overdrive',reason}});
 if(current?.qualityDecision)return recovery('A later Quality decision is already linked. The saved decision remains historical.');
 const pendingHandoff=current?.stage==='handoff'&&current.status==='pending'&&prepared.revision&&current.commit===prepared.revision;
 if((current?.stage!=='quality'&&!pendingHandoff)||canonicalWorkspacePath(current.workflow)!==canonicalWorkspacePath(prepared.workflow)||current.candidate!==prepared.candidate)return recovery('The current workflow changed. Overdrive must reconcile the saved decision.');
 if(!prepared.expectedCheckpoint||canonicalWorkspacePath(current.path)!==canonicalWorkspacePath(prepared.expectedCheckpoint.path)||proof(root,current.path).sha256!==prepared.expectedCheckpoint.sha256)return recovery('The checkpoint changed after review. Overdrive must reconcile the saved decision.');
 try{
  await saveWorkflowCheckpoint(root,prepared.record.task,{expected:prepared.expectedCheckpoint.sha256,checkpoint:{...current,qualityDecision:decision}});
  return {checkpointLinked:true};
 }catch(error){return recovery('Checkpoint linkage needs reconciliation: '+error.message);}
}
export async function recordQualityDecision(root,workflow,{candidate,view='worktree',revision,by,outcome,reference,requestId,expectedCheckpoint}){
 await requireWritableWorkspace(root);
 if(!/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(requestId??'')||!['approved','changes-requested'].includes(outcome))throw new Error('Invalid Quality decision identity');
 const prepared=prepareQualityDecision(root,workflow,{candidate,view,revision,by});
 const checkpointProof=proof(root,prepared.checkpoint.path);
 if(expectedCheckpoint&&checkpointProof.sha256!==expectedCheckpoint.sha256)throw new Error('Quality checkpoint changed before decision');
 const {record}=prepared;const folder='.hamon/evidence/quality-decisions/'+record.task+'/'+candidate;await directories(root,folder,true);
 const path=folder+'/'+requestId+'.json';await directFile(workspaceJoin(root,path));
 const body={task:record.task,workflow,candidate,planSha256:record.plan.source.sha256,termsSha256:record.plan.approval.termsSha256,outcome,by,reference};
 if(!reference?.trim())throw new Error('Missing explicit Quality decision reference');
 await writeReview(workspaceJoin(root,path),JSON.stringify(body,null,2)+'\n');const decision=proof(root,path);
 verifyQualityDecision(root,decision,{record,workflow,candidate});
 return {decision,...await linkDecision(root,{...prepared,workflow,expectedCheckpoint:expectedCheckpoint??checkpointProof},decision)};
}
export async function recoverQualityDecision(root,workflow,{candidate,by,reference,requestId,expectedCheckpoint,revision,outcome='approved'}){
 const record=repoJson(root,workflow);const path='.hamon/evidence/quality-decisions/'+record.task+'/'+candidate+'/'+requestId+'.json';
 let saved;try{saved=repoJson(root,path);}catch(e){if(e.code==='ENOENT')return;throw e;}
 if(saved.by!==by||canonicalWorkspacePath(saved.reference)!==canonicalWorkspacePath(reference))return;
 if(saved.outcome!==outcome)throw Object.assign(new Error('Canonical Quality decision outcome conflicts with this approval request'),{status:409});
 const decision=proof(root,path);verifyQualityDecision(root,decision,{record,workflow,candidate});
 return {decision,...await linkDecision(root,{record,workflow,candidate,expectedCheckpoint,revision},decision)};
}
export async function qualityReviewActions(root,records){
 const result=[];
 for(const [workflow,record] of records)if(record?.quality?.decisionBy&&record.plan?.approval)try{
  const checkpoint=currentTaskCheckpoint(root,record.task);if(!checkpoint?.candidate)continue;
  if(checkpoint.qualityDecision){
   verifyQualityDecision(root,checkpoint.qualityDecision,{record,workflow,candidate:checkpoint.candidate});
   result.push(['review.requestChanges','overdrive',record.task+' · Quality decision',proof(root,workflow),record.quality.decisionBy,
    {decision:checkpoint.qualityDecision,candidate:checkpoint.candidate,checkpoint:proof(root,checkpoint.path)},
    {task:record.task,candidate:checkpoint.candidate,decision:repoJson(root,checkpoint.qualityDecision.path)},null,{workflow,candidate:checkpoint.candidate,decisionKind:'quality.approve'}]);continue;
  }
  const view=(record.plan.endpointKind??'worktree')==='worktree'?'worktree':checkpoint.commit?'commit':'index';const revision=view==='commit'?checkpoint.commit:undefined;
  const prepared=prepareQualityDecision(root,workflow,{candidate:checkpoint.candidate,by:record.quality.decisionBy,view,revision});
  const target=proof(root,workflow);const expectedCheckpoint=proof(root,checkpoint.path);
  result.push(['quality.approve','overdrive',record.task+' · candidate '+prepared.candidate.slice(0,12),target,prepared.owner,
   {candidate:prepared.candidate,checkpoint:expectedCheckpoint,checks:proof(root,prepared.checks),source:record.plan.source,termsSha256:record.plan.approval.termsSha256,view,...(revision?{revision}:{})},
   {task:record.task,candidate:prepared.candidate,checks:repoJson(root,prepared.checks),plan:record.plan.id},null,
   {workflow,candidate:prepared.candidate,view,...(revision?{revision}:{}),expectedCheckpoint}]);
 }catch { /* A failed check or hold cannot be bypassed by a UI decision. */ }
 return result;
}
