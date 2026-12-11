import {realpathSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {previewCollector,registerCollector,verifyCollectorCapture,wholeProof} from './delegation-collector.mjs';
export {previewCollector,registerCollector};
import {isDeepStrictEqual} from 'node:util';
import {assertText,repoJson,sha256,verifyProof} from '../../overdrive/scripts/repo-evidence.mjs';
import {immutableJson} from '../../overdrive/scripts/requirements-evidence.mjs';
import {canonicalWorkspacePath} from '../../overdrive/scripts/workspace-paths.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';
import {resourceLocation} from './delegation-instructions.mjs';
import {inspectMapping} from './delegation-onboarding.mjs';

const folder='.hamon/coordination/workers/observations/';
const statuses=['configured','observed-native','fixture','unknown','unsupported'];
const coveredTools={codex:['apply_patch'],'claude-code':['Edit','Write','NotebookEdit'],hermes:['write_file','patch']};

export async function recordCapabilityObservation(root,input){
 await requireWritableWorkspace(root);
 if(!statuses.includes(input.status))throw new Error('Unknown capability observation status');
 if(input.capture)verifyProof(root,input.capture);
 if(input.status==='observed-native'&&!input.capture)throw new Error('Native observation needs a captured child receipt');
 const record={schemaVersion:1,kind:'hamon-capability-observation',status:input.status,capture:input.capture??null};
 if(input.status==='observed-native'){
  record.collector=input.collector;record.signature=input.signature;
  verifyCollectorCapture(root,record);
 }
 return immutableJson(root,folder+sha256(JSON.stringify(record))+'.json',record);
}

function nativeActor(harness,event){
 let sessionId,agentId;
 if(harness==='codex'&&event?.type==='session_meta'){
  const p=event.payload,spawn=p?.source?.subagent?.thread_spawn;
  if(!spawn||p.parent_thread_id!==p.session_id||spawn.parent_thread_id!==p.session_id||p.id===p.session_id)throw new Error('Native child rollout parent identity differs');
  sessionId=p.session_id;agentId=p.id;
 }else if(['codex','claude-code'].includes(harness)&&event?.hook_event_name==='PreToolUse'){
  sessionId=event.session_id;agentId=event.agent_id;
 }else if(harness==='oh-my-pi'&&event?.event?.type==='tool_call'){
  if(event.agent?.kind!=='sub'||!Number.isSafeInteger(event.agent.depth)||event.agent.depth<1||!event.agent.parentId||event.agent.id===event.agent.parentId)throw new Error('Native child agent callback required');
  sessionId=event.sessionId;agentId=event.agent.id;
 }else if(harness==='hermes'&&event?.hook==='pre_tool_call'){
  sessionId=event.session_id;agentId=event.task_id;
 }
 assertText(sessionId,'native child session');assertText(agentId,'native child agent');
 return {harness,sessionId,agentId};
}

function selectedMapping(root,a,receipt){
 const {scope,context,worker,backend}=a.executor;
 if(!/^[a-z0-9_-]+$/i.test(scope))throw new Error('Invalid mapping scope');
 const mapping=inspectMapping(root,a.route.harness,a.route.profile,scope);
 if(mapping.status==='conflict')throw new Error('Selected worker mapping conflicts');
 if(!mapping.record)return;
 const configured=mapping.record.mapping;
 const role=a.role==='operator'?configured.operations:configured.workers[a.role];
 if(!role||role.status==='unsupported')throw new Error('Selected role is unsupported');
 if(role.worker!==worker||role.context&&role.context!==context||configured.backend&&configured.backend.implementation!==backend)
  throw new Error('Observed executor differs from selected worker mapping');
 if(role.skills?.some(name=>!receipt.instructions?.some(item=>item.name===name)))throw new Error('Mapped skill exposure missing');
}

function terminalObserved(receipt,root){
 if(!receipt.terminalReceipt)return false;
 const data=JSON.parse(wholeProof(root,receipt.terminalReceipt,'native stop receipt'));
 // Native close/stop evidence must identify this child. A normal text result
 // or a cancellation request does not show that it stopped executing.
 if(receipt.route.harness==='codex')return data.tool==='close_agent'&&(data.arguments?.target??data.arguments?.id)===receipt.nativeHandle&&
  ['shutdown','completed','errored'].some(key=>data.response?.previous_status===key||Object.hasOwn(data.response?.previous_status??{},key));
 if(receipt.route.harness==='hermes'){
  const launch=JSON.parse(wholeProof(root,receipt.launchReceipt,'native launch receipt')),start=launch.raw,result=data.nativeResult;
  return data.event==='subagent_stop'&&start?.event==='subagent_start'&&start.child_session_id===receipt.nativeHandle&&start.child_subagent_id===receipt.event?.task_id&&
   typeof start.parent_session_id==='string'&&start.parent_session_id.length>0&&data.parent_session_id===start.parent_session_id&&data.child_session_id===receipt.nativeHandle&&
   data.child_status==='completed'&&result?.status==='completed'&&result.exit_reason==='completed'&&result.truncated===false&&typeof data.child_summary==='string'&&data.child_summary.length>0&&result.summary===data.child_summary;
 }
 if(receipt.route.harness==='claude-code'){
  const e=data.event,notification=data.notification;
  if(e?.hook_event_name!=='SubagentStop'||e.agent_id!==receipt.nativeHandle||e.agent_id!==receipt.event?.agent_id||e.session_id!==receipt.event?.session_id||typeof e.last_assistant_message!=='string'||!e.last_assistant_message||typeof notification!=='string')return false;
  // A stop hook fires before completion and may be blocked. Require the host's
  // later completed task notification for exactly this child and result.
  return [...notification.matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)].some(([,block])=>{
   const field=name=>block.match(new RegExp('<'+name+'>([\\s\\S]*?)<\\/'+name+'>'))?.[1];
   return field('task-id')===e.agent_id&&field('status')==='completed'&&field('result')===e.last_assistant_message;
  });
 }
 return false;
}

