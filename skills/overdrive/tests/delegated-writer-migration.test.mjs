import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync,unlinkSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {approvedMilestoneFixture} from './fixtures/milestones.mjs';
import {startMilestoneTask} from '../scripts/milestone-execution.mjs';
import {prepareDelegation,recordAssignmentEvent} from '../../spin/scripts/delegation.mjs';
import {migrateStorage} from '../scripts/workspace-migrate.mjs';

async function reserve(t){
 const f=await approvedMilestoneFixture(t);
 await startMilestoneTask(f.root,'M1','T1',{expected:f.stateProof().sha256,requestId:'start',blueprint:f.blueprint});
 const {assignment}=prepareDelegation(f.root,{id:'writer',work:{kind:'milestone',milestoneId:'M1',taskId:'T1'},stage:'implementation',role:'implementer',action:'write',domain:'overdrive',paths:['src/report.mjs'],skills:['overdrive-implement'],sources:[],maxInputBytes:16000,assignment:'Implement the approved filter',stop:'Return before Quality',route:{mode:'local',harness:'codex',profile:'default',provider:'local',model:'fixture'}});
 const event=await recordAssignmentEvent(f.root,assignment,{state:'prepared',attemptId:'one',requestId:'prepare',expectedEvent:null});
 return {root:f.root,assignment,event};
}
const runtime='.overdrive/runtime/delegated-writer.json';
test('migration refuses a projected delegated writer without an active guardrail',async t=>{
 const f=await approvedMilestoneFixture(t);
 mkdirSync(join(f.root,'.overdrive/runtime'),{recursive:true});
 writeFileSync(join(f.root,runtime),JSON.stringify({schemaVersion:1,kind:'hamon-delegated-writer',state:'active'}));
 await assert.rejects(migrateStorage(f.root),/delegated writer/i);
 assert.equal(existsSync(join(f.root,'.hamon-migration.json')),false);
});
test('a durable prepared claim without its runtime projection blocks migration',async t=>{
 const {root}=await reserve(t);
 unlinkSync(join(root,runtime));
 await assert.rejects(migrateStorage(root),/delegated writer/i);
 assert.equal(existsSync(join(root,'.hamon-migration.json')),false);
});
test('drained delegated assignment history migrates byte-for-byte through staged recovery',async t=>{
 const {root,assignment,event}=await reserve(t);
 const cancelled=await recordAssignmentEvent(root,assignment,{state:'cancel-requested',attemptId:'one',requestId:'cancel',expectedEvent:event.sha256,decision:{by:'owner',reference:'withdrawal',reason:'Withdraw before launch'}});
 await recordAssignmentEvent(root,assignment,{state:'stopped-cancelled',attemptId:'one',requestId:'stop',expectedEvent:cancelled.sha256});
 const base='.overdrive/evidence/delegation/'+assignment.sha256,newBase='.hamon/coordination/assignments/'+assignment.sha256;
 const files=['assignment.json','cancelled.json',...readdirSync(join(root,base,'events')).map(name=>'events/'+name)];
 const bytes=files.map(path=>readFileSync(join(root,base,path)));
 await assert.rejects(migrateStorage(root,{onProgress(phase){if(phase==='staged')throw Error('interrupt for test');}}),/interrupt for test/);
 assert.equal((await migrateStorage(root)).status,'migrated');
 for(const [index,path] of files.entries())assert.deepEqual(readFileSync(join(root,newBase,path)),bytes[index]);
});
