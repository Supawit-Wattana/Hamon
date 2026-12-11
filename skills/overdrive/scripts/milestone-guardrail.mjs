import {sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from './workspace-paths.mjs';
import {mkdirSync,rmSync,unlinkSync,readFileSync,writeFileSync,linkSync} from 'node:fs';
import {join} from 'node:path';

import {repoJson,proof} from './repo-evidence.mjs';
import {readMilestone,verifyMilestoneEdit} from './milestone-execution.mjs';
import {withWorktreeOwnership} from './milestone-ownership.mjs';
import {requireWritableWorkspace} from './workspace-layout.mjs';

// Share the legacy activation lock: only one delivery unit may own this worktree.
export async function milestoneGuardrail(root,id,action,input={}){
 await requireWritableWorkspace(root,{unitKind:'milestone'});
 const policy=repoJson(root,'.hamon/config/guardrail-policy.json');
 if(policy.required!==true||!policy.test_patterns?.length||!policy.production_patterns?.length)throw new Error('Required guardrail policy is not enabled');
 return withWorktreeOwnership(root,async lock=>{
  let current;try{current=repoJson(root,'.hamon/runtime/guardrail.json');}catch(e){if(e.code!=='ENOENT')throw e;}
  if(current&&(current.unitKind!=='milestone'||current.milestoneId!==id))throw new Error('Another task owns the active guardrail state');
  if(action==='release'){if(current&&!isDeepStrictEqual(input.activation,proof(root,'.hamon/runtime/guardrail.json')))throw new Error('Release requires the exact activation proof/epoch');if(current)unlinkSync(workspaceJoin(root,'.hamon/runtime/guardrail.json'));return {released:current?id:null};}
  if(action!=='activate')throw new Error('Unknown guardrail action');
  const {state,plan}=readMilestone(root,id),active=state.activeTask;
  if(!active)throw new Error('Start an eligible milestone task before activation');
  const value={unitKind:'milestone',milestoneId:id,taskId:active.id,epoch:active.epoch,plan:plan.source,taskSet:state.taskSet,baseline:state.tasks[active.id].baseline,test_patterns:policy.test_patterns,production_patterns:policy.production_patterns};
  if(current){if(!isDeepStrictEqual(current,value))throw new Error('Active guardrail state is stale. Release it before reactivation');return {...current,activation:proof(root,'.hamon/runtime/guardrail.json')};}
  const staged=join(lock,'state.json');writeFileSync(staged,JSON.stringify(value)+'\n',{mode:0o600});linkSync(staged,workspaceJoin(root,'.hamon/runtime/guardrail.json'));return {...value,activation:proof(root,'.hamon/runtime/guardrail.json')};
 });
}
