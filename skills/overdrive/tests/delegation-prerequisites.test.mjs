import {test} from 'node:test';
import assert from 'node:assert/strict';
import {milestoneQualityFixture} from './fixtures/milestones.mjs';
import {saveMilestoneRoadmap} from '../scripts/milestone-roadmap.mjs';
import {saveRoadmapAcceptance} from '../scripts/roadmap-state.mjs';
import {saveMilestonePlan,approveMilestonePlan} from '../scripts/milestone-plan.mjs';
import {saveMilestoneHandoff,recordMilestoneFeedback} from '../scripts/milestone-quality.mjs';
import {saveMilestoneArtifact} from '../scripts/milestone-artifacts.mjs';
import {startMilestoneTask} from '../scripts/milestone-execution.mjs';
import {captureLocalCandidate} from '../scripts/local-candidate.mjs';
import {immutableJson} from '../scripts/requirements-evidence.mjs';
import {proof,repoJson} from '../scripts/repo-evidence.mjs';
import {prepareDelegation,verifyDelegationResult} from '../../spin/scripts/delegation.mjs';

test('failed upstream human feedback holds an already active dependent assignment',async t=>{
 const f=await milestoneQualityFixture(t,{prepare:async f=>{
  const model=structuredClone(f.roadmapInput);model.version='R2';model.milestones.push({...model.milestones[0],id:'M2',dependencies:['M1']});
  const saved=await saveMilestoneRoadmap(f.root,'reports','pipeline',model);f.planInput.roadmap=(await saveRoadmapAcceptance(f.root,saved.artifact.path,{by:'Owner',reference:'Synthetic pipeline approval',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256})).acceptance;
 }});
 const handoff=(await saveMilestoneHandoff(f.root,'M1',{expected:f.stateProof().sha256,requestId:'handoff',instructions:'Test export locally'})).artifact;
 const p={...structuredClone(f.planInput),milestoneId:'M2',id:'P2',inventory:await captureLocalCandidate(f.root,{scope:f.planInput.scope}),prerequisites:{M1:handoff}};
 const saved=await saveMilestonePlan(f.root,p);await approveMilestonePlan(f.root,saved.artifact.path,{expected:null,requestId:'approve-P2',by:'Owner',reference:'Synthetic successor plan approval',planSha256:saved.artifact.sha256,termsSha256:saved.termsSha256});
 const blueprint=(await saveMilestoneArtifact(f.root,{schemaVersion:1,kind:'milestone-architecture',phase:'implementation',milestoneId:'M2',plan:saved.artifact,candidate:p.inventory,nodes:[{id:'Report',kind:'component'},{id:'File',kind:'file',path:'src/report.mjs',component:'Report'}],edges:[],coverage:['O1']})).artifact;
 await startMilestoneTask(f.root,'M2','T1',{expected:proof(f.root,'.overdrive/milestones/M2.json').sha256,requestId:'start-M2',blueprint});
 const request={id:'DEPENDENT',domain:'overdrive',role:'implementer',action:'write',work:{kind:'milestone',milestoneId:'M2',taskId:'T1'},stage:'implementation',route:{mode:'local',harness:'codex',provider:'fixture',model:'fixture'},maxInputBytes:16000,assignment:'Implement the approved successor',skills:['overdrive-implement'],paths:['src/report.mjs'],sources:[],stop:'Return before Quality'};
 const {assignment}=prepareDelegation(f.root,request);
 const s=f.state(),feedback=await immutableJson(f.root,'.overdrive/evidence/failed-local-feedback.json',{schemaVersion:1,kind:'milestone-local-test',milestoneId:'M1',plan:s.governing.plan,candidate:s.candidate,outcome:'failed',by:'Owner',reference:'Synthetic actual human feedback',result:'Export failed manual testing',endpoint:f.planInput.endpoint});
 await recordMilestoneFeedback(f.root,'M1',{expected:f.stateProof().sha256,requestId:'feedback',handoff,localTesting:feedback});assert.ok(repoJson(f.root,'.overdrive/milestones/M1.json').failedHandoff);
 assert.throws(()=>prepareDelegation(f.root,request),/prerequisite|failed|hold/i);
 assert.throws(()=>verifyDelegationResult(f.root,assignment,{schemaVersion:1,assignmentId:assignment.id,assignmentSha256:assignment.sha256,workerId:'worker',outcome:'completed',summary:'Old dependent result',candidate:assignment.candidate,evidence:[]}),/prerequisite|failed|hold/i);
});
