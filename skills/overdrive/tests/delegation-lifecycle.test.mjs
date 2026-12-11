import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {prepareDelegation,recordAssignmentEvent,inspectAssignment} from '../../spin/scripts/delegation.mjs';
import {storageAbsolute} from '../scripts/workspace-paths.mjs';

async function fixture(t){
 const {root,revision}=await requirementsFixture(t,{accepted:false});
 const {assignment}=prepareDelegation(root,{id:'L1',work:{kind:'requirements',revision},stage:'discover',role:'researcher',domain:'hamon',action:'read',route:{mode:'local',harness:'codex',profile:'default',provider:'local',model:'fixture'},maxInputBytes:16000,assignment:'Investigate',sources:[],skills:['hamon-discover'],stop:'Return findings'});
 return {root,assignment};
}
const first={state:'prepared',requestId:'r1',attemptId:'a1',expectedEvent:null};
test('read-only preview, durable replay, request conflicts, CAS and cancellation',async t=>{
 const {root,assignment}=await fixture(t);
 const dir=storageAbsolute(root,'.hamon/coordination/assignments/'+assignment.sha256);
 assert.equal(existsSync(dir),false);
 const event=await recordAssignmentEvent(root,assignment,first);
 assert.equal(existsSync(join(dir,'assignment.json')),true);
 assert.deepEqual(await recordAssignmentEvent(root,assignment,first),event);
 await assert.rejects(recordAssignmentEvent(root,assignment,{...first,attemptId:'different'}),/request.*conflict/i);
 const cancel={state:'cancel-requested',requestId:'r2',attemptId:'a1',expectedEvent:event.sha256,decision:{by:'coordinator',reference:'decision-2',reason:'Superseded'}};
 await assert.rejects(recordAssignmentEvent(root,assignment,{...cancel,expectedEvent:null}),/expected|stale/i);
 const cancelled=await recordAssignmentEvent(root,assignment,cancel);
 assert.equal((await inspectAssignment(root,assignment)).head.sha256,cancelled.sha256);
 assert.deepEqual(await recordAssignmentEvent(root,assignment,first),event);
 await assert.rejects(recordAssignmentEvent(root,assignment,{state:'returned',requestId:'late',attemptId:'a1',expectedEvent:cancelled.sha256}),/transition|cancel/i);
});
test('legacy packets cannot start controlled execution or fabricate native dispatch',async t=>{
 const {root,assignment}=await fixture(t);
 assert.equal(assignment.schemaVersion,2);
 await assert.rejects(recordAssignmentEvent(root,{...assignment,schemaVersion:1},first),/legacy|version/i);
 const event=await recordAssignmentEvent(root,assignment,first);
 await assert.rejects(recordAssignmentEvent(root,assignment,{state:'dispatch-intent',requestId:'intent',attemptId:'a1',expectedEvent:event.sha256}),/observation|capabilit/i);
});

test('registry lists only exact scope/candidate and exposes immutable proofs synchronously',async t=>{
 const {listAssignments}=await import('../../spin/scripts/delegation.mjs');
 const {root,assignment}=await fixture(t);
 assert.deepEqual(listAssignments(root,{domain:'hamon'}),[]);
 const event=await recordAssignmentEvent(root,assignment,first);
 const [entry]=listAssignments(root,{domain:'hamon',role:'researcher',scope:assignment.scope,candidate:null});
 assert.equal(entry.assignment.sha256,assignment.sha256);
 assert.equal(entry.head.sha256,event.sha256);
 assert.ok(entry.assignmentProof.sha256&&entry.headProof.sha256);
 assert.deepEqual(listAssignments(root,{scope:{kind:'requirements'}}),[]);
 assert.equal(inspectAssignment(root,assignment).head.sha256,event.sha256);
});
test('cancel compatibility command revokes managed history and preserves exact retry',async t=>{
 const {cancelDelegation}=await import('../../spin/scripts/delegation.mjs');
 const {root,assignment}=await fixture(t);
 await recordAssignmentEvent(root,assignment,first);
 const decision={by:'owner',reference:'d1',reason:'Stopped'};
 const receipt=await cancelDelegation(root,assignment,decision);
 assert.deepEqual(await cancelDelegation(root,assignment,decision),receipt);
 assert.equal(inspectAssignment(root,assignment).head.state,'cancel-requested');
});

