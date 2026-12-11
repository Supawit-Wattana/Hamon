import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {proof,verifyProof} from '../scripts/repo-evidence.mjs';
import {approvedMilestoneFixture} from './fixtures/milestones.mjs';
import {governingMilestonePlan} from '../scripts/milestone-plan.mjs';
const workspace=fileURLToPath(new URL('../../spin-workspace-setup/scripts/workspace.mjs',import.meta.url));
function fixture(t){const root=mkdtempSync(join(tmpdir(),'hamon-storage-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return {root,write(path,text){mkdirSync(join(root,path,'..'),{recursive:true});writeFileSync(join(root,path),text);}};}
test('canonical storage mapping is boundary-aware and metadata equality preserves free text',async()=>{
 const {canonicalWorkspacePath,sameWorkspaceValue}=await import('../scripts/workspace-paths.mjs');
 assert.equal(canonicalWorkspacePath('.overdrive/evidence/requirements/s/R1/requirements.json'),'.hamon/requirements/s/R1/requirements.json');assert.equal(canonicalWorkspacePath('.overdrive/guardrail.json'),'.hamon/runtime/guardrail.json');assert.equal(canonicalWorkspacePath('.overdrive-notes/a'),'.overdrive-notes/a');
 assert.ok(sameWorkspaceValue({path:'.overdrive/tasks/T1.json',sha256:'a'},{path:'.hamon/delivery/tasks/T1.json',sha256:'a'}));assert.ok(!sameWorkspaceValue({text:'.overdrive/tasks/T1.json'},{text:'.hamon/delivery/tasks/T1.json'}));assert.ok(!sameWorkspaceValue({path:'.overdrive/tasks/T1.json',sha256:'a'},{path:'.hamon/delivery/tasks/T1.json',sha256:'b'}));
});
test('new initialization creates domain layout 4 and ignores only derived/runtime data',t=>{
 const f=fixture(t),result=JSON.parse(execFileSync(process.execPath,[workspace,'init'],{cwd:f.root,encoding:'utf8'}));assert.equal(result.version.workspace,4);assert.ok(!existsSync(join(f.root,'.overdrive')));
 for(const path of ['requirements','delivery/tasks','delivery/milestones','coordination/workers','evidence','config','runtime/locks','review','scratch','migrations'])assert.ok(existsSync(join(f.root,'.hamon',path)),path);
 const ignore=readFileSync(join(f.root,'.hamon/.gitignore'),'utf8');assert.match(ignore,/\/runtime\//);assert.match(ignore,/\/scratch\//);assert.match(ignore,/\/review\//);assert.doesNotMatch(ignore,/\/requirements\/|\/delivery\/|\/config\//);
});
test('legacy proof bytes and approved milestone terms survive domain migration',async t=>{
 const f=await approvedMilestoneFixture(t),{migrateStorage}=await import('../scripts/workspace-migrate.mjs');const before=governingMilestonePlan(f.root,f.state()),reference=f.state().governing.plan,raw=verifyProof(f.root,reference);const result=await migrateStorage(f.root);assert.equal(result.status,'migrated');assert.ok(!existsSync(join(f.root,'.overdrive')));assert.deepEqual(verifyProof(f.root,reference),raw);
 const state=JSON.parse(readFileSync(join(f.root,'.hamon/delivery/milestones/M1.json'),'utf8'));const after=governingMilestonePlan(f.root,state);assert.equal(after.termsSha256,before.termsSha256);assert.equal(after.approval.sha256,before.approval.sha256);assert.equal((await migrateStorage(f.root)).status,'current');
});
test('migration preserves unusual bytes and unknown files; both roots and symlinks conflict',async t=>{
 const f=fixture(t),{migrateStorage}=await import('../scripts/workspace-migrate.mjs');const bytes=' {\r\n "kept": "exact"\r\n}\r\n';f.write('.overdrive/evidence/observations/raw.json',bytes);f.write('.overdrive/custom.txt','User-owned');const ref=proof(f.root,'.overdrive/evidence/observations/raw.json');const migration=await migrateStorage(f.root);assert.ok(migration.preservedUnknown.includes('.hamon/custom.txt'));assert.equal(verifyProof(f.root,ref).toString(),bytes);assert.equal(readFileSync(join(f.root,'.hamon/custom.txt'),'utf8'),'User-owned');f.write('.overdrive/other','conflict');await assert.rejects(()=>migrateStorage(f.root),/both|conflict/i);
 const g=fixture(t);g.write('outside/keep','keep');symlinkSync(join(g.root,'outside'),join(g.root,'.overdrive'));await assert.rejects(()=>migrateStorage(g.root),/direct|symlink/i);
});
test('locks and active guardrails prevent migration without changing source bytes',async t=>{
 const {migrateStorage}=await import('../scripts/workspace-migrate.mjs');
 for(const lock of ['scratch/guardrail-lock','scratch/.T1.checkpoint-lock','scratch/.review-lock-abc','scratch/.spin-X.lock','scratch/.central-review-lock-abc','.learnings-lock']){const f=fixture(t);f.write('.overdrive/workspace.json','{"schemaVersion":3}');mkdirSync(join(f.root,'.overdrive',lock),{recursive:true});await assert.rejects(()=>migrateStorage(f.root),/lock|writer/i);assert.equal(readFileSync(join(f.root,'.overdrive/workspace.json'),'utf8'),'{"schemaVersion":3}');assert.ok(!existsSync(join(f.root,'.hamon')));}
 const f=fixture(t);f.write('.overdrive/guardrail.json','{"task":"T1"}');await assert.rejects(()=>migrateStorage(f.root),/guardrail|release/i);
});
test('interrupted publication fails closed and the migration command resumes safely',async t=>{
 const f=fixture(t),{migrateStorage}=await import('../scripts/workspace-migrate.mjs'),{storageRelative}=await import('../scripts/workspace-paths.mjs');f.write('.overdrive/tasks/T1.md','Keep task');await assert.rejects(()=>migrateStorage(f.root,{onProgress(phase){if(phase==='source-moved')throw new Error('Interrupted caller');}}),/Interrupted/);assert.throws(()=>storageRelative(f.root,'.overdrive/tasks/T1.md'),/migration|recover/i);const recovered=await migrateStorage(f.root);assert.equal(recovered.status,'migrated');assert.equal(readFileSync(join(f.root,'.hamon/delivery/tasks/T1.md'),'utf8'),'Keep task');assert.ok(!existsSync(join(f.root,'.hamon-migration.json')));
});
test('required idle guardrail policy remains enforced after canonical migration',async t=>{
 const f=fixture(t),{migrateStorage}=await import('../scripts/workspace-migrate.mjs');execFileSync('git',['init','-q','--template='],{cwd:f.root});f.write('.overdrive/guardrail-policy.json',JSON.stringify({required:true,test_patterns:['tests/*'],production_patterns:['src/*']}));await migrateStorage(f.root);const hook=fileURLToPath(new URL('../hooks/guardrail.py',import.meta.url));const p=spawnSync('python3',[hook,'--paths'],{cwd:f.root,input:JSON.stringify({cwd:f.root,paths:['src/app.mjs']}),encoding:'utf8'});assert.equal(p.status,0,p.stderr);assert.match(JSON.parse(p.stdout).reason,/active|task|approve/i);
});
test('migration recovers both rename and final marker crash windows without rewriting frozen data',async t=>{
 const {migrateStorage}=await import('../scripts/workspace-migrate.mjs');
 for(const stop of ['staged','source-renamed','published','marker-published']){
  const f=fixture(t);f.write('.overdrive/workspace.json','{"schemaVersion":3}\r\n');f.write('.overdrive/evidence/immutable.json',' {"proof":"exact"}\r\n');
  await assert.rejects(()=>migrateStorage(f.root,{onProgress(phase){if(phase===stop)throw new Error('Crash '+stop);}}),/Crash/);
  const result=await migrateStorage(f.root);assert.equal(result.status,'migrated');assert.equal(readFileSync(join(f.root,result.backup,'workspace.json'),'utf8'),'{"schemaVersion":3}\r\n');assert.equal(readFileSync(join(f.root,'.hamon/evidence/immutable.json'),'utf8'),' {"proof":"exact"}\r\n');assert.ok(!existsSync(join(f.root,'.hamon-migration.json')));
 }
});
test('migration rejects invalid versions and colliding destination paths before moving files',async t=>{
 const {migrateStorage}=await import('../scripts/workspace-migrate.mjs');
 for(const bytes of ['{"schemaVersion":999}','invalid','{"schemaVersion":0}']){const f=fixture(t);f.write('.overdrive/workspace.json',bytes);await assert.rejects(()=>migrateStorage(f.root),/version|newer/i);assert.equal(readFileSync(join(f.root,'.overdrive/workspace.json'),'utf8'),bytes);assert.ok(!existsSync(join(f.root,'.hamon')));}
 const f=fixture(t);f.write('.overdrive/evidence/requirements/A','original');f.write('.overdrive/requirements/A','unrelated');await assert.rejects(()=>migrateStorage(f.root),/collision/i);assert.ok(!existsSync(join(f.root,'.hamon-migration.json')));assert.equal(readFileSync(join(f.root,'.overdrive/requirements/A'),'utf8'),'unrelated');
});
test('a chained legacy exchange continues after relocation with exact historic proof bytes',async t=>{
 const {requirementsFixture}=await import('./fixtures/requirements.mjs'),{openExchange,respondExchange,resolveExchange,readExchange}=await import('../scripts/spin-evidence.mjs'),{migrateStorage}=await import('../scripts/workspace-migrate.mjs');
 const f=await requirementsFixture(t);const exchangeId='EX-111111111111';
 const request=await openExchange(f.root,{schemaVersion:1,id:exchangeId,kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Clarify dates',rationale:'Tests depend on intent',expectedResponse:'Exact requirement evidence',requirements:f.binding,requirementIds:['REQ-111111111111'],criterionIds:['CASE-111111111111'],directionIds:['DIR-111111111111'],origin:{task:'T1',stage:'implementation'},affectedTasks:['T1'],blocking:true});
 const answer=await respondExchange(f.root,exchangeId,{schemaVersion:1,id:'ANSWER1',request,disposition:'existing-intent',answer:'UTC is accepted',by:'hamon',reference:'Accepted requirement',evidence:[f.revision]});
 const before=[request,answer].map(ref=>verifyProof(f.root,ref));await migrateStorage(f.root);
 for(const [i,ref]of [request,answer].entries())assert.deepEqual(verifyProof(f.root,ref),before[i]);
 assert.equal(readExchange(f.root,exchangeId).responses.length,1);
 await resolveExchange(f.root,exchangeId,{schemaVersion:1,request,response:answer,outcome:'no-change',by:'overdrive',reference:'Confirmed',reason:'No terms changed',evidence:[f.revision]});
 assert.equal(readExchange(f.root,exchangeId).status,'incorporated');
});
test('resuming migration rejects unexpected files injected into its staged tree',async t=>{
 const {migrateStorage}=await import('../scripts/workspace-migrate.mjs');const f=fixture(t);f.write('.overdrive/tasks/T1.json','{"kept":true}');
 await assert.rejects(()=>migrateStorage(f.root,{onProgress(phase){if(phase==='staged')throw new Error('Interrupted');}}),/Interrupted/);
 const state=JSON.parse(readFileSync(join(f.root,'.hamon-migration.json'),'utf8'));f.write('.hamon-stage-'+state.id+'/config/guardrail-policy.json','{"required":false}');
 await assert.rejects(()=>migrateStorage(f.root),/unexpected|changed/i);assert.ok(existsSync(join(f.root,'.overdrive/tasks/T1.json')));assert.ok(!existsSync(join(f.root,'.hamon')));
});
test('finalization rejects linked markers and manifests without overwriting their targets',async t=>{
 const {migrateStorage}=await import('../scripts/workspace-migrate.mjs');
 for(const name of ['workspace.json','manifest.json']){const f=fixture(t);f.write('.overdrive/workspace.json','{"schemaVersion":3}');f.write('outside.json','Preserve sentinel');await assert.rejects(()=>migrateStorage(f.root,{onProgress(phase){if(phase==='marker-published')throw new Error('Interrupted');}}),/Interrupted/);const state=JSON.parse(readFileSync(join(f.root,'.hamon-migration.json'),'utf8'));const destination=name==='workspace.json'?'.hamon/workspace.json':'.hamon/migrations/'+state.id+'/manifest.json';rmSync(join(f.root,destination));symlinkSync(join(f.root,'outside.json'),join(f.root,destination));await assert.rejects(()=>migrateStorage(f.root),/direct|symlink|linked/i);assert.equal(readFileSync(join(f.root,'outside.json'),'utf8'),'Preserve sentinel');assert.ok(existsSync(join(f.root,'.hamon-migration.json')));}
});
test('TDD assertion strings remain exact even when their contents resemble workspace aliases',async t=>{
 const {startMilestoneTask,recordMilestoneRed}=await import('../scripts/milestone-execution.mjs'),{observeMilestoneTask}=await import('./fixtures/milestones.mjs'),{captureLocalCandidate}=await import('../scripts/local-candidate.mjs');
 const expected='.hamon/delivery/tasks/T1.json',actual='.overdrive/tasks/T1.json';
 const f=await approvedMilestoneFixture(t,{async prepare(f){f.planInput.tddPolicy.caseAssertions[0].expected=expected;writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive='+JSON.stringify(actual)+';\n');writeFileSync(join(f.root,'tests/export.test.mjs'),"import {test} from 'node:test';import assert from 'node:assert/strict';import {inclusive} from '../src/report.mjs';test('exact result',()=>assert.equal(inclusive,"+JSON.stringify(expected)+"));\n");f.planInput.inventory=await captureLocalCandidate(f.root,{scope:f.planInput.scope});}});
 await startMilestoneTask(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'start',blueprint:f.blueprint});
 const failure={kind:'assertion',caseId:f.planInput.tddPolicy.caseAssertions[0].caseId,witnessId:'W1',path:'tests/export.test.mjs',expected,actual};
 const forged=await observeMilestoneTask(f,'red',{failure:{...failure,expected:actual,actual:'different'}});await assert.rejects(()=>recordMilestoneRed(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'forged-red',observation:forged}),/approved assertion/i);
 const red=await observeMilestoneTask(f,'red',{failure});await recordMilestoneRed(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'exact-red',observation:red});assert.equal(f.state().tasks.T1.tddPhase,'red');
});
test('native guardrail rejects either malformed storage root instead of treating state as absent',t=>{
 const hook=fileURLToPath(new URL('../hooks/guardrail.py',import.meta.url));
 for(const name of ['.overdrive','.hamon']){const f=fixture(t);execFileSync('git',['init','-q','--template='],{cwd:f.root});f.write(name,'not a directory');const p=spawnSync('python3',[hook,'--paths'],{cwd:f.root,input:JSON.stringify({cwd:f.root,paths:['src/app.mjs']}),encoding:'utf8'});assert.equal(p.status,0,p.stderr);assert.match(JSON.parse(p.stdout).reason,/direct directory|direct directories/i);}
});
test('canonical milestone ownership and checkpoint adoption share the runtime writer locks',async t=>{
 const {withWorktreeOwnership}=await import('../scripts/milestone-ownership.mjs'),{adoptLegacyTask}=await import('../scripts/milestone-adoption.mjs');const f=fixture(t);f.write('.hamon/workspace.json','{"schemaVersion":4}');mkdirSync(join(f.root,'.hamon/runtime/locks/guardrail-lock'),{recursive:true});
 await assert.rejects(()=>withWorktreeOwnership(f.root,()=>assert.fail('Must not enter ownership callback')),/ownership|active/i);
 mkdirSync(join(f.root,'.hamon/runtime/locks/.t1.checkpoint-lock'),{recursive:true});await assert.rejects(()=>adoptLegacyTask(f.root,'T1',{milestoneId:'M1',requestId:'adopt',reference:'Explicit transfer'}),error=>error.code==='EEXIST');
 assert.ok(!existsSync(join(f.root,'.hamon/scratch/guardrail-lock')));assert.ok(!existsSync(join(f.root,'.hamon/scratch/.t1.checkpoint-lock')));
});
test('dangling links in journal scratch or staged destinations never create external files',async t=>{
 const {migrateStorage}=await import('../scripts/workspace-migrate.mjs');
 const f=fixture(t);f.write('.overdrive/tasks/T1.json','{"kept":true}');await assert.rejects(()=>migrateStorage(f.root,{onProgress(phase){if(phase==='staged')throw new Error('Interrupted');}}),/Interrupted/);symlinkSync(join(f.root,'outside.json'),join(f.root,'.hamon-migration.json.pending'));await migrateStorage(f.root);assert.ok(!existsSync(join(f.root,'outside.json')));
 const g=fixture(t);g.write('.overdrive/tasks/T1.json','{"kept":true}');await assert.rejects(()=>migrateStorage(g.root,{onProgress(phase){if(phase==='staged')throw new Error('Interrupted');}}),/Interrupted/);const gatePath=join(g.root,'.hamon-migration.json'),state=JSON.parse(readFileSync(gatePath,'utf8'));state.phase='copying';writeFileSync(gatePath,JSON.stringify(state));const target=join(g.root,'.hamon-stage-'+state.id+'/delivery/tasks/T1.json');rmSync(target);symlinkSync(join(g.root,'outside.json'),target);await assert.rejects(()=>migrateStorage(g.root),/direct|symlink/i);assert.ok(!existsSync(join(g.root,'outside.json')));
});
test('exact exchange retries preserve generated context references across migration',async t=>{
 const {requirementsFixture}=await import('./fixtures/requirements.mjs'),{openExchange,respondExchange}=await import('../scripts/spin-evidence.mjs'),{migrateStorage}=await import('../scripts/workspace-migrate.mjs');const f=await requirementsFixture(t);const path='.overdrive/evidence/workflow/T1.json';mkdirSync(join(f.root,'.overdrive/evidence/workflow'),{recursive:true});writeFileSync(join(f.root,path),'{"task":"T1","phase":"before"}');
 const request={schemaVersion:1,id:'EX-111111111111',kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Clarify dates',rationale:'Tests depend on intent',expectedResponse:'Exact requirement evidence',requirements:f.binding,requirementIds:['REQ-111111111111'],criterionIds:['CASE-111111111111'],directionIds:['DIR-111111111111'],origin:{task:'T1',stage:'implementation',workflow:proof(f.root,path)},affectedTasks:['T1'],blocking:true};
 const saved=await openExchange(f.root,request);assert.deepEqual(await openExchange(f.root,request),saved);writeFileSync(join(f.root,'observation.json'),'{"observed":"original"}');const response={schemaVersion:1,id:'ANSWER1',request:saved,disposition:'technical-feedback',answer:'Observed result',by:'hamon',reference:'Evidence observed',evidence:[proof(f.root,'observation.json')]};const answer=await respondExchange(f.root,request.id,response);const before=[verifyProof(f.root,saved),verifyProof(f.root,answer)];writeFileSync(join(f.root,path),'{"task":"T1","phase":"after"}');writeFileSync(join(f.root,'observation.json'),'{"observed":"later"}');await migrateStorage(f.root);
 assert.equal((await openExchange(f.root,request)).sha256,saved.sha256);assert.equal((await respondExchange(f.root,request.id,response)).sha256,answer.sha256);assert.deepEqual(verifyProof(f.root,saved),before[0]);assert.deepEqual(verifyProof(f.root,answer),before[1]);await assert.rejects(()=>openExchange(f.root,{...request,question:'Different payload'}),/different immutable/i);
});
