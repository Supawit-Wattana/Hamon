import {realpathSync} from 'node:fs';
import {isDeepStrictEqual as equal} from 'node:util';
import {canonicalWorkspacePath} from '../../overdrive/scripts/workspace-paths.mjs';
import {assertText,sha256,verifyProof,repoJson,proof} from '../../overdrive/scripts/repo-evidence.mjs';
import {wholeProof,findingLinks,consumedResults,requirementsResultRefs,requirementsRevision,verifyRequirementsBinding} from '../../overdrive/scripts/requirements-evidence.mjs';
import {stableJson,milestoneStatePath} from '../../overdrive/scripts/milestone-store.mjs';
import {recordId} from '../../overdrive/scripts/milestone-model.mjs';
import {verifyDelegationResult} from './delegation-packet.mjs';
import {listAssignments} from './delegation-lifecycle.mjs';
import {verifyCollectorCapture} from './delegation-collector.mjs';
import {validateTypedResult,sameProof} from './delegation-results.mjs';

const read=(root,ref)=>JSON.parse(verifyProof(root,wholeProof(ref)));
function verifiedSource(root,entry,resultRef){
 if(entry.assignment.worktree!==realpathSync(root))throw new Error('Verified source belongs to another worktree');
 const {assignment:a,events,head}=entry,verified=events.find(e=>e.state==='verified'),returned=events.find(e=>e.state==='returned');
 if(!['verified','incorporated'].includes(head.state)||!sameProof(verified?.result,resultRef)||!sameProof(returned?.result,resultRef))throw new Error('Canonical writer needs a current verified delegation result');
 const result=read(root,resultRef),observation=read(root,returned.observation),capture=verifyCollectorCapture(root,observation);
 const native=read(root,capture.resultReceipt),launch=read(root,capture.launchReceipt);
 if(observation.kind!=='hamon-capability-observation'||observation.status!=='observed-native'||
    canonicalWorkspacePath(returned.observation.path)!=='.hamon/coordination/workers/observations/'+sha256(JSON.stringify(observation))+'.json'||
    capture.worktree!==a.worktree||capture.role!==a.role||!equal(capture.route,a.route)||!equal(capture.executor,a.executor)||
    launch.agentId!==returned.nativeActor?.agentId||launch.sessionId!==returned.nativeActor?.sessionId||
    ['launchRequestId','attemptId','nativeHandle','contextSha256','assignmentSha256'].some(k=>launch[k]!==capture[k]))
  throw new Error('Canonical native receipt differs from verified executor or launch');
 if(result.schemaVersion!==2||result.outcome!=='completed'||!equal(result,native.result)||result.assignmentSha256!==a.sha256||result.assignmentId!==a.id||result.workerId!==verified.nativeActor?.agentId||
    !equal(verified.nativeActor,returned.nativeActor)||capture.assignmentSha256!==a.sha256||capture.contextSha256!==a.contextSha256||
    ['attemptId','nativeHandle','launchRequestId'].some(k=>capture[k]!==returned[k]||native[k]!==capture[k]))throw new Error('Native return differs from verified result');
 const binding={assignmentSha256:a.sha256,result:returned.result,verifiedEvent:verified.sha256,observation:returned.observation,nativeReceipt:capture.resultReceipt};
 return {a,result,binding};
}
function sources(root,refs){
 if(!Array.isArray(refs)||new Set(refs.map(r=>r?.sha256)).size!==refs.length)throw new Error('Expected distinct delegated result proofs');
 const entries=listAssignments(root);
 return refs.map(ref=>{
  const entry=entries.find(e=>e.events.some(event=>event.state==='verified'&&sameProof(event.result,ref)));
  if(!entry)throw new Error('Expected retained verified source result');
  const source=verifiedSource(root,entry,ref);
  if(source.a.independentOf)verifyIndependentReview(root,source.a,source.result,entries);
  return source;
 });
}

