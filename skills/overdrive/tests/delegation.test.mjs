import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdirSync,writeFileSync,readFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {approvedMilestoneFixture} from './fixtures/milestones.mjs';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {startMilestoneTask,stopMilestoneTask} from '../scripts/milestone-execution.mjs';
import {prepareContext} from '../scripts/worker-context.mjs';
import {captureLocalCandidate,verifyLocalCandidate} from '../scripts/local-candidate.mjs';
import {proof} from '../scripts/repo-evidence.mjs';

const route={mode:'local',harness:'codex',profile:'default',provider:'observed-local',model:'fixture-model'};
function context(work,extra={}){return {work,stage:'implementation',role:'implementer',route,maxInputBytes:16000,assignment:'Implement the approved inclusive filter',sources:[],...extra};}
async function active(t){const f=await approvedMilestoneFixture(t);await startMilestoneTask(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'start',blueprint:f.blueprint});mkdirSync(join(f.root,'guidance'));writeFileSync(join(f.root,'guidance/implement.md'),'Follow the approved task and actual RED/GREEN.');return f;}
function request(f,extra={}){return {...context({kind:'milestone',milestoneId:'M1',taskId:'T1'}),id:'ASSIGN1',domain:'overdrive',action:'write',paths:['src/report.mjs'],skills:[extra.role==='reviewer'?'overdrive-review':'overdrive-implement',{name:'project-guidance',source:proof(f.root,'guidance/implement.md')}],stop:'Return before milestone Quality',...extra};}

test('worker preflight binds a real milestone child and epoch without a legacy checkpoint',async t=>{
 const f=await active(t),prepared=prepareContext(f.root,context({kind:'milestone',milestoneId:'M1',taskId:'T1'}));
 assert.equal(prepared.receipt.scope.kind,'milestone');assert.equal(prepared.receipt.scope.taskId,'T1');assert.equal(prepared.receipt.scope.epoch,1);assert.deepEqual(prepared.receipt.scope.plan,f.state().governing.plan);assert.deepEqual(prepared.receipt.scope.taskSet,f.state().taskSet);
 assert.throws(()=>prepareContext(f.root,context({kind:'milestone',milestoneId:'M1',taskId:'T1',epoch:99})),/epoch/i);
 assert.throws(()=>prepareContext(f.root,context({kind:'milestone',milestoneId:'M1',taskId:'T1'},{task:'legacy'})),/one|ambiguous|both/i);
});

test('context CLI preserves file-based preview identity for existing API callers',async t=>{
 const f=await active(t),script=fileURLToPath(new URL('../scripts/worker-context.mjs',import.meta.url));writeFileSync(join(f.root,'context.json'),JSON.stringify(context({kind:'milestone',milestoneId:'M1',taskId:'T1'})));const expected=prepareContext(f.root,'context.json');const actual=JSON.parse(execFileSync(process.execPath,[script,'preview','context.json'],{cwd:f.root,encoding:'utf8'}));assert.equal(actual.preview,expected.preview);
});

test('draft requirements can support read-only discovery without invented acceptance',async t=>{
 const f=await requirementsFixture(t,{accepted:false});const {prepareDelegation}=await import('../../spin/scripts/delegation.mjs');
 writeFileSync(join(f.root,'discovery.md'),'Investigate the problem.');
 const input={...context({kind:'requirements',revision:f.revision},{stage:'discover',role:'researcher'}),id:'RESEARCH1',domain:'hamon',action:'read',paths:[],skills:[{name:'hamon-discover',source:proof(f.root,'discovery.md')}],stop:'Return findings'};
 const result=prepareDelegation(f.root,input);assert.equal(result.assignment.scope.kind,'requirements');assert.equal(result.assignment.scope.acceptance,undefined);
 assert.throws(()=>prepareDelegation(f.root,{...input,action:'write',paths:['src']}),/read-only|requirements|implementation|write/i);
});

test('roles, review lenses and write scope follow domain and task authority',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');
 const prepared=prepareDelegation(f.root,request(f));assert.equal(prepared.assignment.role,'implementer');assert.equal(prepared.adapter.agent,'codex');
 assert.throws(()=>prepareDelegation(f.root,request(f,{role:'reviewer',lenses:['security','change']})),/read|write/i);
 assert.throws(()=>prepareDelegation(f.root,request(f,{paths:['outside']})),/scope/i);
 assert.throws(()=>prepareDelegation(f.root,request(f,{domain:'hamon'})),/domain|overdrive/i);
 assert.throws(()=>prepareDelegation(f.root,request(f,{skills:[]})),/skill/i);
 const review=prepareDelegation(f.root,request(f,{role:'reviewer',action:'read',paths:[],lenses:['security','change']}));assert.deepEqual(review.assignment.lenses,['security','change']);
 assert.throws(()=>prepareDelegation(f.root,request(f,{role:'reviewer',action:'read',paths:[],lenses:['requirements']})),/lens|domain/i);
});

