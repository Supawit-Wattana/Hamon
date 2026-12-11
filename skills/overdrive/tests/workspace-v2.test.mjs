import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectWorkspaceVersion as inspectV1, assertWorkspaceVersion as assertV1} from './fixtures/workspace-layout-v1.mjs';
const helper=fileURLToPath(new URL('../scripts/workspace.mjs',import.meta.url));
test('explicit migration upgrades layout 1 without changing evidence or index',async t=>{
 const root=mkdtempSync(join(tmpdir(),'hamon-layout2-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 execFileSync('git',['init','-q','--template='],{cwd:root});
 mkdirSync(join(root,'.overdrive/evidence'),{recursive:true});
 writeFileSync(join(root,'.overdrive/workspace.json'),JSON.stringify({schemaVersion:1}));
 writeFileSync(join(root,'.overdrive/evidence/old.json'),'old approved bytes\n');
 execFileSync('git',['add','.overdrive'],{cwd:root});
 const before=execFileSync('git',['ls-files','--stage'],{cwd:root,encoding:'utf8'});
 const run=mode=>spawnSync(process.execPath,[helper,mode],{cwd:root,encoding:'utf8'});
 assert.equal(run('prepare').status,1,'old layout must require migration before writes');
 assert.equal(run('inspect').status,0);
 const migrated=run('migrate');assert.equal(migrated.status,0,migrated.stderr);
 assert.equal(JSON.parse(readFileSync(join(root,'.hamon/workspace.json'))).schemaVersion,4);
 assert.equal(readFileSync(join(root,'.hamon/evidence/old.json'),'utf8'),'old approved bytes\n');
 assert.equal(execFileSync('git',['ls-files','--stage'],{cwd:root,encoding:'utf8'}),before);
 // Characterize the original layout-1 writer's compatibility branch independently.
 const result=JSON.parse(migrated.stdout);
 const original=JSON.parse(readFileSync(join(root,result.migration.backup,'workspace.json')));assert.equal(original.schemaVersion,1);
 // A layout-1 writer refuses a later legacy marker without touching the canonical workspace.
 const legacy=join(root,'historical-writer');mkdirSync(join(legacy,'.overdrive'),{recursive:true});writeFileSync(join(legacy,'.overdrive/workspace.json'),'{"schemaVersion":3}');
 const later=await inspectV1(legacy);assert.equal(later.status,'newer');
 assert.throws(()=>assertV1(later),/newer than supported/);
});
