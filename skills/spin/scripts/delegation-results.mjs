import {canonicalWorkspacePath} from '../../overdrive/scripts/workspace-paths.mjs';
import {verifyNamedTests} from '../../overdrive/scripts/quality-evidence.mjs';
import {reviewLenses} from './delegation-harnesses.mjs';
import {isDeepStrictEqual as equal} from 'node:util';
import {assertText,verifyProof} from '../../overdrive/scripts/repo-evidence.mjs';
import {evidenceId,wholeProof} from '../../overdrive/scripts/requirements-evidence.mjs';

// Only the storage path in a known proof may change across a layout migration.
export function sameProof(left,right){
 if(!left||!right||typeof left.path!=='string'||typeof right.path!=='string')return equal(left,right);
 return equal({...left,path:canonicalWorkspacePath(left.path)},{...right,path:canonicalWorkspacePath(right.path)});
}
function fields(value, allowed){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key)))throw new Error('Unexpected or missing role result fields');
}
function list(value,label,{required=false}={}){
 if(!Array.isArray(value)||required&&!value.length)throw new Error('Expected '+label+' list');
 return value;
}
const texts=(items,label,options)=>list(items,label,options).forEach(item=>assertText(item,label));
const json=(root,ref)=>JSON.parse(verifyProof(root,wholeProof(ref)));
function observations(root,a,result,ref,checkId){
 const doc=json(root,ref),scope=a.scope;
 if(doc.schemaVersion!==1||scope.kind!=='milestone'||doc.milestoneId!==scope.milestoneId||
    !sameProof(doc.plan,scope.plan)||!sameProof(doc.taskSet,scope.taskSet)||!sameProof(doc.candidate,result.candidate))
  throw new Error('Observation candidate or milestone scope differs');
 const plan=json(root,scope.plan);
 let d,approved;
 if(doc.kind==='milestone-task-observation'){
  if(scope.taskId!==doc.taskId||scope.epoch!==doc.epoch||!sameProof(scope.baseline,doc.baseline))throw new Error('Observation task, epoch or baseline differs');
  approved=json(root,scope.taskSet).tasks.find(t=>t.id===doc.taskId)?.checkIds;
  d=doc;
 }else if(doc.kind==='milestone-checks'&&!scope.taskId&&checkId){
  const matches=list(doc.checks,'milestone checks').filter(row=>row.id===checkId);
  if(matches.length!==1)throw new Error('Missing or ambiguous milestone check');
  d={...matches[0],checkId};approved=plan.quality.checks;
 }else throw new Error('Unsupported domain check observation');
 if(!approved?.includes(d.checkId)||!plan.quality.verifiers[d.checkId]?.command||d.command!==plan.quality.verifiers[d.checkId].command)throw new Error('Unapproved observed command/check');
 if(!Number.isSafeInteger(d.exitCode)||!['passed','failed'].includes(d.outcome)||(d.exitCode===0)!==(d.outcome==='passed'))throw new Error('Missing or inconsistent command termination');
 const targets=plan.quality.testTargets?.[d.checkId];
 if(d.outcome==='passed'&&targets)verifyNamedTests(d.testResults,targets,'Delegated '+d.checkId);
 assertText(d.result,'observed verifier output');
 return {d,plan};
}
function review(root,a,result,p){
 fields(p,['assessedLenses','findings','limitations','independentOf']);
 const lenses=list(p.assessedLenses,'assessed lenses');
 if(new Set(lenses).size!==lenses.length||a.lenses.some(lens=>!lenses.includes(lens))||lenses.some(lens=>!reviewLenses.includes(lens)||a.domain&&(lens==='requirements'?a.domain!=='hamon':a.domain!=='overdrive')))throw new Error('Assess every assigned review lens');
 texts(p.limitations,'review limitations');
 const seen=new Set();
 for(const f of list(p.findings,'review findings')){
  fields(f,['id','lens','summary','blocking','evidence','disposition','reference']);
  if(!evidenceId(f.id)||seen.has(f.id)||!lenses.includes(f.lens)||typeof f.blocking!=='boolean')throw new Error('Invalid or duplicate review finding/lens');
  seen.add(f.id);assertText(f.summary,'finding summary');
  if(f.disposition!==undefined&&!['open','fixed','disproved','deferred'].includes(f.disposition))throw new Error('Unknown finding disposition');
  if(f.disposition&&f.disposition!=='open')assertText(f.reference,'finding disposition reference');
  for(const ref of list(f.evidence,'finding evidence',{required:true}))verifyProof(root,ref);
 }
 const cloud=a.route?.mode==='cloud';
 const expectedCloud=a.independentOf&&{sha256:a.independentOf.sha256,context:'fresh'};
 const matches=cloud
  ? equal(p.independentOf,expectedCloud)&&equal(expectedCloud,a.contextPayload?.terms?.independentOf)
  : sameProof(a.independentOf,p.independentOf);
 if(!matches)throw new Error('Review independence must match its assignment');
 if(a.independentOf){
  const author=json(root,a.independentOf);
  const fresh=cloud&&!a.executor||a.executor?.context==='fresh';
  if(!fresh||!author.workerId||author.workerId===result.workerId||author.outcome!=='completed')throw new Error('Independent review needs a distinct author and fresh reviewer context');
 }
}
function verifier(root,a,result,p){
 fields(p,['checks','limitations']);texts(p.limitations,'verifier limitations');
 const seen=new Set();
 for(const check of list(p.checks,'observed checks',{required:true})){
  fields(check,['observation','checkId','command','run','exitCode','counts']);
  const {d,plan}=observations(root,a,result,check.observation,check.checkId);
  if(!evidenceId(check.checkId)||seen.has(check.checkId)||check.checkId!==d.checkId||check.command!==d.command||check.exitCode!==d.exitCode||check.run!==d.run)throw new Error('Check identity, command, termination or run differs');
  assertText(check.run,'observed run');seen.add(check.checkId);
  const counts={passed:0,failed:0,skipped:0,total:0},targets=plan.quality.testTargets?.[check.checkId]??{};
  if(!d.testResults||typeof d.testResults!=='object'||Array.isArray(d.testResults))throw new Error('Missing observed test denominator');
  for(const [kind,target] of Object.entries(targets)){
   if(!Array.isArray(d.testResults[kind])||!equal(d.testResults[kind].map(row=>row.id).sort(),[...target.ids].sort()))throw new Error('Missing approved test denominator');
  }
  for(const rows of Object.values(d.testResults)){
   const ids=new Set();
   for(const row of list(rows,'observed cases')){
    if(!evidenceId(row.id)||ids.has(row.id)||!['passed','failed','skipped'].includes(row.outcome))throw new Error('Invalid observed case');
    ids.add(row.id);counts[row.outcome]++;counts.total++;
   }
  }
  if(!equal(counts,check.counts))throw new Error('Verifier counts differ from observed denominator');
 }
}
export function validateTypedResult(root,a,result){
 if(result.schemaVersion!==2)throw new Error('Typed role result schema 2 required');
 const p=result.payload;
 if(a.role==='reviewer')review(root,a,result,p);
 else if(a.role==='verifier')verifier(root,a,result,p);
 else if(a.role==='implementer'){
  fields(p,['green','observations']);
  if(!result.candidate||!['observed','unobserved'].includes(p.green))throw new Error('Implementation result requires candidate and GREEN observation status');
  const obs=list(p.observations,'implementation observations').map(ref=>observations(root,a,result,ref).d);
  if(p.green==='observed'?(!obs.length||obs.some(item=>item.outcome!=='passed')):obs.some(item=>item.outcome==='passed'))throw new Error('GREEN status differs from observed passing checks');
 }else if(a.role==='author'){
  fields(p,['proposals','limitations']);texts(p.limitations,'proposal limitations');
  for(const ref of list(p.proposals,'proposal artifacts',{required:true}))verifyProof(root,wholeProof(ref));
 }else{
  if(!['researcher','explorer','operator'].includes(a.role))throw new Error('Unknown result role');
  fields(p,['observations','limitations']);texts(p.observations,'observations',{required:true});texts(p.limitations,'limitations');
 }
 return p;
}
