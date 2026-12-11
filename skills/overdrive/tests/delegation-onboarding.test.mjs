import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const wizard=fileURLToPath(new URL('../scripts/wizard-agents.mjs',import.meta.url));
const harnesses=['codex','claude-code','pi','oh-my-pi','hermes','oh-my-hermes'];
const roles=['explorer','researcher','author','implementer','reviewer','verifier'];
function fixture(t){const root=mkdtempSync(join(tmpdir(),'delegation-onboarding-'));t.after(()=>rmSync(root,{recursive:true,force:true}));execFileSync('git',['init','-q','--template='],{cwd:root});const home=join(root,'account');mkdirSync(home);return {root,home,run(args,fail){const p=spawnSync(process.execPath,[wizard,...args],{cwd:root,env:{PATH:process.env.PATH,HOME:home,USERPROFILE:home,TMPDIR:process.env.TMPDIR},encoding:'utf8'});if(fail){assert.notEqual(p.status,0);assert.match(p.stderr,fail);return;}assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);}};}
function mapping(){return {schemaVersion:1,backend:{tool:'native-tool',implementation:'fixture-only'},workers:Object.fromEntries(roles.map(role=>[role,{worker:'existing-'+role,skills:role==='implementer'?['overdrive-implement']:['overdrive-review'],context:'fresh'}])),operations:{worker:'coordinator'}};}

test('all six adapters describe native differences without claiming live capabilities',async()=>{
 const {harnessAdapter}=await import('../../spin/scripts/delegation-harnesses.mjs');
 for(const agent of harnesses){const a=harnessAdapter(agent);assert.equal(a.agent,agent);assert.deepEqual(a.roles,roles);assert.equal(a.available,'unknown');assert.equal(a.verified,'unverified');for(const key of ['skills','context','permissions','lifecycle','isolation','results'])assert.ok(a[key]);}
 assert.notEqual(harnessAdapter('claude').skills.preload,harnessAdapter('omp').skills.preload);
 assert.equal(harnessAdapter('pi').backendRequired,true);assert.throws(()=>harnessAdapter('unlisted'),/harness/i);
});

test('six harness onboarding mappings are scoped, previewed, idempotent and leave native settings intact',t=>{
 for(const agent of harnesses){const f=fixture(t),path=join(f.root,'mapping.json');writeFileSync(path,JSON.stringify(mapping()));const args=['--agent',agent,'--config-dir',f.home,'--mapping',path];
  const initial=f.run(['inspect','--agent',agent,'--config-dir',f.home]);assert.equal(initial.mapping.status,'missing');assert.equal(initial.adapter.agent,agent);
  const preview=f.run(['preview',...args]);assert.ok(!existsSync(join(f.root,'.overdrive')));assert.equal(preview.available,'unknown');
  f.run(['apply',...args,'--confirmed','wrong'],/preview|confirmation/i);
  const applied=f.run(['apply',...args,'--confirmed',preview.preview]);assert.equal(applied.mapping.status,'configured');assert.equal(applied.binding.status,'missing');assert.equal(applied.verified,'unverified');
  const saved=readFileSync(join(f.root,applied.mapping.path),'utf8');const again=f.run(['preview',...args]);f.run(['apply',...args,'--confirmed',again.preview]);assert.equal(readFileSync(join(f.root,applied.mapping.path),'utf8'),saved);assert.deepEqual(readFileSync(path,'utf8'),JSON.stringify(mapping()));assert.deepEqual(readFileSync(join(f.root,'.git/config'),'utf8').includes('fixture-only'),false);
 }
});

test('changed previews and existing conflicting mappings cannot silently replace configuration',t=>{
 const f=fixture(t),path=join(f.root,'mapping.json'),args=['--agent','codex','--config-dir',f.home,'--mapping',path];writeFileSync(path,JSON.stringify(mapping()));const p=f.run(['preview',...args]);const changed=mapping();changed.workers.reviewer.worker='another-reviewer';writeFileSync(path,JSON.stringify(changed));f.run(['apply',...args,'--confirmed',p.preview],/preview|confirmation/i);const fresh=f.run(['preview',...args]);const applied=f.run(['apply',...args,'--confirmed',fresh.preview]);writeFileSync(join(f.root,applied.mapping.path),'{}');assert.equal(f.run(['inspect','--agent','codex','--config-dir',f.home]).mapping.status,'conflict');f.run(['preview',...args],/conflict/i);
});

test('Pi needs an identified backend; missing roles and claimed native verification are rejected',t=>{
 const f=fixture(t),path=join(f.root,'mapping.json'),args=['--agent','pi','--config-dir',f.home,'--mapping',path];let m=mapping();delete m.backend;writeFileSync(path,JSON.stringify(m));f.run(['preview',...args],/backend/i);m=mapping();delete m.workers.verifier;writeFileSync(path,JSON.stringify(m));f.run(['preview',...args],/role|verifier/i);m=mapping();m.verified=true;writeFileSync(path,JSON.stringify(m));f.run(['preview',...args],/verified|field/i);m=mapping();m.workers.verifier={status:'unsupported',reason:'No approved check runner'};writeFileSync(path,JSON.stringify(m));assert.equal(f.run(['preview',...args]).proposed.workers.verifier.status,'unsupported');
});

test('published mappings preserve externally editable bytes and require reconciliation for replacement',t=>{
 const f=fixture(t),path=join(f.root,'mapping.json'),args=['--agent','codex','--config-dir',f.home,'--mapping',path];writeFileSync(path,JSON.stringify(mapping()));const p=f.run(['preview',...args]);const saved=f.run(['apply',...args,'--confirmed',p.preview]);const original=readFileSync(join(f.root,saved.mapping.path));const next=mapping();next.workers.reviewer.worker='replacement';writeFileSync(path,JSON.stringify(next));f.run(['preview',...args],/conflict|reconcil/i);assert.deepEqual(readFileSync(join(f.root,saved.mapping.path)),original);
});
