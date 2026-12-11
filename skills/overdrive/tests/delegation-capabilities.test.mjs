import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, realpathSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {proof,sha256} from '../scripts/repo-evidence.mjs';
import {specialistRoles} from '../../spin/scripts/delegation-harnesses.mjs';

import * as api from '../../spin/scripts/delegation-capabilities.mjs';

// These signed synthetic captures test admission. They never qualify a harness.
test('only fresh selected native capabilities admit a worker', async t => {
 const root=realpathSync(mkdtempSync(join(tmpdir(),'capability-')));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'.hamon'));writeFileSync(join(root,'.hamon/workspace.json'),'{"schemaVersion":4}');
 writeFileSync(join(root,'agent.md'),'worker definition');
 const executor={backend:'native',version:'0.164',worker:'reader',context:'fresh',scope:'local'};
 const route={mode:'local',harness:'codex',profile:'default',provider:'openai',model:'model'};
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const key=publicKey.export({type:'spki',format:'pem'});
 async function register(id,selection=route,purpose='native'){
  const request={id,purpose,publicKey:key,route:selection,executor,worktree:root,definitionPaths:['agent.md']};
  const {preview}=await api.previewCollector(root,request);
  await assert.rejects(()=>api.registerCollector(root,request,'wrong'),/confirmation/);
  return api.registerCollector(root,request,preview);
 }
 const collector=await register('test-collector');
 const content='instruction text';
 const assignment={sha256:'a'.repeat(64),contextSha256:'b'.repeat(64),role:'reviewer',action:'read',worktree:root,skills:[{name:'spin',sha256:sha256(content)}],route,executor};
 const capture={executor,route,role:'reviewer',worktree:root,contextSha256:assignment.contextSha256,assignmentSha256:assignment.sha256,
  definitions:[proof(root,'agent.md')],actions:['read'],tools:['read_file'],instructions:[{name:'spin',sha256:sha256(content)}],
  nativeHandle:'child-1',attemptId:'attempt-1',event:{hook_event_name:'PreToolUse',agent_id:'child-1',session_id:'parent',tool_name:'read_file'}};
 const expose=(event,filename)=>{
  writeFileSync(join(root,filename),JSON.stringify({source:'child-read',event:{...event,tool_name:'read_file'},path:'skills/spin/SKILL.md',content}));
  return proof(root,filename);
 };
 writeFileSync(join(root,'permissions.json'),JSON.stringify({source:'codex-effective-sandbox',event:capture.event,worktree:root,policy:{type:'read-only'}}));
 capture.permissionsReceipt=proof(root,'permissions.json');
 capture.instructions[0].exposure=expose(capture.event,'instruction.json');
 const launchRequestId='native-launch-request';
 capture.launchRequestId=launchRequestId;
 writeFileSync(join(root,'launch.json'),JSON.stringify({launchRequestId,nativeHandle:capture.nativeHandle,attemptId:capture.attemptId,assignmentSha256:assignment.sha256,contextSha256:assignment.contextSha256,sessionId:'parent',agentId:'child-1'}));
 capture.launchReceipt=proof(root,'launch.json');
 writeFileSync(join(root,'receipt.json'),JSON.stringify(capture));
 const input={status:'observed-native',capture:proof(root,'receipt.json')};
 const signature=path=>sign(null,readFileSync(join(root,path)),privateKey).toString('base64');
 await assert.rejects(()=>api.recordCapabilityObservation(root,input),/collector/);
 await assert.rejects(()=>api.recordCapabilityObservation(root,{...input,collector,signature:'bad'}),/signature/);
 const record=await api.recordCapabilityObservation(root,{...input,collector,signature:signature('receipt.json')});
 const validate=(a=assignment,r=record)=>api.validateCapabilities(root,a,r,{action:'dispatch'});
 async function withCapture(changes,keyRef=collector){
  const name='receipt-'+Object.keys(changes).join('-')+'.json';
  writeFileSync(join(root,name),JSON.stringify({...capture,...changes}));
  return api.recordCapabilityObservation(root,{status:'observed-native',capture:proof(root,name),collector:keyRef,signature:signature(name)});
 }
 await t.test('bind selected executor and distinguish a preflight probe from current child',async ()=>{
  assert.equal((await validate()).nativeActor.agentId,'child-1');
  for(const status of ['fixture','configured','unknown','unsupported']){
   const ref=await api.recordCapabilityObservation(root,{...input,status});
   await assert.rejects(()=>validate(assignment,ref),/observed-native/);
  }
  for(const [key,value] of [['worker','other'],['context','inherit'],['version','0']]){
   await assert.rejects(()=>validate({...assignment,executor:{...executor,[key]:value}}),/executor/);
  }
  await assert.rejects(()=>validate({...assignment,route:{...route,profile:'other'}}),/route/);
  const differentTask={...assignment,sha256:'d'.repeat(64),contextSha256:'e'.repeat(64)};
  assert.equal((await validate(differentTask)).nativeHandle,'child-1');
  await assert.rejects(()=>api.validateCapabilities(root,differentTask,record,{action:'ready',attemptId:'attempt-1'}),/context/);
  await assert.rejects(()=>api.validateCapabilities(root,assignment,record,{action:'ready',attemptId:'attempt-1',launchRequestId:'unrelated'}),/launch/);
 });
 await t.test('require native collector, registered definitions and same-child exposure',async ()=>{
  const rootEntry={...assignment.skills[0],path:'skills/spin/SKILL.md',bundle:true};
  const missingReference={name:'skills/spin/references/operations.md',path:'skills/spin/references/operations.md',bundle:true,sha256:sha256('Missing reference')};
  await assert.rejects(()=>validate({...assignment,instructionManifest:{schemaVersion:1,resources:[rootEntry,missingReference]}}),/exposure/);
  const fixtureCollector=await register('fixture-collector',route,'fixture');
  await assert.rejects(async()=>validate(assignment,await withCapture({},fixtureCollector)),/fixture|native collector/);
  writeFileSync(join(root,'README.md'),'not the selected definition');
  await assert.rejects(async()=>validate(assignment,await withCapture({definitions:[proof(root,'README.md')]})),/definition/);
  await assert.rejects(async()=>validate(assignment,await withCapture({instructions:[{name:'spin',sha256:sha256(content)}]})),/exposure/);
 });
 await t.test('read/verify require measured nonproduction write restrictions',async ()=>{
  for(const action of ['read','verify']){
   const task={...assignment,action};
   await assert.rejects(async()=>validate(task,await withCapture({actions:[action,'write']})),/write grant/);
   await assert.rejects(async()=>validate(task,await withCapture({actions:[action],permissionsReceipt:null})),/permission/);
   assert.ok((await validate(task,await withCapture({actions:[action]}))).nativeActor);
  }
 });
 await t.test('Claude readers can use a measured closed native tool envelope',async ()=>{
  const selection={...route,harness:'claude-code'};
  const claudeCollector=await register('claude-reader',selection);
  const event={...capture.event,tool_name:'Read'};
  const granted=['Read','Glob','Grep'];
  async function inspect(grants,action='read'){
   const file='claude-tools.json';
   writeFileSync(join(root,file),JSON.stringify({source:'child-effective-tools',worktree:root,event,request:{tools:grants.map(name=>({name,input_schema:{type:'object'}}))}}));
   const ref=await withCapture({route:selection,event,tools:granted,actions:[action],permissionsReceipt:proof(root,file)},claudeCollector);
   return validate({...assignment,route:selection,action},ref);
  }
  assert.equal((await inspect(granted)).nativeActor.harness,'claude-code');
  await assert.rejects(()=>inspect([...granted,'Bash']),/read-only/);
  await assert.rejects(()=>inspect(['Read','Glob','Custom']),/read-only/);
  await assert.rejects(()=>inspect(granted,'verify'),/read-only/);
 });
 await t.test('reject substituted output from the same native actor',async ()=>{
  const result={summary:'original',workerId:'child-1'};
  writeFileSync(join(root,'native-result.json'),JSON.stringify({result,nativeHandle:capture.nativeHandle,attemptId:capture.attemptId,launchRequestId}));
  const resultRef=await withCapture({resultReceipt:proof(root,'native-result.json')});
  const resultAdmission={action:'result',attemptId:capture.attemptId,launchRequestId,nativeHandle:capture.nativeHandle};
  assert.equal((await api.validateCapabilities(root,assignment,resultRef,{...resultAdmission,resultSha256:sha256(JSON.stringify(result))})).nativeActor.agentId,'child-1');
  await assert.rejects(()=>api.validateCapabilities(root,assignment,resultRef,{...resultAdmission,resultSha256:sha256(JSON.stringify({...result,summary:'changed'}))}),/result/);
 });
 await t.test('require delegated ownership denial from the same Codex child',async ()=>{
  const write={...assignment,action:'write'};
  const writeCaps={tools:['apply_patch'],actions:['write']};
  await assert.rejects(()=>validate(write,record),/actions/);
  const missing=await withCapture(writeCaps);
  await assert.rejects(()=>validate(write,missing),/receipt/i);
  const event={...capture.event,tool_name:'apply_patch'};
  const probe=(reason,child)=>({event:{...event,agent_id:child},response:{hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:reason}}});
  for(const [reason,child,pass] of [['other hook','child-1',false],['Overdrive: inactive','child-1',false],['Overdrive: Delegated writer requires the active native child identity','wrong',false],['Overdrive: Delegated writer requires the active native child identity','child-1',true]]){
   writeFileSync(join(root,'hook.json'),JSON.stringify(probe(reason,child)));
   const ref=await withCapture({...writeCaps,event,hookReceipt:proof(root,'hook.json')});
   if(pass)assert.equal((await validate(write,ref)).nativeActor.agentId,'child-1');
   else await assert.rejects(()=>validate(write,ref),/denial/);
  }
 });
 await t.test('OMP reader needs an actual subagent callback and closed read-only child tools',async ()=>{
  const selection={...route,harness:'oh-my-pi'},key=await register('omp-reader',selection);
  const event={event:{type:'tool_call',toolName:'read',toolCallId:'omp-call',input:{path:'SKILL.md'}},agent:{kind:'sub',id:'child-1',name:'reader',depth:1,parentId:'Main'},sessionId:'omp-child-session'};
  const launchReceipt=(()=>{writeFileSync(join(root,'omp-launch.json'),JSON.stringify({launchRequestId,nativeHandle:'child-1',attemptId:capture.attemptId,assignmentSha256:assignment.sha256,contextSha256:assignment.contextSha256,agentId:'child-1',sessionId:'omp-child-session'}));return proof(root,'omp-launch.json');})();
  writeFileSync(join(root,'omp-exposure.json'),JSON.stringify({source:'provider-instructions',event,content,request:{messages:[{role:'system',content}]}}));
  async function inspect(tools=['read'],child=event){
   writeFileSync(join(root,'omp-permissions.json'),JSON.stringify({source:'child-effective-tools',worktree:root,event:child,request:{tools:tools.map(name=>({type:'function',function:{name,parameters:{type:'object'}}}))}}));
   const ref=await withCapture({route:selection,event:child,tools,actions:['read'],launchReceipt,permissionsReceipt:proof(root,'omp-permissions.json'),instructions:[{name:'spin',sha256:sha256(content),exposure:proof(root,'omp-exposure.json')}]},key);
   return validate({...assignment,route:selection},ref);
  }
  assert.equal((await inspect()).nativeActor.sessionId,'omp-child-session');
  await assert.rejects(()=>inspect(['read','report_issue']),/read-only/);
  await assert.rejects(()=>inspect(['read'],{...event,agent:{...event.agent,kind:'main'}}),/child|agent/i);
 });
 await t.test('bind Hermes child session and measure each exposed mutation tool',async ()=>{
  const hermesRoute={...route,harness:'hermes'};
  const hermesEvent={hook:'pre_tool_call',session_id:'child-session',task_id:'child-task',tool_name:'read_file'};
  writeFileSync(join(root,'hermes-launch.json'),JSON.stringify({launchRequestId,nativeHandle:'child-session',attemptId:capture.attemptId,assignmentSha256:assignment.sha256,contextSha256:assignment.contextSha256,sessionId:'child-session',agentId:'child-task'}));
  writeFileSync(join(root,'hermes-permissions.json'),JSON.stringify({source:'child-mountinfo',event:hermesEvent,worktree:root,mountInfo:'1 0 1:1 / / rw - ext4 /dev/root rw\n2 1 1:2 / '+root+' ro - ext4 /dev/data rw\n'}));
  const hermesInput={permissionsReceipt:proof(root,'hermes-permissions.json'),launchReceipt:proof(root,'hermes-launch.json'),route:hermesRoute,event:hermesEvent,nativeHandle:'child-session',instructions:[{name:'spin',sha256:sha256(content),exposure:expose(hermesEvent,'hermes-instruction.json')}]};
  const hc=await register('hermes-collector',hermesRoute);
  const rawStart={event:'subagent_start',parent_session_id:'parent-hermes',child_session_id:'child-session',child_subagent_id:'child-task'};
  writeFileSync(join(root,'hermes-launch.json'),JSON.stringify({launchRequestId,nativeHandle:'child-session',attemptId:capture.attemptId,assignmentSha256:assignment.sha256,contextSha256:assignment.contextSha256,sessionId:'child-session',agentId:'child-task',raw:rawStart}));
  hermesInput.launchReceipt=proof(root,'hermes-launch.json');
  const stop={event:'subagent_stop',parent_session_id:'parent-hermes',child_session_id:'child-session',child_status:'completed',child_summary:'exact',nativeResult:{status:'completed',exit_reason:'completed',truncated:false,summary:'exact'}};
  const terminalCheck=async value=>{writeFileSync(join(root,'hermes-stop.json'),JSON.stringify(value));return api.validateCapabilities(root,{...assignment,route:hermesRoute},await withCapture({...hermesInput,terminalReceipt:proof(root,'hermes-stop.json')},hc),{action:'terminal',attemptId:capture.attemptId,launchRequestId,nativeHandle:'child-session'});};
  assert.equal((await terminalCheck(stop)).terminal,true);
  for(const bad of [{...stop,child_session_id:'other'},{...stop,parent_session_id:'other'},{...stop,nativeResult:{...stop.nativeResult,summary:'other'}},{...stop,nativeResult:{...stop.nativeResult,truncated:true}}])await assert.rejects(()=>terminalCheck(bad),/terminal/);

  const hermes=await withCapture(hermesInput,hc);
  assert.equal((await validate({...assignment,route:hermesRoute},hermes)).nativeActor.sessionId,'child-session');
  writeFileSync(join(root,'nested-rw.json'),JSON.stringify({source:'child-mountinfo',event:hermesEvent,worktree:root,mountInfo:'1 0 1:1 / '+root+' ro - ext4 /dev/root rw\n2 1 1:2 / '+root+'/src rw - ext4 /dev/data rw\n'}));
  const unsafeMount=await withCapture({...hermesInput,permissionsReceipt:proof(root,'nested-rw.json')},hc);
  await assert.rejects(()=>validate({...assignment,route:hermesRoute},unsafeMount),/read-only worktree/);
  const hermesWrite={...assignment,route:hermesRoute,action:'write'};
  const hookRef=tool=>{
   const file='hermes-deny-'+tool+'.json';
   writeFileSync(join(root,file),JSON.stringify({event:{...hermesEvent,tool_name:tool},response:{action:'block',message:'Overdrive: Delegated writer requires the active native child identity'}}));
   return proof(root,file);
  };
  const hermesWriteInput={...hermesInput,actions:['write'],tools:['write_file','patch'],hookReceipt:hookRef('write_file')};
  await assert.rejects(async()=>validate(hermesWrite,await withCapture(hermesWriteInput,hc)),/coverage/);
  const measured=await validate(hermesWrite,await withCapture({...hermesWriteInput,hookReceipts:[hookRef('write_file'),hookRef('patch')]},hc));
  assert.deepEqual(measured.coveredTools,['patch','write_file']);
 });
 await t.test('block unsupported mapping and stale definitions while allowing confirmed native stop',async ()=>{
  writeFileSync(join(root,'closed.json'),JSON.stringify({tool:'close_agent',arguments:{id:capture.nativeHandle},response:{previous_status:{completed:'finished'}}}));
  const terminal=await withCapture({terminalReceipt:proof(root,'closed.json')});
  const workers=Object.fromEntries(specialistRoles.map(role=>[role,{status:'unsupported',reason:'disabled'}]));
  writeFileSync(join(root,'.hamon/coordination/workers/codex-local.mapping.json'),JSON.stringify({schemaVersion:1,kind:'hamon-worker-mapping',agent:'codex',profile:'default',scope:'local',adapterVersion:1,mapping:{schemaVersion:1,workers}}));
  await assert.rejects(()=>validate(),/unsupported/);
  writeFileSync(join(root,'agent.md'),'changed');
  await assert.rejects(()=>validate(),/Stale/);
  assert.equal((await api.validateCapabilities(root,assignment,terminal,{action:'terminal',attemptId:'attempt-1',nativeHandle:'child-1',launchRequestId})).terminal,true);
 });
});

