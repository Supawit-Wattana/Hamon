import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {qualityFixture} from '../../overdrive/tests/fixtures/quality-delivery.mjs';
import {listReviewActions} from '../scripts/review-actions.mjs';
import {submitReviewDecision} from '../scripts/review-decisions.mjs';
test('Quality UI approval requires actual checks and binds the same candidate without stage advancement',async t=>{
 const f=await qualityFixture(t);const current={...f.current};delete current.qualityDecision;rmSync(join(f.root,f.current.qualityDecision.path));f.checkpoint(current);
 assert.throws(()=>f.run('quality',f.workflow,f.checks),/Quality decision/);
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='quality.approve');assert.ok(action,'eligible quality action');
 const request={schemaVersion:1,requestId:'UI-QUALITY-111111111111',actionId:action.id,expected:action.expected,by:'Owner',comment:'Fixture owner explicitly approves tested candidate'};
 const saved=await submitReviewDecision(f.root,request);assert.equal(saved.status,'recorded');assert.equal(f.run('quality',f.workflow,f.checks).ready,true);assert.equal(f.run('checkpoint','T1').task.stage,'quality');
 assert.equal((await submitReviewDecision(f.root,request)).reused,true);
});
test('failed or missing actual checks cannot offer Quality approval',async t=>{
 const f=await qualityFixture(t);f.write(f.checkPath,{});assert.ok(!(await listReviewActions(f.root)).some(a=>a.kind==='quality.approve'));
});

test('replaying an earlier Quality approval cannot replace a later explicit rejection',async t=>{
 const f=await qualityFixture(t);const current={...f.current};delete current.qualityDecision;rmSync(join(f.root,f.current.qualityDecision.path));f.checkpoint(current);
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='quality.approve');const request={schemaVersion:1,requestId:'UI-QUALITY-REPLAY',actionId:action.id,expected:action.expected,by:'Owner',comment:'Approve exact fixture candidate'};
 await submitReviewDecision(f.root,request);
 const rejection='.overdrive/evidence/workflow/T1-later-rejection.json';f.write(rejection,{task:'T1',workflow:f.workflow,candidate:f.candidate,planSha256:f.record.plan.source.sha256,termsSha256:f.record.plan.approval.termsSha256,outcome:'changes-requested',by:'Owner',reference:'Later explicit owner rejection'});
 const rejected=f.run('proof',rejection);f.checkpoint({...current,qualityDecision:rejected});assert.throws(()=>f.run('quality',f.workflow,f.checks),/changes requested/i);
 await submitReviewDecision(f.root,request);
 assert.deepEqual(JSON.parse(readFileSync(join(f.root,'.overdrive/tasks/T1.json'))).qualityDecision,rejected);assert.throws(()=>f.run('quality',f.workflow,f.checks),/changes requested/i);
});
test('approval recovery rejects a canonical rejection even with the same request citation',async t=>{
 const f=await qualityFixture(t);const current={...f.current};delete current.qualityDecision;rmSync(join(f.root,f.current.qualityDecision.path));f.checkpoint(current);
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='quality.approve');const request={schemaVersion:1,requestId:'UI-QUALITY-OUTCOME',actionId:action.id,expected:action.expected,by:'Owner',comment:'Explicit fixture approval'};
 const saved=await submitReviewDecision(f.root,request);
 const body=JSON.parse(readFileSync(join(f.root,saved.result.decision.path)));f.write(saved.result.decision.path,{...body,outcome:'changes-requested'});
 await assert.rejects(submitReviewDecision(f.root,request),/outcome|conflict|rejected/i);
});
for(const endpointKind of ['commit','push','pull-request','merge'])for(const view of ['index','commit'])test('Quality UI supports '+endpointKind+' endpoint via exact '+view+' evidence',async t=>{
 const f=await qualityFixture(t,{endpointKind,view});const current={...f.current};delete current.qualityDecision;rmSync(join(f.root,f.current.qualityDecision.path));f.checkpoint(current);
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='quality.approve');assert.ok(action,'actual passed '+view+' checks offer the required decision');assert.equal(action.expected.view,view);
 if(view==='commit')assert.equal(action.expected.revision,f.revision);
 await submitReviewDecision(f.root,{schemaVersion:1,requestId:'ENDPOINT-'+endpointKind+'-'+view,actionId:action.id,expected:action.expected,by:'Owner',comment:'Fixture explicitly approves this candidate'});
 assert.equal(f.run('quality',f.workflow,f.checks,view,...(f.revision?[f.revision]:[])).ready,true);
});
test('recovery preserves a changed checkpoint even when it has no decision pointer',async t=>{
 const f=await qualityFixture(t);const current={...f.current};delete current.qualityDecision;f.checkpoint(current);
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='quality.approve');const request={schemaVersion:1,requestId:'RECOVER-CHANGED-CHECKPOINT',actionId:action.id,expected:action.expected,by:'Owner',comment:'Explicit fixture review'};
 await submitReviewDecision(f.root,request);f.checkpoint({...current,next:'Later independent domain instruction'});const before=readFileSync(join(f.root,'.overdrive/tasks/T1.json'),'utf8');
 const replay=await submitReviewDecision(f.root,request);assert.equal(replay.result.checkpointLinked,false);assert.equal(replay.result.recovery.owner,'overdrive');assert.equal(readFileSync(join(f.root,'.overdrive/tasks/T1.json'),'utf8'),before);
});
test('final hosted Quality decision preserves a still-pending commit handoff and refuses a closed checkpoint',async t=>{
 const f=await qualityFixture(t,{endpointKind:'push',view:'commit'});const current={...f.current,stage:'handoff',status:'pending'};delete current.qualityDecision;f.checkpoint(current);
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='quality.approve');assert.ok(action,'final evidence enables the declared reviewer at a pending handoff');
 await submitReviewDecision(f.root,{schemaVersion:1,requestId:'HOSTED-FINAL-QUALITY',actionId:action.id,expected:action.expected,by:'Owner',comment:'Final hosted results reviewed'});
 assert.equal(f.run('quality',f.workflow,f.checks,'commit',f.revision).ready,true);const after=JSON.parse(readFileSync(join(f.root,'.overdrive/tasks/T1.json')));assert.equal(after.stage,'handoff');assert.equal(after.status,'pending');
 f.checkpoint({...current,stage:'done',status:'done'});assert.ok(!(await listReviewActions(f.root)).some(a=>a.kind==='quality.approve'));
});