export function verifyIndependentReview(root,a,result,entries=listAssignments(root)){
 const authorEntry=entries.find(e=>e.events.some(event=>event.state==='verified'&&sameProof(event.result,a.independentOf)));
 if(!authorEntry)throw new Error('Missing verified author for independent review');
 const author=verifiedSource(root,authorEntry,a.independentOf);
 if(!['author','implementer'].includes(author.a.role)||author.a.domain!==a.domain||
    result.candidate&&!sameProof(result.candidate,author.result.candidate)||
    a.scope.milestoneId!==author.a.scope.milestoneId||['plan','taskSet'].some(k=>!sameProof(author.a.scope[k],a.scope[k]))||
    author.result.workerId===result.workerId||a.executor?.context!=='fresh')throw new Error('Independent review author, context or candidate differs');
 if(author.a.role==='author'){
  const targets=[...(a.sources??[]),a.scope.plan,a.scope.revision].filter(Boolean);
  const reviewed=author.result.payload.proposals.some(ref=>targets.some(target=>sameProof(ref,target)));
  if(reviewed)return;
  if(a.scope.revision){
   const {delegatedResults,...revision}=requirementsRevision(root,a.scope.revision);
   if(delegatedResults?.some(ref=>sameProof(ref,a.independentOf))&&author.result.payload.proposals.some(ref=>equal(read(root,ref),revision)))return;
  }
  throw new Error('Independent review did not assess a verified author proposal artifact');
 }
}

