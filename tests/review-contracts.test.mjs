import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,cpSync,symlinkSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ui = fileURLToPath(new URL('../skills/spin-review/ui/', import.meta.url));
const require = createRequire(ui + 'package.json');
let compiler;try { compiler = fileURLToPath(new URL('./bin/tsc', new URL('file://' + require.resolve('typescript/package.json')))); } catch {}
const options = {skip: !compiler && 'install the pinned review UI development dependencies'};

function diagnostics(source) {
 const root = mkdtempSync(join(tmpdir(), 'review-contract-'));
 try {
  const file = join(root, 'fixture.ts');
  writeFileSync(file, source.replace("'./review-contracts'", JSON.stringify(ui + 'src/review-contracts')));
  const run = spawnSync(process.execPath, [compiler, '--noEmit', '--strict', '--skipLibCheck', '--target', 'es2022', '--module', 'esnext', '--moduleResolution', 'bundler', file], {cwd: root, encoding: 'utf8'});
  if (run.error) throw run.error;
  return run.status === 0 ? [] : (run.stdout + run.stderr).trim().split('\n');
 } finally { rmSync(root, {recursive: true, force: true}); }
}

const imports = "import type {ExecutionTaskView, MilestonePlanView, CheckView, MilestoneDecisionView} from './review-contracts';\n";
test('review contracts accept real task check and decision fields', options, () => {
 const source = imports + `
 const task: ExecutionTaskView = {id:'T1',outcome:'Filter',owner:'Delivery',scope:['src'],dependencies:[],obligationIds:['O1'],checkIds:['CSV'],estimateMinutes:20,verificationMode:'tdd',status:'todo',tddPhase:'not-started'};
 const check: CheckView = {name:'CSV',status:'Planned',detail:'node --test'};
 const plan: MilestonePlanView = {id:'plan.json',unitKind:'milestone',milestoneId:'M1',version:'P1',label:'Export',status:'Draft',executionTasks:[task],testCases:[check]};
 const decision: MilestoneDecisionView = {id:'approve',kind:'plan.approve',title:'Export',label:'Approve plan',owner:'Owner',domain:'overdrive',eligible:true,target:{path:'plan.json',sha256:'a'},expected:{target:{path:'plan.json',sha256:'a'}},context:{unitKind:'milestone',milestoneId:'M1',decisionKind:'plan.approve'}};
 `;
 assert.deepEqual(diagnostics(source), []);
});

for (const [name, source, field] of [
 ['planned-check field mismatch', "const x: MilestonePlanView={id:'p',unitKind:'milestone',milestoneId:'M1',version:'P1',label:'Export',status:'Draft',plannedChecks:[]};", 'plannedChecks'],
 ['missing milestone identity', "const x: MilestonePlanView={id:'p',unitKind:'milestone',version:'P1',label:'Export',status:'Draft'};", 'milestoneId'],
 ['incorrect task dependencies', "const x: ExecutionTaskView={id:'T1',outcome:'Filter',owner:'Delivery',scope:['src'],dependencies:'T0',obligationIds:['O1'],checkIds:['CSV'],estimateMinutes:20,verificationMode:'tdd'};", 'string'],
 ['wrong check shape', "const x: CheckView={id:'CSV',outcome:'passed'};", 'id'],
 ['legacy decision context in milestone action', "const x: MilestoneDecisionView={id:'a',kind:'plan.approve',title:'Plan',label:'Approve',owner:'Owner',domain:'overdrive',eligible:true,target:{path:'p',sha256:'a'},expected:{target:{path:'p',sha256:'a'}},context:{unitKind:'legacy-task',task:'T1',decisionKind:'plan.approve'}};", 'legacy-task'],
]) test('review contracts reject ' + name, options, () => {
 const errors = diagnostics(imports + source);
 assert.ok(errors.some(message => message.includes(field)), errors.join('\n'));
 assert.ok(!errors.some(message => message.includes('Cannot find module')), errors.join('\n'));
});

test('the repeatable check catches mismatches in the real producers and Tasks consumer', options, () => {
 const root=mkdtempSync(join(tmpdir(),'review-producer-'));
 try {
  const original=fileURLToPath(new URL('../skills/',import.meta.url));
  for(const path of ['spin-review/ui','spin-review/scripts','overdrive/scripts']) {
   mkdirSync(join(root,path,'..'),{recursive:true});
   cpSync(join(original,path),join(root,path),{recursive:true,filter:path=>!/(?:^|\/)node_modules(?:\/|$)|(?:^|\/)dist(?:\/|$)/.test(path)});
  }
  symlinkSync(ui+'node_modules',join(root,'spin-review/ui/node_modules'));
  const check=()=>spawnSync(process.execPath,[join(root,'spin-review/ui/typecheck.mjs')],{cwd:root,encoding:'utf8'});
  assert.equal(check().status,0);
  for(const [path,before,after,field] of [
   ['spin-review/scripts/milestone-review.mjs','testCases:p.quality','plannedChecks:p.quality','plannedChecks'],
   ['spin-review/ui/src/MilestoneTasks.svelte','artifact.executionTasks','artifact.plannedTasks','plannedTasks'],
   ['spin-review/scripts/milestone-review-actions.mjs',"unitKind:'milestone'","unitKind:'legacy-task'",'legacy-task'],
   ['spin-review/ui/src/MilestoneTasks.svelte','task.estimateMinutes','task.estimateMinutez','estimateMinutez'],
   ['spin-review/scripts/milestone-review.mjs','name:id,status:', 'checkName:id,status:','checkName'],
   ['spin-review/scripts/milestone-review-actions.mjs',"decisionKind:'quality.approve'","decisionKind:'quailty.approve'",'quailty.approve'],
  ]) {
   const file=join(root,path),bytes=readFileSync(file,'utf8');
   assert.ok(bytes.includes(before));writeFileSync(file,bytes.replace(before,after));
   const result=check();assert.notEqual(result.status,0);assert.match(result.stdout+result.stderr,new RegExp(field));
   writeFileSync(file,bytes);
  }
 } finally {rmSync(root,{recursive:true,force:true});}
});