async function writerFixture(t){
 const {approvedMilestoneFixture}=await import('./fixtures/milestones.mjs');
 const {startMilestoneTask}=await import('../scripts/milestone-execution.mjs');
 const f=await approvedMilestoneFixture(t);
 await startMilestoneTask(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'start',blueprint:f.blueprint});
 const request={work:{kind:'milestone',milestoneId:'M1',taskId:'T1'},stage:'implementation',role:'implementer',action:'write',domain:'overdrive',paths:['src/report.mjs'],skills:['overdrive-implement'],sources:[],maxInputBytes:16000,assignment:'Implement the approved filter',stop:'Return before Quality',route:{mode:'local',harness:'codex',profile:'default',provider:'local',model:'fixture'},executor:{scope:'local',context:'fresh',backend:'native',version:'test',worker:'implementer'}};
 return {root:f.root,assign:(id,extra={})=>prepareDelegation(f.root,{id,...request,...extra}).assignment};
}
test('one durable writer reservation across competing processes; prepared cancellation releases only after stop',async t=>{
 const {root,assign}=await writerFixture(t),a=assign('WA'),b=assign('WB');
 const {spawn}=await import('node:child_process');
 const {writeFileSync,readFileSync}=await import('node:fs');
 const script=new URL('../../spin/scripts/delegation.mjs',import.meta.url).pathname;
 writeFileSync(join(root,'event.json'),JSON.stringify(first));
 const run=assignment=>new Promise((resolve,reject)=>{
  const path=assignment.id+'.json';writeFileSync(join(root,path),JSON.stringify(assignment));
  const child=spawn(process.execPath,[script,'record',path,'event.json'],{cwd:root});
  let out='',err='';child.stdout.on('data',data=>out+=data);child.stderr.on('data',data=>err+=data);
  child.on('error',reject);child.on('close',code=>resolve({code,out,err,assignment}));
 });
 const results=await Promise.all([run(a),run(b)]);
 assert.equal(results.filter(r=>r.code===0).length,1);
 const winner=results.find(r=>r.code===0),loser=results.find(r=>r.code!==0);
 const event=JSON.parse(winner.out),path=storageAbsolute(root,'.hamon/runtime/delegated-writer.json');
 const owner=JSON.parse(readFileSync(path));
 assert.equal(owner.state,'reserved');assert.equal(owner.nativeActor,null);assert.equal(event.writerToken,owner.token);
 await assert.rejects(recordAssignmentEvent(root,loser.assignment,first),/writer owns/i);
 const cancel=await recordAssignmentEvent(root,winner.assignment,{state:'cancel-requested',expectedEvent:event.sha256,attemptId:'a1',requestId:'cancel',decision:{by:'owner',reference:'r',reason:'Withdraw'}});
 assert.equal(JSON.parse(readFileSync(path)).state,'cancel-requested');
 await assert.rejects(recordAssignmentEvent(root,loser.assignment,first),/writer owns/i);
 await recordAssignmentEvent(root,winner.assignment,{state:'stopped-cancelled',expectedEvent:cancel.sha256,attemptId:'a1',requestId:'stop'});
 assert.equal(existsSync(path),false);
 assert.ok((await recordAssignmentEvent(root,loser.assignment,first)).writerToken);
});

