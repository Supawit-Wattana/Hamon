import {test} from 'node:test';import assert from 'node:assert/strict';
import {approvedMilestoneFixture} from './fixtures/milestones.mjs';
import {openExchange,readExchange,resolveExchange,disposeExchange} from '../scripts/spin-evidence.mjs';
import {milestoneCommunicationState} from '../scripts/communication-state.mjs';
test('typed Spin holds affect only explicitly scoped milestone children and cancellation needs disposition',async t=>{
 const f=await approvedMilestoneFixture(t),state=f.state();
 const request={schemaVersion:2,id:'EX1',kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Which boundary?',rationale:'Resolve ambiguity',expectedResponse:'Confirm intent',blocking:true,triage:{priority:'high',rationale:'Needed for this child',revisit:'Before T1',requiredNow:true,authorizedAlternative:false},requirements:f.binding,requirementIds:[],criterionIds:[],directionIds:[],affectedWork:[{milestoneId:'M1',taskIds:['T1']}],origin:{unitKind:'milestone',milestoneId:'M1',stage:state.stage,checkpoint:f.stateProof(),plan:state.governing.plan,taskSet:state.taskSet}};
 const proof=await openExchange(f.root,request);
 assert.equal(milestoneCommunicationState(f.root,{milestoneId:'M1',taskId:'T1'}).holds.length,1);
 assert.equal(milestoneCommunicationState(f.root,{milestoneId:'M1',taskId:'independent'}).holds.length,0);
 assert.equal(milestoneCommunicationState(f.root,{milestoneId:'M2',taskId:'T1'}).holds.length,0);
 const cancel=await resolveExchange(f.root,'EX1',{schemaVersion:1,request:proof,outcome:'cancelled',by:'Owner',reference:'Synthetic owner cancellation',reason:'Use current intent',evidence:[]});
 assert.equal(milestoneCommunicationState(f.root,{milestoneId:'M1',taskId:'T1'}).holds.length,1);
 await disposeExchange(f.root,'EX1',{schemaVersion:2,work:{milestoneId:'M1',taskId:'T1'},outcome:'no-longer-blocking',request:proof,cancellation:cancel,by:'Owner',reference:'Synthetic release',reason:'Existing accepted intent applies',requirements:f.binding,evidence:[]});
 assert.equal(milestoneCommunicationState(f.root,{milestoneId:'M1',taskId:'T1'}).holds.length,0);
 const advisory={...request,id:'EX2',blocking:false,triage:{...request.triage,priority:'medium'}};await openExchange(f.root,advisory);
 assert.equal(milestoneCommunicationState(f.root,{milestoneId:'M1',taskId:'T1'}).holds.length,0);
 assert.equal(readExchange(f.root,'EX2').request.schemaVersion,2);
});