test('incorporation validates current epoch, skill bytes and exact returned candidate',async t=>{
 const f=await active(t),{prepareDelegation,verifyDelegationResult}=await import('../../spin/scripts/delegation.mjs');
 const {assignment}=prepareDelegation(f.root,request(f));writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true;\n');
 const candidate=await captureLocalCandidate(f.root,{inventory:verifyLocalCandidate(f.root,f.planInput.inventory).manifest.inventory,scope:f.planInput.scope});
 const result={schemaVersion:2,assignmentId:assignment.id,assignmentSha256:assignment.sha256,workerId:'native-worker-1',outcome:'completed',summary:'Implemented within scope',candidate,evidence:[],payload:{green:'unobserved',observations:[]}};
 const verified=verifyDelegationResult(f.root,assignment,result);assert.equal(verified.incorporation,'requires-domain-writer');assert.equal(verified.workflowAdvanced,false);
 writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=false;\n');assert.throws(()=>verifyDelegationResult(f.root,assignment,result),/candidate|changed|stale/i);
 writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true;\n');writeFileSync(join(f.root,'guidance/implement.md'),'Different required instructions');assert.throws(()=>verifyDelegationResult(f.root,assignment,result),/source|skill|stale/i);
});

test('requirements CLI prepares, previews and verifies before Git init and inside an enclosing unrelated repository',async t=>{
 const f=await requirementsFixture(t,{accepted:false}),script=fileURLToPath(new URL('../../spin/scripts/delegation.mjs',import.meta.url)),contextScript=fileURLToPath(new URL('../scripts/worker-context.mjs',import.meta.url));
 const input={...context({kind:'requirements',revision:f.revision},{stage:'review',role:'reviewer'}),id:'DRAFTREVIEW',domain:'hamon',action:'read',paths:[],skills:['hamon-review'],lenses:['requirements'],stop:'Return findings'};
 function roundtrip(root){writeFileSync(join(root,'request.json'),JSON.stringify(input));const prepared=JSON.parse(execFileSync(process.execPath,[script,'prepare','request.json'],{cwd:root,encoding:'utf8'}));assert.equal(prepared.assignment.worktree,root);writeFileSync(join(root,'prepared.json'),JSON.stringify(prepared));const result={schemaVersion:2,assignmentId:prepared.assignment.id,assignmentSha256:prepared.assignment.sha256,workerId:'reviewer',outcome:'completed',summary:'Reviewed selected draft',evidence:[],payload:{assessedLenses:prepared.assignment.lenses,findings:[],limitations:[]}};writeFileSync(join(root,'result.json'),JSON.stringify(result));const verified=JSON.parse(execFileSync(process.execPath,[script,'verify','prepared.json','result.json'],{cwd:root,encoding:'utf8'}));assert.equal(verified.incorporation,'requires-domain-writer');const preview=JSON.parse(execFileSync(process.execPath,[contextScript,'preview','request.json'],{cwd:root,encoding:'utf8'}));assert.equal(preview.receipt.scope.kind,'requirements');}
 roundtrip(f.root);const child=join(f.root,'draft-project');mkdirSync(child);renameSync(join(f.root,'.overdrive'),join(child,'.overdrive'));execFileSync('git',['init','-q','--template='],{cwd:f.root});roundtrip(child);
});

test('cancellation remains available after required instruction bytes change',async t=>{
 const f=await active(t),{prepareDelegation,cancelDelegation,verifyDelegationResult}=await import('../../spin/scripts/delegation.mjs');const {assignment}=prepareDelegation(f.root,request(f,{role:'reviewer',action:'read',paths:[]}));
 writeFileSync(join(f.root,'guidance/implement.md'),'Updated instructions');await cancelDelegation(f.root,assignment,{by:'Coordinator',reference:'Stopped native worker',reason:'Instructions changed'});writeFileSync(join(f.root,'guidance/implement.md'),'Follow the approved task and actual RED/GREEN.');
 assert.throws(()=>verifyDelegationResult(f.root,assignment,{schemaVersion:2,assignmentId:assignment.id,assignmentSha256:assignment.sha256,workerId:'late',outcome:'completed',summary:'Old result',candidate:assignment.candidate,evidence:[]}),/cancelled/i);
});