const testCollectors=new Map();
async function captured(root,a,{attemptId='a1',agentId='child1',terminal=false,result,status='observed-native',launchRequestId=inspectAssignment(root,a).head?.launchRequestId??'prior-native-probe'}={}){
 // Synthetic parser/transition fixture only. This test does not qualify a native harness.
 const {writeFileSync,readFileSync}=await import('node:fs');
 const {generateKeyPairSync,sign}=await import('node:crypto');
 const {proof}=await import('../scripts/repo-evidence.mjs');
 const {recordCapabilityObservation,previewCollector,registerCollector}=await import('../../spin/scripts/delegation-capabilities.mjs');
 const save=(name,value)=>{writeFileSync(join(root,name),JSON.stringify(value));return proof(root,name);};
 const event={hook_event_name:'PreToolUse',session_id:'parent',agent_id:agentId,tool_name:'apply_patch'};
 const launch=launchRequestId?{launchRequestId,launchReceipt:save('native-launch-'+launchRequestId+'-'+agentId+'.json',{launchRequestId,nativeHandle:agentId,attemptId,assignmentSha256:a.sha256,contextSha256:a.contextSha256,sessionId:'parent',agentId})}:{};
 let testCollector=testCollectors.get(root);
 if(!testCollector){
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const request={id:'unit-transport',purpose:'native',publicKey:publicKey.export({type:'spki',format:'pem'}),route:a.route,executor:a.executor,worktree:root,definitionPaths:['native-definition.json']};
  save('native-definition.json',{fixture:true});
  const {preview}=await previewCollector(root,request);
  testCollector={collector:await registerCollector(root,request,preview),privateKey};
  testCollectors.set(root,testCollector);
 }
 const instructions=a.instructionManifest.resources.map((skill,index)=>{
  const path=skill.path,content=readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
  return {name:skill.name,sha256:skill.sha256,exposure:save('native-exposure-'+agentId+'-'+index+'.json',{source:'child-read',event:{...event,tool_name:'read_file'},path,content})};
 });
 const capture={...launch,...(result?{resultReceipt:save('native-result-'+launchRequestId+'.json',{launchRequestId,nativeHandle:agentId,attemptId,result})}:{}),executor:a.executor,route:a.route,role:a.role,worktree:a.worktree,contextSha256:a.contextSha256,assignmentSha256:a.sha256,
 definitions:[save('native-definition.json',{fixture:true})],actions:[a.action],tools:['apply_patch'],instructions,nativeHandle:agentId,attemptId,event,
 hookReceipt:save('native-hook-'+agentId+'.json',{event,response:{hookSpecificOutput:{permissionDecision:'deny',permissionDecisionReason:'Overdrive: Delegated writer synthetic denial'}}})};
 if(terminal)capture.terminalReceipt=save('native-close-'+agentId+'.json',{tool:'close_agent',arguments:{id:agentId},response:{previous_status:{completed:'fixture'}}});
 const reference=save('native-capture-'+a.sha256+'-'+agentId+'-'+launchRequestId+'-'+terminal+'.json',capture);
 return recordCapabilityObservation(root,{status,capture:reference,collector:testCollector.collector,signature:sign(null,readFileSync(join(root,reference.path)),testCollector.privateKey).toString('base64')});
}
test('unknown dispatch can only reconcile the same attempt and handle, and cancellation waits for terminal drain',async t=>{
 const {root,assign}=await writerFixture(t),a=assign('W1'),replacement=assign('W2');
 let head=await recordAssignmentEvent(root,a,first);
 const next=(state,fields={})=>({state,requestId:state,attemptId:'a1',expectedEvent:head.sha256,...fields});
 const probe=await captured(root,a);
 const intent=next('dispatch-intent',{observation:probe});
 head=await recordAssignmentEvent(root,a,intent);
 assert.ok(head.launchRequestId);
 assert.equal(head.dispatchDisposition,'dispatch-once');
 assert.equal((await recordAssignmentEvent(root,a,intent)).dispatchDisposition,'reconcile-only');
 await assert.rejects(recordAssignmentEvent(root,a,next('ready',{observation:probe})),/launch/i);
 head=await recordAssignmentEvent(root,a,next('dispatch-unknown',{nativeHandle:'child1'}));
 await assert.rejects(recordAssignmentEvent(root,a,next('dispatch-intent',{requestId:'retry',observation:probe})),/transition/);
 await assert.rejects(recordAssignmentEvent(root,a,next('ready',{observation:await captured(root,a,{agentId:'child2'})})),/handle|actor/i);
 const handshake=await captured(root,a);
 head=await recordAssignmentEvent(root,a,next('ready',{observation:handshake}));
 const {readFileSync}=await import('node:fs'),path=storageAbsolute(root,'.hamon/runtime/delegated-writer.json');
 const owner=JSON.parse(readFileSync(path)),active={milestoneId:'M1',taskId:'T1',epoch:1};
 const {verifyDelegatedEdit}=await import('../../spin/scripts/delegation-writer.mjs');
 const edit={paths:['src/report.mjs'],nativeActor:head.nativeActor};
 const {sha256,repoJson}=await import('../scripts/repo-evidence.mjs');
 const actorKey=sha256(JSON.stringify(['codex','parent','child1']));
 assert.deepEqual(repoJson(root,'.hamon/coordination/workers/writer-identities/'+actorKey+'.json'),{schemaVersion:1,kind:'hamon-writer-identity',nativeActor:head.nativeActor,assignmentSha256:a.sha256,attemptId:'a1'});
 assert.equal(owner.nativeActor.agentId,'child1');
 await verifyDelegatedEdit(root,active,edit);
 assert.throws(()=>verifyDelegatedEdit(root,active,{...edit,paths:['outside']}),/paths/i);
 assert.throws(()=>verifyDelegatedEdit(root,active,{...edit,expectedWriterToken:'wrong'}),/ownership/i);
 head=await recordAssignmentEvent(root,a,next('cancel-requested',{decision:{by:'owner',reference:'d',reason:'Stop'}}));
 await assert.rejects(recordAssignmentEvent(root,a,next('returned',{observation:probe})),/transition/);
 await assert.rejects(recordAssignmentEvent(root,a,next('stopped-cancelled',{observation:handshake})),/terminal|drain/);
 await assert.rejects(recordAssignmentEvent(root,replacement,first),/writer owns/);
 head=await recordAssignmentEvent(root,a,next('stopped-cancelled',{observation:await captured(root,a,{terminal:true})}));
 assert.equal(existsSync(path),false);
 assert.equal(head.nativeHandle,'child1');
 let newer=await recordAssignmentEvent(root,replacement,first);
 newer=await recordAssignmentEvent(root,replacement,{state:'dispatch-intent',attemptId:'a1',requestId:'replace-intent',expectedEvent:newer.sha256,observation:probe});
 await assert.rejects(recordAssignmentEvent(root,replacement,{state:'ready',attemptId:'a1',requestId:'replace-ready',expectedEvent:newer.sha256,observation:await captured(root,replacement)}),/actor.*reus|prior.*actor/i);
});