function verifyExposure(root,skill,receipt,actor){
 const value=receipt.instructions?.find(item=>item.name===skill.name);
 const digest=skill.source?.sha256??skill.sha256;
 if(!digest||value?.sha256!==digest||!value.exposure)throw new Error('Required child instruction exposure missing');
 const data=JSON.parse(wholeProof(root,value.exposure,'instruction exposure'));
 const observed=nativeActor(actor.harness,data.event);
 if(!isDeepStrictEqual(actor,observed)||typeof data.content!=='string'||sha256(data.content)!==digest)
  throw new Error('Child instruction exposure content/actor differs');
 if(data.source==='child-read'){
  const suffix=skill.path??'skills/'+skill.name+'/SKILL.md';
  const matchesPath=data.path===suffix||skill.source&&canonicalWorkspacePath(data.path)===canonicalWorkspacePath(skill.source.path)||
   data.path===resourceLocation(root,skill.source?skill:{...skill,bundle:true,path:suffix});
  if(actor.harness==='codex'&&(data.event.type==='session_meta'||data.event.tool_name==='Bash')){
   const call=data.call?.type==='response_item'?data.call.payload:null,output=data.output?.type==='response_item'?data.output.payload:null;
   const command=call?.type==='function_call'?JSON.parse(call.arguments)?.cmd:null;
   const quote=String.fromCharCode(39),shellPath=quote+data.path.replaceAll(quote,quote+'\\'+quote+quote)+quote;
   const commands=[`cat ${shellPath}`,`cat -- ${shellPath}`,`cat ${data.path}`,`cat ${JSON.stringify(data.path)}`,`cat -- ${data.path}`,`cat -- ${JSON.stringify(data.path)}`];
   if(!matchesPath||call?.type!=='function_call'||call.name!=='exec_command'||!commands.includes(command)||data.event.tool_name==='Bash'&&data.event.tool_input?.command!==command||typeof call.call_id!=='string'||output?.type!=='function_call_output'||output.call_id!==call.call_id||typeof output.output!=='string'||!output.output.includes(data.content))throw new Error('Correlated child instruction read output missing');
  }else if(!matchesPath||!['Read','read_file','read','exec_command'].includes(data.event.tool_name))throw new Error('Child instruction read path/tool differs');
 }else if(data.source==='provider-instructions'){
  const blocks=[data.request?.instructions,...(data.request?.messages??[]).filter(m=>['system','developer'].includes(m.role)).map(m=>m.content)];
  if(!blocks.some(block=>typeof block==='string'&&block.includes(data.content)))throw new Error('Provider request omitted child instruction text');
 }else throw new Error('Unknown child instruction exposure source');
}

