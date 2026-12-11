import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, chmodSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {approvedMilestoneFixture, observeMilestoneTask, milestoneFinalEvidence, milestoneQualityFixture} from './fixtures/milestones.mjs';
import {startMilestoneTask, recordMilestoneRed, recordMilestoneGreen, finishMilestoneTask, verifyMilestoneEdit} from '../scripts/milestone-execution.mjs';
import {sha256} from '../scripts/repo-evidence.mjs';
import {milestoneImplementationExit} from '../scripts/milestone-quality.mjs';
import {milestoneGuardrail} from '../scripts/milestone-guardrail.mjs';
import {verifyTestIntegrity} from '../scripts/quality-evidence.mjs';
import {capture, candidate} from '../scripts/evidence.mjs';

const hook = fileURLToPath(new URL('../hooks/guardrail.py', import.meta.url));
const input = (f, requestId, extra = {}) => ({expected: f.stateProof().sha256, requestId, ...extra});
const added = "test('additional approved boundary',()=>assert.equal(typeof inclusive,'boolean'));\n";

test('an existing milestone test accepts additive coverage through the real hook and TDD exit', async t => {
 const f = await approvedMilestoneFixture(t);
 writeFileSync(join(f.root, '.overdrive/guardrail-policy.json'), JSON.stringify({required: true, test_patterns: ['tests/*'], production_patterns: ['src/*']}));
 await startMilestoneTask(f.root, 'M1', 'T1', input(f, 'start', {blueprint: f.blueprint}));
 await milestoneGuardrail(f.root, 'M1', 'activate');
 const path = 'tests/export.test.mjs', before = readFileSync(join(f.root, path), 'utf8');
 const check = content => JSON.parse(spawnSync('python3', [hook, '--claude'], {
  cwd: f.root, encoding: 'utf8', input: JSON.stringify({hook_event_name: 'PreToolUse', tool_name: 'Write', cwd: f.root, tool_input: {file_path: path, content}}),
 }).stdout);
 assert.deepEqual(check(before + added), {});
 const structured=(mode,event)=>JSON.parse(spawnSync('python3',[hook,mode],{cwd:f.root,encoding:'utf8',input:JSON.stringify(event)}).stdout);
 const edit={hook_event_name:'PreToolUse',tool_name:'Edit',cwd:f.root,tool_input:{file_path:path,old_string:before,new_string:before+added}};
 assert.deepEqual(structured('--claude',edit),{});
 const eof=before.trimEnd().split('\n').at(-1);
 const patch=`*** Begin Patch\n*** Update File: ${path}\n@@\n ${eof}\n+${added.trimEnd()}\n*** End of File\n*** End Patch`;
 const codex=command=>structured('--codex',{hook_event_name:'PreToolUse',tool_name:'apply_patch',cwd:f.root,tool_input:{command}});
 assert.deepEqual(codex(patch),{});
 assert.equal(codex(patch.replace(' '+eof,'-'+eof)).hookSpecificOutput?.permissionDecision,'deny');
 for(const tool of ['write','write_file'])assert.deepEqual(structured('--paths',{cwd:f.root,paths:[path],proposal:{tool,input:{content:before+added}}}),{});
 chmodSync(join(f.root,path),0o755);
 assert.equal(check(before+added).hookSpecificOutput?.permissionDecision,'deny');
 chmodSync(join(f.root,path),0o644);
 assert.match(check('// removed old cases\n').hookSpecificOutput.permissionDecisionReason, /test|additive|correction/i);
 writeFileSync(join(f.root, path), before + added);
 await recordMilestoneRed(f.root, 'M1', 'T1', input(f, 'red', {observation: await observeMilestoneTask(f, 'red')}));
 assert.equal(check(before + added + '// changed current RED witness\n').hookSpecificOutput?.permissionDecision, 'deny');
 writeFileSync(join(f.root, 'src/report.mjs'), 'export const inclusive = true;\n');
 await recordMilestoneGreen(f.root, 'M1', 'T1', input(f, 'green', {observation: await observeMilestoneTask(f, 'green')}));
 await finishMilestoneTask(f.root, 'M1', 'T1', input(f, 'finish'));
 await milestoneImplementationExit(f.root, 'M1', input(f, 'exit', await milestoneFinalEvidence(f)));
 assert.equal(f.state().stage, 'review');
 assert.ok(readFileSync(join(f.root, path), 'utf8').startsWith(before));
});

test('an append outside a verified task cannot change the final candidate tests', async t => {
 const f = await milestoneQualityFixture(t, {stage: 'implementation'});
 const path = join(f.root, 'tests/export.test.mjs');
 writeFileSync(path, readFileSync(path, 'utf8') + '// unowned addition after completion\n');
 const evidence = await milestoneFinalEvidence(f);
 await assert.rejects(() => milestoneImplementationExit(f.root, 'M1', input(f, 'unowned-exit', evidence)), /test|witness|correction/i);
});
test('a new final test outside a verified task cannot enter Review',async t=>{
 const f=await milestoneQualityFixture(t,{stage:'implementation'});
 writeFileSync(join(f.root,'tests/unowned.test.mjs'),'// no verified task owns this file\n');
 const evidence=await milestoneFinalEvidence(f);
 await assert.rejects(()=>milestoneImplementationExit(f.root,'M1',input(f,'new-test-exit',evidence)),/test|verified|task/i);
});

