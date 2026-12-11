import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {dimensions,harnesses,validateNativeReport,summarizeNativeMatrix} from './native-child-qualification.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
function fixture(t){const root=mkdtempSync(join(tmpdir(),'native-matrix-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return {root,put(path,value){const bytes=JSON.stringify(value);writeFileSync(join(root,path),bytes);return {path,sha256:hash(bytes)};}};}
function report(f,harness='codex',origin='fixture'){
 const raw=f.put(harness+'-raw.json',{notice:'FORMAT FIXTURE ONLY, no native child was executed'});
 return {schemaVersion:1,kind:'hamon-native-child-qualification',harness,version:'0.164.0',runId:harness+'-unique-run',action:'read',modelMode:'loopback-fixture',dimensions:Object.fromEntries(dimensions.map(name=>[name,{status:origin,reason:'Format fixture for '+name,evidence:[raw]}]))};
}
test('fixture-only reports never qualify native release dimensions',t=>{const f=fixture(t),r=report(f),out=validateNativeReport(f.root,r);assert.equal(out.qualified,false);assert.equal(out.observedDimensions,0);assert.equal(out.modelCompliance,'unmeasured');});
test('missing harness reports stay in the six-harness denominator',t=>{const f=fixture(t),ref=f.put('report.json',report(f)),out=summarizeNativeMatrix(f.root,{schemaVersion:1,reports:[ref]});assert.equal(out.expectedHarnesses,6);assert.equal(out.missingHarnesses.length,5);assert.equal(out.expectedDimensions,6*dimensions.length);assert.equal(out.releaseQualified,false);assert.deepEqual(out.rows.map(r=>r.harness),harnesses);});
test('a single unverified required dimension blocks an otherwise observed-format report',t=>{const f=fixture(t),r=report(f,'codex','observed-native');r.dimensions.recovery={status:'unverified',reason:'No restart lookup was measured',evidence:[]};const out=validateNativeReport(f.root,r);assert.equal(out.qualified,false);assert.ok(out.blockers.includes('recovery'));assert.equal(out.observedDimensions,dimensions.length-1);});
test('read-only qualification cannot be reused as writer qualification',t=>{const f=fixture(t),r=report(f,'codex','observed-native');r.dimensions.writeFence={status:'unsupported',reason:'Only a read-only child was measured',evidence:[]};assert.deepEqual(validateNativeReport(f.root,r).blockers,[]);r.action='write';assert.deepEqual(validateNativeReport(f.root,r).blockers,['writeFence']);});
test('observed claims require retained evidence; changed bytes and symlink proofs reject',t=>{const f=fixture(t),r=report(f,'codex','observed-native');r.dimensions.launch.evidence=[];assert.throws(()=>validateNativeReport(f.root,r),/evidence/i);r.dimensions.launch.evidence=[f.put('real.json',{native:'format only'})];writeFileSync(join(f.root,'real.json'),'changed');assert.throws(()=>validateNativeReport(f.root,r),/digest/i);const ref=f.put('target.json',{});symlinkSync(join(f.root,'target.json'),join(f.root,'link.json'));r.dimensions.launch.evidence=[{...ref,path:'link.json'}];assert.throws(()=>validateNativeReport(f.root,r),/symlink/i);});
test('matrix rejects duplicate runs, undeclared dimensions and mismatched pinned versions',t=>{const f=fixture(t),r=report(f),ref=f.put('report.json',r);assert.throws(()=>summarizeNativeMatrix(f.root,{schemaVersion:1,reports:[ref,ref]}),/duplicate/i);r.dimensions.universalFence={status:'observed-native',reason:'invented',evidence:[]};assert.throws(()=>validateNativeReport(f.root,r),/dimension/i);delete r.dimensions.universalFence;assert.throws(()=>validateNativeReport(f.root,r,{expectedVersion:'other'}),/version/i);});

test('declared CI observations fail on missing or fixture-only native evidence',t=>{const f=fixture(t),ref=f.put('report.json',report(f)),out=summarizeNativeMatrix(f.root,{schemaVersion:1,reports:[ref],requiredObserved:{codex:['launch'],hermes:['instructions']}});assert.equal(out.declaredRequirementsMet,false);assert.equal(out.requiredObservationGaps.length,2);assert.throws(()=>summarizeNativeMatrix(f.root,{schemaVersion:1,reports:[ref],requiredObserved:{codex:['invented']}}),/required|dimension/i);});

test('six observed-format imports retain claims but cannot qualify or certify CI requirements',t=>{
 const f=fixture(t),manifest={schemaVersion:1,reports:[],versions:{},requiredObserved:{codex:['launch']},trust:'runner-attested'};
 for(const h of harnesses){manifest.versions[h]='0.164.0';manifest.reports.push(f.put(h+'.json',{...report(f,h,'observed-native'),qualified:true}));}
 const out=summarizeNativeMatrix(f.root,manifest);
 assert.equal(out.releaseQualified,false);assert.equal(out.qualifiedHarnesses,0);assert.equal(out.declaredRequirementsMet,false);
 assert.equal(out.trust,'unverified-report');assert.equal(out.observedDimensions,66);
});

test('runner binding contract requires the exact output, execution identity, pin and dimensions',t=>{
 const f=fixture(t),h='codex',r=report(f,h,'observed-native');
 Object.assign(r,{backend:'unit-test-backend',adapterSha256:hash('adapter'),configSha256:hash('config')});
 const manifest={schemaVersion:1,reports:[f.put('report.json',r)],versions:{[h]:r.version}};
 // An explicit test authority exercises the runner's binding contract only.
 const binding={reportSha256:manifest.reports[0].sha256,harness:h,expectedVersion:r.version,runId:r.runId,
  action:r.action,backend:r.backend,configSha256:r.configSha256,adapterSha256:r.adapterSha256};
 const inspect=b=>summarizeNativeMatrix(f.root,manifest,new Map([[h,b]])).rows[0];
 assert.equal(inspect(binding).qualified,true);
 for(const key of Object.keys(binding))assert.equal(inspect({...binding,[key]:'different'}).qualified,false,key);
 delete manifest.versions[h];assert.equal(inspect(binding).qualified,false);manifest.versions[h]=r.version;
 r.dimensions.recovery.status='fixture';manifest.reports[0]=f.put('report.json',r);
 assert.equal(inspect({...binding,reportSha256:manifest.reports[0].sha256}).qualified,false);
});
