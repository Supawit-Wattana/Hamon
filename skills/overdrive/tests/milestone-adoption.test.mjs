import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';import {join} from 'node:path';
import {approvedMilestoneFixture} from './fixtures/milestones.mjs';import {proof} from '../scripts/repo-evidence.mjs';
import {adoptLegacyTask,readLegacyAdoption} from '../scripts/milestone-adoption.mjs';
import {saveWorkflowCheckpoint} from '../scripts/workflow.mjs';
test('explicit one-to-one adoption preserves legacy bytes and disables independent legacy writes',async t=>{
 const f=await approvedMilestoneFixture(t);mkdirSync(join(f.root,'.overdrive/tasks'),{recursive:true});
 const path='.overdrive/tasks/OLD.json',old={schemaVersion:3,stage:'plan',status:'in-progress',owner:'Owner',next:'Complete the accepted local export'};writeFileSync(join(f.root,path),JSON.stringify(old));
 const before=readFileSync(join(f.root,path)),expected=proof(f.root,path);
 const input={milestoneId:'M1',expectedLegacy:expected.sha256,expectedMilestone:f.stateProof().sha256,by:'Owner',reference:'Synthetic explicit transfer approval',requestId:'adopt'};
 await assert.rejects(()=>adoptLegacyTask(f.root,'OLD',{...input,by:'Other'}),/owner/i);
 await adoptLegacyTask(f.root,'OLD',input);assert.deepEqual(readFileSync(join(f.root,path)),before);assert.equal(readLegacyAdoption(f.root,'OLD').milestoneId,'M1');
 await assert.rejects(()=>saveWorkflowCheckpoint(f.root,'OLD',{expected:expected.sha256,checkpoint:old},{json:true}),/transferred|adopt/i);
 writeFileSync(join(f.root,'.overdrive/tasks/OTHER.json'),JSON.stringify(old));
 await assert.rejects(()=>adoptLegacyTask(f.root,'OTHER',{...input,expectedLegacy:proof(f.root,'.overdrive/tasks/OTHER.json').sha256,requestId:'merge'}),/one|already|consolidat/i);
});
