import {test} from 'node:test';import assert from 'node:assert/strict';import {join} from 'node:path';import {writeFileSync} from 'node:fs';
import {approvedMilestoneFixture,observeMilestoneTask,milestonePlanFixture} from './fixtures/milestones.mjs';
import {startMilestoneTask,recordMilestoneRed,recordMilestoneGreen,finishMilestoneTask} from '../scripts/milestone-execution.mjs';
import {milestoneImplementationExit,verifyMilestoneQuality,saveMilestoneHandoff,verifyMilestoneHandoff,recordMilestoneQualityDecision} from '../scripts/milestone-quality.mjs';
import {immutableJson} from '../scripts/requirements-evidence.mjs';import {captureLocalCandidate,verifyLocalCandidate} from '../scripts/local-candidate.mjs';import {saveMilestoneArtifact} from '../scripts/milestone-artifacts.mjs';
const input=(f,requestId,extra={})=>({expected:f.stateProof().sha256,requestId,...extra});
async function complete(f){await startMilestoneTask(f.root,'M1','T1',input(f,'start',{blueprint:f.blueprint}));await recordMilestoneRed(f.root,'M1','T1',input(f,'red',{observation:await observeMilestoneTask(f,'red')}));writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true;\n');await recordMilestoneGreen(f.root,'M1','T1',input(f,'green',{observation:await observeMilestoneTask(f,'green')}));await finishMilestoneTask(f.root,'M1','T1',input(f,'finish'));}
async function finalEvidence(f){const s=f.state(),mid=s.milestoneId,p=f.planInput,base=verifyLocalCandidate(f.root,p.inventory),candidate=await captureLocalCandidate(f.root,{inventory:base.manifest.inventory,scope:p.scope});const checks=await immutableJson(f.root,'.overdrive/evidence/'+mid+'-final-checks.json',{schemaVersion:1,kind:'milestone-checks',milestoneId:mid,plan:s.governing.plan,taskSet:s.taskSet,candidate,checks:[{id:'CHECK1',outcome:'passed',command:p.quality.verifiers.CHECK1.command,exitCode:0,result:'Observed passing inclusive date test',reference:'Synthetic captured test run',testResults:{cases:[{id:p.tddPolicy.caseAssertions[0].caseId,outcome:'passed'}]}}]});const findings=await immutableJson(f.root,'.overdrive/evidence/'+mid+'-final-findings.json',{schemaVersion:1,kind:'milestone-findings',milestoneId:mid,plan:s.governing.plan,taskSet:s.taskSet,candidate,findings:[]});const architecture=(await saveMilestoneArtifact(f.root,{schemaVersion:1,kind:'milestone-architecture',phase:'candidate',milestoneId:mid,plan:s.governing.plan,candidate,nodes:[{id:'Report',kind:'component',title:'Report'},{id:'File',kind:'file',path:'src/report.mjs',component:'Report'}],edges:[],coverage:['O1']})).artifact;return {checks,findings,architecture};}
test('all children done still needs current milestone checks and review before local handoff',async t=>{const f=await approvedMilestoneFixture(t);await complete(f);await assert.rejects(()=>milestoneImplementationExit(f.root,'M1',input(f,'missing')),/check|candidate/i);const evidence=await finalEvidence(f);await milestoneImplementationExit(f.root,'M1',input(f,'exit',evidence));assert.equal(f.state().stage,'review');await verifyMilestoneQuality(f.root,'M1',input(f,'quality',evidence));assert.equal(f.state().stage,'quality');const result=await saveMilestoneHandoff(f.root,'M1',input(f,'handoff',{instructions:'Open locally and export both UTC dates'}));const handoff=verifyMilestoneHandoff(f.root,result.artifact);assert.equal(handoff.localTesting.status,'pending');assert.equal(f.state().stage,'handoff');assert.equal(f.state().status,'pending');writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=false;\n');assert.equal(verifyMilestoneHandoff(f.root,result.artifact).milestoneId,'M1');});
test('candidate changes invalidate final results and no task count grants Quality',async t=>{const f=await approvedMilestoneFixture(t);await complete(f);const evidence=await finalEvidence(f);writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true; // changed\n');await assert.rejects(()=>milestoneImplementationExit(f.root,'M1',input(f,'stale',evidence)),/candidate|stale/i);});
test('named Quality reviewer binds exact candidate and a later rejection prevents handoff',async t=>{
 const f=await approvedMilestoneFixture(t,{qualityDecisionBy:'Owner'});await complete(f);const evidence=await finalEvidence(f);
 await milestoneImplementationExit(f.root,'M1',input(f,'exit',evidence));await verifyMilestoneQuality(f.root,'M1',input(f,'quality',evidence));
 await assert.rejects(()=>saveMilestoneHandoff(f.root,'M1',input(f,'missing-review',{instructions:'Try local export'})),/proof|reviewer|decision/i);
 await assert.rejects(()=>recordMilestoneQualityDecision(f.root,'M1',input(f,'wrong-owner',{by:'Other',reference:'Synthetic',candidate:f.state().candidate,outcome:'approved'})),/reviewer/i);
 await recordMilestoneQualityDecision(f.root,'M1',input(f,'approve',{by:'Owner',reference:'Synthetic approval',candidate:f.state().candidate,outcome:'approved'}));
 await recordMilestoneQualityDecision(f.root,'M1',input(f,'reject',{by:'Owner',reference:'Synthetic later rejection',candidate:f.state().candidate,outcome:'changes-requested'}));
 await assert.rejects(()=>saveMilestoneHandoff(f.root,'M1',input(f,'rejected',{instructions:'Try local export'})),/approve/i);
});

import {saveMilestoneRoadmap} from '../scripts/milestone-roadmap.mjs';import {saveRoadmapAcceptance} from '../scripts/roadmap-state.mjs';
import {saveMilestonePlan,approveMilestonePlan,governingMilestonePlan} from '../scripts/milestone-plan.mjs';
import {repoJson,proof} from '../scripts/repo-evidence.mjs';import {resolveMilestonePrerequisites} from '../scripts/milestone-quality.mjs';
test('A to B to C adopts overlapping retained state through exact preserving ancestry without commits',async t=>{
 const f=await milestonePlanFixture(t),roadmap=structuredClone(f.roadmapInput);roadmap.version='R2';
 roadmap.milestones.push({...roadmap.milestones[0],id:'M2',dependencies:['M1']},{...roadmap.milestones[0],id:'M3',dependencies:['M1','M2']});
 const saved=await saveMilestoneRoadmap(f.root,'reports','pipeline',roadmap);const acceptance=(await saveRoadmapAcceptance(f.root,saved.artifact.path,{by:'Owner',reference:'Synthetic pipeline approval',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256})).acceptance;
 const receipts={};
 for(const mid of ['M1','M2','M3']){
  const p=structuredClone(f.planInput);p.milestoneId=mid;p.roadmap=acceptance;p.inventory=await captureLocalCandidate(f.root,{scope:p.scope});p.prerequisites=Object.fromEntries(roadmap.milestones.find(m=>m.id===mid).dependencies.map(id=>[id,receipts[id]]));
  if(mid==='M3')p.initialTasks[0].verificationMode='reuse';
  const planSaved=await saveMilestonePlan(f.root,p);await approveMilestonePlan(f.root,planSaved.artifact.path,{expected:null,requestId:'approve',by:'Owner',reference:'Synthetic pipeline plan approval',planSha256:planSaved.artifact.sha256,termsSha256:planSaved.termsSha256});
  const unit={...f,planInput:p,state:()=>repoJson(f.root,'.overdrive/milestones/'+mid+'.json'),stateProof:()=>proof(f.root,'.overdrive/milestones/'+mid+'.json')};
  const blueprint=(await saveMilestoneArtifact(f.root,{schemaVersion:1,kind:'milestone-architecture',phase:'implementation',milestoneId:mid,plan:planSaved.artifact,candidate:p.inventory,nodes:[{id:'Report',kind:'component'},{id:'File',kind:'file',path:'src/report.mjs',component:'Report'}],edges:[],coverage:['O1']})).artifact;
  await startMilestoneTask(f.root,mid,'T1',input(unit,'start',{blueprint,...(mid==='M2'?{testCorrections:{'tests/export.test.mjs':{caseId:p.tddPolicy.caseAssertions[0].caseId,reason:'Retain the inclusive contract and cover the next milestone behavior'}}}:{})}));
  if(mid==='M2')writeFileSync(join(f.root,'tests/export.test.mjs'),"import {test} from 'node:test';import assert from 'node:assert/strict';import * as report from '../src/report.mjs';test('inclusive and preserved',()=>assert.equal(report.inclusive===true && report.additional===true,true));\n");
  if(mid!=='M3'){
   await recordMilestoneRed(f.root,mid,'T1',input(unit,'red',{observation:await observeMilestoneTask(unit,'red')}));
   writeFileSync(join(f.root,'src/report.mjs'),mid==='M1'?'export const inclusive=true;\n':'export const inclusive=true;export const additional=true;\n');
  }
  await recordMilestoneGreen(f.root,mid,'T1',input(unit,'green',{observation:await observeMilestoneTask(unit,'green')}));await finishMilestoneTask(f.root,mid,'T1',input(unit,'finish'));
  const evidence=await finalEvidence(unit);await milestoneImplementationExit(f.root,mid,input(unit,'exit',evidence));await verifyMilestoneQuality(f.root,mid,input(unit,'quality',evidence));receipts[mid]=(await saveMilestoneHandoff(f.root,mid,input(unit,'handoff',{instructions:'Test export locally'}))).artifact;
 }
 const c=verifyMilestoneHandoff(f.root,receipts.M3);assert.deepEqual(c.adoptedThrough,['M2']);assert.ok(c.ancestry.some(ref=>ref.sha256===receipts.M1.sha256));
 assert.equal(verifyMilestoneHandoff(f.root,receipts.M1).milestoneId,'M1');
 const forged={...repoJson(f.root,receipts.M3.path),ancestry:[]},fake=await immutableJson(f.root,'.overdrive/evidence/forged-handoff.json',forged);assert.throws(()=>verifyMilestoneHandoff(f.root,fake),/ancestry/i);
});

test('stopping and reclassifying a task cannot launder production edits made before RED',async t=>{
 const f=await approvedMilestoneFixture(t);await startMilestoneTask(f.root,'M1','T1',input(f,'start',{blueprint:f.blueprint}));
 writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true;\n');
 const {stopMilestoneTask}=await import('../scripts/milestone-execution.mjs');await stopMilestoneTask(f.root,'M1','T1',input(f,'stop',{reason:'Reuse existing work'}));
 const {readTaskSet,saveTaskSet}=await import('../scripts/milestone-tasks.mjs');const set=readTaskSet(f.root,f.state().taskSet,governingMilestonePlan(f.root,f.state()));set.previous=f.state().taskSet;set.reason='Verify carried work';set.tasks.push({...set.tasks[0],id:'T1R',verificationMode:'reuse'});set.replacements=[{from:'T1',children:['T1R']}];set.order=['T1R'];await saveTaskSet(f.root,'M1',input(f,'reuse',{taskSet:set}));
 await startMilestoneTask(f.root,'M1','T1R',input(f,'reuse-start',{blueprint:f.blueprint}));await recordMilestoneGreen(f.root,'M1','T1R',input(f,'reuse-green',{observation:await observeMilestoneTask(f,'green')}));await finishMilestoneTask(f.root,'M1','T1R',input(f,'reuse-finish'));
 const evidence=await finalEvidence(f);await assert.rejects(()=>milestoneImplementationExit(f.root,'M1',input(f,'exit',evidence)),/production|RED|test.first/i);
});
