import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {requirementsFixture, requirementsModel} from './fixtures/requirements.mjs';
import {validateRequirements, saveRequirementsRevision, acceptRequirements} from '../scripts/requirements-evidence.mjs';
import {verifyRoadmapRequirements, verifyTaskRequirements} from '../scripts/requirements-intake.mjs';
import {roadmapTaskBlocker} from '../scripts/evidence.mjs';
import {roadmapReviewBlocker, saveRoadmapAcceptance, verifyRoadmapAcceptance} from '../scripts/roadmap-state.mjs';
import {validateRoadmap} from '../../overdrive-review/scripts/build-roadmap.mjs';
import {updateReviewRecords} from '../scripts/review-records.mjs';
import {openExchange, readExchange} from '../scripts/spin-evidence.mjs';
import {taskCommunicationState} from '../scripts/communication-state.mjs';
import {readCommunicationEvidence} from '../scripts/communication-review.mjs';

const rule = {title:'Verify', applies:'Local delivery', pass:'Required checks pass', evidence:'Observed checks', decider:'Owner', onFail:'Fix affected work'};
const triage = (priority, changes = {}) => ({priority, rationale:'Assessed impact, urgency, dependencies and reversibility for this local action.', requiredNow:true, authorizedAlternative:false, revisit:'Before the affected action or when its conditions change.', ...changes});
const decision = (priority, changes = {}) => ({title:'Export choice', question:'Choose the local export contract', owner:'Owner', tasks:['T1'], triage:triage(priority), ...changes});
const task = (id, changes = {}) => ({id, title:id, summary:'Local export work', owner:'Agent', priority:'normal', status:'ready', dependencies:[], acceptance:['Verify local behavior'], ...changes});
const roadmap = (changes = {}) => ({title:'Local export', summary:'Deliver accepted behavior locally', version:'R1', state:'proposed', source:'roadmap.json', git:{endpoint:'worktree', state:'agreed'}, scope:{in:['Local export'], out:[]}, tasks:[task('T1'), task('T2')], decisions:[], gates:{approve:[rule], quality:[rule]}, ...changes});
const requirementDecision = (priority, blocking, changes = {}) => ({id:'DEC-111111111111', question:'Choose the export contract', owner:'Owner', requirements:['REQ-111111111111'], blocking, triage:triage(priority), ...changes});

for (const priority of ['medium', 'low']) {
  test(priority+' decisions retain affected task links without blocking task or roadmap readiness', () => {
    const model = roadmap({decisions:[decision(priority)]});
    assert.equal(roadmapTaskBlocker(model, model.tasks[0]), undefined);
    assert.equal(roadmapReviewBlocker(model), undefined);
  });
  test(priority+' requirement decisions cannot claim a blocking hold', () => {
    const model = requirementsModel();
    model.decisions = [requirementDecision(priority, true)];
    assert.throws(() => validateRequirements(model), /triage|blocking|priority/i);
  });
}

for (const priority of ['critical', 'high']) {
  test(priority+' decisions hold dependent tasks while independent cards remain reviewable', () => {
    const model = roadmap({decisions:[decision(priority)]});
    assert.match(roadmapTaskBlocker(model, model.tasks[0]), /decision/i);
    assert.equal(roadmapTaskBlocker(model, model.tasks[1]), undefined);
    assert.equal(roadmapReviewBlocker(model), undefined);
  });
  for (const alternative of [{requiredNow:false}, {authorizedAlternative:true}]) {
    test(priority+' priority alone cannot block when '+JSON.stringify(alternative), () => {
      const model = roadmap({decisions:[decision(priority, {triage:triage(priority, alternative)})]});
      assert.equal(roadmapTaskBlocker(model, model.tasks[0]), undefined);
      assert.equal(roadmapReviewBlocker(model), undefined);
    });
  }
}

test('a blocking decision also holds downstream dependent work', () => {
  const model = roadmap({tasks:[task('T1'), task('T2'), task('T3', {dependencies:['T1']})], decisions:[decision('high')]});
  assert.match(roadmapTaskBlocker(model, model.tasks[2]), /decision|prerequisite/i);
  assert.equal(roadmapTaskBlocker(model, model.tasks[1]), undefined);
});