function verifyLaunch(root,capture,actor,action,challenge){
 if(action!=='dispatch'&&(!challenge||challenge!==capture.launchRequestId))throw new Error('Native launch challenge differs');
 const launch=JSON.parse(wholeProof(root,capture.launchReceipt,'native launch receipt'));
 for(const key of ['launchRequestId','nativeHandle','attemptId','assignmentSha256','contextSha256']){
  assertText(capture[key],'native launch '+key);
  if(launch[key]!==capture[key])throw new Error('Native launch receipt differs: '+key);
 }
 if(launch.agentId!==actor.agentId||launch.sessionId!==actor.sessionId)throw new Error('Native launch child actor differs');
}

// Linux mountinfo reports per-mount permissions in field six. A read-only
// parent alone is insufficient if a child can reach a writable nested mount.
function readOnlyMount(mountInfo,worktree){
 if(typeof mountInfo!=='string')return false;
 const mounts=[];
 for(const row of mountInfo.trim().split('\n')){
  const fields=row.split(' ');
  if(fields.length<10||!fields.includes('-'))return false;
  const path=fields[4].replace(/\\([0-7]{3})/g,(_,code)=>String.fromCharCode(parseInt(code,8)));
  mounts.push({path,readOnly:fields[5].split(',').includes('ro')&&!fields[5].split(',').includes('rw')});
 }
 return mounts.some(m=>m.path===worktree)&&mounts.filter(m=>m.path===worktree||m.path.startsWith(worktree+'/')).every(m=>m.readOnly);
}

function closedReadTools(permission,capture,harness){
 const allowed={'claude-code':['Read','Glob','Grep'],hermes:['read_file'],'oh-my-pi':['read']}[harness];
 if(!allowed||permission.source!=='child-effective-tools'||!Array.isArray(permission.request?.tools))return false;
 const native=permission.request.tools.map(tool=>{
  // Claude messages contain tool definitions directly. Hermes providers may
  // expose OpenAI-style function definitions on their child request.
  if(['hermes','oh-my-pi'].includes(harness)&&tool.type==='function'&&tool.function?.parameters?.type==='object')return tool.function.name;
  if(harness==='claude-code'&&tool.input_schema?.type==='object')return tool.name;
  return null;
 });
 return native.length>0&&native.every(name=>allowed.includes(name))&&
  isDeepStrictEqual([...native].sort(),[...capture.tools].sort());
}

function verifyNonwritingPermissions(root,assignment,capture,actor){
 const allowed=assignment.action==='verify'?['read','verify']:['read'];
 if(capture.actions.some(action=>!allowed.includes(action)))throw new Error('Child has a write grant or other incompatible action');
 const permission=JSON.parse(wholeProof(root,capture.permissionsReceipt,'child permissions'));
 if(permission.worktree!==capture.worktree||!isDeepStrictEqual(nativeActor(actor.harness,permission.event),actor))
  throw new Error('Child permissions apply to another worktree or actor');
 const sandbox=actor.harness==='codex'&&permission.source==='codex-effective-sandbox'&&permission.policy?.type==='read-only';
 const mount=permission.source==='child-mountinfo'&&readOnlyMount(permission.mountInfo,permission.worktree);
 const restrictedReader=assignment.action==='read'&&closedReadTools(permission,capture,actor.harness);
 if(!sandbox&&!mount&&!restrictedReader)throw new Error('No observed read-only worktree permissions for this child');
}

function measuredHookCoverage(root,capture,actor){
 const refs=capture.hookReceipts??(capture.hookReceipt?[capture.hookReceipt]:[]);
 if(!Array.isArray(refs)||!refs.length)throw new Error('A native child hook receipt is required');
 const available=coveredTools[actor.harness]??[];
 const measured=new Set();
 for(const ref of refs){
  const probe=JSON.parse(wholeProof(root,ref,'native hook denial'));
  const child=nativeActor(actor.harness,probe.event),tool=probe.event.tool_name;
  const decision=actor.harness==='hermes'?probe.response?.action==='block':probe.response?.hookSpecificOutput?.permissionDecision==='deny';
  const reason=actor.harness==='hermes'?probe.response?.message:probe.response?.hookSpecificOutput?.permissionDecisionReason;
  if(!reason?.startsWith('Overdrive: Delegated writer')||!isDeepStrictEqual(child,actor)||!available.includes(tool)||!capture.tools.includes(tool)||!decision)
   throw new Error('Missing observed child covered tool denial');
  measured.add(tool);
 }
 if(capture.tools.some(tool=>available.includes(tool)&&!measured.has(tool)))throw new Error('Missing measured child coverage for an exposed structured mutation tool');
 return [...measured].sort();
}