test('return retains exact packet and actor, verification rechecks capabilities, incorporation needs domain receipt',async t=>{
 const {root,assign}=await writerFixture(t),a=assign('WR');
 let head=await recordAssignmentEvent(root,a,first);
 const next=(state,fields={})=>({state,requestId:state,attemptId:'a1',expectedEvent:head.sha256,...fields});
 const obs=await captured(root,a);
 head=await recordAssignmentEvent(root,a,next('dispatch-intent',{observation:obs}));
 head=await recordAssignmentEvent(root,a,next('dispatched',{nativeHandle:'child1'}));
 head=await recordAssignmentEvent(root,a,next('ready',{observation:await captured(root,a)}));
 const result={schemaVersion:2,assignmentId:a.id,assignmentSha256:a.sha256,workerId:'child1',outcome:'completed',summary:'fixture result',candidate:a.candidate,evidence:[],payload:{green:'unobserved',observations:[]}};
 const terminal=await captured(root,a,{terminal:true,result});
 await assert.rejects(recordAssignmentEvent(root,a,next('returned',{observation:terminal,result:{...result,workerId:'other'}})),/worker|actor|result/i);
 await assert.rejects(recordAssignmentEvent(root,a,next('returned',{observation:terminal,result:{...result,summary:'substituted'}})),/result|packet/i);
 const runtime=storageAbsolute(root,'.hamon/runtime/delegated-writer.json');
 const {readFileSync,writeFileSync}=await import('node:fs');
 const priorOwner=readFileSync(runtime);
 head=await recordAssignmentEvent(root,a,next('returned',{observation:terminal,result}));
 // Simulate interruption after publishing returned but before removing the projection.
 writeFileSync(runtime,priorOwner);
 const {verifyDelegatedEdit}=await import('../../spin/scripts/delegation-writer.mjs');
 assert.throws(()=>verifyDelegatedEdit(root,{milestoneId:'M1',taskId:'T1',epoch:1},{paths:['src/report.mjs'],nativeActor:head.nativeActor}),/ready/i);
 const {verifyProof}=await import('../scripts/repo-evidence.mjs');
 assert.deepEqual(JSON.parse(verifyProof(root,head.result)),result);
 writeFileSync(join(root,'native-definition.json'),'changed');
 await assert.rejects(recordAssignmentEvent(root,a,next('verified')),/stale/i);
 writeFileSync(join(root,'native-definition.json'),JSON.stringify({fixture:true}));
 head=await recordAssignmentEvent(root,a,next('verified'));
 assert.equal(existsSync(runtime),false);
 await assert.rejects(recordAssignmentEvent(root,a,next('incorporated',{domainReceipt:head.result})),/domain|canonical/i);
});

test('unregistered writer cancellation remains available while another assignment owns the task',async t=>{
 const {root,assign}=await writerFixture(t),a=assign('active'),other=assign('withdrawn');
 const {cancelDelegation}=await import('../../spin/scripts/delegation.mjs');
 const event=await recordAssignmentEvent(root,a,first);
 const receipt=await cancelDelegation(root,other,{by:'owner',reason:'Withdraw unused preview',reference:'withdraw'});
 assert.ok(receipt.sha256);
 assert.equal(inspectAssignment(root,other).head.state,'cancel-requested');
 assert.equal(inspectAssignment(root,a).head.sha256,event.sha256);
});

