import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requirementsFixture} from '../../overdrive/tests/fixtures/requirements.mjs';
const cli=fileURLToPath(new URL('../scripts/requirements.mjs',import.meta.url));
test('CLI snapshots a draft accepts only exact owner decision and inspects without writes',async t=>{
 const f=await requirementsFixture(t,{accepted:false});
 const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:f.root,encoding:'utf8'});
 writeFileSync(join(f.root,'input.json'),JSON.stringify({...f.model,revision:'R2-222222222222'}));
 const saved=run('snapshot','input.json');assert.equal(saved.status,0,saved.stderr);
 const revision=JSON.parse(saved.stdout);const draft=run('inspect',revision.path);assert.equal(draft.status,0,draft.stderr);assert.equal(JSON.parse(draft.stdout).accepted,false);
 writeFileSync(join(f.root,'decision.json'),JSON.stringify({by:'Wrong',reference:'not owner'}));
 assert.equal(run('accept',revision.path,'decision.json').status,1);
 writeFileSync(join(f.root,'decision.json'),JSON.stringify({by:'Owner',reference:'Owner accepts R2'}));
 const accepted=run('accept',revision.path,'decision.json');assert.equal(accepted.status,0,accepted.stderr);
 const binding=JSON.parse(accepted.stdout);assert.equal(binding.revision.sha256,revision.sha256);
 const snapshot=()=>readdirSync(f.root,{recursive:true,withFileTypes:true}).filter(d=>d.isFile()).map(d=>[join(d.parentPath,d.name),readFileSync(join(d.parentPath,d.name)).toString()]).sort();
 const before=snapshot();const inspected=run('inspect',binding.acceptance.path);assert.equal(inspected.status,0,inspected.stderr);assert.equal(JSON.parse(inspected.stdout).accepted,true);assert.deepEqual(snapshot(),before);
});

test('inspecting an accepted revision returns its verified binding without writes',async t=>{
 const f=await requirementsFixture(t);
 const snapshot=()=>readdirSync(f.root,{recursive:true,withFileTypes:true}).filter(d=>d.isFile()).map(d=>[join(d.parentPath,d.name),readFileSync(join(d.parentPath,d.name)).toString()]).sort();
 const before=snapshot();
 const result=spawnSync(process.execPath,[cli,'inspect',f.revision.path],{cwd:f.root,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 const inspected=JSON.parse(result.stdout);
 assert.equal(inspected.accepted,true);
 assert.deepEqual(inspected.revision,f.revision);
 assert.deepEqual(inspected.binding,f.binding);
 assert.deepEqual(inspected.requirements,f.model);
 assert.deepEqual(snapshot(),before);
});

test('revision inspection rejects invalid existing acceptance receipts without changing evidence',async t=>{
 const f=await requirementsFixture(t);const acceptancePath=join(f.root,f.binding.acceptance.path);
 const original=readFileSync(acceptancePath);const decision=JSON.parse(original);
 for(const [name,contents] of [
  ['malformed JSON','{'],
  ['wrong owner',JSON.stringify({...decision,by:'Other owner'})],
  ['wrong revision',JSON.stringify({...decision,requirements:{...f.revision,sha256:'0'.repeat(64)}})],
 ]){
  await t.test(name,()=>{
   writeFileSync(acceptancePath,contents);
   const result=spawnSync(process.execPath,[cli,'inspect',f.revision.path],{cwd:f.root,encoding:'utf8'});
   assert.equal(result.status,1,result.stdout);
   assert.equal(readFileSync(acceptancePath,'utf8'),contents);
  });
 }
 writeFileSync(acceptancePath,original);
 writeFileSync(join(f.root,f.revision.path),JSON.stringify({...f.model,outcome:'Changed outside the snapshot writer'}));
 const changed=spawnSync(process.execPath,[cli,'inspect',f.revision.path],{cwd:f.root,encoding:'utf8'});
 assert.equal(changed.status,1,changed.stdout);
 assert.deepEqual(readFileSync(acceptancePath),original);
});
