import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {milestoneKey,validateMilestoneRoadmap,validateMilestonePlan,validateTaskSet} from '../scripts/milestone-model.mjs';
import {requireWritableWorkspace,inspectWorkspaceVersion} from '../scripts/workspace-layout.mjs';
import {milestoneRoadmapInput,milestonePlanInput,taskSetInput} from './fixtures/milestones.mjs';
test('typed unit identities cannot collide',()=>{assert.notEqual(milestoneKey({kind:'milestone',id:'M1'}),milestoneKey({kind:'legacy-task',id:'M1'}));assert.notEqual(milestoneKey({milestoneId:'M1',taskId:'T1'}),milestoneKey({milestoneId:'M2',taskId:'T1'}));});
test('milestones may exceed an hour while execution tasks remain bounded',()=>{assert.equal(validateMilestoneRoadmap(milestoneRoadmapInput()).milestones[0].estimateMinutes,120);const p=milestonePlanInput();assert.equal(validateMilestonePlan(p).initialTasks.length,1);p.initialTasks[0].estimateMinutes=61;assert.throws(()=>validateMilestonePlan(p),/60|estimate/i);});
test('duplicate identities cycles paths and uncovered obligations are rejected',()=>{let p=milestonePlanInput();p.initialTasks.push(structuredClone(p.initialTasks[0]));assert.throws(()=>validateMilestonePlan(p));p=milestonePlanInput();p.initialTasks[0].dependencies=['T1'];assert.throws(()=>validateMilestonePlan(p));p=milestonePlanInput();p.initialTasks[0].scope=['../outside'];assert.throws(()=>validateMilestonePlan(p));p=milestonePlanInput();p.initialTasks[0].obligationIds=['UNKNOWN'];assert.throws(()=>validateMilestonePlan(p));const r=milestoneRoadmapInput();r.tasks=[];assert.throws(()=>validateMilestoneRoadmap(r));});
test('split groups preserve obligations and validate expanded dependency order',()=>{const p=milestonePlanInput(),s=taskSetInput(p);s.tasks.push({...s.tasks[0],id:'T1A'}, {...s.tasks[0],id:'T1B',dependencies:['T1A']}, {...s.tasks[0],id:'T2',dependencies:['T1']});s.replacements=[{from:'T1',children:['T1A','T1B']}];s.order=['T1A','T1B','T2'];assert.equal(validateTaskSet(s,p).tasks.length,4);s.tasks.find(t=>t.id==='T1A').dependencies=['T1'];assert.throws(()=>validateTaskSet(s,p),/cycle|depend/i);});
test('layout three supports legacy writes while milestone writes require migration',async t=>{const root=mkdtempSync(join(tmpdir(),'milestone-layout-'));t.after(()=>rmSync(root,{recursive:true,force:true}));mkdirSync(join(root,'.overdrive'));const marker=join(root,'.overdrive/workspace.json');writeFileSync(marker,'{"schemaVersion":2}');await requireWritableWorkspace(root);await assert.rejects(()=>requireWritableWorkspace(root,{unitKind:'milestone'}),/migrat/i);writeFileSync(marker,'{"schemaVersion":3}');assert.equal((await inspectWorkspaceVersion(root)).status,'older');await requireWritableWorkspace(root,{unitKind:'milestone'});writeFileSync(marker,'{"schemaVersion":5}');await assert.rejects(()=>requireWritableWorkspace(root),/newer/);});

test('task refinement preserves required checks and valid assertion values',()=>{
 const plan=milestonePlanInput();plan.quality.checks.push('CHECK2');plan.quality.verifiers.CHECK2={command:'node tests/other.mjs'};plan.initialTasks[0].checkIds.push('CHECK2');
 const set=taskSetInput(plan);set.tasks.push({...set.tasks[0],id:'T1A',checkIds:['CHECK1']});set.replacements=[{from:'T1',children:['T1A']}];set.order=['T1A'];
 assert.throws(()=>validateTaskSet(set,plan),/check/i);
 const bad=milestonePlanInput();bad.tddPolicy.caseAssertions[0].expected={};assert.throws(()=>validateMilestonePlan(bad),/assertion|expected/i);
});
