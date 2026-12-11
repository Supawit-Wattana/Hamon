import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';import {join} from 'node:path';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {approvedMilestoneFixture,observeMilestoneTask,milestoneFinalEvidence} from './fixtures/milestones.mjs';
import {readTaskSet} from '../scripts/milestone-tasks.mjs';import {governingMilestonePlan} from '../scripts/milestone-plan.mjs';import {saveMilestoneArtifact} from '../scripts/milestone-artifacts.mjs';import {verifyMilestoneHandoff} from '../scripts/milestone-quality.mjs';
const workflow=fileURLToPath(new URL('../scripts/workflow.mjs',import.meta.url));
test('real CLI follows one governing plan through split tasks and two fresh TDD cycles to local handoff',async t=>{
 const f=await approvedMilestoneFixture(t),folder=join(f.root,'.overdrive/scratch/cli');mkdirSync(folder,{recursive:true});
 const invoke=(...args)=>JSON.parse(execFileSync(process.execPath,[workflow,'milestone',...args],{cwd:f.root,encoding:'utf8'}));
 const input=(name,extra={})=>{const path='.overdrive/scratch/cli/'+name+'.json';writeFileSync(join(f.root,path),JSON.stringify({expected:f.stateProof().sha256,requestId:name,...extra}));return path;};
 const originalApproval=readFileSync(join(f.root,f.state().governing.approval.path));
 const set=readTaskSet(f.root,f.state().taskSet,governingMilestonePlan(f.root,f.state()));set.previous=f.state().taskSet;set.reason='Bound remaining work into independently verified children';set.tasks.push({...set.tasks[0],id:'T1A'},{...set.tasks[0],id:'T1B',dependencies:['T1A']});set.replacements=[{from:'T1',children:['T1A','T1B']}];set.order=['T1A','T1B'];invoke('tasks','M1',input('split',{taskSet:set}));
 for(const id of ['T1A','T1B']){
  invoke('task-start','M1',id,input('start-'+id,{blueprint:f.blueprint,...(id==='T1B'?{testCorrections:{'tests/export.test.mjs':{caseId:f.planInput.tddPolicy.caseAssertions[0].caseId,reason:'Preserve inclusive behavior while covering the second approved path'}}}:{})}));
  if(id==='T1B')writeFileSync(join(f.root,'tests/export.test.mjs'),"import {test} from 'node:test';import assert from 'node:assert/strict';import * as report from '../src/report.mjs';test('inclusive contract',()=>assert.equal(report.inclusive===true && report.additional===true,true));\n");
  invoke('red','M1',id,input('red-'+id,{observation:await observeMilestoneTask(f,'red')}));
  writeFileSync(join(f.root,'src/report.mjs'),id==='T1A'?'export const inclusive=true;\n':'export const inclusive=true;export const additional=true;\n');
  invoke('green','M1',id,input('green-'+id,{observation:await observeMilestoneTask(f,'green')}));invoke('task-finish','M1',id,input('finish-'+id));
 }
 assert.deepEqual(readFileSync(join(f.root,f.state().governing.approval.path)),originalApproval);assert.equal(invoke('inspect','M1','--compact').stage,'implementation');const resumed=JSON.parse(execFileSync(process.execPath,[workflow,'checkpoint','--compact'],{cwd:f.root,encoding:'utf8'}));assert.equal(resumed.unitKind,'milestone');assert.equal(resumed.milestone.milestoneId,'M1');
 const evidence=await milestoneFinalEvidence(f);invoke('implementation-exit','M1',input('exit',evidence));invoke('quality','M1',input('quality',evidence));
 const result=invoke('handoff','M1',input('handoff',{instructions:'Run the local export and inspect inclusive UTC dates'}));assert.equal(f.state().stage,'handoff');assert.equal(verifyMilestoneHandoff(f.root,result.artifact).localTesting.status,'pending');
});
