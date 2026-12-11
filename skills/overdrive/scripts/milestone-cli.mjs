import {repoJson} from './repo-evidence.mjs';
import {approveMilestonePlan} from './milestone-plan.mjs';
import {saveTaskSet} from './milestone-tasks.mjs';
import * as execution from './milestone-execution.mjs';
export async function milestoneCommand(root,args){
 const [command,...rest]=args;
 if(command==='plan-approve'&&rest.length===2)return approveMilestonePlan(root,rest[0],repoJson(root,rest[1]));
 if(command==='inspect'&&(rest.length===1||rest.length===2&&rest[1]==='--compact')){
  const view=execution.readMilestone(root,rest[0]);
  return rest.length===1?view:{unitKind:'milestone',milestoneId:rest[0],state:view.stateProof,stage:view.state.stage,status:view.state.status,governing:view.state.governing,taskSet:view.state.taskSet,eligibility:view.eligibility,next:view.next};
 }
 if(['verify-writer','verify-edit'].includes(command)&&rest.length===1){const {active,edit}=JSON.parse(rest[0]);
  const {verifyDelegatedEdit}=await import('../../spin/scripts/delegation-writer.mjs');
  verifyDelegatedEdit(root,active,edit);
  return command==='verify-writer'?{allowed:true}:execution.verifyMilestoneEdit(root,active,edit);}
 if(command==='adopt-legacy'&&rest.length===2){const {adoptLegacyTask}=await import('./milestone-adoption.mjs');return adoptLegacyTask(root,rest[0],repoJson(root,rest[1]));}
 if(command==='tasks'&&rest.length===2)return saveTaskSet(root,rest[0],repoJson(root,rest[1]));
 if(command==='checkpoint'&&rest.length===2)return execution.saveMilestoneCheckpoint(root,rest[0],repoJson(root,rest[1]));
 const verbs={'task-start':execution.startMilestoneTask,'task-stop':execution.stopMilestoneTask,'red':execution.recordMilestoneRed,'green':execution.recordMilestoneGreen,'task-finish':execution.finishMilestoneTask};
 if(verbs[command]&&rest.length===3)return verbs[command](root,rest[0],rest[1],repoJson(root,rest[2]));
 if(['implementation-exit','quality','handoff','quality-decision','feedback'].includes(command)&&rest.length===2){const quality=await import('./milestone-quality.mjs');const method={'implementation-exit':'milestoneImplementationExit',quality:'verifyMilestoneQuality',handoff:'saveMilestoneHandoff','quality-decision':'recordMilestoneQualityDecision',feedback:'recordMilestoneFeedback'}[command];return quality[method](root,rest[0],repoJson(root,rest[1]));}
 if(command==='artifact'&&rest.length===1){const {saveMilestoneArtifact}=await import('./milestone-artifacts.mjs');return saveMilestoneArtifact(root,repoJson(root,rest[0]));}
 if(command==='design-decision'&&rest.length===2){const {recordMilestoneDesignDecision}=await import('./milestone-artifacts.mjs');return recordMilestoneDesignDecision(root,rest[0],repoJson(root,rest[1]));}
 if((command==='activate'&&rest.length===1)||(command==='release'&&(rest.length===1||rest.length===2))){const {milestoneGuardrail}=await import('./milestone-guardrail.mjs');return milestoneGuardrail(root,rest[0],command,rest[1]?repoJson(root,rest[1]):{});}
 throw new Error('Use milestone inspect MID [--compact], plan-approve PLAN DECISION.json, tasks|checkpoint MID INPUT.json, task-start|task-stop|red|green|task-finish MID TASK INPUT.json, activate|release MID, or verify-edit JSON');
}
