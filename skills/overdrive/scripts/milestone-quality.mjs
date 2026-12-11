import {isDeepStrictEqual as exactValue} from 'node:util';
import {canonicalWorkspacePath, sameWorkspaceValue as same} from './workspace-paths.mjs';
import {milestonePathClasses} from './milestone-paths.mjs';
import {verifyMilestoneResult} from './milestone-verifiers.mjs';

import {governingMilestonePlan,milestonePlanFolder} from './milestone-plan.mjs';
import {milestoneOperation,stableBytes,readMilestoneRecord} from './milestone-store.mjs';
import {readTaskSet,effectiveTasks} from './milestone-tasks.mjs';
import {captureLocalCandidate,verifyLocalCandidate} from './local-candidate.mjs';
import {milestoneFromRoadmap,milestoneBlocker} from './milestone-roadmap.mjs';
import {milestoneCommunicationState} from './milestone-communication.mjs';
import {readMilestoneArtifact} from './milestone-artifacts.mjs';
import {verifyNamedTests,verifyMetric} from './quality-evidence.mjs';
import {verifyFindingList} from './delivery-evidence.mjs';
import {qualitySchedule,capture} from './evidence.mjs';
import {wholeProof,text,recordId,within} from './milestone-model.mjs';
import {verifyProof,sha256} from './repo-evidence.mjs';
import {immutableBytes,verifyRequirementsBinding} from './requirements-evidence.mjs';
import {blockingDecision} from './decision-triage.mjs';

