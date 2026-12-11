import {realpathSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {repoJson,repoPath,sha256} from '../../overdrive/scripts/repo-evidence.mjs';
import {within} from '../../overdrive/scripts/milestone-model.mjs';
import {inspectAssignment,pendingWriterClaims} from './delegation-lifecycle.mjs';

export function verifyDelegatedEdit(root,active,edit){
 let owner;
 try{owner=repoJson(root,'.hamon/runtime/delegated-writer.json');}
 catch(error){
  if(error.code!=='ENOENT'||edit.expectedWriterToken)throw error;
  if(pendingWriterClaims(root).length)throw new Error('Delegated writer claim has no runtime projection');
  const actor=edit.nativeActor;
  if(actor?.sessionId&&actor.agentId){
   const key=sha256(JSON.stringify([actor.harness,actor.sessionId,actor.agentId]));
   try{repoJson(root,'.hamon/coordination/workers/writer-identities/'+key+'.json');throw new Error('Delegated writer identity requires an active lease');}
   catch(registryError){if(registryError.code!=='ENOENT')throw registryError;}
  }
  return;
 }
 const actor=edit.nativeActor;
 if(owner?.schemaVersion!==1||owner.kind!=='hamon-delegated-writer'||owner.state!=='active'||
    !actor?.sessionId||!actor.agentId||!isDeepStrictEqual(actor,owner.nativeActor)||
    !/^[0-9a-f]{64}$/.test(owner.assignmentSha256)||!owner.token||
    edit.expectedWriterToken&&owner.token!==edit.expectedWriterToken)throw new Error('Inactive or mismatched delegated writer ownership');
 const base='.hamon/coordination/assignments/'+owner.assignmentSha256;
 const assignment=repoJson(root,base+'/assignment.json');
 if(assignment.worktree!==realpathSync(root))throw new Error('Outstanding writer claim from another worktree');
 if(assignment.sha256!==owner.assignmentSha256||assignment.action!=='write'||
    ['milestoneId','taskId','epoch'].some(key=>owner[key]===undefined||active[key]!==owner[key]||assignment.scope[key]!==owner[key]))
  throw new Error('Delegated writer assignment or task epoch differs');
 const {events,head}=inspectAssignment(root,assignment);
 if(head?.state!=='ready'||head.attemptId!==owner.attemptId||!isDeepStrictEqual(head.nativeActor,actor)||
    events[0]?.state!=='prepared'||events[0].writerToken!==owner.token||events[0].attemptId!==owner.attemptId)
  throw new Error('Delegated writer token or ready event differs');
 try{repoJson(root,base+'/cancelled.json');throw new Error('Delegated writer is cancelled');}
 catch(error){if(error.code!=='ENOENT')throw error;}
 if(!Array.isArray(edit.paths)||!edit.paths.length||edit.paths.some(path=>!within(repoPath(path),assignment.paths)))
  throw new Error('Edit exceeds delegated assignment paths');
}
