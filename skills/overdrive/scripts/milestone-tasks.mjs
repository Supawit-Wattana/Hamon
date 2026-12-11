import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual} from './workspace-paths.mjs';

import {validateTaskSet,effectiveTaskList,wholeProof} from './milestone-model.mjs';
import {governingMilestonePlan,milestonePlanFolder} from './milestone-plan.mjs';
import {milestoneOperation,stableBytes} from './milestone-store.mjs';
import {immutableBytes} from './requirements-evidence.mjs';
import {sha256,verifyProof} from './repo-evidence.mjs';
export const effectiveTasks=effectiveTaskList;
export async function initialTaskSet(root,approved){const {plan,source,termsSha256}=approved;const set=validateTaskSet({schemaVersion:1,kind:'milestone-task-set',milestoneId:plan.milestoneId,plan:source,termsSha256,previous:null,reason:'Initial approved task set',tasks:plan.initialTasks,order:plan.initialTasks.map(t=>t.id),replacements:[]},plan);return persist(root,set,plan);}
async function persist(root,set,plan){const data=stableBytes(set);return immutableBytes(root,milestonePlanFolder(plan.milestoneId,plan.id)+'/task-sets/'+sha256(data)+'.json',data);}
export function readTaskSet(root,reference,approved){wholeProof(reference);const set=validateTaskSet(JSON.parse(verifyProof(root,reference)),approved.plan);const prefix=milestonePlanFolder(approved.plan.milestoneId,approved.plan.id)+'/task-sets/';if(canonicalWorkspacePath(reference.path)!==prefix+reference.sha256+'.json'||!isDeepStrictEqual(set.plan,approved.source)||set.termsSha256!==approved.termsSha256)throw new Error('Task set belongs to another approved plan');return set;}
export async function saveTaskSet(root,id,input){return milestoneOperation(root,id,'task-set',input,async(state)=>{
 if(!state)throw new Error('Approve the milestone plan first');if(['handoff','done'].includes(state.stage))throw new Error('Completed milestone is historical');if(state.activeTask)throw new Error('Stop the active task before adjusting the task set');const approved=governingMilestonePlan(root,state),old=readTaskSet(root,state.taskSet,approved),next=validateTaskSet(input.taskSet,approved.plan);
 if(!isDeepStrictEqual(next.previous,state.taskSet)||!isDeepStrictEqual(next.plan,approved.source)||next.termsSha256!==approved.termsSha256)throw new Error('Task set changed or targets a different approved plan');
 for(const t of old.tasks){const replacement=next.tasks.find(n=>n.id===t.id);if(!isDeepStrictEqual(t,replacement))throw new Error('Cannot rewrite an original execution task');}
 for(const r of old.replacements)if(!next.replacements.some(n=>isDeepStrictEqual(r,n)))throw new Error('Cannot rewrite historical replacement mapping');
 for(const r of next.replacements.filter(r=>!old.replacements.some(o=>o.from===r.from)))if(state.tasks[r.from]?.status==='done')throw new Error('Use a corrective task instead of replacing completed work');
 for(const r of next.replacements.filter(r=>!old.replacements.some(o=>o.from===r.from))){for(const child of r.children){if(old.tasks.some(t=>t.id===child))throw new Error('Replacement children must be fresh tasks, not existing siblings');if(next.replacements.some(other=>other.from!==r.from&&other.children.includes(child)))throw new Error('Replacement children cannot be shared');}}
 const artifact=await persist(root,next,approved.plan),tasks={...state.tasks};for(const t of next.tasks)tasks[t.id]??={status:'todo',tddPhase:'not-started'};
 const updated={...state,taskSet:artifact,tasks,next:'Execute eligible tasks from the adjusted plan'};for(const key of ['candidate','checks','findings','qualityDecision','handoff'])delete updated[key];return {state:updated,artifact,href:'.hamon/review/index.html#plan?revision='+encodeURIComponent(approved.source.path)};
 });}
