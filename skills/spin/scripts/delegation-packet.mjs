import {validateTypedResult} from './delegation-results.mjs';
import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual} from '../../overdrive/scripts/workspace-paths.mjs';
import {readFileSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

import {delegationTerms,prepareContext} from '../../overdrive/scripts/worker-context.mjs';
import {verifyWorkerScope} from '../../overdrive/scripts/worker-scope.mjs';
import {verifyProof,repoPath,repoJson,sha256,assertText} from '../../overdrive/scripts/repo-evidence.mjs';
import {git,gitBase,capture} from '../../overdrive/scripts/evidence.mjs';
import {verifyLocalCandidate} from '../../overdrive/scripts/local-candidate.mjs';
import {recordId,within} from '../../overdrive/scripts/milestone-model.mjs';
import {harnessAdapter,specialistRoles,reviewLenses} from './delegation-harnesses.mjs';

import {instructionSet,verifyInstructions,resourceBytes,localBrief} from './delegation-instructions.mjs';

const hash=value=>sha256(JSON.stringify(value));
export const cancellationPath=assignment=>'.hamon/coordination/assignments/'+assignment.sha256+'/cancelled.json';
function verifySkills(root,items){for(const skill of items){if(skill.bundle){const path=fileURLToPath(new URL('../../'+skill.name+'/SKILL.md',import.meta.url));if(sha256(readFileSync(path))!==skill.sha256)throw new Error('Required skill changed');}else verifyProof(root,skill.source);}}
function assignmentDigest(assignment){const {sha256:ignored,...body}=assignment;return hash(body);}
export function validateAssignment(root,a,{fresh=true}={}){
 if(![1,2].includes(a?.schemaVersion)||a.kind!=='hamon-assignment'||assignmentDigest(a)!==a.sha256)throw new Error('Assignment identity/digest is invalid');
 if(a.schemaVersion===1){if(fresh)verifySkills(root,a.skills);return a;}
 checkRole(a);
 recordId(a.id);assertText(a.outcome,'assignment outcome');assertText(a.stop,'assignment stopping condition');
 if(!Array.isArray(a.paths)||a.paths.some(p=>repoPath(p)!==p)||a.action!=='write'&&a.paths.length)throw new Error('Invalid assignment write paths');
 if(a.action==='write'&&(a.scope.kind!=='milestone'||!a.scope.active||a.scope.held||!a.paths.length||a.paths.some(p=>!within(p,a.scope.taskScope))||!a.candidate))throw new Error('Invalid assignment write scope');
 if(a.scope.kind==='milestone'&&['implementation','review','quality','handoff','done'].includes(a.scope.stage)&&['reviewer','verifier'].includes(a.role)&&!a.candidate)throw new Error('Candidate-assessing milestone assignments require the exact full candidate');
 if(a.independentOf){if(a.role!=='reviewer'||a.independentOf.begin!==undefined||a.independentOf.end!==undefined)throw new Error('Independent review requires whole result proof');if(fresh)verifyProof(root,a.independentOf);}
 verifyInstructions(root,a,fresh);
 if(hash(a.contextPayload)!==a.contextSha256)throw new Error('Assignment context payload changed');
 if(a.route.mode==='local'){
  const expected={scope:a.scope,worktree:a.worktree,assignment:fresh?localBrief(root,a):a.contextPayload.assignment,sources:a.sources.map(s=>s.path)};
  if(!isDeepStrictEqual(expected,a.contextPayload))throw new Error('Assignment context scope or instructions differ');
 }else if(a.route.mode==='cloud'){
  if(a.contextPayload.assignment!==a.outcome.trim()||!Array.isArray(a.contextPayload.excerpts)||!isDeepStrictEqual(a.contextPayload.terms,delegationTerms(a)))throw new Error('Invalid reviewed cloud context');
  if(fresh){
   verifyCloud(root,a,a.contextPayload);
   const {kind,task,stage,revision,milestoneId,taskId,epoch}=a.scope;
   const work=kind==='milestone'?{kind,milestoneId,taskId,epoch}:kind==='requirements'?{kind,revision}:undefined;
   const rebuilt=prepareContext(root,{...a,work,task,stage,assignment:a.outcome,sources:a.sources.map((s,i)=>({...s,excerpt:a.contextPayload.excerpts[i]}))});
   if(a.contextPreview!==rebuilt.preview||a.policy?.path!=='.hamon/config/context-policy.json'||a.policy.sha256!==rebuilt.receipt.policySha256||a.contextSha256!==rebuilt.receipt.contextSha256)throw new Error('Cloud context differs from approved route, policy, sources or budget');
  }
 }else throw new Error('Unknown assignment route');
 return a;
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
export function verifyDispatchContext(root,a){
 validateAssignment(root,a);
 if(!isDeepStrictEqual(a.execution,executionIdentity(root,a.scope)))throw new Error('Assignment execution branch/base changed');
 const current=verifyWorkerScope(root,a.scope,{implementation:a.action==='write'});
 if(a.action==='write'&&(a.role!=='implementer'||a.domain!=='overdrive'||current.kind!=='milestone'||!a.paths?.length||a.paths.some(path=>!within(repoPath(path),current.taskScope))))throw new Error('Write paths exceed the current task scope');
 if(a.policy)verifyProof(root,a.policy);
 for(const source of a.sources)verifyProof(root,source);
 if(a.candidate){
  if(current.kind==='milestone')milestoneCandidate(root,a.candidate,current);
  else liveCandidate(root,a.candidate);
 }else if(a.action==='write')throw new Error('Writer requires the current full candidate');
}

function verifyCloud(root,a,payload){
 const reviewed=[payload.assignment,...payload.excerpts];
 if(a.instructionManifest.resources.some(resource=>!reviewed.some(text=>typeof text==='string'&&text.includes(resourceBytes(root,resource).toString('utf8').trimEnd()))))throw new Error('Cloud assignment must include reviewed required skill instructions in its approved text');
}
function checkRole(input){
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
 if(input.action==='write'&&role!=='implementer')throw new Error('Only implementer can receive production write paths');
}
export function prepareDelegation(root,input){
 recordId(input.id);
 checkRole(input);const {role,lenses=[]}=input;
 const paths=(input.paths??[]).map(repoPath);if(input.action!=='write'&&paths.length)throw new Error('Read/verification assignments have no implementation write paths');
 assertText(input.stop,'assignment stopping condition');
 const {skills:required,instructionManifest}=instructionSet(root,{...input,kind:input.work?.kind},input.skills,input.instructionReferences);
 const brief={outcome:input.assignment,domain:input.domain,role,action:input.action,lenses,independentOf:input.independentOf,paths,stop:input.stop,instructionManifest};
 if(input.route?.mode==='cloud')verifyCloud(root,brief,{assignment:input.assignment,excerpts:(input.sources??[]).map(source=>source.excerpt)});
 const context=prepareContext(root,input.route?.mode==='cloud'?input:{...input,assignment:localBrief(root,brief)}),scope=context.receipt.scope;
 if(input.action==='write'){
  if(scope.kind!=='milestone'||input.domain!=='overdrive'||role!=='implementer')throw new Error('Production writes require an active Overdrive milestone implementation assignment');
  verifyWorkerScope(root,scope,{implementation:true});
  if(scope.held||!paths.length||paths.some(path=>!within(path,scope.taskScope)))throw new Error('Write paths exceed the active task scope or have a required hold');
 }
 const candidate=input.candidate??(typeof scope.candidate==='object'?scope.candidate:undefined)??scope.baseline;
 if(scope.kind==='milestone'&&['implementation','review','quality','handoff','done'].includes(scope.stage)&&['reviewer','verifier'].includes(role)&&!candidate)throw new Error('Candidate-assessing milestone assignments require the exact full candidate');
 if(candidate){if(scope.kind==='milestone')milestoneCandidate(root,candidate,scope);else liveCandidate(root,candidate);}
 const body={schemaVersion:2,kind:'hamon-assignment',...(input.executor?{executor:input.executor}:{}),id:input.id,worktree:realpathSync(root),execution:executionIdentity(root,scope),domain:input.domain,role,action:input.action,lenses,paths,skills:required,instructionManifest,...(input.instructionReferences?{instructionReferences:input.instructionReferences}:{}),...(input.independentOf?{independentOf:input.independentOf}:{}),maxInputBytes:input.maxInputBytes,contextPayload:context.payload,outcome:input.assignment,stop:input.stop,scope,route:context.receipt.route,contextSha256:context.receipt.contextSha256,contextPreview:context.preview,sources:context.receipt.sources,...(context.receipt.policySha256?{policy:{path:'.hamon/config/context-policy.json',sha256:context.receipt.policySha256}}:{}),...(typeof scope.candidate==='string'?{legacyCandidate:scope.candidate}:{}),...(candidate?{candidate}:{})};
 const assignment=validateAssignment(root,{...body,sha256:hash(body)});
 // Context policy owns cloud payload approval. Never append paths or unreviewed
 // skill text to that payload, nor silently use this local package as a sender.
 return {assignment,adapter:harnessAdapter(body.route.harness),context,dispatch:'Use the observed native executor; this helper does not dispatch'};
}

export function verifyDelegationResult(root,assignment,result){
 validateAssignment(root,assignment);
 if(realpathSync(root)!==assignment.worktree)throw new Error('Assignment belongs to another worktree');
 if(assignment.schemaVersion===2&&result?.schemaVersion!==2)throw new Error('Assignment requires typed role result schema 2');
 if(result?.schemaVersion!==(assignment.schemaVersion===2?2:1)||result.assignmentId!==assignment.id||result.assignmentSha256!==assignment.sha256)throw new Error('Result belongs to another assignment');
 assertText(result.workerId,'observed worker identity');assertText(result.summary,'assignment result');
 if(!['completed','partial','failed','cancelled','superseded'].includes(result.outcome))throw new Error('Unknown assignment outcome');
 let cancelled;try{cancelled=repoJson(root,cancellationPath(assignment));}catch(e){if(e.code!=='ENOENT')throw e;}
 if(cancelled){if(cancelled.assignmentSha256!==assignment.sha256)throw new Error('Invalid cancellation record');throw new Error('Assignment was cancelled; late results are historical only');}
 if(!Array.isArray(result.evidence))throw new Error('List result evidence');for(const ref of result.evidence)verifyProof(root,ref);
 if(result.outcome!=='completed')return {outcome:result.outcome,incorporation:'historical-only',workflowAdvanced:false};
 if(!isDeepStrictEqual(assignment.execution,executionIdentity(root,assignment.scope)))throw new Error('Assignment execution branch/base changed');
 if(assignment.policy)verifyProof(root,assignment.policy);
 verifyWorkerScope(root,assignment.scope,{implementation:assignment.action==='write'});
 let changedPaths=[];
 if(assignment.candidate&&!result.candidate)throw new Error('Exact result candidate required');
 if(result.candidate){const current=assignment.scope.kind==='milestone'?milestoneCandidate(root,result.candidate,assignment.scope):liveCandidate(root,result.candidate);
  if(assignment.action!=='write'&&!isDeepStrictEqual(result.candidate,assignment.candidate))throw new Error('Read-only review/result uses another candidate');
  if(assignment.action==='write'){
   const before=verifyLocalCandidate(root,assignment.candidate),a=new Map(before.files.map(f=>[canonicalWorkspacePath(f.path),f])),b=new Map(current.files.map(f=>[canonicalWorkspacePath(f.path),f]));
   changedPaths=[...new Set([...a.keys(),...b.keys()])].filter(p=>!isDeepStrictEqual(a.get(p),b.get(p)));
   if(before.base!==current.base||!isDeepStrictEqual(before.scope,current.scope)||changedPaths.some(p=>!within(p,assignment.paths)))throw new Error('Result changes exceed the assignment scope');
  }
 }
 const changedSources=new Set(changedPaths);
 for(const ref of assignment.sources)if(!changedSources.has(canonicalWorkspacePath(ref.path)))verifyProof(root,ref);
 if(assignment.schemaVersion===2)validateTypedResult(root,assignment,result);
 return {outcome:'completed',assurance:'packet-only',nativeExecution:'unverified',incorporation:'requires-domain-writer',workflowAdvanced:false,domain:assignment.domain,assignmentId:assignment.id};
}
