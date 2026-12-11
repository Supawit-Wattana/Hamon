import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin,assertStorageWritable,storageRelative} from './workspace-paths.mjs';
import {isDeepStrictEqual as equal} from 'node:util';
import {withDelegationControl} from './workspace-lock.mjs';
import {decisionTriage} from './decision-triage.mjs';
import {constants} from 'node:fs';
import {mkdir,lstat,mkdtemp,writeFile,link,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';

import {sha256,assertText,repoPath,readRepoFile,repoJson,proof,verifyProof} from './repo-evidence.mjs';
import {inspectWorkspaceVersion,requireWritableWorkspace} from './workspace-layout.mjs';
export const requirementsFolder='.hamon/requirements';
export const evidenceId=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
export function wholeProof(value,label='evidence'){
 if(!value||value.begin!==undefined||value.end!==undefined)throw new Error('Expected a whole-file '+label+' proof');
 repoPath(value.path);if(!/^[a-f0-9]{64}$/.test(value.sha256??''))throw new Error('Invalid '+label+' digest');return value;
}
export function findingLinks(row){
 return [...(row.sourceFindings??[]),...(row.sourceResult!==undefined?[{id:row.id,result:row.sourceResult}]:[])];
}
export function consumedResults(explicit=[],implicit=[]){
 if(!Array.isArray(explicit))throw new Error('Expected distinct delegated result proofs');
 const refs=[];
 function add(ref,listed){
  wholeProof(ref,'delegated result');
  const prior=refs.find(other=>other.sha256===ref.sha256||canonicalWorkspacePath(other.path)===canonicalWorkspacePath(ref.path));
  if(!prior)refs.push(ref);
  else if(listed||!isDeepStrictEqual(prior,ref))throw new Error('Expected distinct, nonconflicting delegated result proofs');
 }
 for(const ref of explicit)add(ref,true);
 for(const ref of implicit)add(ref,false);
 return refs;
}
export function requirementsResultRefs(model){
 return consumedResults(model.delegatedResults,(model.reviewFindings??[]).flatMap(findingLinks).map(link=>link.result));
}
function object(value,label){if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Expected '+label);}
function list(value,label){if(!Array.isArray(value))throw new Error('Expected '+label+' list');return value;}
function texts(value,label){return list(value,label).map(v=>assertText(v,label));}
function id(value,label){if(!evidenceId(value))throw new Error('Invalid '+label);return value;}
function unique(items,label,seen=new Set()){
 for(const item of items){id(item.id,label);if(seen.has(item.id))throw new Error('Duplicate '+label+' ID');seen.add(item.id);}return seen;
}
export function validateRequirements(model){
 object(model,'requirements revision');if(model.schemaVersion!==1)throw new Error('Unsupported requirements schemaVersion');
 id(model.stream,'requirements stream');id(model.revision,'requirements revision');
 for(const key of ['title','owner','problem','outcome'])assertText(model[key],key);
 for(const key of ['users','successMeasures','assumptions'])texts(model[key],key);
 object(model.scope,'requirements scope');texts(model.scope.in,'included scope');texts(model.scope.out,'excluded scope');
 const reqs=list(model.requirements,'requirements');if(!reqs.length)throw new Error('Requirements cannot be empty');
 const allIds=unique(reqs,'requirement');const reqIds=new Set(allIds);
 for(const req of reqs){assertText(req.behavior,'requirement behavior');const criteria=list(req.acceptance,'acceptance criteria');if(!criteria.length)throw new Error('Missing acceptance criteria');unique(criteria,'criterion',allIds);for(const criterion of criteria)assertText(criterion.text,'criterion text');}
 const direction=list(model.direction,'direction');unique(direction,'direction',allIds);
 if(!direction.length)assertText(model.directionDisposition,'explicit direction disposition');
 for(const entry of direction){if(!['constraint','preference'].includes(entry.kind))throw new Error('Invalid direction kind');assertText(entry.text,'direction');assertText(entry.rationale,'direction rationale');if(!Number.isSafeInteger(entry.priority)||entry.priority<0)throw new Error('Invalid direction priority');}
 const decisions=list(model.decisions,'open decisions');unique(decisions,'decision',allIds);
 for(const d of decisions){assertText(d.question,'decision question');assertText(d.owner,'decision owner');if(typeof d.blocking!=='boolean')throw new Error('Decision blocking must be boolean');decisionTriage(d,{legacyBlocking:d.blocking});const refs=texts(d.requirements,'decision requirements');if(new Set(refs).size!==refs.length||refs.some(x=>!reqIds.has(x)))throw new Error('Unknown or duplicate decision requirement');}
 for(const source of list(model.contextSources,'context sources')){repoPath(source.path);assertText(source.note,'context note');}
 if(model.supersedes!==undefined)wholeProof(model.supersedes,'prior requirements');
 return model;
}
export async function requireFeatureWorkspace(root){
 await requireWritableWorkspace(root);const version=await inspectWorkspaceVersion(root);
 if(![2,3,4].includes(version.workspace))throw new Error('Initialize or migrate to workspace layout 2, 3 or 4 before writing Hamon or Spin evidence');
}
export async function immutableBytes(root,path,data){
 assertStorageWritable(root);
 path=storageRelative(root,path);
 repoPath(path);let directory=root;
 for(const part of dirname(path).split('/')){
  directory=join(directory,part);await mkdir(directory).catch(e=>{if(e.code!=='EEXIST')throw e;});
  if(!(await lstat(directory)).isDirectory())throw new Error('Expected direct evidence directory: '+directory);
 }
 const bytes=Buffer.from(data);const temp=await mkdtemp(join(directory,'.pending-'));
 try{
  const file=join(temp,'record.json');await writeFile(file,bytes,{flag:'wx'});
  try{assertStorageWritable(root);await link(file,workspaceJoin(root,path));}catch(e){if(e.code!=='EEXIST')throw e;if(!readRepoFile(root,path).equals(bytes))throw new Error('A different immutable record exists at '+path);}
 }finally{await rm(temp,{recursive:true,force:true});}
 return proof(root,path);
}
export async function immutableJson(root,path,data){return immutableBytes(root,path,Buffer.from(JSON.stringify(data,null,2)+'\n'));}
export function requirementsRevision(root,reference){
 wholeProof(reference,'requirements revision');
 const model=validateRequirements(JSON.parse(verifyProof(root,reference)));
 const expected=`${requirementsFolder}/${model.stream}/${model.revision}/requirements.json`;
 if(canonicalWorkspacePath(reference.path)!==expected)throw new Error('Requirements revision path does not match its identity');
 if(model.supersedes){
  wholeProof(model.supersedes,'prior requirements');const prior=validateRequirements(JSON.parse(verifyProof(root,model.supersedes)));
  if(prior.stream!==model.stream||prior.revision===model.revision)throw new Error('Prior requirements must identify another revision in the same stream');
 }
 return model;
}
export async function saveRequirementsRevision(root,model){
 await requireFeatureWorkspace(root);validateRequirements(model);
 if(model.supersedes){const prior=requirementsRevision(root,model.supersedes);if(prior.stream!==model.stream||prior.revision===model.revision)throw new Error('Prior requirements must be another revision in the same stream');}
 return withDelegationControl(root,()=>publishRequirementsRevision(root,model));
}
async function publishRequirementsRevision(root,model){
 const folder=`${requirementsFolder}/${model.stream}/${model.revision}`;
 try{
  const bytes=readRepoFile(root,folder+'/requirements.json');
  if(!bytes.equals(Buffer.from(JSON.stringify(model,null,2)+'\n')))throw new Error('A different immutable record exists at '+folder+'/requirements.json');
  const revision=proof(root,folder+'/requirements.json');
  if(!model.delegatedResults?.length||requirementsDelegationReceipt(root,revision))return revision;
 }catch(error){if(error.code!=='ENOENT')throw error;}
 const {bindRequirementsResults}=await import('../../spin/scripts/delegation-domain-receipt.mjs');
 const delegations=bindRequirementsResults(root,model);
 const path=folder+'/requirements.json',bytes=Buffer.from(JSON.stringify(model,null,2)+'\n');
 if(delegations.length){
  const revision={path:storageRelative(root,path),sha256:sha256(bytes)};
  await immutableJson(root,folder+'/delegation.json',{schemaVersion:1,kind:'requirements-delegation',revision,delegations});
 }
 return immutableBytes(root,path,bytes);
}
export function requirementsDelegationReceipt(root,revision){
 const model=requirementsRevision(root,revision);
 if(!requirementsResultRefs(model).length)return;
 const path=revision.path.replace(/requirements\.json$/,'delegation.json');
 let receipt;
 try{receipt=repoJson(root,path);}catch(error){
  // Older revisions could carry implicit finding links without a delegation receipt.
  if(error.code==='ENOENT'&&!model.delegatedResults?.length)return;
  throw error;
 }
 if(receipt.kind!=='requirements-delegation'||!isDeepStrictEqual(receipt.revision,revision))throw new Error('Invalid requirements delegation receipt');
 return proof(root,path);
}
export async function acceptRequirements(root,revision,decision){
 await requireFeatureWorkspace(root);const model=requirementsRevision(root,revision);
 if(decision?.by!==model.owner)throw new Error('Requirements decision must come from the named owner');
 assertText(decision.reference,'acceptance decision reference');
 return withDelegationControl(root,()=>publishAcceptance(root,model,revision,decision));
}
async function publishAcceptance(root,model,revision,decision){
 const path=`${requirementsFolder}/${model.stream}/${model.revision}/acceptance.json`;
 const body={schemaVersion:1,requirements:revision,outcome:'accepted',by:decision.by,reference:decision.reference,
  ...(decision.reviewFindings?{reviewFindings:decision.reviewFindings}:{}),...(decision.delegatedResults?{delegatedResults:decision.delegatedResults}:{})};
 try{
  const {delegations,...saved}=repoJson(root,path);
  if(!equal(saved,body))throw new Error('A different immutable record exists at '+path);
  return {revision,acceptance:proof(root,path)};
 }catch(error){if(error.code!=='ENOENT')throw error;}
 const {bindRequirementsAcceptance}=await import('../../spin/scripts/delegation-domain-receipt.mjs');
 const delegations=bindRequirementsAcceptance(root,revision,decision);
 const acceptance=await immutableJson(root,path,{...body,...(delegations.length?{delegations}:{})});
 return {revision,acceptance};
}
export function verifyRequirementsBinding(root,binding){
 object(binding,'requirements binding');const model=requirementsRevision(root,binding.revision);
 wholeProof(binding.acceptance,'requirements acceptance');
 const expected=`${requirementsFolder}/${model.stream}/${model.revision}/acceptance.json`;
 if(canonicalWorkspacePath(binding.acceptance.path)!==expected)throw new Error('Acceptance must belong to the same requirements revision');
 const decision=JSON.parse(verifyProof(root,binding.acceptance));
 if(decision.schemaVersion!==1||decision.outcome!=='accepted'||decision.by!==model.owner||!isDeepStrictEqual(decision.requirements,binding.revision))throw new Error('Requirements acceptance does not match its revision and owner');
 assertText(decision.reference,'acceptance reference');return model;
}
