import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {writeFileSync,readFileSync,mkdirSync,rmSync,symlinkSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {updateReviewRecords} from '../scripts/review-records.mjs';
import {reviewedTermsDigest,sha256,reviewJson} from '../scripts/evidence.mjs';
const core=fileURLToPath(new URL('../scripts/',import.meta.url));
const architecture=fileURLToPath(new URL('../../overdrive-review/scripts/build-architecture.mjs',import.meta.url));
const page='.overdrive/review/index.html';
import {qualityFixture as fixture} from './fixtures/quality-delivery.mjs';

function removePage(f){rmSync(join(f.root,page));}

test('missing shared Review projection cannot block valid approval or Quality',async t=>{
 const f=await fixture(t);removePage(f);
 assert.equal(f.run('approval',f.workflow).task,'T1');assert.equal(f.run('implementation-exit',f.workflow,f.checks).ready,true);const quality=f.run('quality',f.workflow,f.checks);assert.equal(quality.ready,true);assert.ok(quality.auditWarnings?.length);
});
test('stale or malformed Review projection cannot block valid candidate results',async t=>{
 const f=await fixture(t);
 for(const content of ['<h1>Old audit page</h1>','<script id="review-data">{}</script>']){f.write(page,content);const result=f.run('quality',f.workflow,f.checks);assert.equal(result.ready,true);assert.ok(result.auditWarnings?.length);}
});
test('audit projection absence cannot waive current authorization or action results',async t=>{
 const f=await fixture(t);removePage(f);assert.equal(f.run('quality',f.workflow,f.checks).ready,true);
 const original=readFileSync(join(f.root,f.checkPath));f.write(f.checkPath,'{}');assert.throws(()=>f.run('quality',f.workflow,f.checks),/stale|evidence|review/i);writeFileSync(join(f.root,f.checkPath),original);
 const accepted=readFileSync(join(f.root,f.binding.acceptance.path));f.write(f.binding.acceptance.path,'{}');assert.throws(()=>f.run('approval',f.workflow),/requirements|acceptance|stale/i);writeFileSync(join(f.root,f.binding.acceptance.path),accepted);
 const record=structuredClone(f.record);delete record.plan.approval;f.write(f.workflow,record);assert.throws(()=>f.run('approval',f.workflow),/approval/i);
});
test('unwritable generated handoff summary cannot block the verified checkpoint transition',async t=>{
 const f=await fixture(t);mkdirSync(join(f.root,'.overdrive/review/handoff/T1.md'),{recursive:true});
 const task='.overdrive/tasks/T1.json';f.write('transition.json',{expected:f.run('proof',task).sha256,checkpoint:{schemaVersion:4,...f.current,stage:'handoff',status:'pending',workflow:f.workflow,requirements:f.binding,spinHolds:[]}});
 const result=f.run('save-checkpoint','T1','transition.json');assert.equal(result.stage,'handoff');assert.ok(result.auditWarnings?.length);assert.equal(f.run('checkpoint','T1').task.stage,'handoff');
});
test('explicit roadmap acceptance survives a failed automatic audit refresh',async t=>{
 const f=await fixture(t);f.write('roadmap.json',{...f.model,version:'R2',summary:'Revised local guide scope'});const saved=await updateReviewRecords(f.root,['roadmap','reports','delivery','roadmap.json']);removePage(f);mkdirSync(join(f.root,page));
 f.write('decision.json',{by:'Owner',reference:'Fixture owner accepts R2 directly',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256});const result=f.run('roadmap-accept',saved.artifact.path,'decision.json');assert.ok(result.acceptance.path);assert.ok(result.auditWarnings?.length);
});
test('saved plan draft and explicit approval survive failed automatic audit refresh',async t=>{
 const f=await fixture(t);removePage(f);mkdirSync(join(f.root,page));const record=structuredClone(f.record);delete record.plan.source;delete record.plan.approval;delete record.architecture;record.plan.id='P2';
 f.write('draft.json',{expected:null,document:[{heading:'Local guide',body:'Clarify the run command.'}],record});const saved=await updateReviewRecords(f.root,['plan','draft.json']);assert.ok(saved.path);assert.ok(saved.auditWarnings?.length);
 f.write('decision.json',{by:'Owner',reference:'Fixture owner accepts exact P2 without generated UI',sha256:saved.source.sha256,roadmapSha256:record.roadmap.source.sha256,termsSha256:saved.termsSha256});const approved=f.run('plan-approve',saved.path,'decision.json');assert.ok(approved.record.path);assert.ok(approved.auditWarnings?.length);
});


test('design record and explicit decision survive failed automatic audit refresh',async t=>{
 const f=await fixture(t);removePage(f);mkdirSync(join(f.root,page));f.write('design.md','# Local report boundary');
 f.write('design.json',{title:'Report boundary',summary:'Document local report',sourceProof:f.run('proof','design.md'),roadmapArtifact:f.record.roadmap.artifact.path,backend:{nodes:[{id:'report',name:'Report',summary:'Local report documentation',checks:['Read the report'],contract:{response:'Local guide'}}]}});
 const script=join(core,'design-evidence.mjs');f.raw(script,'record','T1','D1','design.json');const path='.overdrive/evidence/design-review/T1/D1.json';const artifact=f.run('proof',path);
 f.write('design-decision.json',{designSha256:artifact.sha256,outcome:'approved',by:'Owner',reference:'Fixture owner accepts exact Design source'});f.raw(script,'decide','T1','D1','design-decision.json');assert.ok(f.run('proof','.overdrive/evidence/design-review/T1/decisions/D1.json').sha256);
 assert.throws(()=>f.refresh(),/direct review file/i);
});
test('unreferenced historical audit records cannot block current delivery',async t=>{
 const f=await fixture(t);f.write('.overdrive/evidence/workflow/ARCHIVED.json','{');f.write('.overdrive/evidence/requirements/archived/OLD/requirements.json','{}');
 assert.equal(f.run('approval',f.workflow).task,'T1');assert.equal(f.run('quality',f.workflow,f.checks).ready,true);
});


test('missing audit ignore setup does not block a verified handoff transition',async t=>{
 const f=await fixture(t);f.write('.overdrive/.gitignore','/scratch/\n');const task='.overdrive/tasks/T1.json';
 f.write('transition.json',{expected:f.run('proof',task).sha256,checkpoint:{schemaVersion:4,...f.current,stage:'handoff',status:'pending',workflow:f.workflow,requirements:f.binding,spinHolds:[]}});
 const result=f.run('save-checkpoint','T1','transition.json');assert.equal(result.stage,'handoff');assert.ok(result.auditWarnings.some(x=>/ignored by Git/i.test(x)));
});

test('frozen architecture result survives a failed automatic audit refresh',async t=>{
 const f=await fixture(t);removePage(f);mkdirSync(join(f.root,page));
 const output='.overdrive/evidence/architecture-review/T1/another-candidate/index.html';const saved=f.raw(architecture,'map.json',output);const actual=/(\.overdrive\/evidence\/architecture-review\/[^\s]+\/index\.html)/.exec(saved)[1];assert.ok(f.run('proof',actual).sha256);
});
test('recorded infrastructure observation survives failed automatic audit refresh',async t=>{
 const f=await fixture(t);removePage(f);mkdirSync(join(f.root,page));f.write('stack/main.tf','resource "terraform_data" "local_example" {}\n');
 f.raw(join(core,'infrastructure-evidence.mjs'),'--stack','local','--revision','R1','--source','stack');assert.ok(f.run('proof','.overdrive/evidence/infrastructure-review/local/R1.json').sha256);
});
test('valid workspace migration is not blocked by an unavailable audit projection',async t=>{
 const f=await fixture(t);f.write('.overdrive/workspace.json',{schemaVersion:1});removePage(f);mkdirSync(join(f.root,page));
 // Preserve a real conflicting file so relocation cannot discard an empty generated directory.
 f.write(page+'/keep.txt','Preserve the audit conflict');
 const result=JSON.parse(f.raw(join(core,'workspace.mjs'),'migrate'));assert.equal(result.version.status,'current');assert.equal(result.version.workspace,4);assert.ok(result.auditWarnings?.length);assert.deepEqual(JSON.parse(readFileSync(join(f.root,'.hamon/workspace.json'))),{schemaVersion:4});assert.equal(readFileSync(join(f.root,'.hamon/review/index.html/keep.txt'),'utf8'),'Preserve the audit conflict');
});


test('current canonical roadmap with a matching digest still needs a valid Quality schedule',async t=>{
 const f=await fixture(t);removePage(f);
 const path='.overdrive/evidence/roadmap-review/reports/R2-invalid';
 const model={...f.model,version:'R2',gates:{...f.model.gates,quality:[{...f.model.gates.quality[0],enforceAt:'skip-quality'}]}};
 f.write(path+'/roadmap.json',model);const source=f.run('proof',path+'/roadmap.json');
 f.write(path+'/index.html','<script type="application/json" id="roadmap-data">'+JSON.stringify({...model,source:source.path,sourceProof:source})+'</script>');const artifact=f.run('proof',path+'/index.html');
 f.write('invalid-decision.json',{by:'Owner',reference:'Exact R2 review',sha256:source.sha256,artifactSha256:artifact.sha256});
 assert.throws(()=>f.run('roadmap-accept',artifact.path,'invalid-decision.json'),/Quality enforcement|invalid roadmap/i);
});
test('identity-matched current architecture still needs its component graph and coverage',async t=>{
 const f=await fixture(t);removePage(f);const path=f.record.architecture.candidate.path;const bytes=readFileSync(join(f.root,path),'utf8');
 for(const field of ['nodes','edges','coverage']){
  const model=JSON.parse(bytes.match(/id="architecture-data">([^]*?)<\/script>/)[1]);delete model[field];
  f.write(path,bytes.replace(/(id="architecture-data">)[^]*?(<\/script>)/,(_,start,end)=>start+JSON.stringify(model)+end));
  f.record.architecture.candidate=f.run('proof',path);f.write(f.workflow,f.record);
  assert.throws(()=>f.run('quality',f.workflow,f.checks),/architecture.*(model|graph|invalid)|invalid.*architecture/i,field);
 }
});
test('a Design decision rejects a malformed canonical contract with a current matching digest',async t=>{
 const f=await fixture(t);f.write('design.md','# Report service');f.write('design.json',{title:'Report',summary:'Local service',sourceProof:f.run('proof','design.md'),backend:{nodes:[{id:'report',name:'Report',summary:'Local report',checks:[],contract:{response:'Local guide'}}]}});
 const script=join(core,'design-evidence.mjs');f.raw(script,'record','T1','D1','design.json');removePage(f);
 const path='.overdrive/evidence/design-review/T1/D1.json';const saved=JSON.parse(readFileSync(join(f.root,path)));saved.design.backend.nodes[0].contract={response:123};delete saved.snapshotSha256;saved.snapshotSha256=sha256(reviewJson(saved));f.write(path,saved);
 f.write('invalid-design-decision.json',{designSha256:f.run('proof',path).sha256,outcome:'approved',by:'Owner',reference:'Exact Design review'});
 assert.throws(()=>f.raw(script,'decide','T1','D1','invalid-design-decision.json'),/service contract/i);
});
test('Git-backed legacy setup treats an unsafe audit directory as a diagnostic and preserves its target',async t=>{
 const f=await fixture(t);f.write('.overdrive/workspace.json',{schemaVersion:3});rmSync(join(f.root,'.overdrive/review'),{recursive:true});f.write('outside/index.html','Keep outside');symlinkSync(join(f.root,'outside'),join(f.root,'.overdrive/review'));
 // Storage relocation rejects symlinks; ordinary legacy setup still treats the generated view as nonblocking.
 const result=JSON.parse(f.raw(join(core,'workspace.mjs'),'init'));assert.equal(result.version.status,'older');assert.ok(result.auditWarnings?.length);assert.equal(readFileSync(join(f.root,'outside/index.html'),'utf8'),'Keep outside');
});
function transition(f,stage,extra={}){
 const path='.overdrive/tasks/T1.json';f.write('transition.json',{expected:f.run('proof',path).sha256,checkpoint:{schemaVersion:4,stage,status:'in-progress',workflow:f.workflow,requirements:f.binding,spinHolds:[],...extra}});
 return f.run('save-checkpoint','T1','transition.json');
}
test('each direct checkpoint promotion returns its nonblocking audit warnings',async t=>{
 const f=await fixture(t);removePage(f);f.checkpoint({stage:'plan',status:'pending'});
 assert.ok(transition(f,'implementation').auditWarnings?.length);
 assert.ok(transition(f,'review',{candidate:f.candidate,checks:f.checks}).auditWarnings?.length);
 assert.ok(transition(f,'quality',f.current).auditWarnings?.length);
});
test('checkpoint update aggregates warnings even if its later automatic refresh succeeds',async t=>{
 const f=await fixture(t);removePage(f);f.checkpoint({stage:'plan',status:'pending'});
 const path='.overdrive/tasks/T1.json';f.write('transition.json',{expected:f.run('proof',path).sha256,checkpoint:{schemaVersion:4,stage:'implementation',status:'in-progress',workflow:f.workflow,requirements:f.binding,spinHolds:[]}});
 const result=await updateReviewRecords(f.root,['checkpoint','T1','transition.json']);assert.ok(result.checkpoint.auditWarnings?.length);assert.ok(result.auditWarnings?.length);assert.ok(result.review);
});
test('activation returns audit warnings without persisting diagnostics as authority',async t=>{
 const f=await fixture(t);removePage(f);f.write('.overdrive/guardrail-policy.json',{required:true,test_patterns:['tests/**'],production_patterns:['src/**']});
 for(let index=0;index<2;index++){assert.ok(f.run('activate',f.workflow).auditWarnings?.length);const state=JSON.parse(readFileSync(join(f.root,'.overdrive/guardrail.json')));assert.equal(state.auditWarnings,undefined);assert.equal(state.approval.auditWarnings,undefined);}
});
