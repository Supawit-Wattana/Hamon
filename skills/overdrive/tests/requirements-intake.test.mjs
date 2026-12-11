import assert from 'node:assert/strict';
import {test} from 'node:test';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {readRequirementsIntake,verifyRoadmapRequirements,verifyTaskRequirements} from '../scripts/requirements-intake.mjs';
import {updateReviewRecords} from '../scripts/review-records.mjs';
const rule={title:'Verify',applies:'All work',pass:'All required checks pass',evidence:'Saved results',decider:'Owner',onFail:'Keep saved stage'};
function model(binding){return {schemaVersion:1,title:'CSV',summary:'CSV delivery',version:'R1',state:'proposed',paperOnly:true,git:{endpoint:'worktree',state:'proposed'},scope:{in:['Dates'],out:[]},requirements:binding,requirementScope:{included:['CASE-111111111111'],excluded:[],direction:['DIR-111111111111']},tasks:[{id:'T1',title:'Export dates',summary:'Implement filtering',owner:'Agent',priority:'normal',status:'proposed',dependencies:[],acceptance:['Include the end day'],requirementLinks:[{requirement:'REQ-111111111111',criteria:['CASE-111111111111'],direction:['DIR-111111111111']}]}],decisions:[],gates:{approve:[rule],quality:[rule]}};}
test('intake and task coverage bind accepted requirements rather than a latest index',async t=>{
 const f=await requirementsFixture(t);assert.deepEqual(readRequirementsIntake(f.root,f.binding.acceptance.path).binding,f.binding);
 const m=model(f.binding);assert.deepEqual(verifyTaskRequirements(f.root,m,'T1'),f.binding);
 writeFileSync(join(f.root,'.overdrive/evidence/requirements/latest.json'),'{}');
 assert.deepEqual(verifyRoadmapRequirements(f.root,m).coveredCriteria,['CASE-111111111111']);
 const broken=structuredClone(m);broken.tasks[0].requirementLinks[0].criteria=['unknown'];assert.throws(()=>verifyRoadmapRequirements(f.root,broken),/criterion|criteria|unknown/i);
 const gap=structuredClone(m);gap.tasks[0].requirementLinks=[];assert.throws(()=>verifyRoadmapRequirements(f.root,gap),/CASE-111111111111|unmapped|coverage/i);
});
test('partial scope explicit exclusions and mandatory direction are verified',async t=>{
 const f=await requirementsFixture(t);const m=model(f.binding);m.requirementScope.direction=[];assert.throws(()=>verifyRoadmapRequirements(f.root,m),/direction|constraint/i);
 const legacy=model(f.binding);delete legacy.schemaVersion;assert.throws(()=>verifyRoadmapRequirements(f.root,legacy),/legacy|schema/i);
 const draft=structuredClone(f.binding);delete draft.acceptance;assert.throws(()=>verifyRoadmapRequirements(f.root,model(draft)),/acceptance/i);
});
test('CLI refinement validates stream lineage before artifact exists',async t=>{
 const f=await requirementsFixture(t);const m=model(f.binding);writeFileSync(join(f.root,'coarse.json'),JSON.stringify(m));
 const coarse=await updateReviewRecords(f.root,['roadmap','csv','coarse','coarse.json']);
 const refined={...m,version:'R2',tasks:m.tasks.map(x=>({...x,estimateMinutes:30})),refinement:{from:coarse.artifact,cards:[{from:'T1',tasks:['T1']}]}};
 writeFileSync(join(f.root,'refined.json'),JSON.stringify(refined));
 const saved=await updateReviewRecords(f.root,['roadmap','csv','refined','refined.json']);assert.ok(saved.artifact.sha256);assert.equal(saved.warningCount,0);
});
