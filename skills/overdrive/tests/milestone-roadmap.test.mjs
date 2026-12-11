import {test} from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {milestoneRoadmapInput} from './fixtures/milestones.mjs';
import {prepareMilestoneRoadmap,saveMilestoneRoadmap,milestoneFromRoadmap,roadmapUnits} from '../scripts/milestone-roadmap.mjs';
import {saveRoadmapAcceptance} from '../scripts/roadmap-state.mjs';
import {proof} from '../scripts/repo-evidence.mjs';
export async function roadmapFixture(t){const f=await requirementsFixture(t);writeFileSync(join(f.root,'.overdrive/workspace.json'),'{"schemaVersion":3}');const model=milestoneRoadmapInput();model.requirements=f.binding;model.requirementScope={included:[f.model.requirements[0].acceptance[0].id],excluded:[],direction:[f.model.direction[0].id]};model.milestones[0].requirementLinks=[{requirement:f.model.requirements[0].id,criteria:model.requirementScope.included,direction:model.requirementScope.direction}];return {...f,roadmapInput:model};}
test('milestone roadmap freezes and accepts exact requirement coverage',async t=>{const f=await roadmapFixture(t);const saved=await saveMilestoneRoadmap(f.root,'reports','draft',f.roadmapInput);const bytes=readFileSync(join(f.root,saved.artifact.path));const accepted=await saveRoadmapAcceptance(f.root,saved.artifact.path,{by:'Owner',reference:'Synthetic roadmap acceptance',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256});const item=milestoneFromRoadmap(f.root,accepted.acceptance,'M1');assert.equal(item.milestone.outcome,'A locally testable CSV export');assert.equal(item.model.tasks,undefined);assert.equal(roadmapUnits(item.model)[0].kind,'milestone');assert.deepEqual(bytes,readFileSync(join(f.root,saved.artifact.path)));assert.equal(proof(f.root,saved.artifact.path).sha256,saved.artifact.sha256);});
test('unmapped milestone criteria and wrong bindings are rejected',async t=>{const f=await roadmapFixture(t);const input=structuredClone(f.roadmapInput);input.milestones[0].requirementLinks[0].criteria=[];assert.throws(()=>prepareMilestoneRoadmap(f.root,input),/unmapped|rationale/i);input.milestones[0].requirementLinks=f.roadmapInput.milestones[0].requirementLinks;input.requirements.acceptance.sha256='f'.repeat(64);assert.throws(()=>prepareMilestoneRoadmap(f.root,input));});