test('narrow or rebased candidate manifests cannot hide out-of-assignment changes',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');const narrow=await captureLocalCandidate(f.root,{scope:['src']});
 assert.throws(()=>prepareDelegation(f.root,request(f,{candidate:narrow})),/scope|inventory|candidate/i);
 assert.throws(()=>prepareDelegation(f.root,request(f,{role:'reviewer',action:'read',paths:[],candidate:narrow})),/scope|inventory|candidate/i);
 writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true;\n');const wrongInventory=await captureLocalCandidate(f.root,{scope:f.planInput.scope});assert.throws(()=>prepareDelegation(f.root,request(f,{candidate:wrongInventory})),/inventory|candidate/i);
 const current=await captureLocalCandidate(f.root,{scope:f.planInput.scope,inventory:verifyLocalCandidate(f.root,f.planInput.inventory).manifest.inventory});assert.equal(prepareDelegation(f.root,request(f,{candidate:current})).assignment.candidate.sha256,current.sha256);
});

test('candidate-assessing milestone review requires a current full candidate',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');const review=request(f,{work:{kind:'milestone',milestoneId:'M1'},role:'reviewer',action:'read',paths:[],lenses:['security']});
 assert.throws(()=>prepareDelegation(f.root,review),/candidate/i);assert.ok(prepareDelegation(f.root,{...review,candidate:f.state().tasks.T1.baseline}));
});

test('Git branch identity changes invalidate completed assignments at the same base and bytes',async t=>{
 const f=await active(t),{prepareDelegation,verifyDelegationResult}=await import('../../spin/scripts/delegation.mjs');const {assignment}=prepareDelegation(f.root,request(f,{role:'reviewer',action:'read',paths:[]}));execFileSync('git',['symbolic-ref','HEAD','refs/heads/other-review'],{cwd:f.root});
 assert.throws(()=>verifyDelegationResult(f.root,assignment,{schemaVersion:2,assignmentId:assignment.id,assignmentSha256:assignment.sha256,workerId:'reviewer',outcome:'completed',summary:'Old branch review',candidate:assignment.candidate,evidence:[]}),/branch|execution|stale/i);
});

test('legacy checkpoint digest remains metadata and JSON-roundtrip context stays usable',async t=>{
 const f=await active(t),{prepareDelegation,verifyDelegationResult}=await import('../../spin/scripts/delegation.mjs');mkdirSync(join(f.root,'.overdrive/tasks'),{recursive:true});
 for(const candidate of [undefined,'a'.repeat(64)]){const checkpoint={schemaVersion:2,stage:'review',status:'in-progress',...(candidate?{candidate}:{})};writeFileSync(join(f.root,'.overdrive/tasks/LEGACY.md'),'# Legacy\n```overdrive-checkpoint\n'+JSON.stringify(checkpoint)+'\n```\n');const input={...request(f,{role:'reviewer',action:'read',paths:[],stage:'review'}),task:'LEGACY'};delete input.work;const a=JSON.parse(JSON.stringify(prepareDelegation(f.root,input).assignment));const result={schemaVersion:2,assignmentId:a.id,assignmentSha256:a.sha256,workerId:'reviewer',outcome:'completed',summary:'Proposed legacy findings',evidence:[],payload:{assessedLenses:a.lenses,findings:[],limitations:[]}};assert.equal(verifyDelegationResult(f.root,a,result).incorporation,'requires-domain-writer');}
});

test('engineering review lenses cannot be assigned to Spin',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');assert.throws(()=>prepareDelegation(f.root,request(f,{role:'reviewer',action:'read',paths:[],domain:'spin',lenses:['security']})),/domain|lens/i);
});

test('cloud assignments require approved instruction text and bind changed excerpts to a new identity',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');writeFileSync(join(f.root,'guidance/context.md'),'Monday and Tuesday are options.');const route={mode:'cloud',harness:'codex',profile:'default',provider:'fixture',model:'fixture',endpoint:'https://fixture.invalid/v1/chat/completions'};
 writeFileSync(join(f.root,'.overdrive/context-policy.json'),JSON.stringify({schemaVersion:1,cloud:[{role:'researcher',provider:'fixture',model:'fixture',endpoint:route.endpoint,maxInputBytes:16000,sources:['guidance/context.md']}]}));
 const input=request(f,{role:'researcher',skills:[{name:'project-guidance',source:proof(f.root,'guidance/implement.md')}],action:'read',paths:[],route,sources:[{path:'guidance/context.md',excerpt:'Monday'}]});assert.throws(()=>prepareDelegation(f.root,input),/instruction|skill/i);
 const approved={...input,assignment:input.assignment+'\n'+readFileSync(join(f.root,'guidance/implement.md'),'utf8')+'\n'+readFileSync(new URL('../../spin/references/delegation-contracts.md',import.meta.url),'utf8')};const a=prepareDelegation(f.root,approved),b=prepareDelegation(f.root,{...approved,sources:[{path:'guidance/context.md',excerpt:'Tuesday'}]});assert.notEqual(a.assignment.sha256,b.assignment.sha256);assert.ok(a.context.payload.assignment.includes('Follow the approved task and actual RED/GREEN.'));
});