test('verify-edit requires the retained ownership record before the milestone gate',async t=>{
 const {milestoneCommand}=await import('../scripts/milestone-cli.mjs');
 const root=realpathSync(mkdtempSync(join(tmpdir(),'lease-')));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'.hamon/runtime'),{recursive:true});
 writeFileSync(join(root,'.hamon/workspace.json'),'{"schemaVersion":4}');
 const state={milestoneId:'M1',taskId:'T1',epoch:1};
 writeFileSync(join(root,'.hamon/runtime/delegated-writer.json'),JSON.stringify({...state,state:'reserved'}));
 await assert.rejects(()=>milestoneCommand(root,['verify-edit',JSON.stringify({active:state,edit:{paths:['src/report.mjs']}})]),/delegated writer/i);
});


test('covered edit sees durable writer claim before any command repairs its missing projection',async t=>{
 const {approvedMilestoneFixture}=await import('./fixtures/milestones.mjs');
 const {startMilestoneTask}=await import('../scripts/milestone-execution.mjs');
 const {prepareDelegation,recordAssignmentEvent}=await import('../../spin/scripts/delegation.mjs');
 const {storageAbsolute}=await import('../scripts/workspace-paths.mjs');
 const {execFileSync}=await import('node:child_process');
 const {unlinkSync,existsSync}=await import('node:fs');
 const {fileURLToPath}=await import('node:url');
 const f=await approvedMilestoneFixture(t);
 await startMilestoneTask(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'start',blueprint:f.blueprint});
 const {assignment}=prepareDelegation(f.root,{id:'prepare-before-projection',work:{kind:'milestone',milestoneId:'M1',taskId:'T1'},stage:'implementation',role:'implementer',action:'write',domain:'overdrive',paths:['src/report.mjs'],skills:['overdrive-implement'],sources:[],maxInputBytes:16000,assignment:'Implement the filter',stop:'Return before Quality',route:{mode:'local',harness:'codex',profile:'default',provider:'local',model:'fixture'}});
 await recordAssignmentEvent(f.root,assignment,{state:'prepared',requestId:'prepare',attemptId:'try1',expectedEvent:null});
 const projection=storageAbsolute(f.root,'.hamon/runtime/delegated-writer.json');
 unlinkSync(projection);
 const cli=fileURLToPath(new URL('../hooks/guardrail.py',import.meta.url));
 const event={hook_event_name:'PreToolUse',cwd:f.root,tool_name:'apply_patch',tool_input:{command:'*** Begin Patch\n*** Update File: src/report.mjs\n*** End Patch'}};
 const response=JSON.parse(execFileSync('python3',['-B',cli],{cwd:f.root,input:JSON.stringify(event),encoding:'utf8'}));
 assert.match(response.hookSpecificOutput?.permissionDecisionReason??'',/delegated writer claim has no runtime projection/i);
 assert.equal(existsSync(projection),false,'hook inspection must not repair or transfer ownership');
});
