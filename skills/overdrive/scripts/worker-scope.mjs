import {sameWorkspaceValue as isDeepStrictEqual} from './workspace-paths.mjs';

import {currentTaskCheckpoint} from './task-checkpoint.mjs';
import {proof,verifyProof} from './repo-evidence.mjs';
import {readMilestone,inspectMilestoneTaskHolds} from './milestone-execution.mjs';
import {requirementsRevision} from './requirements-evidence.mjs';
import {recordId} from './milestone-model.mjs';
import {realpathSync,readFileSync} from 'node:fs';
import {repoJson} from './repo-evidence.mjs';
import {worktree} from './evidence.mjs';

// Requirements work can precede Git and must not select an enclosing unrelated
// repository. Other work keeps the existing Git-root command behavior.
export function loadWorkerRequest(path,cwd=process.cwd()){
 const local=realpathSync(cwd);let input;
 if(path==='-')input=JSON.parse(readFileSync(0,'utf8'));
 else try{input=repoJson(local,path);}catch(e){if(e.code!=='ENOENT')throw e;input=repoJson(worktree(local),path);}
 const selected=input.assignment&&typeof input.assignment==='object'?input.assignment:input;
 const root=selected.work?.kind==='requirements'||selected.scope?.kind==='requirements'?local:worktree(local);
 if(path!=='-'&&root!==local)input=repoJson(root,path);
 return {root,input};
}

// This is a read-only view of existing authority, never a second checkpoint.
export function resolveWorkerScope(root,request){
 const {work,task,stage}=request;
 if(work!==undefined&&task!==undefined)throw new Error('Choose one work reference; task and work are ambiguous together');
 if(work===undefined){
  if(task==null&&stage==='groom')return {task:null,stage};
  if(typeof task!=='string'||!task)throw new Error('Supply a task ID or use groom for an unsaved request');
  const checkpoint=currentTaskCheckpoint(root,task);
  if(!checkpoint?.stage||checkpoint.stage!==stage)throw new Error('The requested stage must match the saved task checkpoint');
  const {status,roadmap,workflow,candidate}=checkpoint;
  return {task,stage,status,roadmap,workflow,candidate,checkpoint:proof(root,checkpoint.path)};
 }
 if(work?.kind==='requirements'){
  requirementsRevision(root,work.revision);
  if(!['discover','specify','review','research'].includes(stage))throw new Error('Requirements context requires a requirements/research stage');
  return {kind:'requirements',stage,revision:work.revision};
 }
 if(work?.kind!=='milestone')throw new Error('Unknown worker work kind');
 recordId(work.milestoneId);
 const current=readMilestone(root,work.milestoneId),state=current.state;
 if(stage!==state.stage)throw new Error('The requested stage must match the saved milestone checkpoint');
 const scope={kind:'milestone',milestoneId:work.milestoneId,stage,status:state.status,checkpoint:current.stateProof,requirements:state.requirements,roadmap:state.roadmap};
 if(state.governing)Object.assign(scope,{plan:state.governing.plan,approval:state.governing.approval,taskSet:state.taskSet,inventory:current.plan.plan.inventory,planScope:[...current.plan.plan.scope].sort()});
 if(work.taskId!==undefined){
  recordId(work.taskId);const task=current.taskSet?.tasks.find(t=>t.id===work.taskId),progress=state.tasks[work.taskId];
  if(!task||!progress)throw new Error('Unknown milestone execution task');
  if(work.epoch!==undefined&&work.epoch!==progress.epoch)throw new Error('Worker execution epoch is stale');
  Object.assign(scope,{taskId:work.taskId,epoch:progress.epoch,baseline:progress.baseline,taskScope:task.scope,active:state.activeTask?.id===work.taskId&&state.activeTask.epoch===progress.epoch,held:inspectMilestoneTaskHolds(root,state,work.taskId).length>0||(!current.eligibility.ready.some(t=>t.taskId===work.taskId)&&state.activeTask?.id!==work.taskId)});
 }
 if(state.candidate)scope.candidate=state.candidate;
 return scope;
}

export function verifyWorkerScope(root,scope,{implementation=false}={}){
 const work=scope.kind==='milestone'?{kind:scope.kind,milestoneId:scope.milestoneId,...(scope.taskId?{taskId:scope.taskId,epoch:scope.epoch}:{})}:scope.kind==='requirements'?{kind:scope.kind,revision:scope.revision}:undefined;
 const current=resolveWorkerScope(root,{...(work?{work}:{task:scope.task}),stage:scope.stage});
 if(implementation){
  for(const key of ['plan','approval','taskSet','taskId','epoch','baseline','requirements','roadmap'])if(!isDeepStrictEqual(scope[key],current[key]))throw new Error('Assignment governing context/epoch is stale');
  if(!current.active||current.held||['paused','blocked','done'].includes(current.status))throw new Error('Assignment task is no longer active or has a required hold');
 }else if(!isDeepStrictEqual(JSON.parse(JSON.stringify(current)),JSON.parse(JSON.stringify(scope))))throw new Error('Assignment scope is stale; prepare a current assignment');
 for(const ref of [current.plan,current.taskSet,current.revision])if(ref)verifyProof(root,ref);
 return current;
}
