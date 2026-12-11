import {hostname} from 'node:os';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {existsSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {requirementsFixture} from '../../overdrive/tests/fixtures/requirements.mjs';
import {requirementsCommand} from '../../hamon/scripts/requirements.mjs';
import {proof} from '../../overdrive/scripts/repo-evidence.mjs';
const api=new URL('../scripts/review-decisions.mjs',import.meta.url);
async function fixture(t){const f=await requirementsFixture(t,{accepted:false});assert.ok(existsSync(api),'decision service is implemented');const {listReviewActions}=await import('../scripts/review-actions.mjs');const {submitReviewDecision}=await import(api);const action=(await listReviewActions(f.root)).find(a=>a.kind==='requirements.accept');assert.ok(action);return {...f,submitReviewDecision,action,request:{schemaVersion:1,requestId:'DECISION-111111111111',actionId:action.id,expected:action.expected,by:'Owner',comment:'Explicit fixture acceptance'}};}
test('human acceptance records the exact domain binding and duplicate retry reuses it',async t=>{const f=await fixture(t);const saved=await f.submitReviewDecision(f.root,f.request);assert.equal(saved.status,'recorded');const inspect=await requirementsCommand(f.root,['inspect',f.revision.path]);assert.equal(inspect.accepted,true);const before=proof(f.root,inspect.binding.acceptance.path);const retry=await f.submitReviewDecision(f.root,f.request);assert.equal(retry.reused,true);assert.deepEqual(proof(f.root,before.path),before);});
test('wrong owner, unexpected fields and stale evidence create no acceptance',async t=>{const f=await fixture(t);for(const request of [{...f.request,by:'Other'},{...f.request,command:'touch bad'},{...f.request,expected:{...f.request.expected,target:{...f.action.target,sha256:'a'.repeat(64)}}}])await assert.rejects(f.submitReviewDecision(f.root,request));assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,false);});
test('a request ID cannot be reused for a different explicit decision',async t=>{const f=await fixture(t);await f.submitReviewDecision(f.root,f.request);await assert.rejects(f.submitReviewDecision(f.root,{...f.request,comment:'different'}),/different|conflict/i);});
test('domain result saved before an interrupted response is recovered without a second acceptance',async t=>{const f=await fixture(t);await f.submitReviewDecision(f.root,f.request);rmSync(join(f.root,'.overdrive/evidence/review-decisions',f.request.requestId,'result.json'));const saved=await f.submitReviewDecision(f.root,f.request);assert.equal(saved.status,'recorded');assert.equal(saved.reused,true);assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,true);});
test('audit refresh failure does not turn a valid acceptance into a failed save',async t=>{const f=await fixture(t);mkdirSync(join(f.root,'.overdrive/review'),{recursive:true});writeFileSync(join(f.root,'.overdrive/review/index.html'),'audit');rmSync(join(f.root,'.overdrive/review'),{recursive:true});writeFileSync(join(f.root,'.overdrive/review'),'conflict');const saved=await f.submitReviewDecision(f.root,f.request);assert.equal(saved.status,'recorded');assert.ok(saved.auditWarnings.length);assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,true);});
test('request changes records human feedback without accepting or mutating requirements',async t=>{const f=await fixture(t);const {listReviewActions}=await import('../scripts/review-actions.mjs');const action=(await listReviewActions(f.root)).find(a=>a.kind==='review.requestChanges');const before=readFileSync(join(f.root,f.revision.path));const result=await f.submitReviewDecision(f.root,{...f.request,actionId:action.id,expected:action.expected,comment:'Please clarify empty ranges'});assert.equal(result.status,'recorded');assert.deepEqual(readFileSync(join(f.root,f.revision.path)),before);assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,false);});

import {deliveryFixture} from './fixtures/decisions.mjs';
test('roadmap and plan controls record existing domain receipts without activating delivery',async t=>{
 const f=await deliveryFixture(t);const {listReviewActions}=await import('../scripts/review-actions.mjs');const {submitReviewDecision}=await import(api);
 let action=(await listReviewActions(f.root)).find(a=>a.kind==='roadmap.accept'&&a.eligible);assert.ok(action);
 const request=a=>({schemaVersion:1,requestId:'UI-'+a.kind.replaceAll('.','-'),actionId:a.id,expected:a.expected,by:'Owner',comment:'Synthetic explicit owner decision'});
 const road=await submitReviewDecision(f.root,request(action));assert.ok(road.result.acceptance);
 const plan=await f.makePlan();action=(await listReviewActions(f.root)).find(a=>a.kind==='plan.approve');assert.ok(action);
 const result=await submitReviewDecision(f.root,request(action));assert.equal(result.status,'recorded');
 const record=JSON.parse(readFileSync(join(f.root,plan.path)));assert.equal(record.plan.approval.by,'Owner');assert.ok(!existsSync(join(f.root,'.overdrive/guardrail.json')));
});
test('changed workflow terms reject the original browser plan action',async t=>{
 const f=await deliveryFixture(t);const plan=await f.makePlan();const {listReviewActions}=await import('../scripts/review-actions.mjs');const {submitReviewDecision}=await import(api);
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='plan.approve');assert.ok(action);
 const record=JSON.parse(readFileSync(join(f.root,plan.path)));record.plan.endpoint='changed endpoint';f.write(plan.path,record);
 await assert.rejects(submitReviewDecision(f.root,{schemaVersion:1,requestId:'UI-STALE',actionId:action.id,expected:action.expected,by:'Owner',comment:'Approve reviewed version'}),/changed|terms|target/i);
 assert.equal(JSON.parse(readFileSync(join(f.root,plan.path))).plan.approval,undefined);
});

