import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {repoJson,sha256,assertText} from '../../overdrive/scripts/repo-evidence.mjs';
import {loadWorkerRequest} from '../../overdrive/scripts/worker-scope.mjs';
import {immutableJson} from '../../overdrive/scripts/requirements-evidence.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';
import {prepareDelegation,verifyDelegationResult,validateAssignment,cancellationPath} from './delegation-packet.mjs';
import {inspectAssignment,listAssignments,recordAssignmentEvent} from './delegation-lifecycle.mjs';
export {prepareDelegation,verifyDelegationResult,inspectAssignment,listAssignments,recordAssignmentEvent};

export async function cancelDelegation(root,assignment,decision){
 validateAssignment(root,assignment,{fresh:false});if(realpathSync(root)!==assignment.worktree)throw new Error('Assignment belongs to another worktree');
 for(const key of ['by','reference','reason'])assertText(decision[key],'cancellation '+key);
 if(assignment.schemaVersion===2){
  const history=inspectAssignment(root,assignment),key=sha256(JSON.stringify(decision));
  const head=history.head;
  const prior=history.events.find(event=>event.requestId==='cancel-'+key);
  const event=await recordAssignmentEvent(root,assignment,{state:'cancel-requested',attemptId:head?.attemptId??'undispatched',requestId:'cancel-'+key,expectedEvent:prior?prior.previous:head?.sha256??null,decision});
  return event.cancellation;
 }
 await requireWritableWorkspace(root);
 return immutableJson(root,cancellationPath(assignment),{schemaVersion:1,kind:'hamon-assignment-cancellation',assignmentId:assignment.id,assignmentSha256:assignment.sha256,by:decision.by,reference:decision.reference,reason:decision.reason});
}

async function main([action,path,second]){
 const {root,input}=loadWorkerRequest(path);
 if(action==='inspect'&&!second)return inspectAssignment(root,input.assignment??input);
 if(action==='record'&&second)return recordAssignmentEvent(root,input.assignment??input,repoJson(root,second));
 if(action==='prepare'&&!second)return prepareDelegation(root,input);
 if(action==='verify'&&second)return verifyDelegationResult(root,input.assignment??input,repoJson(root,second));
 if(action==='cancel'&&second)return cancelDelegation(root,input.assignment??input,repoJson(root,second));
 throw new Error('Use delegation.mjs prepare REQUEST | inspect ASSIGNMENT | record ASSIGNMENT EVENT | verify ASSIGNMENT RESULT | cancel ASSIGNMENT DECISION');
}
if(process.argv[1]&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;});