test('a retained reservation is restored before another writer claim after a projection interruption',async t=>{
 const {root,assign}=await writerFixture(t),a=assign('original'),other=assign('replacement');
 const prepared=await recordAssignmentEvent(root,a,first),runtime=storageAbsolute(root,'.hamon/runtime/delegated-writer.json');
 const {unlinkSync,readFileSync}=await import('node:fs');
 unlinkSync(runtime);
 await assert.rejects(recordAssignmentEvent(root,other,first),/writer owns/i);
 assert.equal(JSON.parse(readFileSync(runtime)).token,prepared.writerToken);
});
test('dispatch revalidates source and full candidate; ready revalidates again after launch',async t=>{
 const {root,assign}=await writerFixture(t);
 const {writeFileSync,readFileSync}=await import('node:fs');
 writeFileSync(join(root,'notes.txt'),'reviewed');
 const a=assign('fresh',{sources:[{path:'notes.txt'}]});
 let head=await recordAssignmentEvent(root,a,first);
 const event=state=>({state,attemptId:'a1',requestId:state,expectedEvent:head.sha256});
 const obs=await captured(root,a);
 writeFileSync(join(root,'notes.txt'),'changed');
 await assert.rejects(recordAssignmentEvent(root,a,{...event('dispatch-intent'),observation:obs}),/stale|source/i);
 writeFileSync(join(root,'notes.txt'),'reviewed');
 head=await recordAssignmentEvent(root,a,{...event('dispatch-intent'),observation:obs});
 const original=readFileSync(join(root,'src/report.mjs'));
 writeFileSync(join(root,'src/report.mjs'),'changed');
 await assert.rejects(recordAssignmentEvent(root,a,{...event('ready'),observation:await captured(root,a)}),/candidate|stale/i);
 writeFileSync(join(root,'src/report.mjs'),original);
});

test('a child stopped before ready cannot resume direct edits or join a replacement writer lifetime',async t=>{
 const {root,assign}=await writerFixture(t),a=assign('original'),b=assign('replacement');
 let head=await recordAssignmentEvent(root,a,first);
 const next=(state,fields={})=>({state,attemptId:'a1',requestId:state,expectedEvent:head.sha256,...fields});
 head=await recordAssignmentEvent(root,a,next('dispatch-intent',{observation:await captured(root,a)}));
 head=await recordAssignmentEvent(root,a,next('cancel-requested',{decision:{by:'owner',reference:'stop',reason:'Withdraw'}}));
 head=await recordAssignmentEvent(root,a,next('stopped-cancelled',{observation:await captured(root,a,{terminal:true})}));
 const {verifyDelegatedEdit}=await import('../../spin/scripts/delegation-writer.mjs');
 assert.throws(()=>verifyDelegatedEdit(root,{milestoneId:'M1',taskId:'T1',epoch:1},{paths:['src/report.mjs'],nativeActor:head.nativeActor}),/lease/i);
 head=await recordAssignmentEvent(root,b,first);
 head=await recordAssignmentEvent(root,b,next('dispatch-intent',{observation:await captured(root,b)}));
 await assert.rejects(recordAssignmentEvent(root,b,next('ready',{observation:await captured(root,b)})),/reused/i);
});

test('copied pending writer blocks direct edits and new claims even without its runtime projection',async t=>{
 const {cpSync,mkdtempSync,rmSync,unlinkSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {verifyDelegatedEdit}=await import('../../spin/scripts/delegation-writer.mjs');
 const {root,assign}=await writerFixture(t),a=assign('foreign');
 await recordAssignmentEvent(root,a,first);
 const copy=mkdtempSync(join(tmpdir(),'pending-copy-'));t.after(()=>rmSync(copy,{recursive:true,force:true}));cpSync(root,copy,{recursive:true});
 unlinkSync(storageAbsolute(copy,'.hamon/runtime/delegated-writer.json'));
 assert.throws(()=>verifyDelegatedEdit(copy,{},{}),/claim/);
 const {prepareDelegation}=await import('../../spin/scripts/delegation.mjs');
 const local=prepareDelegation(copy,{id:'local',work:{kind:'milestone',milestoneId:'M1',taskId:'T1'},stage:'implementation',domain:'overdrive',action:'write',role:'implementer',paths:a.paths,route:a.route,executor:a.executor,maxInputBytes:16000,sources:[],skills:['overdrive-implement'],assignment:a.outcome,stop:a.stop}).assignment;
 await assert.rejects(recordAssignmentEvent(copy,local,first),/foreign|another worktree/);
 assert.equal(inspectAssignment(copy,a).head.state,'prepared');
});
