import {sha256,reviewJson} from '../../overdrive/scripts/repo-evidence.mjs';
import {worktreeChanges} from '../../overdrive/scripts/worktree-changes.mjs';
import {workspaceData} from './workspace-review.mjs';
import {listReviewActions} from './review-actions.mjs';
import {readReviewDecisions} from './review-decisions.mjs';
const caches=new Map();
export function invalidateCentralState(root){caches.delete(root);}
export async function readCentralState(root,{fresh=false}={}){
 if(!fresh&&caches.has(root))return caches.get(root);
 const promise=(async()=>{
  const snapshot=await workspaceData(root,worktreeChanges(root));
  const actions=await listReviewActions(root,{snapshot});const decisions=await readReviewDecisions(root);
  const content={snapshot,actions,decisions};return {schemaVersion:1,version:sha256(reviewJson(content)),readAt:new Date().toISOString(),...content};
 })();
 caches.set(root,promise);try{return await promise;}catch(e){if(caches.get(root)===promise)caches.delete(root);throw e;}
}
export function publicCentralState(state,{bootstrap=false}={}){
 const {snapshot,...metadata}=state;
 const actions=state.actions.map(({detail,...action})=>action);
 if(bootstrap)return {...metadata,actions};
 // Histories travel as small immutable identities. The selected section obtains
 // full artifacts by known ID; cached objects are reused only for the same digest.
 const index={...snapshot};
 for(const key of ['roadmap','plan','design','architecture','infrastructure'])index[key]=(snapshot[key]??[]).map(item=>({id:item.id,digest:sha256(reviewJson(item))}));
 return {...metadata,actions,snapshot:index,indexed:true};
}
