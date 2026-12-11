import assert from 'node:assert/strict';
import {test} from 'node:test';
import {writeFileSync,mkdirSync,readFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {openExchange,respondExchange,resolveExchange} from '../scripts/spin-evidence.mjs';
import {saveRequirementsRevision,acceptRequirements} from '../scripts/requirements-evidence.mjs';
import {taskCommunicationState,verifyExchangeIncorporation} from '../scripts/communication-state.mjs';
function request(f,id,changes={}){return {schemaVersion:1,id,kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Clarify dates',rationale:'Tests depend on intent',expectedResponse:'Exact requirement evidence',requirements:f.binding,requirementIds:['REQ-111111111111'],criterionIds:['CASE-111111111111'],directionIds:['DIR-111111111111'],origin:{task:'T1',stage:'implementation'},affectedTasks:['T1'],blocking:true,...changes};}
function task(f){return {schemaVersion:4,id:'T1',stage:'implementation',status:'in-progress',requirements:f.binding,spinHolds:[],candidate:'a'.repeat(64)};}
async function reply(f,id,ref,changes={}){return respondExchange(f.root,id,{schemaVersion:1,id:'ANSWER-'+id,request:ref,disposition:'existing-intent',answer:'UTC is accepted',by:'hamon',reference:'Accepted requirement',evidence:[f.revision],...changes});}
test('two blocking questions remain independent while omission and informational feedback cannot hide a hold',async t=>{
 const f=await requirementsFixture(t);const active=task(f);mkdirSync(join(f.root,'.overdrive/tasks'),{recursive:true});const path=join(f.root,'.overdrive/tasks/T1.json');writeFileSync(path,JSON.stringify(active));const before=readFileSync(path);
 const q1=await openExchange(f.root,request(f,'EX-111111111111'));const q2=await openExchange(f.root,request(f,'EX-222222222222'));
 await openExchange(f.root,request(f,'EX-333333333333',{kind:'feedback',blocking:false}));
 assert.equal(taskCommunicationState(f.root,'T1').holds.length,2);assert.equal(taskCommunicationState(f.root,{id:'T2'}).holds.length,0);
 const r1=await reply(f,'EX-111111111111',q1);await resolveExchange(f.root,'EX-111111111111',{schemaVersion:1,request:q1,response:r1,outcome:'no-change',by:'overdrive',reference:'Confirmed',reason:'No terms changed',evidence:[f.revision]});
 assert.equal(taskCommunicationState(f.root,'T1').holds.length,1);
 const r2=await reply(f,'EX-222222222222',q2);await resolveExchange(f.root,'EX-222222222222',{schemaVersion:1,request:q2,response:r2,outcome:'no-change',by:'overdrive',reference:'Confirmed',reason:'No terms changed',evidence:[f.revision]});
 assert.equal(taskCommunicationState(f.root,'T1').holds.length,0);assert.deepEqual(readFileSync(path),before);
});
test('accepted replacement requirements alone cannot clear an implementation hold',async t=>{
 const f=await requirementsFixture(t);const active=task(f);mkdirSync(join(f.root,'.overdrive/tasks'),{recursive:true});writeFileSync(join(f.root,'.overdrive/tasks/T1.json'),JSON.stringify(active));
 const q=await openExchange(f.root,request(f,'EX-111111111111'));
 const revision=await saveRequirementsRevision(f.root,{...f.model,revision:'R2-222222222222',supersedes:f.revision});const replacement=await acceptRequirements(f.root,revision,{by:'Owner',reference:'Accept replacement'});
 const response=await reply(f,'EX-111111111111',q,{disposition:'proposed-change',replacement});
 const resolution={schemaVersion:1,request:q,response,outcome:'incorporated',by:'overdrive',reference:'Attempt',reason:'Owner accepted requirement only',evidence:[replacement.acceptance]};
 assert.throws(()=>verifyExchangeIncorporation(f.root,resolution,active),/adopt|roadmap|plan|binding/i);
 await assert.rejects(resolveExchange(f.root,'EX-111111111111',resolution),/adopt|roadmap|plan|binding/i);
 assert.equal(taskCommunicationState(f.root,'T1').holds.length,1);
});


test('direction-only implicit questions hold the linked card',async t=>{
 const f=await requirementsFixture(t);const active={...task(f),requirementLinks:[{requirement:'REQ-111111111111',criteria:[],direction:['DIR-111111111111']}]};
 await openExchange(f.root,request(f,'EX-111111111111',{origin:{},affectedTasks:[],requirementIds:[],criterionIds:[]}));
 assert.equal(taskCommunicationState(f.root,active).holds.length,1);
});
test('broken linked evidence blocks its known affected task without disabling unrelated work',async t=>{
 const f=await requirementsFixture(t);await openExchange(f.root,request(f,'EX-111111111111'));unlinkSync(join(f.root,f.binding.acceptance.path));
 assert.ok(taskCommunicationState(f.root,task(f)).issues.length);
 assert.deepEqual(taskCommunicationState(f.root,{id:'T2'}).issues,[]);
});
test('technical feedback preserves source bytes and remains harmless after source edits',async t=>{
 const f=await requirementsFixture(t);mkdirSync(join(f.root,'src'));writeFileSync(join(f.root,'src/export.mjs'),'export const value=1;');
 const {proof}=await import('../scripts/repo-evidence.mjs');const q=await openExchange(f.root,request(f,'EX-111111111111',{kind:'feedback',from:'hamon',to:'overdrive',affectedTasks:[],origin:{},blocking:false}));
 const response=await reply(f,'EX-111111111111',q,{disposition:'technical-feedback',answer:'One module is affected',evidence:[proof(f.root,'src/export.mjs')]});
 await resolveExchange(f.root,'EX-111111111111',{schemaVersion:1,request:q,response,outcome:'incorporated',by:'hamon',reference:'Used impact',reason:'Advisory discovery',evidence:[f.revision]});writeFileSync(join(f.root,'src/export.mjs'),'export const value=2;');
 assert.deepEqual(taskCommunicationState(f.root,{id:'T2'}).issues,[]);
 const {readExchange}=await import('../scripts/spin-evidence.mjs');const view=readExchange(f.root,'EX-111111111111');assert.equal(view.status,'incorporated');assert.equal(readFileSync(join(f.root,view.responses[0].evidence[0].path),'utf8'),'export const value=1;');
});
test('two cancelled blockers support durable independent owner dispositions while the task stays open',async t=>{
 const f=await requirementsFixture(t);const active=task(f);mkdirSync(join(f.root,'.overdrive/tasks'),{recursive:true});writeFileSync(join(f.root,'.overdrive/tasks/T1.json'),JSON.stringify(active));
 const module=await import('../scripts/spin-evidence.mjs');assert.equal(typeof module.disposeExchange,'function');
 const refs=[];
 for(const id of ['EX-111111111111','EX-222222222222']){const q=await openExchange(f.root,request(f,id));const cancellation=await resolveExchange(f.root,id,{schemaVersion:1,request:q,outcome:'cancelled',by:'Owner',reference:'Stop this question',reason:'Owner will dispose separately',evidence:[]});refs.push({id,q,cancellation});}
 assert.equal(taskCommunicationState(f.root,active).holds.length,2);
 const {checkpointInputs}=await import('../scripts/task-checkpoint.mjs');
 for(const [i,{id,q,cancellation}] of refs.entries()){
  const beforeDisposition=checkpointInputs(f.root,active).digest;
  const disposition={schemaVersion:1,task:'T1',request:q,cancellation,outcome:'no-longer-blocking',requirements:f.binding,by:'Owner',reference:'Owner explicitly waives this question',reason:'Accepted UTC dates are sufficient',evidence:[f.revision]};
  await assert.rejects(module.disposeExchange(f.root,id,{...disposition,by:'Other'}),/owner/i);
  const saved=await module.disposeExchange(f.root,id,disposition);assert.notEqual(checkpointInputs(f.root,active).digest,beforeDisposition);assert.deepEqual(await module.disposeExchange(f.root,id,disposition),saved);assert.equal(taskCommunicationState(f.root,active).holds.length,1-i);
 }
 writeFileSync(join(f.root,'.overdrive/tasks/T1.json'),JSON.stringify({...active,stage:'review'}));assert.equal(taskCommunicationState(f.root,'T1').holds.length,0);
 const {readCommunicationEvidence,communicationSummary}=await import('../scripts/communication-review.mjs');assert.equal(communicationSummary(await readCommunicationEvidence(f.root)).outstandingCount,0);
});
