import {sameStoragePath} from '../../overdrive/scripts/workspace-paths.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {approvedMilestoneFixture} from '../../overdrive/tests/fixtures/milestones.mjs';import {saveMilestonePlan} from '../../overdrive/scripts/milestone-plan.mjs';
import {milestoneReviewData} from '../scripts/milestone-review.mjs';import {workspaceData} from '../scripts/workspace-review.mjs';
test('projection keeps the governing plan selected while showing a later draft and typed task progress',async t=>{
 const f=await approvedMilestoneFixture(t);const draft=await saveMilestonePlan(f.root,{...f.planInput,id:'P2'});
 const data=await milestoneReviewData(f.root),current=data.currentMilestone;
 assert.equal(current.milestoneId,'M1');assert.equal(current.plan,f.planSaved.artifact.path);
 assert.equal(data.plan.find(p=>sameStoragePath(p.id,draft.artifact.path)).status,'Draft');assert.equal(data.plan.find(p=>sameStoragePath(p.id,current.plan)).approvalState,'current');
 assert.equal(data.plan.find(p=>sameStoragePath(p.id,current.plan)).executionTasks[0].status,'todo');
 const central=await workspaceData(f.root);assert.equal(central.roadmap[0].unitKind,'milestone');assert.equal(central.roadmap[0].nodes[0].governingPlan,current.plan);assert.equal(central.currentTask,null);assert.equal(central.currentMilestone.plan,current.plan);
});
import {listReviewActions} from '../scripts/review-actions.mjs';import {submitReviewDecision} from '../scripts/review-decisions.mjs';
test('central plan decision selects exact milestone draft and replays the original request without rollback',async t=>{
 const f=await approvedMilestoneFixture(t);const draft=await saveMilestonePlan(f.root,{...f.planInput,id:'P2'});
 const actions=await listReviewActions(f.root),action=actions.find(a=>a.kind==='plan.approve'&&a.target.path===draft.artifact.path);
 assert.equal(action.context.unitKind,'milestone');assert.equal(action.context.milestoneId,'M1');
 const request={schemaVersion:1,requestId:'central-plan',actionId:action.id,expected:action.expected,by:'Owner',comment:'Synthetic exact plan approval'};
 const result=await submitReviewDecision(f.root,request);assert.equal(result.status,'recorded');assert.equal(f.state().governing.plan.path,draft.artifact.path);
 assert.equal((await submitReviewDecision(f.root,request)).reused,true);
 const later=await saveMilestonePlan(f.root,{...f.planInput,id:'P3'});assert.equal(f.state().governing.plan.path,draft.artifact.path);
 assert.equal((await submitReviewDecision(f.root,request)).reused,true);
});
test('central Design rejection supersedes approval while the selected milestone plan remains visibly blocked',async t=>{
 const {milestonePlanFixture}=await import('../../overdrive/tests/fixtures/milestones.mjs'),{saveMilestoneArtifact}=await import('../../overdrive/scripts/milestone-artifacts.mjs'),{saveMilestoneRoadmap}=await import('../../overdrive/scripts/milestone-roadmap.mjs'),{saveRoadmapAcceptance}=await import('../../overdrive/scripts/roadmap-state.mjs'),{approveMilestonePlan}=await import('../../overdrive/scripts/milestone-plan.mjs');
 const f=await milestonePlanFixture(t),model=structuredClone(f.roadmapInput);model.version='R2';model.gates.approve[0].designApproval=true;const road=await saveMilestoneRoadmap(f.root,'reports','design',model);f.planInput.roadmap=(await saveRoadmapAcceptance(f.root,road.artifact.path,{by:'Owner',reference:'Synthetic Design roadmap acceptance',sha256:road.source.sha256,artifactSha256:road.artifact.sha256})).acceptance;
 const design=(await saveMilestoneArtifact(f.root,{schemaVersion:1,kind:'milestone-design',milestoneId:'M1',planId:'P1',roadmap:f.planInput.roadmap,document:[{heading:'System boundary',body:'Keep CSV dates local.'}]})).artifact;
 const action=(await listReviewActions(f.root)).find(a=>a.kind==='design.approve'&&a.target.path===design.path),request={schemaVersion:1,requestId:'central-design-approve',actionId:action.id,expected:action.expected,by:'Owner',comment:'Synthetic explicit Design approval'};
 const accepted=await submitReviewDecision(f.root,request);f.planInput.design={artifact:design,decision:accepted.result.artifact};const plan=await saveMilestonePlan(f.root,f.planInput);await approveMilestonePlan(f.root,plan.artifact.path,{expected:null,requestId:'plan',by:'Owner',reference:'Synthetic plan approval',planSha256:plan.artifact.sha256,termsSha256:plan.termsSha256});
 const reject=(await listReviewActions(f.root)).find(a=>a.kind==='review.requestChanges'&&a.context.decisionKind==='design.approve'&&a.target.path===design.path);await submitReviewDecision(f.root,{schemaVersion:1,requestId:'central-design-reject',actionId:reject.id,expected:reject.expected,by:'Owner',comment:'Synthetic later Design rejection'});
 await assert.rejects(()=>submitReviewDecision(f.root,request),/rejection|supersede/i);const projected=await workspaceData(f.root),selected=projected.plan.find(p=>sameStoragePath(p.id,plan.artifact.path));assert.equal(selected.approvalState,'current');assert.equal(selected.readiness,'Blocked');assert.equal(selected.executionVerified,false);assert.equal(projected.currentMilestone.plan,plan.artifact.path);
});
