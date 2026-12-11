import {delegationTerms} from '../../overdrive/scripts/worker-context.mjs';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {storageAbsolute} from '../../overdrive/scripts/workspace-paths.mjs';
import {isDeepStrictEqual} from 'node:util';
import {repoPath,sha256,verifyProof} from '../../overdrive/scripts/repo-evidence.mjs';

const bundleRoot=new URL('../../',import.meta.url);
const digest=/^[a-f0-9]{64}$/;
const skillName=/^[a-z][a-z0-9-]*$/;
const referencePath=/^skills\/[a-z][a-z0-9-]*\/references\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.md$/;
const procedures={
 'hamon-discover':['hamon/references/requirements.md'],
 'hamon-specify':['hamon/references/requirements.md','overdrive/references/open-decisions.md'],
 'hamon-review':['hamon/references/requirements.md'],
 'overdrive-groom':['overdrive/references/grooming.md'],
 'overdrive-grind':['overdrive-grind/references/task-breakdown.md'],
 'overdrive-plan':['overdrive-plan/references/test-design.md','overdrive/references/planning.md'],
 'overdrive-implement':['overdrive-implement/references/recipes/test-first.md','overdrive-implement/references/implementation.md','overdrive-implement/references/implementation-evidence.md','overdrive/references/verification-flow.md'],
 'overdrive-review':['overdrive/references/verification-flow.md'],
 'spin':['spin/references/operations.md'],
 'spin-review':['spin-review/references/workspace-review.md','spin-review/references/decisions.md'],
 'spin-migrate':['spin/references/operations.md','overdrive/references/task-state.md'],
 'spin-wizard':['spin/references/operations.md'],
 'spin-workspace-setup':['spin/references/operations.md']
};

export function requiredInstructions(domain,role,stage){
 if(['explorer','researcher'].includes(role))return [];
 if(role==='operator')return ['spin','spin-wizard','spin-migrate','spin-workspace-setup','spin-review'];
 if(domain==='hamon'&&role==='reviewer')return ['hamon-review'];
 if(domain==='hamon'&&role==='author')return [stage==='discover'?'hamon-discover':'hamon-specify'];
 if(domain==='overdrive'){
  if(role==='implementer')return ['overdrive-implement'];
  if(role==='reviewer')return ['overdrive-review'];
  if(role==='verifier')return ['overdrive-implement','overdrive-review'];
  if(role==='author')return stage==='grind'?['overdrive-grind']:['groom','grooming','roadmap'].includes(stage)?['overdrive-groom']:['overdrive-plan'];
 }
 if(domain==='spin'&&role==='reviewer')return ['spin-review'];
 throw new Error('No governing skill for this role and domain');
}
function resourcesFor(packet,skills,additional){
 const governing=requiredInstructions(packet.domain,packet.role,packet.stage);
 if(governing.length&&!skills.some(skill=>skill.bundle&&governing.includes(skill.name)))throw new Error('Assignment requires its governing built-in skill: '+governing.join(' or '));
 const required=new Set(['skills/spin/references/delegation-contracts.md']);
 for(const skill of skills.filter(s=>s.bundle)){
  required.add('skills/spin/references/guardrails.md');
  for(const path of procedures[skill.name]??[])required.add('skills/'+path);
 }
 if(packet.role==='verifier'){
  required.add('skills/overdrive/references/verification-flow.md');
  required.add('skills/overdrive-implement/references/test-results.md');
 }
 if(governing.length&&packet.domain==='overdrive')required.add('skills/spin/references/specialists.md');
 if(packet.kind==='milestone'&&governing.length&&packet.domain==='overdrive')required.add('skills/overdrive/references/milestone-workflow.md');
 if(packet.role==='reviewer'&&packet.domain==='overdrive'&&['review','quality','implementation','handoff','done'].includes(packet.stage))required.add('skills/overdrive-review/references/architecture.md');
 if(!Array.isArray(additional)||additional.some(path=>!referencePath.test(path)))throw new Error('Invalid additional instruction reference path');
 return [...new Set([...required,...additional])].sort();
}
export function resourceLocation(root,resource){return resource.bundle?fileURLToPath(new URL(resource.path.slice('skills/'.length),bundleRoot)):storageAbsolute(root,resource.source.path);}
export function resourceBytes(root,resource){return resource.bundle?readFileSync(resourceLocation(root,resource)):verifyProof(root,resource.source);}
export function instructionSet(root,packet,items,additional=[],retained){
 if(!Array.isArray(items)||!items.length)throw new Error('List the required skills');
 const names=new Set();
 const skills=items.map(item=>{
  const name=typeof item==='string'?item:item?.name;
  if(typeof name!=='string'||!skillName.test(name)||names.has(name))throw new Error('Invalid or duplicate required skill');
  names.add(name);
  if(item.source){
   if(!digest.test(item.source.sha256)||repoPath(item.source.path)!==item.source.path)throw new Error('Invalid project instruction proof');
   return {name,source:item.source};
  }
  return {name,bundle:true};
 });
 const refs=resourcesFor(packet,skills,additional);
 const entries=skills.map(s=>({...s,path:s.bundle?'skills/'+s.name+'/SKILL.md':s.source.path}));
 for(const path of refs)entries.push({name:path,path,bundle:true});
 const resources=entries.map(entry=>{
  const value=retained?retained.resources?.find(r=>r.name===entry.name)?.sha256:sha256(resourceBytes(root,entry));
  if(!digest.test(value)||entry.source&&value!==entry.source.sha256)throw new Error('Invalid instruction manifest hash');
  return {...entry,sha256:value};
 });
 return {skills:skills.map((s,i)=>s.bundle?{...s,sha256:resources[i].sha256}:s),instructionManifest:{schemaVersion:1,resources}};
}
export function verifyInstructions(root,a,fresh){
 const expected=instructionSet(root,{...a,...a.scope},a.skills,a.instructionReferences,fresh?undefined:a.instructionManifest);
 if(!isDeepStrictEqual(expected.skills,a.skills)||!isDeepStrictEqual(expected.instructionManifest,a.instructionManifest))throw new Error('Required skill or instruction manifest changed');
}
export function localBrief(root,a){
 return [a.outcome,'Assignment terms: '+JSON.stringify(delegationTerms(a)),...(a.independentOf?['Independent review target: '+resourceLocation(root,{source:a.independentOf})]:[]),'Authorized write paths: '+JSON.stringify(a.paths),'Read the required instructions:',...a.instructionManifest.resources.map(r=>resourceLocation(root,r))].join('\n');
}
