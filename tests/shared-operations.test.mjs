import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test, after} from 'node:test';
const source = fileURLToPath(new URL('../', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'shared-operations-'));
after(() => rmSync(root, {recursive:true, force:true}));
const dest = join(root, 'installed');
execFileSync('python3', ['-B', join(source, 'install.py'), '--local', '--dest', dest]);
const canonical = ['hamon','hamon-discover','hamon-specify','hamon-review','overdrive','overdrive-groom','overdrive-grind','overdrive-plan','overdrive-implement','overdrive-review','spin','spin-workspace-setup','spin-wizard','spin-migrate','spin-review'].sort();
const domains = ['hamon','overdrive','spin'];
function fixture() {const path=mkdtempSync(join(root,'project-')); return path;}
function call(domain,args,cwd) {return JSON.parse(execFileSync(process.execPath,[join(dest,domain,'scripts/operations.mjs'),...args],{cwd,encoding:'utf8'}));}
test('fresh install contains fifteen canonical skills and no retired service siblings',()=> {
 assert.deepEqual(readdirSync(dest).sort(),canonical);
 for(const name of canonical) assert.ok(readFileSync(join(dest,name,'SKILL.md'),'utf8').includes('name: '+name));
});
test('all domain aliases inspect the selected workspace without initializing it',()=> {
 const cwd=fixture(); const values=domains.map(d=>call(d,['inspect'],cwd));
 assert.deepEqual(values[0],values[1]); assert.deepEqual(values[1],values[2]);
 assert.equal(values[0].version.status,'missing'); assert.deepEqual(readdirSync(cwd),[]);
});
test('each init alias initializes only the selected project and creates no approvals',()=> {
 for(const d of domains) {const cwd=fixture();const result=call(d,['init'],cwd);
 assert.equal(result.version.status,'current');
 assert.deepEqual(readdirSync(join(cwd,'.hamon/delivery/tasks')),[]);
 assert.deepEqual(readdirSync(join(cwd,'.hamon/requirements')),[]);
 }
});
test('doctor aliases find the moved helpers and managed fifteen-skill receipt without writes',()=> {
 const cwd=fixture();const values=domains.map(d=>call(d,['wizard','doctor'],cwd));
 for(const v of values) {assert.equal(v.skill.installation,'receipt-present');assert.deepEqual(v.skill.missingOrInvalid,[]);assert.equal(v.workspace.version.status,'missing');}
 assert.deepEqual(values[0],values[1]); assert.deepEqual(values[1],values[2]);assert.deepEqual(readdirSync(cwd),[]);
});
test('setup, walkthrough and task adoption return owning procedures without applying configuration',()=> {
 const cwd=fixture();
 for(const d of domains) for(const [args,owner] of [[['wizard','setup','codex'],'spin-wizard'],[['wizard','walkthrough','quality'],'spin-wizard'],[['migrate','CSV-1'],'spin-migrate']]) {
 const v=call(d,args,cwd);assert.equal(v.kind,'procedure');assert.equal(v.skill,owner);}
 assert.deepEqual(readdirSync(cwd),[]);
});
test('unknown commands, trailing args and invalid doctor options cannot fall through to a write',()=> {
 const cwd=fixture();
 for(const d of domains) for(const args of [['unknown'],['init','extra'],['inspect','extra'],['wizard','bogus'],['wizard','doctor','--unknown'],['migrate','CSV','extra']]) {
 const v=spawnSync(process.execPath,[join(dest,d,'scripts/operations.mjs'),...args],{cwd,encoding:'utf8'});assert.notEqual(v.status,0,JSON.stringify([d,args]));}
 assert.deepEqual(readdirSync(cwd),[]);
});
test('legacy Overdrive helper paths delegate to the same canonical implementations',()=> {
 const cwd=fixture();
 for(const [old,current,args] of [['overdrive/scripts/workspace.mjs','spin-workspace-setup/scripts/workspace.mjs',['inspect']],['overdrive/scripts/wizard-doctor.mjs','spin-wizard/scripts/doctor.mjs',[]]]) {
 const invoke=p=>JSON.parse(execFileSync(process.execPath,[join(dest,p),...args],{cwd,encoding:'utf8'}));assert.deepEqual(invoke(old),invoke(current));}
});

test('Doctor reports a missing canonical workspace helper or shared main entrypoint',()=> {
 for(const missing of ['spin-workspace-setup/scripts/workspace.mjs','spin/scripts/operations.mjs','hamon/scripts/operations.mjs','overdrive/scripts/operations.mjs','spin-review/scripts/review-server.mjs','spin-review/assets/review-app.html']) {
  const broken=join(root,'missing-'+missing.split('/')[0]);cpSync(dest,broken,{recursive:true});unlinkSync(join(broken,missing));
  const cwd=fixture();const report=JSON.parse(execFileSync(process.execPath,[join(broken,'spin-wizard/scripts/doctor.mjs')],{cwd,encoding:'utf8'}));
  assert.ok(report.skill.missingOrInvalid.some(p=>p.endsWith(missing) || 'overdrive/'+p===missing),missing);
  assert.deepEqual(readdirSync(cwd),[]);
 }
});
