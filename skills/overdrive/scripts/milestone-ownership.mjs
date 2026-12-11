import {workspaceJoin,workspaceLockFolder,assertStorageWritable} from './workspace-paths.mjs';
import {mkdirSync,rmSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {directories} from './render-review.mjs';
import {readMilestoneRecord} from './milestone-store.mjs';
export async function withWorktreeOwnership(root,operation){
 const scratch=await directories(root,workspaceLockFolder(root),true),lock=join(scratch,'guardrail-lock');
 try{mkdirSync(lock);}catch(error){if(error.code==='EEXIST')throw new Error('Another worktree ownership update is active');throw error;}
 try{assertStorageWritable(root);return await operation(lock);}finally{rmSync(lock,{recursive:true});}
}
export function milestoneRecords(root){
 let names;try{names=readdirSync(workspaceJoin(root,'.hamon/delivery/milestones'));}catch(error){if(error.code==='ENOENT')return [];throw error;}
 return names.filter(name=>name.endsWith('.json')).map(name=>readMilestoneRecord(root,name.slice(0,-5))?.state).filter(Boolean);
}

export const activeMilestoneTasks=root=>milestoneRecords(root).filter(state=>state.activeTask);