test('malformed or inconsistent triage is rejected by requirements and roadmap authoring', () => {
  for (const changes of [{priority:'normal'}, {rationale:''}, {requiredNow:'yes'}, {authorizedAlternative:null}, {revisit:''}]) {
    const model = roadmap({decisions:[decision('high', {triage:triage('high', changes)})]});
    assert.throws(() => validateRoadmap(model), /triage|priority|rationale|boolean|revisit/i);
    const requirements = requirementsModel(); requirements.decisions=[requirementDecision('high', true, {triage:triage('high', changes)})];
    assert.throws(() => validateRequirements(requirements), /triage|priority|rationale|boolean|revisit/i);
  }
  const requirements = requirementsModel(); requirements.decisions=[requirementDecision('high', false)];
  assert.throws(() => validateRequirements(requirements), /triage|blocking/i);
});

test('historical untriaged decisions preserve their existing holds', () => {
  const old = decision('high'); delete old.triage;
  const model = roadmap({decisions:[old]});
  assert.match(roadmapTaskBlocker(model, model.tasks[0]), /decision/i);
  assert.match(roadmapReviewBlocker(model), /resolve|decision/i);
});

test('historical untriaged ancestor decisions do not introduce a new transitive hold', () => {
  const old=decision('high'); delete old.triage;
  const model=roadmap({tasks:[task('T1'),task('T2',{dependencies:['T1']})],decisions:[old]});
  assert.match(roadmapTaskBlocker(model,model.tasks[0]),/decision/i);
  assert.equal(roadmapTaskBlocker(model,model.tasks[1]),undefined);
});

async function boundRoadmap(t, priority, blocking) {
  const f = await requirementsFixture(t);
  const model = {...f.model, revision:'R2-222222222222', decisions:[requirementDecision(priority, blocking)]};
  const revision = await saveRequirementsRevision(f.root, model);
  const binding = await acceptRequirements(f.root, revision, {by:'Owner', reference:'Owner accepts the exact revision and records its open decision.'});
  const link = {requirement:'REQ-111111111111', criteria:['CASE-111111111111'], direction:['DIR-111111111111']};
  const mapped = roadmap({schemaVersion:1, requirements:binding, requirementScope:{included:['CASE-111111111111'], excluded:[], direction:['DIR-111111111111']}, tasks:[task('T1', {requirementLinks:[link]})], decisions:[decision(priority, {requirementDecision:model.decisions[0].id})]});
  return {...f, binding, mapped};
}

test('deferred requirement decisions remain traceable without blocking included criteria', async t => {
  const f = await boundRoadmap(t, 'medium', false);
  assert.deepEqual(verifyTaskRequirements(f.root, f.mapped, 'T1'), f.binding);
  const hidden = structuredClone(f.mapped); hidden.decisions=[];
  assert.throws(() => verifyRoadmapRequirements(f.root, hidden), /decision|triage|trace/i);
});

test('accepted requirement triage cannot be downgraded in its roadmap mapping', async t => {
  const f = await boundRoadmap(t, 'high', true);
  f.mapped.decisions[0].triage=triage('low');
  assert.throws(() => verifyRoadmapRequirements(f.root, f.mapped), /decision|triage|blocking/i);
  assert.throws(() => verifyTaskRequirements(f.root, f.mapped, 'T1'), /decision|triage|blocking/i);
});

function request(f, priority, blocking, extra = {}) {
  return {schemaVersion:1, id:'EX-111111111111', kind:'clarification', from:'overdrive', to:'hamon', owner:'Owner', question:'Clarify an export choice', rationale:'Current local delivery decision', expectedResponse:'Intent or technical feedback', requirements:f.binding, requirementIds:['REQ-111111111111'], criterionIds:['CASE-111111111111'], directionIds:[], origin:{task:'T1', stage:'implementation'}, affectedTasks:['T1'], blocking, triage:triage(priority), ...extra};
}

test('Spin rejects a low-priority blocking request before it creates a task hold', async t => {
  const f = await requirementsFixture(t);
  await assert.rejects(openExchange(f.root, request(f, 'low', true)), /triage|blocking|priority/i);
});

