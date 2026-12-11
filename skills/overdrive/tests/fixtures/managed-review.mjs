import {generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {immutableJson} from '../../scripts/requirements-evidence.mjs';
import {prepareDelegation,recordAssignmentEvent} from '../../../spin/scripts/delegation.mjs';
import {previewCollector,registerCollector,recordCapabilityObservation} from '../../../spin/scripts/delegation-capabilities.mjs';
import {resourceBytes} from '../../../spin/scripts/delegation-instructions.mjs';

// Signed synthetic native envelopes exercise the complete lifecycle in a test workspace.
export async function managedReview(root,{work,stage,domain,lens,findings,id='review1',role='reviewer',proposals,sources=[],independentOf,implement}){
 const route={mode:'local',harness:'codex',profile:'default',provider:'fixture',model:'fixture'};
 const writer=role==='implementer',action=writer?'write':'read';
 const executor={worker:role,context:'fresh',backend:'native',scope:'local',version:'fixture'};
 const {assignment:a}=prepareDelegation(root,{id,route,executor,work,stage,domain,role,action,...(writer?{paths:['src/report.mjs']}:{}),lenses:lens?[lens]:[],...(independentOf?{independentOf}:{}),
  skills:[writer?'overdrive-implement':role==='author'?'hamon-specify':domain+'-review'],assignment:'Review current evidence',stop:'Return your review',maxInputBytes:32000,sources});
 const actor='child-'+id,attemptId='attempt',event={hook_event_name:'PreToolUse',session_id:'parent',agent_id:actor,tool_name:'read_file'};
 const save=(id,value)=>immutableJson(root,'.hamon/evidence/test-review/'+a.id+'/'+id+'.json',value);
 const def=await save('definition',{fixture:true}),{publicKey,privateKey}=generateKeyPairSync('ed25519');
 const config={id:'test-'+id,purpose:'native',publicKey:publicKey.export({format:'pem',type:'spki'}),worktree:root,route,executor,definitionPaths:[def.path]};
 const collector=await registerCollector(root,config,previewCollector(root,config).preview);
 const permissionsReceipt=await save('permissions',{source:'codex-effective-sandbox',event,worktree:root,policy:{type:'read-only'}});
 const instructions=await Promise.all(a.instructionManifest.resources.map(async(resource,i)=>({name:resource.name,sha256:resource.sha256,
  exposure:await save('instruction-'+i,{source:'child-read',event,path:resource.path,content:resourceBytes(root,resource).toString('utf8')})})));
 let head;
 const advance=async(state,extra={})=>head=await recordAssignmentEvent(root,a,{state,attemptId,requestId:state,expectedEvent:head?.sha256??null,...extra});
 async function capture(id,result){
  const launchRequestId=head?.launchRequestId??'probe',envelope={attemptId,nativeHandle:actor,launchRequestId};
  const launch={...envelope,assignmentSha256:a.sha256,contextSha256:a.contextSha256};
  const capture=await save('capture-'+id,{...launch,worktree:root,role:a.role,route,executor,definitions:[def],event,tools:writer?['apply_patch']:['read_file'],actions:[action],permissionsReceipt,instructions,
   ...(writer?{hookReceipt:await save('hook',{event:{...event,tool_name:'apply_patch'},response:{hookSpecificOutput:{permissionDecision:'deny',permissionDecisionReason:'Overdrive: Delegated writer synthetic denial'}}})}:{}),
   ...(writer&&result?{terminalReceipt:await save('stopped',{tool:'close_agent',arguments:{id:actor},response:{previous_status:{completed:'fixture'}}})}:{}),
   launchReceipt:await save('launch-'+launchRequestId,{...launch,agentId:actor,sessionId:event.session_id}),
   ...(result?{resultReceipt:await save('result',{...envelope,result})}:{})});
  const signature=sign(null,readFileSync(join(root,capture.path)),privateKey).toString('base64');
  return recordCapabilityObservation(root,{status:'observed-native',collector,capture,signature});
 }
 await advance('prepared');
 await advance('dispatch-intent',{observation:await capture('probe')});
 await advance('dispatched',{nativeHandle:actor});
 await advance('ready',{observation:await capture('ready')});
 const result={schemaVersion:2,assignmentId:a.id,assignmentSha256:a.sha256,workerId:actor,outcome:'completed',summary:'Review complete',
  ...(a.candidate?{candidate:a.candidate}:{}),evidence:[],payload:role==='author'?{proposals,limitations:[]}:{assessedLenses:[lens],limitations:[],findings,...(independentOf?{independentOf}:{})}};
 if(writer)Object.assign(result,await implement(a));
 await advance('returned',{result,observation:await capture('result',result)});
 const verified=await advance('verified');
 return {assignment:a,verified,result:verified.result,advance};
}