import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sha256} from '../../overdrive/scripts/evidence.mjs';
test('conditional Design UI approval uses the existing exact source and reviewer checks',async t=>{
 const f=await deliveryFixture(t,{design:true});const {saveRoadmapAcceptance}=await import('../../overdrive/scripts/roadmap-state.mjs');
 await saveRoadmapAcceptance(f.root,f.saved.artifact.path,{by:'Owner',reference:'Fixture owner accepts Design-gated roadmap',sha256:f.saved.source.sha256,artifactSha256:f.saved.artifact.sha256});
 f.write('design-source.md','# Local boundary');f.write('design-input.json',{title:'CSV boundary',summary:'Local documentation',sourceProof:proof(f.root,'design-source.md'),roadmapArtifact:f.saved.artifact.path,backend:{nodes:[{id:'docs',name:'Documentation',summary:'Local contract',checks:['Inspect local behavior'],contract:{response:'Local usage'}}]}});
 execFileSync(process.execPath,[fileURLToPath(new URL('../../overdrive/scripts/design-evidence.mjs',import.meta.url)),'record','T1','D1','design-input.json'],{cwd:f.root,stdio:'pipe'});
 const {listReviewActions}=await import('../scripts/review-actions.mjs');const {submitReviewDecision}=await import(api);const action=(await listReviewActions(f.root)).find(a=>a.kind==='design.approve');assert.ok(action);
 await submitReviewDecision(f.root,{schemaVersion:1,requestId:'UI-DESIGN-111111111111',actionId:action.id,expected:action.expected,by:'Owner',comment:'Explicit Design fixture approval'});
 const receiptPath='.overdrive/evidence/design-review/T1/decisions/D1.json';const receipt=JSON.parse(readFileSync(join(f.root,receiptPath)));assert.equal(receipt.outcome,'approved');
 f.write(receiptPath,{...receipt,outcome:'changes-requested'});
 assert.ok(!(await listReviewActions(f.root)).some(a=>a.kind==='design.approve'),'a decided Design needs a follow-up revision, not another approval');
 await assert.rejects(submitReviewDecision(f.root,{schemaVersion:1,requestId:'UI-DESIGN-111111111111',actionId:action.id,expected:action.expected,by:'Owner',comment:'Explicit Design fixture approval'}),/outcome.*conflict/i);
});
test('a confirmed dead request lock is recovered without replacing canonical records',async t=>{
 const f=await fixture(t);const pid=Number(execFileSync(process.execPath,['-e','process.stdout.write(String(process.pid))'],{encoding:'utf8'}));
 const lock=join(f.root,'.overdrive/scratch/.central-review-lock-'+sha256('request/'+f.request.requestId));mkdirSync(lock,{recursive:true});writeFileSync(join(lock,'owner.json'),JSON.stringify({host:hostname(),pid,nonce:'dead-owner'}));
 assert.equal((await f.submitReviewDecision(f.root,f.request)).status,'recorded');
});
test('simultaneous explicit retries do not create competing acceptance receipts',async t=>{
 const f=await fixture(t);const results=await Promise.allSettled([f.submitReviewDecision(f.root,f.request),f.submitReviewDecision(f.root,f.request)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await f.submitReviewDecision(f.root,f.request)).reused,true);
});

test('an unrelated later draft does not block retry of an unchanged reviewed target',async t=>{
 const f=await fixture(t);const donor=await fixture(t);await donor.submitReviewDecision(donor.root,donor.request);
 // Reproduce a crash immediately after durable intent: copy a real identical intent,
 // without its canonical acceptance/result, into the otherwise identical fixture.
 const folder='.overdrive/evidence/review-decisions/'+f.request.requestId;mkdirSync(join(f.root,folder),{recursive:true});
 writeFileSync(join(f.root,folder,'request.json'),readFileSync(join(donor.root,folder,'request.json')));
 const {saveRequirementsRevision}=await import('../../overdrive/scripts/requirements-evidence.mjs');await saveRequirementsRevision(f.root,{...f.model,revision:'R2-222222222222',title:'Later unaccepted draft'});
 assert.equal((await f.submitReviewDecision(f.root,f.request)).status,'recorded');
});

test('accepted requirements still support standalone target-bound Request changes',async t=>{
 const f=await fixture(t);await f.submitReviewDecision(f.root,f.request);const {listReviewActions}=await import('../scripts/review-actions.mjs');
 const actions=await listReviewActions(f.root);assert.ok(!actions.some(a=>a.kind==='requirements.accept'));
 const feedback=actions.find(a=>a.kind==='review.requestChanges'&&a.target.path===f.revision.path);assert.ok(feedback,'accepted target retains human feedback');
 const before=proof(f.root,f.revision.path.replace('/requirements.json','/acceptance.json'));
 await f.submitReviewDecision(f.root,{...f.request,requestId:'FEEDBACK-ACCEPTED',actionId:feedback.id,expected:feedback.expected,comment:'Please propose a narrower boundary'});
 assert.deepEqual(proof(f.root,before.path),before);
});
