import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {requirementsFixture,requirementsModel} from './fixtures/requirements.mjs';
import {validateRequirements,saveRequirementsRevision,acceptRequirements,verifyRequirementsBinding} from '../scripts/requirements-evidence.mjs';
test('acceptance binds exact revision and detects modified requirement bytes',async t=>{
 const f=await requirementsFixture(t);assert.deepEqual(verifyRequirementsBinding(f.root,f.binding),f.model);
 assert.equal(f.binding.revision.sha256,f.revision.sha256);
 writeFileSync(join(f.root,f.revision.path),'{}');assert.throws(()=>verifyRequirementsBinding(f.root,f.binding),/stale/i);
});
test('draft and wrong owner cannot claim accepted delivery authority',async t=>{
 const f=await requirementsFixture(t,{accepted:false});assert.throws(()=>verifyRequirementsBinding(f.root,{revision:f.revision}),/acceptance|binding/i);
 await assert.rejects(acceptRequirements(f.root,f.revision,{by:'Other',reference:'not owner'}),/owner/i);
});
test('immutable retry preserves bytes and rejects conflicting revision or acceptance',async t=>{
 const f=await requirementsFixture(t);const bytes=readFileSync(join(f.root,f.revision.path));
 assert.deepEqual(await saveRequirementsRevision(f.root,f.model),f.revision);
 await assert.rejects(saveRequirementsRevision(f.root,{...f.model,outcome:'Changed'}),/different|conflict|immutable/i);
 assert.deepEqual(readFileSync(join(f.root,f.revision.path)),bytes);
 await assert.rejects(acceptRequirements(f.root,f.revision,{by:'Owner',reference:'different decision'}),/different|conflict|immutable/i);
});
test('requirements validation rejects duplicate unknown and missing contract fields',()=>{
 for(const mutate of [m=>m.requirements.push(m.requirements[0]),m=>m.requirements[0].acceptance.push(m.requirements[0].acceptance[0]),m=>m.owner='',m=>m.direction=[],m=>m.direction[0].priority=-1,m=>m.decisions.push({id:'D',question:'Q',owner:'Owner',requirements:['unknown'],blocking:true})]){
  const m=requirementsModel();mutate(m);assert.throws(()=>validateRequirements(m));
 }
});
test('unsafe paths symlinked parents and section proofs cannot identify accepted requirements',async t=>{
 const f=await requirementsFixture(t);assert.throws(()=>verifyRequirementsBinding(f.root,{...f.binding,revision:{...f.revision,begin:'a',end:'b'}}),/whole.file/i);
 assert.throws(()=>verifyRequirementsBinding(f.root,{...f.binding,revision:{...f.revision,path:'../outside'}}));
 mkdirSync(join(f.root,'outside'));symlinkSync(join(f.root,'outside'),join(f.root,'.overdrive/evidence/requirements/linked'));
 await assert.rejects(saveRequirementsRevision(f.root,{...f.model,stream:'linked',revision:'R2'}),/direct|symlink/i);
});
test('binding cannot substitute another acceptance and empty direction needs explicit disposition',async t=>{
 const f=await requirementsFixture(t);const changed={...f.model,revision:'R2-222222222222',direction:[],directionDisposition:'Owner confirms no additional direction'};
 const revision=await saveRequirementsRevision(f.root,changed);
 assert.throws(()=>verifyRequirementsBinding(f.root,{revision,acceptance:f.binding.acceptance}),/same|match|revision/i);
});