test('coordinator cancellation rejects a late completed read-only result with unchanged proofs',async t=>{
 const f=await active(t),{prepareDelegation,cancelDelegation,verifyDelegationResult}=await import('../../spin/scripts/delegation.mjs');const {assignment}=prepareDelegation(f.root,request(f,{role:'reviewer',action:'read',paths:[],lenses:['security']}));
 const result={schemaVersion:2,assignmentId:assignment.id,assignmentSha256:assignment.sha256,workerId:'reviewer',outcome:'completed',summary:'Reviewed exact candidate',candidate:assignment.candidate,evidence:[],payload:{assessedLenses:assignment.lenses,findings:[],limitations:[]}};
 assert.equal(verifyDelegationResult(f.root,assignment,result).incorporation,'requires-domain-writer');
 await cancelDelegation(f.root,assignment,{by:'Coordinator',reference:'Native worker cancelled',reason:'Reassign this review'});
 assert.throws(()=>verifyDelegationResult(f.root,assignment,result),/cancelled|late/i);
});

test('required instructions can bind to the installed sibling bundle outside the target worktree',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');const {assignment}=prepareDelegation(f.root,request(f,{skills:['overdrive-implement']}));assert.equal(assignment.skills[0].bundle,true);assert.match(assignment.skills[0].sha256,/^[a-f0-9]{64}$/);
});

test('text-only cloud context cannot be assigned production writes or actual verifier execution',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');
 const cloud={mode:'cloud',harness:'codex',provider:'fixture',model:'fixture',endpoint:'https://fixture.invalid/v1/chat/completions'};
 assert.throws(()=>prepareDelegation(f.root,request(f,{route:cloud})),/cloud|text-only/i);
 assert.throws(()=>prepareDelegation(f.root,request(f,{route:cloud,role:'verifier',action:'verify',paths:[]})),/cloud|text-only/i);
});

test('a required clarification holds active implementation even before its epoch changes',async t=>{
 const f=await active(t),{prepareDelegation}=await import('../../spin/scripts/delegation.mjs');
 const {openExchange}=await import('../scripts/spin-evidence.mjs');const s=f.state();
 await openExchange(f.root,{schemaVersion:2,id:'HOLD1',kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Resolve the date boundary',rationale:'Required now',expectedResponse:'Confirm intent',blocking:true,triage:{priority:'high',rationale:'Required for active implementation',revisit:'Before edits',requiredNow:true,authorizedAlternative:false},requirements:f.binding,requirementIds:[],criterionIds:[],directionIds:[],affectedWork:[{milestoneId:'M1',taskIds:['T1']}],origin:{unitKind:'milestone',milestoneId:'M1',stage:s.stage,checkpoint:f.stateProof(),plan:s.governing.plan,taskSet:s.taskSet}});
 assert.throws(()=>prepareDelegation(f.root,request(f)),/hold|scope|blocked/i);
});

test('late results after stop/restart and noncompleted outcomes cannot claim completion',async t=>{
 const f=await active(t),{prepareDelegation,verifyDelegationResult}=await import('../../spin/scripts/delegation.mjs');const {assignment}=prepareDelegation(f.root,request(f));
 const result={schemaVersion:2,assignmentId:assignment.id,assignmentSha256:assignment.sha256,workerId:'worker',outcome:'partial',summary:'Interrupted',evidence:[]};
 assert.equal(verifyDelegationResult(f.root,assignment,result).incorporation,'historical-only');
 await stopMilestoneTask(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'stop',reason:'Cancel old assignment'});await startMilestoneTask(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'restart',blueprint:f.blueprint});
 assert.throws(()=>verifyDelegationResult(f.root,assignment,{...result,outcome:'completed',candidate:f.state().tasks.T1.baseline}),/epoch|assignment|stale/i);
});