test('every current RED path is protected including new and correction-authorized tests',async t=>{
 const f=await approvedMilestoneFixture(t),path='tests/export.test.mjs',extra='tests/additional.test.mjs';
 await startMilestoneTask(f.root,'M1','T1',input(f,'start',{blueprint:f.blueprint,testCorrections:{[path]:{caseId:f.planInput.tddPolicy.caseAssertions[0].caseId,reason:'Approved setup correction'}}}));
 writeFileSync(join(f.root,extra),'// an additional witness\n');
 const hashes=Object.fromEntries([path,extra].map(p=>[p,sha256(readFileSync(join(f.root,p)))]));
 await recordMilestoneRed(f.root,'M1','T1',input(f,'red',{observation:await observeMilestoneTask(f,'red',{testSha256:hashes})}));
 const active={milestoneId:'M1',taskId:'T1',epoch:f.state().activeTask.epoch};
 for(const p of [path,extra])assert.throws(()=>verifyMilestoneEdit(f.root,active,{paths:[p]}),/RED|witness/i);
});
test('a second RED cannot replace the current attempt witness',async t=>{
 const f=await approvedMilestoneFixture(t),path='tests/export.test.mjs';
 await startMilestoneTask(f.root,'M1','T1',input(f,'start',{blueprint:f.blueprint}));
 await recordMilestoneRed(f.root,'M1','T1',input(f,'red',{observation:await observeMilestoneTask(f,'red')}));
 writeFileSync(join(f.root,path),readFileSync(join(f.root,path),'utf8')+'// attempt to replace RED\n');
 const second=await observeMilestoneTask(f,'red');
 await assert.rejects(()=>recordMilestoneRed(f.root,'M1','T1',input(f,'second-red',{observation:second})),/RED|attempt|witness/i);
});

test('RED witness mode remains immutable even with a prior correction rationale',async t=>{
 const f=await approvedMilestoneFixture(t),path='tests/export.test.mjs';
 await startMilestoneTask(f.root,'M1','T1',input(f,'start',{blueprint:f.blueprint,testCorrections:{[path]:{caseId:f.planInput.tddPolicy.caseAssertions[0].caseId,reason:'Approved setup correction'}}}));
 await recordMilestoneRed(f.root,'M1','T1',input(f,'red',{observation:await observeMilestoneTask(f,'red')}));
 chmodSync(join(f.root,path),0o755);writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive = true;\n');
 const observation=await observeMilestoneTask(f,'green');
 await assert.rejects(()=>recordMilestoneGreen(f.root,'M1','T1',input(f,'green',{observation})),/RED|witness|mode/i);
});

test('verify-edit rejects a fabricated after digest without recomputable proposed bytes',async t=>{
 const f=await approvedMilestoneFixture(t),path='tests/export.test.mjs';
 await startMilestoneTask(f.root,'M1','T1',input(f,'start',{blueprint:f.blueprint}));
 const active={milestoneId:'M1',taskId:'T1',epoch:f.state().activeTask.epoch};
 assert.throws(()=>verifyMilestoneEdit(f.root,active,{paths:[path],testAdditions:{[path]:{beforeSha256:sha256(readFileSync(join(f.root,path))),afterSha256:'a'.repeat(64)}}}),/test|correction|proposal/i);
});

test('an additive test cannot hide a rewrite deletion or mode change at RED', async t => {
 const f = await approvedMilestoneFixture(t);
 await startMilestoneTask(f.root, 'M1', 'T1', input(f, 'start', {blueprint: f.blueprint}));
 const path = join(f.root, 'tests/export.test.mjs'), before = readFileSync(path, 'utf8');
 writeFileSync(path, before.replace("'node:test'", '"node:test"') + added);
 await assert.rejects(async () => recordMilestoneRed(f.root, 'M1', 'T1', input(f, 'rewrite', {observation: await observeMilestoneTask(f, 'red')})), /test|correction/i);
 writeFileSync(path, before + added);chmodSync(path, 0o755);
 await assert.rejects(async () => recordMilestoneRed(f.root, 'M1', 'T1', input(f, 'mode', {observation: await observeMilestoneTask(f, 'red')})), /test|mode|correction/i);
 chmodSync(path, 0o644);
});

function legacy(t) {
 const root = mkdtempSync(join(tmpdir(), 'additive-legacy-'));
 t.after(() => rmSync(root, {recursive: true, force: true}));
 mkdirSync(join(root, 'tests'));writeFileSync(join(root, 'tests/existing.mjs'), '// existing approved test\n');
 const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: 'pipe'});
 git('init', '-q', '--template=');git('add', 'tests/existing.mjs');git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'baseline');
 const inventory = capture(root, ['tests']);
 const record = {schemaVersion: 2, inventory, plan: {id: 'P1', scope: ['tests']}, quality: {testPaths: ['tests'], productionPaths: [], nonCodePaths: []}, legacy: {red: 'missing'}};
 return {root, record, current: () => candidate(root, inventory)};
}

test('legacy candidate verification permits append while retaining original tests', t => {
 const f = legacy(t), path = join(f.root, 'tests/existing.mjs');
 writeFileSync(path, readFileSync(path, 'utf8') + '// an additional approved case\n');
 assert.doesNotThrow(() => verifyTestIntegrity(f.root, f.record, f.current()));
 writeFileSync(path, '// replaced existing case\n');
 assert.throws(() => verifyTestIntegrity(f.root, f.record, f.current()), /correction|test/i);
 rmSync(path);
 assert.throws(() => verifyTestIntegrity(f.root, f.record, f.current()), /correction|test/i);
});
