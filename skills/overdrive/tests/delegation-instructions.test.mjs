import test from 'node:test';
import assert from 'node:assert/strict';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {prepareDelegation,validateAssignment} from '../../spin/scripts/delegation-packet.mjs';
import {sha256} from '../scripts/repo-evidence.mjs';
test('review requires its owning bundle and pins applicable references in the actual brief',async t=>{
 const {root,revision}=await requirementsFixture(t,{accepted:false});
 const request={id:'Review',domain:'hamon',role:'reviewer',action:'read',work:{kind:'requirements',revision},stage:'review',skills:['hamon-review'],route:{mode:'local',harness:'codex',model:'fixture',provider:'fixture'},lenses:['requirements'],independentOf:revision,assignment:'Review the draft',stop:'Return findings',sources:[],maxInputBytes:16000};
 for(const skills of [['overdrive-review'],[{name:'hamon-review',source:revision}]])assert.throws(()=>prepareDelegation(root,{...request,skills}),/governing|owning/i);
 const {assignment,context}=prepareDelegation(root,request);
 for(const path of ['skills/hamon-review/SKILL.md','skills/hamon/references/requirements.md','skills/spin/references/guardrails.md','skills/spin/references/delegation-contracts.md']){
  assert.ok(assignment.instructionManifest.resources.some(r=>r.path===path));assert.ok(context.payload.assignment.includes(path));
 }
 assert.ok(context.payload.assignment.includes(request.stop));
 for(const term of [request.domain,request.role,...request.lenses,revision.sha256,'fresh'])assert.ok(context.payload.assignment.includes(term));
 const {sha256:ignored,...body}=assignment;
 const forged={...body,instructionManifest:{schemaVersion:1,resources:body.instructionManifest.resources.slice(0,1)}};
 assert.throws(()=>validateAssignment(root,{...forged,sha256:sha256(JSON.stringify(forged))}),/manifest|instruction/i);
});

test('reference-only bundle drift invalidates the exact packet while historical inspection remains available',async t=>{
 const {cpSync,mkdtempSync,readFileSync,appendFileSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {pathToFileURL,fileURLToPath}=await import('node:url');
 const install=mkdtempSync(join(tmpdir(),'manifest-bundle-'));
 cpSync(fileURLToPath(new URL('../../',import.meta.url)),join(install,'custom-bundle'),{recursive:true});
 const api=await import(pathToFileURL(join(install,'custom-bundle/spin/scripts/delegation-packet.mjs')));
 const {root,revision}=await requirementsFixture(t,{accepted:false});
 const request={id:'Pin',domain:'hamon',role:'reviewer',action:'read',work:{kind:'requirements',revision},stage:'review',skills:['hamon-review'],route:{mode:'local',harness:'codex',model:'fixture',provider:'fixture'},assignment:'Review',stop:'Return',sources:[],maxInputBytes:16000};
 const contract=join(install,'custom-bundle/spin/references/delegation-contracts.md');
 const {assignment:beforeContract}=api.prepareDelegation(root,request);
 appendFileSync(contract,'\nNew return requirement\n');
 assert.throws(()=>api.validateAssignment(root,beforeContract),/manifest|instruction|skill/i);
 const {assignment:afterContract}=api.prepareDelegation(root,request);
 const entry=join(install,'custom-bundle/hamon-review/SKILL.md'),before=readFileSync(entry);
 appendFileSync(join(install,'custom-bundle/hamon/references/requirements.md'),'\nChanged procedure\n');
 assert.deepEqual(readFileSync(entry),before);
 assert.throws(()=>api.validateAssignment(root,afterContract),/manifest|instruction|skill/i);
 assert.equal(api.validateAssignment(root,beforeContract,{fresh:false}).sha256,beforeContract.sha256);
});

test('cloud review must include every selected instruction in the existing grant budget',async t=>{
 const {mkdirSync,writeFileSync,readFileSync}=await import('node:fs');
 const {join}=await import('node:path');
 const {root,revision}=await requirementsFixture(t,{accepted:false});
 const route={mode:'cloud',harness:'codex',provider:'fixture',model:'fixture',endpoint:'https://fixture.invalid/v1'};
 const request={id:'Cloud',domain:'hamon',role:'reviewer',action:'read',work:{kind:'requirements',revision},stage:'review',skills:['hamon-review'],route,lenses:['requirements'],independentOf:revision,assignment:'Review',stop:'Return',sources:[],maxInputBytes:100000};
 mkdirSync(join(root,'.overdrive'),{recursive:true});
 writeFileSync(join(root,'.overdrive/context-policy.json'),JSON.stringify({schemaVersion:1,cloud:[{role:'reviewer',...route,maxInputBytes:100000,sources:[]}]}));
 const get=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
 const rootOnly={...request,assignment:request.assignment+'\n'+get('skills/hamon-review/SKILL.md')};
 assert.throws(()=>prepareDelegation(root,rootOnly),/instruction/i);
 const complete={...rootOnly,assignment:[rootOnly.assignment,get('skills/hamon/references/requirements.md'),get('skills/spin/references/guardrails.md'),get('skills/spin/references/delegation-contracts.md')].join('\n')};
 assert.throws(()=>prepareDelegation(root,{...complete,maxInputBytes:100}),/budget/i);
 const prepared=prepareDelegation(root,complete);
 const {sendContext}=await import('../scripts/worker-context.mjs');
 let sent;
 await sendContext(root,complete,prepared.context.preview,async (_url,options)=>{
  sent=JSON.parse(JSON.parse(options.body).messages[0].content);
  return {ok:true,json:async()=>({choices:[]})};
 });
 assert.equal(sent.assignment,complete.assignment.trim());
 assert.deepEqual(sent.terms,{role:'reviewer',domain:'hamon',action:'read',lenses:['requirements'],stop:'Return',independentOf:{sha256:revision.sha256,context:'fresh'}});
 assert.ok(!JSON.stringify(sent.terms).includes(revision.path));
 assert.deepEqual(sent,prepared.context.payload);
 const oldBytes=Buffer.byteLength(JSON.stringify({assignment:sent.assignment,excerpts:sent.excerpts}));
 assert.throws(()=>prepareDelegation(root,{...complete,maxInputBytes:oldBytes}),/budget/i);
 await assert.rejects(()=>sendContext(root,{...complete,stop:'Return after a second review'},prepared.context.preview,()=>assert.fail('Stale preview reached provider')),/approval/i);
});
