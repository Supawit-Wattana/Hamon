import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../',import.meta.url));
const root=mkdtempSync(join(tmpdir(),'shared-guardrails-'));
after(()=>rmSync(root,{recursive:true,force:true}));
const installed=join(root,'skills');
execFileSync('python3',['-B',join(source,'install.py'),'--local','--dest',installed]);
test('direct entry through every installed skill resolves one shared guardrail contract',()=>{
 const names=['overdrive',...JSON.parse(readFileSync(join(source,'skills/overdrive/bundle.json'),'utf8'))];
 const target=join(installed,'spin/references/guardrails.md');
 for(const name of names){
  const skill=join(installed,name,'SKILL.md'),text=readFileSync(skill,'utf8');
  const links=[...text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)].map(m=>resolve(dirname(skill),m[1].split('#')[0]));
  assert.ok(links.includes(target),name+' must expose the shared contract on direct invocation');
 }
 assert.equal(readFileSync(target,'utf8'),readFileSync(join(source,'skills/spin/references/guardrails.md'),'utf8'));
});
test('initialization through any main skill does not opt a project into edit-hook enforcement',()=>{
 for(const name of ['hamon','overdrive','spin']){
  const project=mkdtempSync(join(root,'init-'));
  execFileSync(process.execPath,[join(installed,name,'scripts/operations.mjs'),'init'],{cwd:project});
  assert.equal(existsSync(join(project,'.hamon/config/guardrail-policy.json')),false);
  assert.equal(existsSync(join(project,'.hamon/runtime/guardrail.json')),false);
 }
});
test('native edit interception follows explicit project policy without changing target bytes',()=>{
 const project=mkdtempSync(join(root,'hook-'));execFileSync('git',['init','-q','--template='],{cwd:project});
 execFileSync(process.execPath,[join(installed,'spin/scripts/operations.mjs'),'init'],{cwd:project});
 mkdirSync(join(project,'src'));writeFileSync(join(project,'src/app.mjs'),'export const ready=false;\n');
 const input={hook_event_name:'PreToolUse',tool_name:'Write',cwd:project,tool_input:{file_path:'src/app.mjs',content:'export const ready=true;\n'}};
 const check=()=>{const result=spawnSync('python3',[join(installed,'overdrive/hooks/guardrail.py'),'--claude'],{cwd:project,input:JSON.stringify(input),encoding:'utf8'});assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);};
 assert.deepEqual(check(),{});
 const policy=join(project,'.hamon/config/guardrail-policy.json');
 writeFileSync(policy,JSON.stringify({required:true,test_patterns:['tests/*'],production_patterns:['src/*']}));
 assert.equal(check().hookSpecificOutput?.permissionDecision,'deny');
 writeFileSync(policy,JSON.stringify({required:false,test_patterns:['tests/*'],production_patterns:['src/*']}));
 assert.deepEqual(check(),{});
 assert.equal(readFileSync(join(project,'src/app.mjs'),'utf8'),'export const ready=false;\n');
});
