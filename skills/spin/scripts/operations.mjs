import {spawnSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {harnessName} from '../../overdrive/scripts/wizard-scope.mjs';

const domains = new Set(['hamon', 'overdrive', 'spin']);
const workspace = '../../spin-workspace-setup/scripts/workspace.mjs';
const doctor = '../../spin-wizard/scripts/doctor.mjs';
function procedure(skill, recipe, args) {return {kind:'procedure', skill, recipe, args};}
function options(args, names) {
 const {values,tokens} = parseArgs({args,tokens:true,options:Object.fromEntries(names.map(n=>[n,{type:'string'}]))});
 if(new Set(tokens.map(t=>t.name)).size!==tokens.length) throw new Error('Repeated option');
 return values;
}
// Resolve once for every main skill; namespaces do not alter scope or authority.
export function resolveOperation(domain, args) {
 if(!domains.has(domain)) throw new Error('Unknown workflow namespace');
 const [command,...rest]=args;
 if(['init','inspect','prepare'].includes(command)) {
  if(rest.length) throw new Error('Unexpected workspace argument');
  return {kind:'execute',script:workspace,args:[command]};
 }
 if(command==='migrate') {
  if(rest.length===0) return {kind:'execute',script:workspace,args:['migrate']};
  if(rest.length!==1 || !/^[a-z0-9][a-z0-9._-]*$/i.test(rest[0])) throw new Error('Supply one exact task ID');
  return procedure('spin-migrate','references/recipes/adopt-task.md',rest);
 }
 if(command==='review') {
  if(!rest.length) return procedure('spin-review','references/recipes/inspect.md',[]);
  if(rest.length!==1 || !['refresh','serve'].includes(rest[0])) throw new Error('Use review, review refresh or review serve');
  return {kind:'execute',script:'../../spin-review/scripts/workspace-review.mjs',args:rest[0]==='serve'?['--serve']:['refresh','--json']};
 }
 if(command!=='wizard') throw new Error('Use init, inspect, prepare, wizard, migrate or review');
 let [mode,...tail]=rest;
 if(mode===undefined || mode.startsWith('--')) {tail=rest;mode='doctor';}
 if(!['doctor','setup','walkthrough'].includes(mode)) {tail=['--agent',harnessName(mode),...tail];mode='doctor';}
 if(mode==='doctor') {
  if(tail[0] && !tail[0].startsWith('--')) tail=['--agent',harnessName(tail[0]),...tail.slice(1)];
  // Doctor owns strict option/scope validation and remains read-only.
  return {kind:'execute',script:doctor,args:tail};
 }
 if(mode==='setup') {
  if(tail[0] && !tail[0].startsWith('--')) tail=['--agent',harnessName(tail[0]),...tail.slice(1)];
  const values=options(tail,['agent','profile','config-dir','settings']);
  if(!values.agent) throw new Error('Select the setup harness with --agent');
  const agent=harnessName(values.agent);
  if(values.settings && agent!=='claude-code') throw new Error('--settings requires Claude Code');
  return procedure('spin-wizard','references/guardrail-setup.md',['setup',...tail]);
 }
 let stage;
 if(tail[0] && !tail[0].startsWith('--')) [stage,...tail]=tail;
 if(stage && !['setup','discover','specify','groom','grind','plan','implementation','review','quality','handoff','resume'].includes(stage)) throw new Error('Unknown walkthrough stage');
 const values=options(tail,['task']);
 if(values.task && !/^[a-z0-9][a-z0-9._-]*$/i.test(values.task)) throw new Error('Supply an exact task ID');
 return procedure('spin-wizard','references/doctor-walkthrough.md',['walkthrough',...(stage?[stage]:[]),...tail]);
}
export function main(domain, args=process.argv.slice(2)) {
 try {
  const route=resolveOperation(domain,args);
  if(route.kind==='procedure') {console.log(JSON.stringify(route));return;}
  const result=spawnSync(process.execPath,[fileURLToPath(new URL(route.script,import.meta.url)),...route.args],{stdio:'inherit'});
  if(result.error) throw result.error;
  process.exitCode=result.status??1;
 } catch(error) {console.error(error.message);process.exitCode=1;}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) main('spin');