function context(root,state,{historical=false}={}){const approved=governingMilestonePlan(root,state,{historical}),set=readTaskSet(root,state.taskSet,approved);return {approved,plan:approved.plan,set};}
function document(root,reference,kind,state,candidate){
 if(!reference)throw new Error('Missing '+kind+' candidate evidence');
 const data=JSON.parse(verifyProof(root,wholeProof(reference)));
 if(data.schemaVersion!==1||data.kind!==kind||data.milestoneId!==state.milestoneId||!same(data.plan,state.governing.plan)||!same(data.taskSet,state.taskSet)||!same(data.candidate,candidate))throw new Error('Milestone '+kind+' plan/task set/candidate differs');return data;
}
function clearHolds(root,state,plan){
 const accepted=milestoneFromRoadmap(root,plan.roadmap,state.milestoneId),hold=milestoneBlocker(accepted.model,state.milestoneId);
 if(hold)throw new Error(hold);
 const requirements=verifyRequirementsBinding(root,plan.requirements),ids=new Set(plan.obligations.flatMap(o=>o.requirementLinks.map(l=>l.requirement)));
 if(requirements.decisions.some(d=>blockingDecision(d,d.blocking)&&d.requirements.some(id=>ids.has(id))))throw new Error('Required requirement decision remains unresolved');
 const spin=milestoneCommunicationState(root,{milestoneId:state.milestoneId});if(spin.issues.length)throw new Error(spin.issues.join('; '));
}
function completedTasks(root,state,ctx){
 if(state.activeTask)throw new Error('Finish or stop the active execution task');
 for(const task of effectiveTasks(ctx.set)){
  const progress=state.tasks[task.id];if(progress?.status!=='done'||progress.tddPhase!=='verified'||!progress.result)throw new Error('Execution task is incomplete: '+task.id);
  const baseline=verifyLocalCandidate(root,progress.baseline),candidate=verifyLocalCandidate(root,progress.greenCandidate);
  const before=new Map(baseline.files.map(f=>[canonicalWorkspacePath(f.path),f])),after=new Map(candidate.files.map(f=>[canonicalWorkspacePath(f.path),f]));
  const changed=[...new Set([...before.keys(),...after.keys()])].filter(p=>!same(before.get(p),after.get(p)));
  if(changed.some(p=>!within(p,task.scope)))throw new Error('Completed task changed files outside its scope');
  if(task.verificationMode!=='tdd'&&changed.some(p=>within(p,ctx.plan.quality.productionPaths)))throw new Error('Non-code/reuse task changed production');
  for(const checkId of task.checkIds){const result=JSON.parse(verifyProof(root,wholeProof(progress.results?.[checkId])));if(result.kind!=='milestone-task-observation'||result.taskId!==task.id||result.milestoneId!==state.milestoneId||result.epoch!==progress.epoch||!same(result.plan,ctx.approved.source)||!same(result.baseline,progress.baseline)||!same(result.candidate,progress.greenCandidate)||result.outcome!=='passed')throw new Error('Unverified task completion: '+task.id);verifyMilestoneResult(result,ctx.plan.quality.verifiers[checkId],progress.greenCandidate);}
  if(task.verificationMode==='tdd'){
   const red=JSON.parse(verifyProof(root,wholeProof(progress.red))),assertion=ctx.plan.tddPolicy.caseAssertions.find(c=>c.caseId===red.failure?.caseId&&c.checkId===red.checkId);
   if(red.taskId!==task.id||red.epoch!==progress.epoch||!same(red.baseline,progress.baseline)||red.outcome!=='failed'||red.failure?.kind!=='assertion'||!assertion||!exactValue(assertion.expected,red.failure.expected)||exactValue(red.failure.actual,red.failure.expected))throw new Error('Missing child-bound approved RED');
   for(const [path,hash]of Object.entries(red.testSha256??{}))if(!candidate.files.some(f=>canonicalWorkspacePath(f.path)===path&&f.sha256===hash))throw new Error('Completed task weakened its RED witness');
  }
 }
}
function attemptHistory(root,state,ctx){
 const attempts=[],seen=new Set();
 function visit(saved){
  if(saved.milestoneId!==state.milestoneId||!same(saved.governing,state.governing))throw new Error('Execution history belongs to another plan');
  const set=readTaskSet(root,saved.taskSet,ctx.approved);
  for(const [taskId,progress]of Object.entries(saved.tasks)){
   const task=set.tasks.find(t=>t.id===taskId);if(!task)throw new Error('Execution history has an unknown task');
   attempts.push({task,progress});
   for(const ref of progress.history??[]){if(seen.has(canonicalWorkspacePath(ref.path)))continue;seen.add(canonicalWorkspacePath(ref.path));if(!canonicalWorkspacePath(ref.path).startsWith('.hamon/evidence/milestone-operations/'+state.milestoneId+'/')||!canonicalWorkspacePath(ref.path).endsWith('/state.json'))throw new Error('Unknown immutable execution history');visit(JSON.parse(verifyProof(root,wholeProof(ref))));}
  }
 }
 visit(state);return attempts;
}
function finalWitnessIntegrity(root,state,ctx,attempts){
 const initial=verifyLocalCandidate(root,ctx.plan.inventory),current=verifyLocalCandidate(root,state.candidate),row=(view,path)=>view.files.find(f=>canonicalWorkspacePath(f.path)===path);
 function added(path){return attempts.some(({progress})=>{if(progress.status!=='done'||progress.tddPhase!=='verified'||!progress.greenCandidate)return false;const end=verifyLocalCandidate(root,progress.greenCandidate);return same(row(end,path),row(current,path))&&additiveCandidateTest(verifyLocalCandidate(root,progress.baseline),end,path);});}
 function ownsNew(path){return attempts.some(({task,progress})=>{if(progress.status!=='done'||progress.tddPhase!=='verified'||!progress.greenCandidate||!within(path,task.scope))return false;const base=verifyLocalCandidate(root,progress.baseline),end=verifyLocalCandidate(root,progress.greenCandidate);return !row(base,path)&&same(row(end,path),row(current,path));});}
 function corrected(path,caseIds){return attempts.some(({progress})=>{const c=progress.testCorrections?.[path],end=progress.greenCandidate??progress.stopped?.candidate;return c?.reason&&ctx.plan.tddPolicy.caseAssertions.some(a=>a.caseId===c.caseId)&&(!caseIds||caseIds.includes(c.caseId))&&end&&same(row(verifyLocalCandidate(root,end),path),row(current,path));});}
 for(const file of current.files.filter(f=>within(f.path,ctx.plan.quality.testPaths)))if(!row(initial,file.path)&&!ownsNew(file.path))throw new Error('New final test lacks a verified task: '+file.path);
 for(const before of initial.files.filter(f=>within(f.path,ctx.plan.quality.testPaths)))if(!same(before,row(current,before.path))&&!(added(before.path)&&additiveCandidateTest(initial,current,before.path))&&!corrected(before.path))throw new Error('Final existing test change lacks a verified correction: '+before.path);
 for(const {progress}of attempts)if(progress.red){const red=JSON.parse(verifyProof(root,progress.red));for(const [path,hash]of Object.entries(red.testSha256??{}))if(!same(row(current,path),row(verifyLocalCandidate(root,red.candidate),path))&&!(added(path)&&additiveCandidateTest(verifyLocalCandidate(root,red.candidate),current,path))&&!corrected(path,[red.failure?.caseId]))throw new Error('Final protected RED witness changed without an authorized correction: '+path);}
}
function productionIntegrity(root,state,ctx,{historical=false}={}){
 const initial=verifyLocalCandidate(root,ctx.plan.inventory),current=verifyLocalCandidate(root,state.candidate);
 const row=(view,path)=>view.files.find(file=>canonicalWorkspacePath(file.path)===path);
 const classified=milestonePathClasses(root,ctx.plan,[...initial.files,...current.files].map(file=>file.path),{historical});const paths=classified.production.filter(path=>!same(row(initial,path),row(current,path)));
 const supported=new Set(),attempts=attemptHistory(root,state,ctx);finalWitnessIntegrity(root,state,ctx,attempts);
 // A stopped attempt can supply legitimate carried work, but its old RED must
 // still prove the production edit. A new reuse baseline cannot erase that duty.
 for(const {task,progress} of attempts){
  const endRef=progress?.greenCandidate??progress?.stopped?.candidate;
  if(task.verificationMode!=='tdd'||!progress?.red||!endRef)continue;
  const red=JSON.parse(verifyProof(root,wholeProof(progress.red))),baseline=verifyLocalCandidate(root,progress.baseline),redView=verifyLocalCandidate(root,red.candidate),end=verifyLocalCandidate(root,endRef);
  const assertion=ctx.plan.tddPolicy.caseAssertions.find(c=>c.caseId===red.failure?.caseId&&c.checkId===red.checkId);
  if(red.taskId!==task.id||red.milestoneId!==state.milestoneId||red.epoch!==progress.epoch||!same(red.plan,ctx.approved.source)||!same(red.baseline,progress.baseline)||!assertion||red.failure?.kind!=='assertion'||red.outcome!=='failed'||red.exitCode<=0||!exactValue(assertion.expected,red.failure.expected)||exactValue(red.failure.actual,red.failure.expected))continue;
  if(!ctx.plan.tddPolicy.redVerifiers.some(v=>v.checkId===red.checkId)||red.command!==ctx.plan.quality.verifiers[red.checkId]?.command||!Object.keys(red.testSha256??{}).length||!Object.hasOwn(red.testSha256,red.failure.path))continue;
  if(Object.entries(red.testSha256).some(([path,hash])=>row(redView,path)?.sha256!==hash||!same(row(redView,path),row(end,path))))continue;
  const production=[...new Set([...baseline.files,...redView.files].map(file=>file.path))].filter(path=>within(path,ctx.plan.quality.productionPaths));
  if(production.some(path=>!same(row(baseline,path),row(redView,path))))continue;
  for(const path of paths)if(within(path,task.scope)&&!same(row(baseline,path),row(end,path))&&same(row(end,path),row(current,path)))supported.add(path);
 }
 if(paths.some(path=>!supported.has(path)))throw new Error('Candidate production changes lack task-bound test-first RED: '+paths.filter(path=>!supported.has(path)).join(', '));
}
function checkResults(root,state,ctx,candidate,{final=false}={}){
 const data=document(root,state.checks,'milestone-checks',state,candidate),rules=(qualitySchedule(milestoneFromRoadmap(root,ctx.plan.roadmap,state.milestoneId).model)??[]).filter(r=>!r.tasks.length||r.tasks.includes(state.milestoneId));
 if(!Array.isArray(data.checks)||new Set(data.checks.map(c=>c.id)).size!==data.checks.length)throw new Error('Distinct actual check results required');
 const scheduled=rules.filter(r=>r.enforceAt==='implementation-exit').map(r=>r.id),required=final?ctx.plan.quality.checks:scheduled.length?scheduled:ctx.plan.quality.checks;
 for(const id of required){
  const check=data.checks.find(c=>c.id===id),verifier=ctx.plan.quality.verifiers[id];
  if(check?.outcome!=='passed')throw new Error('Missing or failed required milestone check '+id);text(check.result,'actual check result');text(check.reference,'check citation');
  verifyMilestoneResult(check,verifier,candidate);
  const targets=ctx.plan.quality.testTargets?.[id];if(targets)verifyNamedTests(check.testResults,targets,'Milestone '+id);
  const metric=rules.find(r=>r.id===id)?.metric??ctx.plan.quality.metrics?.[id];if(metric)verifyMetric(check.metric,metric,'Milestone '+id);
 }
 return data;
}
function candidateArtifacts(root,state,ctx,candidate,{review=false}={}){
 if(ctx.plan.quality.productionPaths.length){if(!state.architecture)throw new Error('Candidate architecture review required');readMilestoneArtifact(root,state.architecture,{approved:ctx.approved,candidate,phase:'candidate',kind:'milestone-architecture'});}
 if(ctx.plan.infrastructureRequired){if(!state.infrastructure)throw new Error('Candidate infrastructure review required');readMilestoneArtifact(root,state.infrastructure,{approved:ctx.approved,candidate,kind:'milestone-infrastructure'});}
 if(review){const findings=document(root,state.findings,'milestone-findings',state,candidate);verifyFindingList(findings.findings);}
}
function decision(root,state,ctx){
 const owner=ctx.plan.quality.decisionBy;if(!owner)return;
 const saved=document(root,state.qualityDecision,'milestone-quality-decision',state,state.candidate);
 if(saved.by!==owner||!saved.reference||saved.termsSha256!==ctx.approved.termsSha256||saved.outcome!=='approved')throw new Error('Named reviewer must approve this exact milestone candidate');return saved;
}
export function milestoneQualityProjection(root,state){
 if(!state.candidate)return {};
 const ctx=context(root,state),current=verifyLocalCandidate(root,state.candidate),terminal=['handoff','done'].includes(state.stage),data=document(root,state.checks,'milestone-checks',state,state.candidate);
 const testCases=ctx.plan.quality.checks.map(id=>{
  const check=data.checks.find(check=>check.id===id);if(!check)return {name:id,status:'Pending',detail:'Required result not recorded'};
  try{verifyMilestoneResult(check,ctx.plan.quality.verifiers[id],state.candidate);if(ctx.plan.quality.testTargets?.[id])verifyNamedTests(check.testResults,ctx.plan.quality.testTargets[id],id);const target=metrics(root,ctx.plan)[id];if(target)verifyMetric(check.metric,target,id);
   return {name:id,status:'Passed',detail:[...Object.entries(ctx.plan.quality.verifiers[id]).map(([kind,value])=>kind+' · '+value),check.reference,...Object.entries(check.testResults??{}).map(([kind,rows])=>kind+' · '+rows.map(row=>row.id+': '+row.outcome).join(', ')),check.metric?'Metric · '+check.metric.value+' '+check.metric.unit:undefined].filter(Boolean).join('\n')};
  }catch(error){return {name:id,status:check.outcome==='failed'?'Failed':'Unverified',detail:error.message};}
 });
 let qualityStatus='Pending',readiness,verified=false,qualityDecision;
 try{
  if(!terminal){const live=capture(root,ctx.plan.scope,undefined,current.manifest.inventory.format);if(live.base!==current.base||!same(live.files,current.files))throw new Error('Current worktree differs from the tested candidate');}
  verifyMilestoneBoundary(root,state,'quality',{historical:terminal});verified=true;qualityStatus='Checks verified';
 }catch(error){readiness=error.message;qualityStatus=/differs from the tested candidate/.test(error.message)?'Stale evidence':'Pending';}
 if(state.qualityDecision){const value=document(root,state.qualityDecision,'milestone-quality-decision',state,state.candidate);if(value.by!==ctx.plan.quality.decisionBy||value.termsSha256!==ctx.approved.termsSha256||!value.reference||!['approved','changes-requested'].includes(value.outcome))throw new Error('Unverified milestone Quality decision');qualityDecision={outcome:value.outcome,by:value.by,reference:value.reference};if(value.outcome==='changes-requested')qualityStatus='Changes requested';else if(verified)qualityStatus='Approved';}
 let handoff,handoffStatus;if(state.handoff){const saved=verifyMilestoneHandoff(root,state.handoff);handoff=state.handoff.path;handoffStatus=saved.localTesting.status==='passed'?'Local manual testing passed':'Local manual testing pending';}
 return {qualityCandidate:state.candidate.sha256,qualityStatus,qualityDecision,qualityReadiness:readiness,testCases,handoff,handoffStatus,finalQualityVerified:verified&&(!ctx.plan.quality.decisionBy||qualityDecision?.outcome==='approved'),verificationSummary:testCases.map(row=>row.name+' · '+row.status).join('\n')};
}
export function verifyMilestoneBoundary(root,state,nextStage,{historical=false}={}){
 const ctx=context(root,state,{historical});if(!historical&&['paused','blocked','done'].includes(state.status))throw new Error('Milestone has a saved hold');if(!historical)clearHolds(root,state,ctx.plan);
 if(!['review','quality','handoff','done'].includes(nextStage)){
  if(nextStage!==state.stage)throw new Error('Use the explicit milestone lifecycle command for stage changes');return ctx;
 }
 if(!historical&&state.localTestRecovery){const previous=readTaskSet(root,state.localTestRecovery.taskSet,ctx.approved),corrections=effectiveTasks(ctx.set).filter(task=>!previous.tasks.some(old=>old.id===task.id));if(!corrections.length)throw new Error('Local testing recovery needs a new verified corrective task');}
 completedTasks(root,state,ctx);verifyLocalCandidate(root,wholeProof(state.candidate));productionIntegrity(root,state,ctx,{historical});
 checkResults(root,state,ctx,state.candidate,{final:nextStage!=='review'});candidateArtifacts(root,state,ctx,state.candidate,{review:nextStage!=='review'});
 if(['handoff','done'].includes(nextStage))decision(root,state,ctx);return ctx;
}
async function liveCandidate(root,plan){const initial=verifyLocalCandidate(root,plan.inventory);return captureLocalCandidate(root,{inventory:initial.manifest.inventory,scope:plan.scope});}
function results(state,input){const next={...state};for(const key of ['candidate','checks','findings','architecture','infrastructure'])if(input[key])next[key]=input[key];delete next.handoff;return next;}
export async function milestoneImplementationExit(root,id,input){return milestoneOperation(root,id,'implementation-exit',input,async state=>{
 if(state?.stage!=='implementation')throw new Error('Implementation exit requires the current Implementation stage');
 const {plan}=context(root,state),candidate=await liveCandidate(root,plan),next=results(state,{...input,candidate});verifyMilestoneBoundary(root,next,'review');
 delete next.qualityDecision;return {state:{...next,stage:'review',next:'Review the complete milestone candidate'}};
});}
export async function verifyMilestoneQuality(root,id,input){return milestoneOperation(root,id,'quality',input,async state=>{
 if(!['review','quality'].includes(state?.stage))throw new Error('Quality follows milestone candidate Review');
 const {plan}=context(root,state),candidate=await liveCandidate(root,plan),next=results(state,{...input,candidate});verifyMilestoneBoundary(root,next,'quality');
 if(!same(state.candidate,candidate)||input.checks&&!same(input.checks,state.checks)||input.findings&&!same(input.findings,state.findings))delete next.qualityDecision;
 return {state:{...next,stage:'quality',next:plan.quality.decisionBy?'Await the named Quality reviewer':'Prepare local manual-test handoff'}};
});}
export async function recordMilestoneQualityDecision(root,id,input){return milestoneOperation(root,id,'quality-decision',input,async state=>{
 if(state?.stage!=='quality')throw new Error('Quality decision needs current Quality stage');const ctx=verifyMilestoneBoundary(root,state,'quality');
 if(input.by!==ctx.plan.quality.decisionBy||!input.by)throw new Error('Quality decision requires the named reviewer');text(input.reference,'actual reviewer decision');
 if(!['approved','changes-requested'].includes(input.outcome)||!same(input.candidate,state.candidate)||!same(await liveCandidate(root,ctx.plan),state.candidate))throw new Error('Invalid or stale Quality decision candidate');
 const data={schemaVersion:1,kind:'milestone-quality-decision',milestoneId:id,plan:ctx.approved.source,taskSet:state.taskSet,candidate:state.candidate,termsSha256:ctx.approved.termsSha256,outcome:input.outcome,by:input.by,reference:input.reference};
 const bytes=stableBytes(data),artifact=await immutableBytes(root,milestonePlanFolder(id,ctx.plan.id)+'/quality/'+input.requestId+'.json',bytes);
 return {state:{...state,qualityDecision:artifact,next:input.outcome==='approved'?'Prepare local manual-test handoff':'Resolve the reviewer feedback within the governing plan'},artifact};
});}
function contract(root,plan){
 const model=verifyRequirementsBinding(root,plan.requirements),links=plan.obligations.flatMap(o=>o.requirementLinks),ids=new Set(links.flatMap(l=>l.criteria)),directions=new Set(links.flatMap(l=>l.direction));
 return {criteria:model.requirements.flatMap(r=>r.acceptance.filter(c=>ids.has(c.id)).map(c=>({requirement:r.id,behavior:r.behavior,...c}))),direction:model.direction.filter(d=>directions.has(d.id))};
}
function metrics(root,plan){const rules=qualitySchedule(milestoneFromRoadmap(root,plan.roadmap,plan.milestoneId).model)??[];return {...plan.quality.metrics,...Object.fromEntries(rules.filter(r=>(!r.tasks.length||r.tasks.includes(plan.milestoneId))&&r.metric).map(r=>[r.id,r.metric]))};}
function preserves(root,downstream,upstream){
 const a=contract(root,upstream),model=verifyRequirementsBinding(root,downstream.requirements),criteria=model.requirements.flatMap(r=>r.acceptance.map(c=>({requirement:r.id,behavior:r.behavior,...c})));
 if(a.criteria.some(c=>!criteria.some(d=>same(c,d)))||a.direction.some(c=>!model.direction.some(d=>same(c,d))))throw new Error('Prerequisite requirement contract changed');
 for(const id of upstream.quality.checks)if(!downstream.quality.checks.includes(id)||!same(downstream.quality.verifiers[id],upstream.quality.verifiers[id]))throw new Error('Dependent plan changes prerequisite verifier '+id);
 for(const [id,targets]of Object.entries(upstream.quality.testTargets??{}))for(const [kind,target]of Object.entries(targets)){const actual=downstream.quality.testTargets?.[id]?.[kind];if(!actual||target.ids.some(c=>!actual.ids.includes(c))||actual.minimumPassed<target.minimumPassed+actual.ids.filter(id=>!target.ids.includes(id)).length)throw new Error('Dependent plan weakens prerequisite regression coverage');}
 for(const assertion of upstream.tddPolicy.caseAssertions)if(!downstream.tddPolicy.caseAssertions.some(a=>exactValue(a,assertion)))throw new Error('Dependent plan changes prerequisite expected assertion');
 const required=metrics(root,upstream),actual=metrics(root,downstream);for(const [id,value]of Object.entries(required))if(!same(actual[id],value))throw new Error('Dependent plan changes prerequisite metric '+id);
 if(upstream.quality.decisionBy&&downstream.quality.decisionBy!==upstream.quality.decisionBy)throw new Error('Dependent plan changes prerequisite reviewer');
}
export function resolveMilestonePrerequisites(root,approved,{seen=new Set(),entry=false,historical=false}={}){
 const plan=approved.plan,accepted=milestoneFromRoadmap(root,plan.roadmap,plan.milestoneId),expected=accepted.milestone.dependencies,refs=plan.prerequisites??{};
 if(expected.length!==Object.keys(refs).length||expected.some(id=>!refs[id]))throw new Error('Bind every exact roadmap milestone prerequisite');
 const verified=Object.fromEntries(expected.map(id=>{const saved=verifyMilestoneHandoff(root,refs[id],{seen});if(!historical){const live=readMilestoneRecord(root,id)?.state;if(!live?.handoff&&!live?.failedHandoff)throw new Error('Prerequisite has no current selected handoff');if(live?.failedHandoff)throw new Error('Prerequisite has unresolved failed local testing');if(live?.handoff){const selected=JSON.parse(verifyProof(root,live.handoff));if(!same(selected.candidate,saved.candidate))throw new Error('Bind the current prerequisite candidate');}}if(saved.localTesting.status==='failed')throw new Error('Failed local testing cannot satisfy a milestone prerequisite');if(saved.milestoneId!==id||!same(saved.roadmap,plan.roadmap))throw new Error('Prerequisite belongs to another milestone/roadmap');preserves(root,plan,saved.approved.plan);return [id,saved];}));
 const maxima=expected.filter(id=>!expected.some(other=>other!==id&&verified[other].ancestry.some(a=>same(a,refs[id]))));
 const inventory=verifyLocalCandidate(root,plan.adoptionInventory??plan.inventory),adopted=new Map(),ancestry=[];
 for(const id of expected){ancestry.push(refs[id],...verified[id].ancestry);}
 for(const id of maxima){const upstream=verifyLocalCandidate(root,verified[id].adoptedCandidate);if(upstream.base!==inventory.base)throw new Error('Prerequisite Git base differs from approved adoption inventory');for(const file of upstream.files){const prior=adopted.get(canonicalWorkspacePath(file.path));if(prior&&!same(prior.file,file)){
   const reconciliation=plan.prerequisiteReconciliation?.find(r=>canonicalWorkspacePath(r.path)===file.path&&r.prerequisites?.includes(prior.id)&&r.prerequisites.includes(id)&&r.reason?.trim());if(!reconciliation)throw new Error('Divergent prerequisite candidates need approved reconciliation: '+file.path);
  }adopted.set(canonicalWorkspacePath(file.path),{id,file});}}
 for(const [path,{file}]of adopted){const reconciled=plan.prerequisiteReconciliation?.some(r=>canonicalWorkspacePath(r.path)===path&&r.reason?.trim());if(!reconciled&&!inventory.files.some(f=>same(f,file)))throw new Error('Starting inventory does not adopt prerequisite candidate: '+path);}
 // Absence is part of a retained candidate too, including deleted upstream files.
 for(const id of maxima){const upstream=verifyLocalCandidate(root,verified[id].adoptedCandidate);for(const prior of upstream.manifest.inventory.files)if(!upstream.files.some(f=>canonicalWorkspacePath(f.path)===prior.path)&&inventory.files.some(f=>canonicalWorkspacePath(f.path)===prior.path)&&!plan.prerequisiteReconciliation?.some(r=>canonicalWorkspacePath(r.path)===prior.path&&r.reason?.trim()))throw new Error('Starting inventory restores a prerequisite deletion');}
 if(entry){const live=capture(root,inventory.scope,undefined,inventory.manifest.inventory.format);if(live.base!==inventory.base||!same(live.files,inventory.files))throw new Error('Approved prerequisite adoption inventory changed before entry');}
 return {prerequisites:refs,ancestry:[...new Map(ancestry.map(ref=>[JSON.stringify(ref),ref])).values()],adoptedThrough:maxima};
}
function localTestResult(root,reference,ctx,candidate){
 const data=JSON.parse(verifyProof(root,wholeProof(reference))),owner=ctx.plan.endpoint.testBy??JSON.parse(verifyProof(root,ctx.approved.approval)).by;
 if(data.schemaVersion!==1||data.kind!=='milestone-local-test'||data.milestoneId!==ctx.plan.milestoneId||!same(data.plan,ctx.approved.source)||!same(data.candidate,candidate)||!['passed','failed'].includes(data.outcome)||data.by!==owner||data.endpoint!==undefined&&!same(data.endpoint,ctx.plan.endpoint))throw new Error('Actual local human test result must match its owner, plan, candidate and endpoint');
 text(data.reference,'actual human result citation');text(data.result,'actual human observation');return data;
}
async function freezeLocalTest(root,reference,ctx,candidate){const data=localTestResult(root,reference,ctx,candidate),bytes=verifyProof(root,reference);return {data,proof:await immutableBytes(root,milestonePlanFolder(ctx.plan.milestoneId,ctx.plan.id)+'/local-testing/'+sha256(bytes)+'.json',bytes)};}
async function saveHandoffBytes(root,ctx,data){const bytes=stableBytes(data);return immutableBytes(root,milestonePlanFolder(ctx.plan.milestoneId,ctx.plan.id)+'/handoffs/'+sha256(bytes)+'.json',bytes);}
function testingState(state,artifact,localTesting){
 const history=[...(state.handoffHistory??[]),...(state.handoff?[state.handoff]:[])];
 if(localTesting.status==='failed'){
  const next={...state,stage:'review',status:'in-progress',failedHandoff:artifact,handoffHistory:[...history,artifact],localTestRecovery:{handoff:artifact,taskSet:state.taskSet},next:'Add and verify an in-scope corrective task for the actual local testing failure'};
  for(const key of ['handoff','checks','findings','qualityDecision'])delete next[key];return next;
 }
 const next={...state,stage:localTesting.status==='passed'?'done':'handoff',status:localTesting.status==='passed'?'done':'pending',handoff:artifact,handoffHistory:history,next:localTesting.status==='passed'?'Local manual testing passed':'Await actual local manual-testing feedback'};if(localTesting.status==='passed')delete next.failedHandoff;delete next.localTestRecovery;return next;
}
function adoptedCandidate(root,ctx,candidate,reference){
 const view=verifyLocalCandidate(root,reference),own=verifyLocalCandidate(root,candidate),initial=verifyLocalCandidate(root,ctx.plan.adoptionInventory??ctx.plan.inventory);
 if(view.base!==own.base||!same(view.scope,initial.scope))throw new Error('Adopted candidate scope/base differs');
 const row=(v,path)=>v.files.find(f=>canonicalWorkspacePath(f.path)===path),paths=[...new Set([...view.files,...own.files,...initial.files].map(f=>f.path))];
 for(const path of paths)if(!same(row(view,path),row(within(path,ctx.plan.scope)?own:initial,path)))throw new Error('Adopted candidate changes files outside its authorized editable scope');return view;
}
export async function saveMilestoneHandoff(root,id,input){return milestoneOperation(root,id,'handoff',input,async state=>{
 if(state?.stage!=='quality')throw new Error('Handoff requires milestone Quality');const ctx=verifyMilestoneBoundary(root,state,'handoff');
 if(!same(await liveCandidate(root,ctx.plan),state.candidate))throw new Error('Handoff candidate changed');text(input.instructions,'local manual-testing instructions');
 const dependencies=resolveMilestonePrerequisites(root,ctx.approved),localTesting={status:'pending',instructions:input.instructions};
 if(input.localTesting){const result=await freezeLocalTest(root,input.localTesting,ctx,state.candidate);localTesting.status=result.data.outcome;localTesting.result=result.proof;}
 const checkpointBytes=stableBytes(state),checkpoint=await immutableBytes(root,milestonePlanFolder(id,ctx.plan.id)+'/handoff-states/'+sha256(checkpointBytes)+'.json',checkpointBytes);
 let adopted=state.candidate;if(ctx.plan.adoptionInventory){const initial=verifyLocalCandidate(root,ctx.plan.adoptionInventory);adopted=await captureLocalCandidate(root,{inventory:initial.manifest.inventory,scope:initial.scope});}
 adoptedCandidate(root,ctx,state.candidate,adopted);
 const data={schemaVersion:1,kind:'milestone-handoff',milestoneId:id,plan:ctx.approved.source,approval:ctx.approved.approval,roadmap:ctx.plan.roadmap,requirements:ctx.plan.requirements,taskSet:state.taskSet,candidate:state.candidate,adoptedCandidate:adopted,checks:state.checks,findings:state.findings,...(state.qualityDecision?{qualityDecision:state.qualityDecision}:{}),checkpoint,...dependencies,endpoint:ctx.plan.endpoint,localTesting};
 const artifact=await saveHandoffBytes(root,ctx,data);return {artifact,state:testingState(state,artifact,localTesting)};
});}
export async function recordMilestoneFeedback(root,id,input){return milestoneOperation(root,id,'local-feedback',input,async state=>{
 if(state?.stage!=='handoff'||!same(input.handoff,state.handoff))throw new Error('Feedback requires the exact pending local handoff');
 const handoff=verifyMilestoneHandoff(root,state.handoff),ctx=context(root,state),result=await freezeLocalTest(root,input.localTesting,ctx,state.candidate);
 if(!same(await liveCandidate(root,ctx.plan),state.candidate))throw new Error('Local feedback candidate changed');
 if(result.data.outcome==='passed')verifyMilestoneBoundary(root,state,'handoff');
 const raw=JSON.parse(verifyProof(root,state.handoff)),localTesting={...raw.localTesting,status:result.data.outcome,result:result.proof};
 const artifact=await saveHandoffBytes(root,ctx,{...raw,previous:state.handoff,localTesting});return {artifact,state:testingState(state,artifact,localTesting)};
});}
export function verifyMilestoneHandoff(root,reference,{seen=new Set()}={}){
 wholeProof(reference);if(seen.has(canonicalWorkspacePath(reference.path)))throw new Error('Milestone prerequisite/feedback cycle');const nextSeen=new Set([...seen,reference.path]);
 const data=JSON.parse(verifyProof(root,reference));if(data.schemaVersion!==1||data.kind!=='milestone-handoff'||data.endpoint?.kind!=='worktree')throw new Error('Unverified local milestone handoff');
 const state=JSON.parse(verifyProof(root,wholeProof(data.checkpoint)));if(state.stage!=='quality'||['paused','blocked','done'].includes(state.status))throw new Error('Handoff requires its verified Quality checkpoint');const ctx=verifyMilestoneBoundary(root,state,'handoff',{historical:true});
 if(canonicalWorkspacePath(reference.path)!==milestonePlanFolder(data.milestoneId,ctx.plan.id)+'/handoffs/'+reference.sha256+'.json')throw new Error('Unverified canonical handoff identity/ancestry');
 if(data.milestoneId!==state.milestoneId||!same(data.plan,ctx.approved.source)||!same(data.approval,ctx.approved.approval)||!same(data.taskSet,state.taskSet)||!same(data.candidate,state.candidate)||!same(data.checks,state.checks)||!same(data.findings,state.findings)||!same(data.qualityDecision,state.qualityDecision)||!same(data.roadmap,ctx.plan.roadmap)||!same(data.requirements,ctx.plan.requirements)||!same(data.endpoint,ctx.plan.endpoint))throw new Error('Handoff differs from verified milestone checkpoint');
 adoptedCandidate(root,ctx,data.candidate,data.adoptedCandidate);
 const dependencies=resolveMilestonePrerequisites(root,ctx.approved,{seen:nextSeen,historical:true});if(!same(data.prerequisites,dependencies.prerequisites)||!same(data.ancestry,dependencies.ancestry)||!same(data.adoptedThrough,dependencies.adoptedThrough))throw new Error('Forged milestone handoff ancestry');
 if(!['pending','passed','failed'].includes(data.localTesting?.status)||!data.localTesting.instructions)throw new Error('Local testing status/instructions missing');
 if(data.localTesting.status==='pending'){if(data.localTesting.result)throw new Error('Pending local testing cannot claim a result');}
 else{const ref=wholeProof(data.localTesting.result);if(canonicalWorkspacePath(ref.path)!==milestonePlanFolder(data.milestoneId,ctx.plan.id)+'/local-testing/'+ref.sha256+'.json'||localTestResult(root,ref,ctx,data.candidate).outcome!==data.localTesting.status)throw new Error('Unverified retained human testing outcome');}
 if(data.previous){const prior=verifyMilestoneHandoff(root,data.previous,{seen:nextSeen});if(!same(prior.candidate,data.candidate)||!same(prior.plan,data.plan))throw new Error('Local feedback belongs to another handoff candidate');}
 return {...data,approved:ctx.approved};
}
import {additiveCandidateTest} from './test-additions.mjs';
