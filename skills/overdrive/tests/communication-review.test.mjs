import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {saveRequirementsRevision} from '../scripts/requirements-evidence.mjs';
import {openExchange} from '../scripts/spin-evidence.mjs';
import {readCommunicationEvidence,communicationSummary} from '../scripts/communication-review.mjs';
const doctor=fileURLToPath(new URL('../scripts/wizard-doctor.mjs',import.meta.url));
function request(f,id,owner){return {schemaVersion:1,id,kind:'clarification',from:'overdrive',to:'hamon',owner,question:'Confirm boundary',rationale:'Verify accepted behavior',expectedResponse:'Exact evidence',requirements:f.binding,requirementIds:['REQ-111111111111'],criterionIds:['CASE-111111111111'],directionIds:['DIR-111111111111'],origin:{task:'T1',stage:'implementation'},affectedTasks:['T1'],blocking:true};}
test('standalone drafts accepted requirements and independent owners are visible without a task',async t=>{
 const f=await requirementsFixture(t);await saveRequirementsRevision(f.root,{...f.model,revision:'R2-222222222222'});
 await openExchange(f.root,request(f,'EX-111111111111','Owner'));await openExchange(f.root,request(f,'EX-222222222222','Tech reviewer'));
 const warnings=[];const view=await readCommunicationEvidence(f.root,warnings);assert.equal(view.requirements.length,2);assert.deepEqual(view.requirements.map(x=>x.status).sort(),['Accepted','Draft']);assert.equal(view.exchanges.length,2);assert.equal(warnings.length,0);
 assert.deepEqual(communicationSummary(view).nextOwners,['Owner','Tech reviewer']);
 const snapshot=()=>readdirSync(f.root,{recursive:true,withFileTypes:true}).filter(x=>x.isFile()).map(x=>[join(x.parentPath,x.name),readFileSync(join(x.parentPath,x.name)).toString()]).sort();const before=snapshot();
 const result=spawnSync(process.execPath,[doctor,'--agent','codex'],{cwd:f.root,encoding:'utf8'});assert.equal(result.status,0,result.stderr);const data=JSON.parse(result.stdout);assert.deepEqual(data.entrypoints,['hamon','overdrive','spin']);assert.equal(data.communication.requirementCount,2);assert.deepEqual(snapshot(),before);
});
test('tampered accepted requirements project as unverified with a warning',async t=>{
 const f=await requirementsFixture(t);writeFileSync(join(f.root,f.revision.path),JSON.stringify({...f.model,outcome:'Changed outside recorder'}));
 const warnings=[];const view=await readCommunicationEvidence(f.root,warnings);assert.equal(view.requirements[0].status,'Unverified');assert.equal(view.requirements[0].accepted,false);assert.ok(warnings.some(x=>/requirements/i.test(x)));
});


test('persisted exchange with missing linked acceptance remains visibly unverified',async t=>{
 const f=await requirementsFixture(t);const {openExchange}=await import('../scripts/spin-evidence.mjs');const {unlinkSync}=await import('node:fs');
 await openExchange(f.root,{schemaVersion:1,id:'EX-999999999999',kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'UTC?',rationale:'Clarify date',expectedResponse:'Intent',requirements:f.binding,requirementIds:[],criterionIds:[],directionIds:[],origin:{task:'T1'},affectedTasks:['T1'],blocking:true});unlinkSync(join(f.root,f.binding.acceptance.path));
 const {readCommunicationEvidence}=await import('../scripts/communication-review.mjs');const warnings=[];const view=await readCommunicationEvidence(f.root,warnings);assert.equal(view.exchanges.length,1);assert.equal(view.exchanges[0].status,'unverified');assert.ok(warnings.some(x=>x.includes('EX-999999999999')));
});