test('deferred Spin questions remain open without checkpoint holds, while high-priority holds stay scoped', async t => {
  const f = await requirementsFixture(t);
  const active = {schemaVersion:4, id:'T1', stage:'implementation', status:'in-progress', requirements:f.binding, spinHolds:[]};
  await openExchange(f.root, request(f, 'medium', false));
  assert.deepEqual(taskCommunicationState(f.root, active).holds, []);
  await openExchange(f.root, request(f, 'high', true, {id:'EX-222222222222'}));
  assert.equal(taskCommunicationState(f.root, active).holds.length, 1);
  assert.deepEqual(taskCommunicationState(f.root, {id:'T2'}).holds, []);
});

test('malformed Spin triage cannot conceal an implicit hold behind a false blocking flag', async t => {
  const f=await requirementsFixture(t);const input=request(f,'high',true);
  const ref=await openExchange(f.root,input);input.blocking=false;
  writeFileSync(join(f.root,ref.path),JSON.stringify(input));
  assert.throws(()=>readExchange(f.root,input.id),/triage|blocking/i);
  const active={schemaVersion:4,id:'T1',stage:'implementation',requirements:f.binding,spinHolds:[]};
  const state=taskCommunicationState(f.root,active);
  assert.equal(state.holds.length,1);assert.ok(state.issues.some(issue=>/unverifiable|triage/i.test(issue)));
  assert.deepEqual(taskCommunicationState(f.root,{id:'T2'}).holds,[]);
  const projected=await readCommunicationEvidence(f.root,[]);
  assert.equal(projected.exchanges[0].status,'unverified');assert.equal(projected.exchanges[0].blocking,true);
});

test('a refined roadmap promotes only independent cards while preserving blocked cards and decisions', async t => {
  const f = await requirementsFixture(t);
  const write = (name, model) => writeFileSync(join(f.root,name), JSON.stringify(model));
  const first = {requirement:'REQ-111111111111', criteria:['CASE-111111111111'], direction:['DIR-111111111111']};
  const support = {requirement:'REQ-111111111111', criteria:[], direction:[], rationale:'Local setup documentation supports the accepted export'};
  const model = roadmap({schemaVersion:1, paperOnly:true, requirements:f.binding, requirementScope:{included:['CASE-111111111111'], excluded:[], direction:['DIR-111111111111']}, tasks:[task('T1',{status:'proposed',requirementLinks:[first]}),task('T2',{status:'proposed',requirementLinks:[support]})], decisions:[decision('high')]});
  delete model.source; write('coarse.json',model);
  const coarse = await updateReviewRecords(f.root,['roadmap','csv','coarse','coarse.json']);
  const refined = {...model,version:'R2',tasks:model.tasks.map(x=>({...x,estimateMinutes:30})),refinement:{from:coarse.artifact,cards:[{from:'T1',tasks:['T1']},{from:'T2',tasks:['T2']}]}};
  write('refined.json',refined);const saved=await updateReviewRecords(f.root,['roadmap','csv','refined','refined.json']);
  const delivery={...refined,version:'R3',paperOnly:false,promotes:saved.artifact,tasks:refined.tasks.map(x=>({...x,status:x.id==='T1'?'blocked':'ready'}))}; delete delivery.refinement;
  write('delivery.json',delivery);const promoted=await updateReviewRecords(f.root,['roadmap','csv','delivery','delivery.json']);
  const accepted=await saveRoadmapAcceptance(f.root,promoted.artifact.path,{by:'Owner',reference:'Owner accepts independent delivery and explicit blocked scope',sha256:promoted.source.sha256,artifactSha256:promoted.artifact.sha256});
  const verified=verifyRoadmapAcceptance(f.root,accepted.acceptance);
  assert.equal(verified.nodes.find(x=>x.id==='T1').status,'blocked');assert.equal(verified.nodes.find(x=>x.id==='T2').status,'ready');
  assert.equal(roadmapTaskBlocker(verified.model,verified.nodes[1]),undefined);
  const bypass={...delivery,version:'R4',tasks:delivery.tasks.map(x=>({...x,status:'ready'}))};write('bypass.json',bypass);
  await assert.rejects(updateReviewRecords(f.root,['roadmap','csv','bypass','bypass.json']),/preserve|blocked|decision/i);
});