export function accountForFindings(findings,sourceRef,sourceRows){
 for(const original of sourceRows){
  const matches=findings.filter(row=>row.id===original.id&&sameProof(row.sourceResult,sourceRef)||
   row.sourceFindings?.some(link=>link.id===original.id&&sameProof(link.result,sourceRef)));
  if(matches.length!==1)throw new Error('Missing or ambiguous source finding '+original.id);
  const row=matches[0];
  if(typeof row.blocking!=='boolean'||original.blocking&&!row.blocking||!['open','fixed','disproved','deferred'].includes(row.disposition))throw new Error('Invalid source finding severity or disposition');
  if(row.disposition!=='open')assertText(row.reference,'source finding disposition reference');
 }
}
function relevant(a,state){
 return a.scope.kind==='milestone'&&a.scope.milestoneId===state.milestoneId&&sameProof(a.scope.plan,state.governing.plan)&&sameProof(a.scope.taskSet,state.taskSet)&&
   (!a.scope.taskId||state.tasks[a.scope.taskId]?.epoch===a.scope.epoch);
}
function applicableReview(root,entry){
 if(entry.assignment.worktree!==realpathSync(root))return;
 if(!['returned','verified','incorporated'].includes(entry.head.state))return;
 const returned=entry.events.find(e=>e.state==='returned');
 if(!returned)return;
 return retainedReview(root,entry,returned);
}
function retainedReview(root,entry,returned){
 const result=read(root,returned.result);
 if(result.outcome!=='completed'||result.schemaVersion!==2)return;
 validateTypedResult(root,entry.assignment,result);
 return {ref:returned.result,result};
}
function checkReviewLineage(findings,applicable,historical=[]){
 if(!Array.isArray(findings))throw new Error('Expected canonical findings list');
 for(const source of applicable)accountForFindings(findings,source.ref,source.result.payload.findings);
 const newlyLinked=[];
 for(const row of findings){
  for(const link of findingLinks(row)){
   if(historical.some(h=>h.rowId===row.id&&h.id===link.id&&sameProof(h.result,link.result)))continue;
   const source=applicable.find(s=>sameProof(s.ref,link.result));
   if(!source?.result.payload.findings.some(original=>original.id===link.id))throw new Error('Unknown or out-of-scope source finding '+link.id);
   newlyLinked.push(link.result);
  }
 }
 return newlyLinked;
}
function verifyPublishedMilestone(root,previous){
 const op=previous.lastOperation;
 if(!op)throw new Error('Missing published milestone operation');
 const folder='.hamon/evidence/milestone-operations/'+recordId(previous.milestoneId)+'/'+recordId(op.id);
 const receipt=repoJson(root,folder+'/result.json'),ref=receipt.result?.state;
 if(receipt.intentSha256!==op.intentSha256||!ref||canonicalWorkspacePath(ref.path)!==folder+'/state.json'||
    ref.sha256!==proof(root,milestoneStatePath(previous.milestoneId)).sha256||!equal(read(root,ref),previous))
  throw new Error('Current milestone differs from published operation state');
}
function publishedFindingLinks(root,state,previous,entries,findings){
 if(!previous?.findings||!['quality','handoff','done'].includes(previous.stage)||!sameProof(previous.candidate,state.candidate)||
    !sameProof(previous.governing?.plan,state.governing.plan)||!sameProof(previous.taskSet,state.taskSet))return [];
 const records=entries
  .map(entry=>({entry,returned:entry.events.find(event=>event.state==='returned')}))
  .filter(record=>record.returned);
 const priorFindings=read(root,previous.findings).findings;
 if(!priorFindings.some(row=>findingLinks(row).length))return [];
 verifyPublishedMilestone(root,previous);
 const history=[];
 for(const row of priorFindings){
  for(const link of findingLinks(row)){
   const record=records.find(({returned})=>sameProof(returned.result,link.result));
   if(!record)throw new Error('Missing published source finding '+link.id);
   const source=retainedReview(root,record.entry,record.returned);
   const original=source?.result.payload.findings.find(finding=>finding.id===link.id);
   if(!original||source.result.assignmentSha256!==record.entry.assignment.sha256||source.result.assignmentId!==record.entry.assignment.id||
      source.result.workerId!==record.returned.nativeActor?.agentId||!sameProof(source.result.candidate,state.candidate))throw new Error('Invalid published source finding '+link.id);
   const target=findings.find(finding=>finding.id===row.id);
   if(!target||!findingLinks(target).some(current=>current.id===link.id&&sameProof(current.result,link.result)))throw new Error('Changed published source finding '+link.id);
   accountForFindings(findings,source.ref,[original]);
   history.push({rowId:row.id,id:link.id,result:link.result});
  }
 }
 return history;
}
export function verifyMilestoneFindingLineage(root,state,previous){
 const entries=listAssignments(root,{domain:'overdrive',role:'reviewer',candidate:state.candidate});
 const relevantEntries=entries.filter(entry=>relevant(entry.assignment,state));
 const applicable=relevantEntries.map(entry=>applicableReview(root,entry))
  .filter(source=>source&&sameProof(source.result.candidate,state.candidate));
 const findings=read(root,state.findings).findings;
 return checkReviewLineage(findings,applicable,publishedFindingLinks(root,state,previous,relevantEntries,findings));
}
export function verifyLegacyFindingLineage(root,checkpoint){
 const entries=listAssignments(root,{domain:'overdrive',role:'reviewer'});
 const applicable=entries.filter(({assignment:{scope,legacyCandidate}})=>!scope.kind&&scope.task===checkpoint.id&&legacyCandidate===checkpoint.candidate&&
   canonicalWorkspacePath(scope.workflow)===canonicalWorkspacePath(checkpoint.workflow)&&sameProof(scope.roadmap,checkpoint.roadmap))
  .map(entry=>applicableReview(root,entry)).filter(Boolean);
 checkReviewLineage(checkpoint.findings?read(root,checkpoint.findings).findings:[],applicable);
}
function milestoneUse(root,operation,state,{a,result,binding}){
 if(a.domain!=='overdrive'||!relevant(a,state))throw new Error('Delegation scope differs from canonical milestone operation');
 if(a.role==='reviewer'&&operation==='quality'&&sameProof(result.candidate,state.candidate)){
  const doc=read(root,state.findings);
  accountForFindings(doc.findings,binding.result,result.payload.findings);return;
 }
 if(a.role==='verifier'&&['implementation-exit','quality'].includes(operation)&&sameProof(result.candidate,state.candidate)&&
    result.payload.checks.every(check=>sameProof(check.observation,state.checks)))return;
 const task=state.tasks[a.scope.taskId];
 if(operation==='task-green'&&task&&sameProof(result.candidate,task.greenCandidate)){
  if(a.role==='implementer'&&result.payload.green==='unobserved')return;
  const observations=a.role==='implementer'?result.payload.observations:a.role==='verifier'?result.payload.checks.map(check=>check.observation):[];
  // The canonical writer freezes observation bytes at a new path and keeps one result per check.
  if(observations.some(ref=>ref.sha256===task.green?.sha256)&&observations.every(ref=>{
   const observed=read(root,ref),canonical=task.results?.[observed.checkId];
   return canonical?.sha256===ref.sha256&&verifyProof(root,canonical).equals(verifyProof(root,ref));
  }))return;
 }
 throw new Error('Canonical milestone writer did not consume this role result');
}
export function bindMilestoneResults(root,operation,state,input,implicit=[]){
 return sources(root,consumedResults(input.delegatedResults,implicit)).map(source=>{
  verifyDelegationResult(root,source.a,source.result);
  milestoneUse(root,operation,state,source);
  return source.binding;
 });
}
function requirementsUse(root,model,{a,result,binding}){
 if(a.domain!=='hamon'||a.scope.kind!=='requirements'||!sameProof(a.scope.revision,model.supersedes))throw new Error('Requirements writer scope differs from result');
 if(a.role==='author'){
  const {delegatedResults,...body}=model;
  if(result.payload.proposals.some(ref=>equal(read(root,ref),body)))return;
 }
 if(['researcher','explorer'].includes(a.role)&&model.contextSources.some(row=>canonicalWorkspacePath(row.path)===canonicalWorkspacePath(binding.result.path)&&row.note))return;
 if(a.role==='reviewer'){accountForFindings(model.reviewFindings??[],binding.result,result.payload.findings);return;}
 throw new Error('Requirements revision does not incorporate the proposed result');
}
function requirementsFindings(root,revision,findings){
 const entries=revision?listAssignments(root,{domain:'hamon',role:'reviewer'}):[];
 const applicable=entries.filter(entry=>sameProof(revision,entry.assignment.scope.revision)).map(entry=>applicableReview(root,entry)).filter(Boolean);
 checkReviewLineage(findings??[],applicable);
}
export function bindRequirementsResults(root,model){
 requirementsFindings(root,model.supersedes,model.reviewFindings);
 return sources(root,requirementsResultRefs(model)).map(source=>{verifyDelegationResult(root,source.a,source.result);requirementsUse(root,model,source);return source.binding;});
}
export function bindRequirementsAcceptance(root,revision,decision){
 requirementsFindings(root,revision,decision.reviewFindings);
 return sources(root,requirementsResultRefs(decision)).map(source=>{
  if(source.a.domain!=='hamon'||source.a.role!=='reviewer'||!sameProof(source.a.scope.revision,revision))throw new Error('Review belongs to another requirements acceptance');
  verifyDelegationResult(root,source.a,source.result);
  accountForFindings(decision.reviewFindings??[],source.binding.result,source.result.payload.findings);
  return source.binding;
 });
}
export function validateIncorporation(root,a,resultRef,domainRef,verified){
 const [source]=sources(root,[resultRef]);
 if(source.a.sha256!==a.sha256||source.binding.verifiedEvent!==verified?.sha256)throw new Error('Canonical receipt needs this verified event and result');
 const receipt=read(root,domainRef),path=canonicalWorkspacePath(domainRef.path);
 if(a.domain==='hamon'&&path.endsWith('/acceptance.json')){
  verifyRequirementsBinding(root,{revision:a.scope.revision,acceptance:domainRef});
  if(a.role!=='reviewer'||!receipt.delegations?.some(row=>equal(row,source.binding)))throw new Error('Canonical acceptance does not bind this verified review');
  accountForFindings(receipt.reviewFindings??[],resultRef,source.result.payload.findings);return domainRef;
 }
 if(a.domain==='hamon'&&path.endsWith('/delegation.json')){
  const model=requirementsRevision(root,receipt.revision);
  if(path!==canonicalWorkspacePath(receipt.revision.path).replace(/requirements\.json$/,'delegation.json')||receipt.kind!=='requirements-delegation'||
    !receipt.delegations.some(row=>equal(row,source.binding)))throw new Error('Canonical requirements receipt differs from verified native result');
  if(!requirementsResultRefs(model).some(ref=>sameProof(ref,resultRef)))throw new Error('Missing verified result in canonical requirements revision');
  requirementsUse(root,model,source);return domainRef;
 }
 if(a.domain==='overdrive'&&path.startsWith('.hamon/evidence/milestone-operations/'+a.scope.milestoneId+'/')&&path.endsWith('/result.json')){
  const state=read(root,receipt.result.state),op=state.lastOperation,base='.hamon/evidence/milestone-operations/'+recordId(a.scope.milestoneId)+'/'+recordId(op.id);
  const prepared=repoJson(root,base+'/prepared.json');
  if(path!==base+'/result.json'||canonicalWorkspacePath(receipt.result.state.path)!==base+'/state.json'||receipt.intentSha256!==op.intentSha256||
     !prepared.request||prepared.request.operation!==op.operation||prepared.request.input.requestId!==op.id||
     sha256(stableJson(prepared.request))!==op.intentSha256||!consumedResults(prepared.request.input.delegatedResults,op.operation==='quality'?read(root,state.findings).findings.flatMap(findingLinks).map(link=>link.result):[]).some(ref=>sameProof(ref,resultRef))||
     !equal(receipt.result,prepared.result)||receipt.intentSha256!==prepared.intentSha256||!sameProof(prepared.nextState,receipt.result.state)||
     !receipt.result.delegations?.some(row=>equal(row,source.binding)))throw new Error('Canonical operation receipt does not bind verified result');
  milestoneUse(root,op.operation,state,source);return domainRef;
 }
 throw new Error('Canonical domain writer receipt required');
}
