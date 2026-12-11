import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual} from '../../overdrive/scripts/workspace-paths.mjs';
import {readFileSync,existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

import {prepareContext} from '../../overdrive/scripts/worker-context.mjs';
import {verifyWorkerScope,loadWorkerRequest} from '../../overdrive/scripts/worker-scope.mjs';
import {proof,verifyProof,repoPath,repoJson,sha256,assertText} from '../../overdrive/scripts/repo-evidence.mjs';
import {git,gitBase,capture} from '../../overdrive/scripts/evidence.mjs';
import {verifyLocalCandidate} from '../../overdrive/scripts/local-candidate.mjs';
import {recordId,within} from '../../overdrive/scripts/milestone-model.mjs';
import {immutableJson} from '../../overdrive/scripts/requirements-evidence.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';
import {harnessAdapter,specialistRoles,reviewLenses} from './delegation-harnesses.mjs';

const hash=value=>sha256(JSON.stringify(value));
const cancellationPath=assignment=>'.hamon/coordination/assignments/'+assignment.sha256+'/cancelled.json';
function skills(root,items){
 if(!Array.isArray(items)||!items.length)throw new Error('List the required skills');
 const seen=new Set();return items.map(item=>{
  const name=typeof item==='string'?item:item.name;
  if(!/^[a-z][a-z0-9-]*$/.test(name??'')||seen.has(name))throw new Error('Invalid or duplicate required skill');seen.add(name);
  if(item.source){verifyProof(root,item.source);return {name,source:item.source};}
  const path=fileURLToPath(new URL('../../'+name+'/SKILL.md',import.meta.url));
  return {name,bundle:true,sha256:sha256(readFileSync(path))};
 });
}
function verifySkills(root,items){for(const skill of items){if(skill.bundle){const path=fileURLToPath(new URL('../../'+skill.name+'/SKILL.md',import.meta.url));if(sha256(readFileSync(path))!==skill.sha256)throw new Error('Required skill changed');}else verifyProof(root,skill.source);}}
function assignmentDigest(assignment){const {sha256:ignored,...body}=assignment;return hash(body);}
function validateAssignment(root,a,{fresh=true}={}){
 if(a?.schemaVersion!==1||a.kind!=='hamon-assignment'||assignmentDigest(a)!==a.sha256)throw new Error('Assignment identity/digest is invalid');
 if(fresh)verifySkills(root,a.skills);return a;
}
function liveCandidate(root,reference){const candidate=verifyLocalCandidate(root,reference);const live=capture(root,candidate.scope,undefined,candidate.manifest.inventory.format);if(live.base!==candidate.base||!isDeepStrictEqual(live.files,candidate.files))throw new Error('Returned candidate is stale or changed');return candidate;}
function executionIdentity(root,scope){
 if(scope.kind==='requirements')return {worktree:realpathSync(root)};
 let branch;try{branch=git(root,'symbolic-ref','--quiet','HEAD').toString().trim();}catch(e){if(e.status!==1)throw e;branch=null;}
 return {worktree:realpathSync(root),base:gitBase(root),branch};
}
function milestoneCandidate(root,reference,scope){
 const current=liveCandidate(root,reference),inventory=verifyLocalCandidate(root,scope.inventory);
 if(!isDeepStrictEqual(current.scope,scope.planScope)||current.base!==inventory.base||!isDeepStrictEqual(current.manifest.inventory,inventory.manifest.inventory))throw new Error('Candidate scope/inventory differs from the governing milestone');
 return current;
}
function requiredText(root,skill){return skill.bundle?readFileSync(fileURLToPath(new URL('../../'+skill.name+'/SKILL.md',import.meta.url)),'utf8'):verifyProof(root,skill.source).toString('utf8');}

export function prepareDelegation(root,input){
 recordId(input.id);
 const role=input.role;if(!specialistRoles.includes(role)&&role!=='operator')throw new Error('Unknown specialist role');
 if(!['hamon','overdrive','spin'].includes(input.domain))throw new Error('Unknown assignment domain');
 if(!['read','write','verify'].includes(input.action))throw new Error('Choose read, write or verify action');
 if(input.route?.mode==='cloud'&&(input.action!=='read'||!['explorer','researcher','author','reviewer'].includes(role)))throw new Error('Text-only cloud context supports proposed read-only findings, not writes or verifier execution');
 if(['explorer','researcher','reviewer'].includes(role)&&input.action!=='read')throw new Error('This specialist is read-only');
 if(role==='verifier'&&input.action!=='verify')throw new Error('Verifier executes checks without implementation writes');
 if(role==='implementer'&&input.domain!=='overdrive')throw new Error('Implementation belongs to the Overdrive domain');
 if(role==='operator'&&input.domain!=='spin')throw new Error('Operations belongs to Spin');
 const lenses=input.lenses??[];if(!Array.isArray(lenses)||new Set(lenses).size!==lenses.length||lenses.some(l=>!reviewLenses.includes(l))||lenses.length&&role!=='reviewer')throw new Error('Invalid review lenses');
 if(lenses.some(l=>l==='requirements'?input.domain!=='hamon':input.domain!=='overdrive'))throw new Error('Review lens belongs to another domain');
 const paths=(input.paths??[]).map(repoPath);if(input.action!=='write'&&paths.length)throw new Error('Read/verification assignments have no implementation write paths');
 const required=skills(root,input.skills);assertText(input.stop,'assignment stopping condition');
 if(input.route?.mode==='cloud'){
  const reviewed=[input.assignment,...(input.sources??[]).map(source=>source.excerpt??'')];
  if(required.some(skill=>!reviewed.some(text=>typeof text==='string'&&text.includes(requiredText(root,skill)))))throw new Error('Cloud assignment must include reviewed required skill instructions in its approved text');
 }
 const context=prepareContext(root,input),scope=context.receipt.scope;
 if(input.action==='write'){
  if(scope.kind!=='milestone'||input.domain!=='overdrive'||role!=='implementer')throw new Error('Production writes require an active Overdrive milestone implementation assignment');
  verifyWorkerScope(root,scope,{implementation:true});
  if(scope.held||!paths.length||paths.some(path=>!within(path,scope.taskScope)))throw new Error('Write paths exceed the active task scope or have a required hold');
 }
 const candidate=input.candidate??(typeof scope.candidate==='object'?scope.candidate:undefined)??scope.baseline;
 if(scope.kind==='milestone'&&['implementation','review','quality','handoff','done'].includes(scope.stage)&&['reviewer','verifier'].includes(role)&&!candidate)throw new Error('Candidate-assessing milestone assignments require the exact full candidate');
 if(candidate){if(scope.kind==='milestone')milestoneCandidate(root,candidate,scope);else liveCandidate(root,candidate);}
 const body={schemaVersion:1,kind:'hamon-assignment',id:input.id,worktree:realpathSync(root),execution:executionIdentity(root,scope),domain:input.domain,role,action:input.action,lenses,paths,skills:required,outcome:input.assignment,stop:input.stop,scope,route:context.receipt.route,contextSha256:context.receipt.contextSha256,contextPreview:context.preview,sources:context.receipt.sources,...(context.receipt.policySha256?{policy:{path:'.hamon/config/context-policy.json',sha256:context.receipt.policySha256}}:{}),...(typeof scope.candidate==='string'?{legacyCandidate:scope.candidate}:{}),...(candidate?{candidate}:{})};
 const assignment={...body,sha256:hash(body)};
 // Context policy owns cloud payload approval. Never append paths or unreviewed
 // skill text to that payload, nor silently use this local package as a sender.
 return {assignment,adapter:harnessAdapter(body.route.harness),context,dispatch:'Use the observed native executor; this helper does not dispatch'};
}

export async function cancelDelegation(root,assignment,decision){
 validateAssignment(root,assignment,{fresh:false});if(realpathSync(root)!==assignment.worktree)throw new Error('Assignment belongs to another worktree');
 for(const key of ['by','reference','reason'])assertText(decision[key],'cancellation '+key);
 await requireWritableWorkspace(root);
 return immutableJson(root,cancellationPath(assignment),{schemaVersion:1,kind:'hamon-assignment-cancellation',assignmentId:assignment.id,assignmentSha256:assignment.sha256,by:decision.by,reference:decision.reference,reason:decision.reason});
}

export function verifyDelegationResult(root,assignment,result){
 validateAssignment(root,assignment);
 if(realpathSync(root)!==assignment.worktree)throw new Error('Assignment belongs to another worktree');
 if(result?.schemaVersion!==1||result.assignmentId!==assignment.id||result.assignmentSha256!==assignment.sha256)throw new Error('Result belongs to another assignment');
 assertText(result.workerId,'observed worker identity');assertText(result.summary,'assignment result');
 if(!['completed','partial','failed','cancelled','superseded'].includes(result.outcome))throw new Error('Unknown assignment outcome');
 let cancelled;try{cancelled=repoJson(root,cancellationPath(assignment));}catch(e){if(e.code!=='ENOENT')throw e;}
 if(cancelled){if(cancelled.assignmentSha256!==assignment.sha256)throw new Error('Invalid cancellation record');throw new Error('Assignment was cancelled; late results are historical only');}
 if(!Array.isArray(result.evidence))throw new Error('List result evidence');for(const ref of result.evidence)verifyProof(root,ref);
 if(result.outcome!=='completed')return {outcome:result.outcome,incorporation:'historical-only',workflowAdvanced:false};
 if(!isDeepStrictEqual(assignment.execution,executionIdentity(root,assignment.scope)))throw new Error('Assignment execution branch/base changed');
 if(assignment.policy)verifyProof(root,assignment.policy);
 verifyWorkerScope(root,assignment.scope,{implementation:assignment.action==='write'});
 if(assignment.candidate&&!result.candidate)throw new Error('Exact result candidate required');
 if(result.candidate){const current=assignment.scope.kind==='milestone'?milestoneCandidate(root,result.candidate,assignment.scope):liveCandidate(root,result.candidate);
  if(assignment.action!=='write'&&!isDeepStrictEqual(result.candidate,assignment.candidate))throw new Error('Read-only review/result uses another candidate');
  if(assignment.action==='write'){
   const before=verifyLocalCandidate(root,assignment.candidate),a=new Map(before.files.map(f=>[canonicalWorkspacePath(f.path),f])),b=new Map(current.files.map(f=>[canonicalWorkspacePath(f.path),f]));
   if(before.base!==current.base||!isDeepStrictEqual(before.scope,current.scope)||[...new Set([...a.keys(),...b.keys()])].some(p=>!isDeepStrictEqual(a.get(p),b.get(p))&&!within(p,assignment.paths)))throw new Error('Result changes exceed the assignment scope');
  }
 }
 if(assignment.action!=='write')for(const ref of assignment.sources)verifyProof(root,ref);
 return {outcome:'completed',incorporation:'requires-domain-writer',workflowAdvanced:false,domain:assignment.domain,assignmentId:assignment.id};
}

async function main([action,path,second]){
 const {root,input}=loadWorkerRequest(path);
 if(action==='prepare'&&!second)return prepareDelegation(root,input);
 if(action==='verify'&&second)return verifyDelegationResult(root,input.assignment??input,repoJson(root,second));
 if(action==='cancel'&&second)return cancelDelegation(root,input.assignment??input,repoJson(root,second));
 throw new Error('Use delegation.mjs prepare REQUEST | verify ASSIGNMENT RESULT | cancel ASSIGNMENT DECISION');
}
if(process.argv[1]&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;});
