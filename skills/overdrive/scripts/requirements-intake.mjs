import {sameWorkspaceValue as isDeepStrictEqual} from './workspace-paths.mjs';
import {decisionTriage,blockingDecision} from './decision-triage.mjs';

import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {assertText,proof,repoJson} from './repo-evidence.mjs';
import {verifyRequirementsBinding} from './requirements-evidence.mjs';
import {validateMilestoneRoadmap,milestoneRuleView} from './milestone-model.mjs';
function distinct(value,label){if(!Array.isArray(value)||new Set(value).size!==value.length||value.some(x=>typeof x!=='string'||!x.trim()))throw new Error('Expected distinct '+label);return value;}
export function readRequirementsIntake(root,acceptancePath){const acceptance=repoJson(root,acceptancePath);const binding={revision:acceptance.requirements,acceptance:proof(root,acceptancePath)};const requirements=verifyRequirementsBinding(root,binding);return {binding,requirements,openDecisions:requirements.decisions.map(d=>({id:d.id,owner:d.owner,requirements:d.requirements,...decisionTriage(d,{legacyBlocking:d.blocking})}))};}
export function verifyRoadmapRequirements(root,model){
 if(model.kind==='milestone-roadmap'){validateMilestoneRoadmap(model);return verifyRoadmapRequirements(root,milestoneRuleView(model));}
 const feature=model.requirements!==undefined||model.requirementScope!==undefined||model.tasks?.some(t=>t.requirementLinks!==undefined);
 if(model.schemaVersion===undefined){if(feature)throw new Error('Legacy roadmap cannot carry requirements feature fields without schemaVersion 1');return undefined;}
 if(model.schemaVersion!==1)throw new Error('Unsupported handoff roadmap schemaVersion');
 const requirements=verifyRequirementsBinding(root,model.requirements);
 const reqs=new Map(requirements.requirements.map(r=>[r.id,r]));const criteria=new Map(requirements.requirements.flatMap(r=>r.acceptance.map(c=>[c.id,r.id])));
 const directions=new Map(requirements.direction.map(d=>[d.id,d]));
 const scope=model.requirementScope;if(!scope||!Array.isArray(scope.excluded))throw new Error('Missing requirementScope');
 const included=distinct(scope.included,'included criteria');const scopedDirection=distinct(scope.direction,'direction IDs');
 const excluded=distinct(scope.excluded.map(x=>x.id),'excluded criteria');for(const entry of scope.excluded)assertText(entry.reason,'criterion exclusion reason');
 if(included.some(x=>!criteria.has(x))||excluded.some(x=>!criteria.has(x))||new Set([...included,...excluded]).size!==criteria.size||included.some(x=>excluded.includes(x)))throw new Error('Requirement criterion scope must classify every known criterion exactly once');
 for(const d of scopedDirection)if(!directions.has(d))throw new Error('Unknown direction ID '+d);
 for(const d of directions.values())if(d.kind==='constraint'&&!scopedDirection.includes(d.id))throw new Error('Missing mandatory direction constraint '+d.id);
 const covered=new Set();const usedDirection=new Set();const reqTasks=new Map();
 for(const task of model.tasks??[]){
  if(!Array.isArray(task.requirementLinks)||!task.requirementLinks.length)throw new Error('Unmapped requirement coverage for task '+task.id);
  const linked=new Set();
  for(const link of task.requirementLinks){
   if(!reqs.has(link.requirement)||linked.has(link.requirement))throw new Error('Unknown or duplicate requirement link '+link.requirement);linked.add(link.requirement);
   const ids=distinct(link.criteria,'criterion links');if(!ids.length&&!link.rationale)throw new Error('Technical support work needs a requirement rationale');
   for(const c of ids){if(criteria.get(c)!==link.requirement||!included.includes(c))throw new Error('Unknown or out-of-scope criterion '+c);covered.add(c);}
   for(const d of distinct(link.direction,'direction links')){if(!scopedDirection.includes(d))throw new Error('Unknown or out-of-scope direction '+d);usedDirection.add(d);}
   const tasks=reqTasks.get(link.requirement)??[];tasks.push(task.id);reqTasks.set(link.requirement,tasks);
  }
 }
 for(const c of included)if(!covered.has(c))throw new Error('Unmapped criterion '+c);
 for(const d of scopedDirection)if(!usedDirection.has(d))throw new Error('Unmapped direction '+d);
 for(const decision of requirements.decisions){
  const blocking=blockingDecision(decision,decision.blocking);
  if(!blocking&&decision.triage===undefined)continue;
  const affected=[...new Set(decision.requirements.flatMap(r=>reqTasks.get(r)??[]))];
  if(affected.length&&!model.decisions?.some(d=>d.requirementDecision===decision.id&&d.owner===decision.owner&&affected.every(id=>d.tasks?.includes(id))&&
    (decision.triage===undefined?blockingDecision(d):isDeepStrictEqual(d.triage,decision.triage))))throw new Error('Requirement decision '+decision.id+' must preserve its triage and affected-task traceability');
 }
 return {binding:model.requirements,coveredCriteria:[...covered].sort(),excludedCriteria:excluded.sort()};
}
export function verifyTaskRequirements(root,model,taskId){
 const verified=verifyRoadmapRequirements(root,model);if(!verified)return undefined;
 const task=model.tasks?.find(t=>t.id===taskId);if(!task)throw new Error('Unknown roadmap task '+taskId);
 const requirements=verifyRequirementsBinding(root,verified.binding);const ids=task.requirementLinks.map(x=>x.requirement);
 if(requirements.decisions.some(d=>blockingDecision(d,d.blocking)&&d.requirements.some(r=>ids.includes(r))))throw new Error('Open requirement decision blocks task '+taskId);
 return verified.binding;
}
if(process.argv[1]&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
 try{if(process.argv.length!==3)throw new Error('Usage: requirements-intake.mjs ACCEPTANCE');console.log(JSON.stringify(readRequirementsIntake(process.cwd(),process.argv[2])));}catch(error){console.error(error.message);process.exitCode=1;}
}