export async function validateCapabilities(root,assignment,reference,{action,attemptId,nativeHandle,launchRequestId,resultSha256}={}){
 if(!['dispatch','ready','result','terminal'].includes(action))throw new Error('Unsupported capability admission action');
 if(!reference||reference.begin!==undefined||reference.end!==undefined)throw new Error('Expected full capability observation reference');
 const record=JSON.parse(verifyProof(root,reference));
 if(record.schemaVersion!==1||record.kind!=='hamon-capability-observation'||
    canonicalWorkspacePath(reference.path)!==folder+sha256(JSON.stringify(record))+'.json')throw new Error('Invalid capability observation reference');
 if(record.status!=='observed-native')throw new Error('An observed-native receipt is required');
 const capture=verifyCollectorCapture(root,record);
 if(capture.worktree!==realpathSync(root)||capture.worktree!==assignment.worktree||capture.role!==assignment.role||
    action!=='dispatch'&&(capture.assignmentSha256!==assignment.sha256||capture.contextSha256!==assignment.contextSha256))throw new Error('Captured assignment context/worktree differs');
 if(!isDeepStrictEqual(capture.route,assignment.route))throw new Error('Captured executor route/profile differs');
 for(const key of ['scope','worker','context','backend','version'])assertText(assignment.executor?.[key],'executor '+key);
 if(!isDeepStrictEqual(capture.executor,assignment.executor))throw new Error('Captured executor differs');
 const actor=nativeActor(assignment.route.harness,capture.event);
 assertText(capture.nativeHandle,'native handle');assertText(capture.attemptId,'native attempt');
 const childHandle=actor.harness==='hermes'?actor.sessionId:actor.agentId;
 if(capture.nativeHandle!==childHandle||nativeHandle&&nativeHandle!==capture.nativeHandle||
    action!=='dispatch'&&attemptId&&attemptId!==capture.attemptId)throw new Error('Native attempt/handle mismatch');
 verifyLaunch(root,capture,actor,action,launchRequestId);
 if(action==='terminal'){
  if(!terminalObserved(capture,root))throw new Error('Native terminal stop/drain receipt required');
  return {nativeActor:actor,nativeHandle:capture.nativeHandle,attemptId:capture.attemptId,terminal:true};
 }
 if(!Array.isArray(capture.definitions)||!capture.definitions.length)throw new Error('Missing worker definition proofs');
 for(const ref of capture.definitions)wholeProof(root,ref,'worker definition');
 if(!Array.isArray(capture.tools)||!capture.tools.length||!Array.isArray(capture.actions)||!capture.actions.includes(assignment.action))
  throw new Error('Effective child tools/actions missing');
 if(assignment.action!=='write')verifyNonwritingPermissions(root,assignment,capture,actor);
 for(const item of capture.tools)assertText(item,'effective tool');
 for(const skill of assignment.instructionManifest?.resources??assignment.skills)verifyExposure(root,skill,capture,actor);
 selectedMapping(root,assignment,capture);
 if(action==='result'){
  const envelope=JSON.parse(wholeProof(root,capture.resultReceipt,'native result'));
  if(!envelope.result||['nativeHandle','attemptId','launchRequestId'].some(key=>envelope[key]!==capture[key])||
     sha256(JSON.stringify(envelope.result))!==resultSha256)throw new Error('Native result envelope or result digest differs');
 }
 const measured=assignment.action==='write'?measuredHookCoverage(root,capture,actor):[];
 const terminal=terminalObserved(capture,root);
 return {nativeActor:actor,nativeHandle:capture.nativeHandle,attemptId:capture.attemptId,terminal,coveredTools:measured};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [command,path,confirmed,...extra]=process.argv.slice(2),root=realpathSync('.');
  if(extra.length||!path)throw new Error('Use collector-preview INPUT.json, collector-register INPUT.json CONFIRMATION, or record INPUT.json');
  const input=repoJson(root,path);
  let result;
  if(command==='collector-preview'&&!confirmed)result=previewCollector(root,input);
  else if(command==='collector-register'&&confirmed)result=await registerCollector(root,input,confirmed);
  else if(command==='record'&&!confirmed)result=await recordCapabilityObservation(root,input);
  else throw new Error('Invalid capability command or confirmation');
  console.log(JSON.stringify(result,null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
