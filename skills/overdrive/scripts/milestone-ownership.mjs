import {withWorkspaceLock} from './workspace-lock.mjs';
import {workspaceJoin} from './workspace-paths.mjs';
import {readdirSync} from 'node:fs';

import {readMilestoneRecord} from './milestone-store.mjs';
export async function withWorktreeOwnership(root,operation){
 return withWorkspaceLock(root,'guardrail-lock',operation,{busy:'Another worktree ownership update is active'});
}
export function milestoneRecords(root){
 let names;try{names=readdirSync(workspaceJoin(root,'.hamon/delivery/milestones'));}catch(error){if(error.code==='ENOENT')return [];throw error;}
 return names.filter(name=>name.endsWith('.json')).map(name=>readMilestoneRecord(root,name.slice(0,-5))?.state).filter(Boolean);
}

export const activeMilestoneTasks=root=>milestoneRecords(root).filter(state=>state.activeTask);
