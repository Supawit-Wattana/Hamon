import assert from 'node:assert/strict';
import test from 'node:test';
import {validateTypedResult} from '../../spin/scripts/delegation-results.mjs';
import {requirementsFixture} from './fixtures/requirements.mjs';

test('a no-findings review covers each assigned lens and declares its limitations', async t=>{
 const {root}=await requirementsFixture(t);
 const assignment={role:'reviewer',lenses:['security']}, payload={assessedLenses:['security'],findings:[],limitations:[]};
 assert.doesNotThrow(()=>validateTypedResult(root,assignment,{schemaVersion:2,payload}));
 for(const change of [{assessedLenses:[]},{limitations:null},{independent:true},{findings:[{id:'f1',summary:'No access control',lens:'security',blocking:true,evidence:[]}]}]){
  assert.throws(()=>validateTypedResult(root,assignment,{schemaVersion:2,payload:{...payload,...change}}));
 }
});
test('verifiers must return observed checks and implementers may return candidate without GREEN', async t=>{
 const {root,revision}=await requirementsFixture(t);
 assert.throws(()=>validateTypedResult(root,{role:'verifier'},{schemaVersion:2,payload:{checks:[{checkId:'unit'}],limitations:[]}}));
 assert.doesNotThrow(()=>validateTypedResult(root,{role:'implementer'},{schemaVersion:2,candidate:revision,payload:{green:'unobserved',observations:[]}}));
 assert.throws(()=>validateTypedResult(root,{role:'implementer'},{schemaVersion:2,candidate:revision,payload:{green:'observed',observations:[]}}));
});


import {managedReview} from './fixtures/managed-review.mjs';
import {milestoneQualityFixture} from './fixtures/milestones.mjs';
import {verifyMilestoneQuality} from '../scripts/milestone-quality.mjs';
import {saveRequirementsRevision,immutableJson} from '../scripts/requirements-evidence.mjs';
import {proof,repoJson} from '../scripts/repo-evidence.mjs';
import {validateIncorporation,verifyIndependentReview} from '../../spin/scripts/delegation-domain-receipt.mjs';

test('milestone writer preserves verified findings through stage advance and idempotent incorporation',async t=>{
 const f=await milestoneQualityFixture(t,{stage:'review'}),s=f.state();
 const findings=[{id:'auth1',lens:'security',summary:'Confirm export authorization',blocking:false,evidence:[f.revision]}];
 const review=await managedReview(f.root,{work:{kind:'milestone',milestoneId:'M1'},stage:'review',domain:'overdrive',lens:'security',findings});
 const input=f.input('managed-quality',{...f.evidence,delegatedResults:[review.result]});
 await assert.rejects(verifyMilestoneQuality(f.root,'M1',input),/source finding/i);
 const previous=repoJson(f.root,input.findings.path);
 input.findings=await immutableJson(f.root,'.hamon/evidence/managed-findings.json',{...previous,findings:[
  {id:'auth1',sourceResult:review.result,blocking:false,disposition:'disproved',reference:'Owner-reviewed access control evidence'}]});
 const substituted=await immutableJson(f.root,'.hamon/evidence/substituted-finding.json',{...previous,findings:[
  ...repoJson(f.root,input.findings.path).findings,{id:'fabricated',sourceResult:f.revision,blocking:false,disposition:'open'}]});
 await assert.rejects(verifyMilestoneQuality(f.root,'M1',{...input,findings:substituted}),/source finding/i);
 const saved=await verifyMilestoneQuality(f.root,'M1',input);
 assert.equal(f.state().stage,'quality');assert.notEqual(f.stateProof().sha256,review.assignment.scope.checkpoint.sha256);
 assert.equal((await verifyMilestoneQuality(f.root,'M1',input)).reused,true);
 const {migrateStorage}=await import('../scripts/workspace-migrate.mjs');
 const {canonicalWorkspacePath}=await import('../scripts/workspace-paths.mjs');
 const {verifyProof}=await import('../scripts/repo-evidence.mjs');
 const retainedBytes=verifyProof(f.root,review.result);
 assert.equal((await migrateStorage(f.root)).status,'migrated');
 const aliasResult=proof(f.root,canonicalWorkspacePath(review.result.path));
 assert.deepEqual(verifyProof(f.root,aliasResult),retainedBytes);
 const receipt=proof(f.root,canonicalWorkspacePath(saved.domainReceipt.path));
 assert.deepEqual(validateIncorporation(f.root,review.assignment,aliasResult,receipt,review.verified),receipt);
 assert.throws(()=>validateIncorporation(f.root,review.assignment,f.revision,receipt,review.verified),/verified source/i);
 assert.throws(()=>validateIncorporation(f.root,review.assignment,review.result,input.findings,review.verified),/canonical/i);
 const incorporated=await review.advance('incorporated',{domainReceipt:receipt});
 assert.deepEqual(incorporated.domainReceipt,receipt);
 const {recordAssignmentEvent}=await import('../../spin/scripts/delegation.mjs');
 assert.deepEqual(await recordAssignmentEvent(f.root,review.assignment,incorporated.payload),incorporated);
 assert.equal(s.stage,'review');
});
test('Hamon revision writer retains source findings and a separate native-bound receipt',async t=>{
 const f=await requirementsFixture(t,{accepted:false}),findings=[{id:'dates',lens:'requirements',summary:'Clarify date range',blocking:false,evidence:[f.revision]}];
 const review=await managedReview(f.root,{work:{kind:'requirements',revision:f.revision},stage:'review',domain:'hamon',lens:'requirements',findings});
 const {acceptRequirements}=await import('../scripts/requirements-evidence.mjs');
 await assert.rejects(acceptRequirements(f.root,f.revision,{by:'Owner',reference:'Owner acceptance'}),/source finding/i);
 const model={...f.model,revision:'R2',supersedes:f.revision,delegatedResults:[review.result]};
 await assert.rejects(saveRequirementsRevision(f.root,model),/source finding/i);
 model.reviewFindings=[{id:'dates',sourceResult:review.result,blocking:false,disposition:'fixed',reference:'Criterion now defines the inclusive end'}];
 const revision=await saveRequirementsRevision(f.root,model),receipt=proof(f.root,revision.path.replace(/requirements\.json$/,'delegation.json'));
 await review.advance('incorporated',{domainReceipt:receipt});
 assert.deepEqual(await saveRequirementsRevision(f.root,model),revision);
 assert.throws(()=>verifyIndependentReview(f.root,{...review.assignment,independentOf:review.result},{workerId:'different'}),/independent/i);
});

test('verifier result binds command, exact run, termination and approved case denominator',async t=>{
 const {approvedMilestoneFixture,observeMilestoneTask}=await import('./fixtures/milestones.mjs');
 const {startMilestoneTask}=await import('../scripts/milestone-execution.mjs');
 const {resolveWorkerScope}=await import('../scripts/worker-scope.mjs');
 const f=await approvedMilestoneFixture(t);
 await startMilestoneTask(f.root,'M1','T1',{requestId:'start',expected:f.stateProof().sha256,blueprint:f.blueprint});
 const scope=resolveWorkerScope(f.root,{work:{kind:'milestone',milestoneId:'M1',taskId:'T1'},stage:'implementation'});
 const id=f.planInput.tddPolicy.caseAssertions[0].caseId;
 const observation=await observeMilestoneTask(f,'red',{run:'fixture-run-1',testResults:{cases:[{id,outcome:'failed'}]}});
 const data=repoJson(f.root,observation.path),a={role:'verifier',scope};
 const check={observation,checkId:data.checkId,command:data.command,run:data.run,exitCode:data.exitCode,counts:{passed:0,failed:1,skipped:0,total:1}};
 const result=entry=>({schemaVersion:2,candidate:data.candidate,payload:{checks:[entry],limitations:[]}});
 validateTypedResult(f.root,a,result(check));
 for(const change of [{run:'other'},{command:'true'},{exitCode:0},{counts:{passed:1,failed:0,skipped:0,total:1}}])
  assert.throws(()=>validateTypedResult(f.root,a,result({...check,...change})));
 const incomplete=await observeMilestoneTask(f,'red',{run:data.run,testResults:{cases:[]}});
 assert.throws(()=>validateTypedResult(f.root,a,result({...check,observation:incomplete,counts:{passed:0,failed:0,skipped:0,total:0}})),/denominator/);
});
test('milestone-wide verifier consumes complete approved milestone-checks evidence',async t=>{
 const f=await milestoneQualityFixture(t,{stage:'review'}),s=f.state();
 const doc=repoJson(f.root,f.evidence.checks.path);
 doc.checks[0].run='fixture-final-run';
 const observation=await immutableJson(f.root,'.hamon/evidence/final-managed-checks.json',doc),row=doc.checks[0];
 const scope={kind:'milestone',milestoneId:'M1',taskSet:s.taskSet,plan:s.governing.plan},a={role:'verifier',scope};
 const check={observation,checkId:row.id,command:row.command,run:row.run,exitCode:row.exitCode,counts:{passed:1,failed:0,skipped:0,total:1}};
 const result={schemaVersion:2,candidate:s.candidate,payload:{checks:[check],limitations:[]}};
 validateTypedResult(f.root,a,result);
 assert.throws(()=>validateTypedResult(f.root,a,{...result,candidate:f.planInput.inventory}),/candidate|scope/i);
});

test('independent review assesses an actual verified author artifact under fresh distinct identity',async t=>{
 const f=await requirementsFixture(t,{accepted:false}),work={kind:'requirements',revision:f.revision};
 const body={...f.model,revision:'R2',supersedes:f.revision},proposal=await immutableJson(f.root,'proposal.json',body);
 const author=await managedReview(f.root,{work,id:'author',role:'author',stage:'specify',domain:'hamon',proposals:[proposal]});
 const review={work,id:'independent',stage:'review',domain:'hamon',lens:'requirements',findings:[],independentOf:author.result};
 await assert.rejects(managedReview(f.root,{...review,id:'wrongtarget'}),/author.*artifact|proposal.*target/i);
 const saved=await saveRequirementsRevision(f.root,{...body,delegatedResults:[author.result]});
 const {requirementsDelegationReceipt}=await import('../scripts/requirements-evidence.mjs');
 await author.advance('incorporated',{domainReceipt:requirementsDelegationReceipt(f.root,saved)});
 const second=await managedReview(f.root,{...review,work:{kind:'requirements',revision:saved}});
 assert.equal(second.verified.state,'verified');
 assert.throws(()=>verifyIndependentReview(f.root,second.assignment,{workerId:'child-author'}),/independent/i);
 const decision={by:'Owner',reference:'Owner accepts this reviewed revision',delegatedResults:[second.result]};
 const {acceptRequirements}=await import('../scripts/requirements-evidence.mjs');
 const acceptance=await acceptRequirements(f.root,saved,decision);
 await second.advance('incorporated',{domainReceipt:acceptance.acceptance});
 assert.deepEqual(await acceptRequirements(f.root,saved,decision),acceptance);
});

test('observed implementer GREEN requires approved named outcomes and the exact canonical task result',async t=>{
 const {approvedMilestoneFixture,observeMilestoneTask}=await import('./fixtures/milestones.mjs');
 const {startMilestoneTask,recordMilestoneRed,recordMilestoneGreen}=await import('../scripts/milestone-execution.mjs');
 const {writeFileSync}=await import('node:fs'),{join}=await import('node:path');
 const f=await approvedMilestoneFixture(t),input=id=>({expected:f.stateProof().sha256,requestId:id});
 await startMilestoneTask(f.root,'M1','T1',{...input('start'),blueprint:f.blueprint});
 await recordMilestoneRed(f.root,'M1','T1',{...input('red'),observation:await observeMilestoneTask(f,'red')});
 const id=f.planInput.tddPolicy.caseAssertions[0].caseId;
 let observation,substitute,assignment;
 const managed=await managedReview(f.root,{work:{kind:'milestone',milestoneId:'M1',taskId:'T1'},id:'writer',domain:'overdrive',stage:'implementation',role:'implementer',
  async implement(a){
   assignment=a;
   writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true;\n');
   observation=await observeMilestoneTask(f,'green',{testResults:{cases:[{id,outcome:'passed'}]},run:'actual'});
   const doc=repoJson(f.root,observation.path);
   substitute=await immutableJson(f.root,'.hamon/evidence/other-green.json',{...doc,run:'substitute'});
   return {candidate:doc.candidate,payload:{green:'observed',observations:[observation]}};
  }});
 const doc=repoJson(f.root,observation.path);
 for(const [label,rows] of [['absent',[]],['failed',[{id,outcome:'failed'}]],['skipped',[{id,outcome:'skipped'}]]]){
  const invalid=await immutableJson(f.root,'.hamon/evidence/invalid-'+label+'.json',{...doc,testResults:{cases:rows}});
  assert.throws(()=>validateTypedResult(f.root,assignment,{schemaVersion:2,candidate:doc.candidate,payload:{green:'observed',observations:[invalid]}}),/test|passed|case/i);
 }
 const request={...input('green'),observation:substitute,delegatedResults:[managed.result]};
 await assert.rejects(recordMilestoneGreen(f.root,'M1','T1',request),/observ|consume|canonical/i);
 const saved=await recordMilestoneGreen(f.root,'M1','T1',{...request,observation});
 await managed.advance('incorporated',{domainReceipt:saved.domainReceipt});
});

test('an unobserved implementer candidate can use an independently run canonical GREEN',async t=>{
 const {approvedMilestoneFixture,observeMilestoneTask}=await import('./fixtures/milestones.mjs');
 const {startMilestoneTask,recordMilestoneRed,recordMilestoneGreen}=await import('../scripts/milestone-execution.mjs');
 const {captureLocalCandidate,verifyLocalCandidate}=await import('../scripts/local-candidate.mjs');
 const {writeFileSync}=await import('node:fs'),{join}=await import('node:path');
 const f=await approvedMilestoneFixture(t),input=id=>({expected:f.stateProof().sha256,requestId:id});
 await startMilestoneTask(f.root,'M1','T1',{...input('start'),blueprint:f.blueprint});
 await recordMilestoneRed(f.root,'M1','T1',{...input('red'),observation:await observeMilestoneTask(f,'red')});
 const managed=await managedReview(f.root,{work:{kind:'milestone',milestoneId:'M1',taskId:'T1'},id:'candidate-only',domain:'overdrive',stage:'implementation',role:'implementer',
  async implement(){
   writeFileSync(join(f.root,'src/report.mjs'),'export const inclusive=true;\n');
   const initial=verifyLocalCandidate(f.root,f.planInput.inventory);
   const candidate=await captureLocalCandidate(f.root,{scope:f.planInput.scope,inventory:initial.manifest.inventory});
   return {candidate,payload:{green:'unobserved',observations:[]}};
  }});
 const observation=await observeMilestoneTask(f,'green');
 const canonical=await recordMilestoneGreen(f.root,'M1','T1',{...input('direct-green'),observation,delegatedResults:[managed.result]});
 await managed.advance('incorporated',{domainReceipt:canonical.domainReceipt});
});

test('cloud review returns the exact digest-only independence target from the approved dispatch',async t=>{
 const f=await requirementsFixture(t,{accepted:false}),work={kind:'requirements',revision:f.revision};
 const {readFileSync,writeFileSync}=await import('node:fs'),{join}=await import('node:path');
 const body={...f.model,revision:'R2',supersedes:f.revision},proposal=await immutableJson(f.root,'cloud-proposal.json',body);
 const author=await managedReview(f.root,{work,id:'author',role:'author',stage:'specify',domain:'hamon',proposals:[proposal]});
 const route={mode:'cloud',harness:'codex',provider:'fixture',model:'fixture',endpoint:'https://fixture.invalid/v1'};
 writeFileSync(join(f.root,'.overdrive/context-policy.json'),JSON.stringify({schemaVersion:1,cloud:[{role:'reviewer',...route,maxInputBytes:100000,sources:[]}]}));
 const instructions=['skills/hamon-review/SKILL.md','skills/hamon/references/requirements.md','skills/spin/references/guardrails.md','skills/spin/references/delegation-contracts.md'];
 const saved=await saveRequirementsRevision(f.root,{...body,delegatedResults:[author.result]});
 const request={id:'cloud-review',role:'reviewer',domain:'hamon',action:'read',stage:'review',work:{...work,revision:saved},route,skills:['hamon-review'],lenses:['requirements'],sources:[],
  assignment:['Review',...instructions.map(path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8'))].join('\n'),stop:'Return findings',maxInputBytes:100000,independentOf:author.result};
 const {prepareDelegation,verifyDelegationResult}=await import('../../spin/scripts/delegation.mjs');
 const {sendContext}=await import('../scripts/worker-context.mjs');
 const {assignment,context}=prepareDelegation(f.root,request);
 const delivered=await sendContext(f.root,request,context.preview,async (_url,options)=>{
  const sent=JSON.parse(JSON.parse(options.body).messages[0].content);
  assert.deepEqual(sent.terms.independentOf,{sha256:author.result.sha256,context:'fresh'});
  return {ok:true,json:async()=>({model:route.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({assessedLenses:sent.terms.lenses,findings:[],limitations:[],independentOf:sent.terms.independentOf})}}]})};
 });
 assert.equal(delivered.outcome,'completed');
 const result={schemaVersion:2,assignmentId:assignment.id,assignmentSha256:assignment.sha256,outcome:'completed',workerId:'cloud-reader',summary:'Review complete',evidence:[],payload:JSON.parse(delivered.response)};
 assert.equal(verifyDelegationResult(f.root,assignment,result).nativeExecution,'unverified');
 assert.throws(()=>verifyIndependentReview(f.root,assignment,result),/independent/i);
 const selected=prepareDelegation(f.root,{...request,executor:{context:'fresh',scope:'local',worker:'reviewer',backend:'native',version:'fixture'}}).assignment;
 const selectedResult={...result,assignmentSha256:selected.sha256};
 verifyDelegationResult(f.root,selected,selectedResult);
 verifyIndependentReview(f.root,selected,selectedResult);
 for(const independentOf of [author.result,{...result.payload.independentOf,context:'fork'},{...result.payload.independentOf,sha256:'0'.repeat(64)},{...result.payload.independentOf,path:author.result.path}]){
  assert.throws(()=>verifyDelegationResult(f.root,assignment,{...result,payload:{...result.payload,independentOf}}),/independen/i);
 }
 assert.throws(()=>validateTypedResult(f.root,{...assignment,route:{mode:'local'}},result),/independen/i);
});

import {cpSync,mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {storageAbsolute} from '../scripts/workspace-paths.mjs';
import {acceptRequirements} from '../scripts/requirements-evidence.mjs';
import {inspectAssignment,recordAssignmentEvent} from '../../spin/scripts/delegation.mjs';
import {verifyDelegatedEdit} from '../../spin/scripts/delegation-writer.mjs';

test('copied completed review remains inspectable and permits local preparation, direct edits and acceptance',async t=>{
 const f=await requirementsFixture(t,{accepted:false});
 const spec={work:{kind:'requirements',revision:f.revision},stage:'review',domain:'hamon',lens:'requirements'};
 const review=await managedReview(f.root,{...spec,findings:[{id:'old',lens:'requirements',summary:'Earlier checkout',blocking:false,evidence:[f.revision]}]});
 const model={...f.model,revision:'R2',supersedes:f.revision,delegatedResults:[review.result],reviewFindings:[{id:'old',sourceResult:review.result,blocking:false,disposition:'fixed',reference:'owner'}]};
 const revision=await saveRequirementsRevision(f.root,model);
 await review.advance('incorporated',{domainReceipt:proof(f.root,revision.path.replace(/requirements\.json$/,'delegation.json'))});
 const copy=mkdtempSync(join(tmpdir(),'copy-'));t.after(()=>rmSync(copy,{recursive:true,force:true}));cpSync(f.root,copy,{recursive:true});
 assert.equal(inspectAssignment(copy,review.assignment).head.state,'incorporated');
 assert.deepEqual(readFileSync(storageAbsolute(copy,review.result.path)),readFileSync(storageAbsolute(f.root,review.result.path)));
 assert.doesNotThrow(()=>verifyDelegatedEdit(copy,{}, {paths:['local.txt']}));
 await assert.rejects(recordAssignmentEvent(copy,review.assignment,{}),/another worktree/);
 await assert.rejects(acceptRequirements(copy,f.revision,{by:'Owner',reference:'local',delegatedResults:[review.result]}),/worktree|verified source/);
 await managedReview(copy,{...spec,id:'local',findings:[]});
 assert.ok((await acceptRequirements(copy,f.revision,{by:'Owner',reference:'local'})).acceptance);
});

for(const scenario of ['cancel','finding','published'])test('crash recovery rechecks publication ordering '+scenario,async t=>{
 const f=await milestoneQualityFixture(t,{stage:'review'});
 const spec={work:{kind:'milestone',milestoneId:'M1'},stage:'review',domain:'overdrive',lens:'security'};
 const review=await managedReview(f.root,{...spec,findings:[]});
 const input=f.input('interrupted',{...f.evidence,delegatedResults:[review.result]});
 const target=storageAbsolute(f.root,'.hamon/delivery/milestones/M1.json');
 const module=new URL('../scripts/milestone-quality.mjs',import.meta.url).href;
 const child=spawnSync(process.execPath,['--input-type=module','-e',`
  import fs from 'node:fs/promises';
  import {syncBuiltinESMExports} from 'node:module';
  const rename=fs.rename;
  fs.rename=async(...args)=>{
   if(args[1]===process.argv[1]){
    if(process.argv[2]==='published')await rename(...args);
    process.stderr.write('interrupted canonical rename '+process.argv[2]+'\\n');process.exit(77);
   }
   return rename(...args);
  };
  syncBuiltinESMExports();
  const {verifyMilestoneQuality}=await import(process.argv[3]);
  await verifyMilestoneQuality(process.cwd(),'M1',JSON.parse(process.argv[4]));
 `,target,scenario,module,JSON.stringify(input)],{cwd:f.root,encoding:'utf8'});
 assert.equal(child.status,77,child.stderr);t.diagnostic(child.stderr.trim());
 if(scenario==='finding')await managedReview(f.root,{...spec,id:'later',findings:[{id:'late',lens:'security',summary:'New finding',blocking:true,evidence:[f.revision]}]});
 else await review.advance('cancel-requested',{decision:{by:'owner',reason:'Stopped',reference:'cancel'}});
 if(scenario==='published')assert.equal((await verifyMilestoneQuality(f.root,'M1',input)).reused,true);
 else {
  await assert.rejects(verifyMilestoneQuality(f.root,'M1',input),/verified delegation|source finding|cancel/i);
  assert.equal(f.stateProof().sha256,input.expected);
 }
});

test('legacy workspace prepare ignores runtime projection and reports an already tracked copy',async t=>{
 const {root}=await requirementsFixture(t,{accepted:false});
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
 git('init','-q','--template=');
 const projection='.overdrive/runtime/delegated-writer.json';
 mkdirSync(join(root,'.overdrive/runtime'),{recursive:true});writeFileSync(join(root,projection),'{}');
 const script=fileURLToPath(new URL('../../spin-workspace-setup/scripts/workspace.mjs',import.meta.url));
 const prepare=()=>JSON.parse(execFileSync(process.execPath,[script,'prepare'],{cwd:root,encoding:'utf8'}));
 prepare();assert.equal(git('check-ignore','--',projection).trim(),projection);
 git('add','-f','--',projection);assert.ok(prepare().tracked.includes(projection));
});

for(const operation of ['revision','acceptance'])test('Hamon '+operation+' holds lifecycle ordering through async canonical write',async t=>{
 const f=await requirementsFixture(t,{accepted:false});
 const review=await managedReview(f.root,{work:{kind:'requirements',revision:f.revision},stage:'review',domain:'hamon',lens:'requirements',findings:[]});
 const model={...f.model,revision:'R2',supersedes:f.revision,delegatedResults:[review.result]};
 const decision={by:'Owner',reference:'decision',delegatedResults:[review.result]};
 const target=operation==='revision'?storageAbsolute(f.root,'.hamon/requirements/csv/R2/requirements.json'):storageAbsolute(f.root,f.revision.path.replace(/requirements\.json$/,'acceptance.json'));
 const {default:fs}=await import('node:fs/promises');
 const {syncBuiltinESMExports}=await import('node:module');
 const original=fs.link,errors=[];
 fs.link=async(...args)=>{
  if(args[1]===target){
   try{await review.advance('cancel-requested',{decision:{by:'owner',reason:'Stopped',reference:'cancel'}});errors.push('accepted');}
   catch(error){errors.push(error.message);}
  }
  return original(...args);
 };
 syncBuiltinESMExports();
 try{
  const publish=()=>operation==='revision'?saveRequirementsRevision(f.root,model):acceptRequirements(f.root,f.revision,decision);
  const published=await publish();
  assert.equal(errors.length,1);assert.match(errors[0],/in progress/);
  await review.advance('cancel-requested',{decision:{by:'owner',reason:'Stopped',reference:'cancel'}});
  assert.deepEqual(await publish(),published);
 }finally{fs.link=original;syncBuiltinESMExports();}
});

test('copied milestone carries published finding links into a quality decision but cannot introduce a foreign link',async t=>{
 const f=await milestoneQualityFixture(t,{stage:'review',qualityDecisionBy:'Owner'});
 const review=await managedReview(f.root,{work:{kind:'milestone',milestoneId:'M1'},stage:'review',domain:'overdrive',lens:'security',
  findings:[{id:'auth',lens:'security',summary:'Check report access',blocking:false,evidence:[f.revision]}]});
 const row={id:'auth',sourceResult:review.result,blocking:false,disposition:'disproved',reference:'Reviewed permissions'};
 const findings=await immutableJson(f.root,'.hamon/evidence/linked-review.json',{...repoJson(f.root,f.evidence.findings.path),findings:[row]});
 const quality=f.input('publish-linked',{...f.evidence,findings});
 function copy(){
  const path=mkdtempSync(join(tmpdir(),'copied-milestone-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));cpSync(f.root,path,{recursive:true});
  return path;
 }
 const unpublished=copy();
 await assert.rejects(verifyMilestoneQuality(unpublished,'M1',quality),/source finding/);
 await verifyMilestoneQuality(f.root,'M1',{...quality,delegatedResults:[review.result]});
 await review.advance('cancel-requested',{decision:{by:'Owner',reason:'Stopped',reference:'cancel'}});
 const published=copy();
 const {recordMilestoneQualityDecision}=await import('../scripts/milestone-quality.mjs');
 const decision=f.input('quality-owner',{by:'Owner',reference:'Reviewed',candidate:f.state().candidate,outcome:'approved'});
 assert.ok((await recordMilestoneQualityDecision(f.root,'M1',decision)).artifact);
 assert.ok((await recordMilestoneQualityDecision(published,'M1',decision)).artifact);
 assert.deepEqual(repoJson(published,findings.path).findings,[row]);
});

for(const writer of ['revision','acceptance','quality'])for(const explicit of [false,true])for(const style of ['direct','consolidated'])
 test('publication verifies '+writer+' '+(explicit?'explicit':'implicit')+' '+style+' finding sources',async t=>{
 const milestone=writer==='quality';
 const f=milestone?await milestoneQualityFixture(t,{stage:'review'}):await requirementsFixture(t,{accepted:false});
 const path='.overdrive/review-notes.txt',note=join(f.root,path);
 writeFileSync(note,'Review notes');
 const review=await managedReview(f.root,{work:milestone?{kind:'milestone',milestoneId:'M1'}:{kind:'requirements',revision:f.revision},
  stage:'review',domain:milestone?'overdrive':'hamon',lens:milestone?'security':'requirements',sources:[{path}],
  findings:[{id:'dates',lens:milestone?'security':'requirements',summary:'Check date range',blocking:false,evidence:[f.revision]}]});
 const link=style==='direct'?{id:'dates',sourceResult:review.result}:{id:'combined',sourceFindings:[{id:'dates',result:review.result}]};
 const links={...(explicit?{delegatedResults:[review.result]}:{}),reviewFindings:[
  {...link,blocking:false,disposition:'disproved',reference:'Range checked'}]};
 const {acceptRequirements,requirementsDelegationReceipt}=await import('../scripts/requirements-evidence.mjs');
 let publish,receipt;
 if(milestone){
  const findings=await immutableJson(f.root,'.hamon/evidence/notes-findings.json',{...repoJson(f.root,f.evidence.findings.path),findings:links.reviewFindings});
  const input=f.input('notes-quality',{...f.evidence,findings,...(explicit?{delegatedResults:[review.result]}:{})});
  publish=()=>verifyMilestoneQuality(f.root,'M1',input);receipt=saved=>saved.domainReceipt;
 }else if(writer==='revision'){
  publish=()=>saveRequirementsRevision(f.root,{...f.model,revision:'R2',supersedes:f.revision,...links});
  receipt=saved=>requirementsDelegationReceipt(f.root,saved);
 }else{
  publish=()=>acceptRequirements(f.root,f.revision,{by:'Owner',reference:'Reviewed',...links});receipt=saved=>saved.acceptance;
 }
 writeFileSync(note,'Changed notes');
 await assert.rejects(publish(),/stale|changed|digest|proof|source/i);
 writeFileSync(note,'Review notes');
 const saved=await publish(),domainReceipt=receipt(saved);
 assert.ok(domainReceipt);await review.advance('incorporated',{domainReceipt});
 writeFileSync(note,'Later edits');
 assert.deepEqual(receipt(await publish()),domainReceipt);
});

test('result reference normalization validates explicit proofs and merges exact implicit aliases',async ()=>{
 const {consumedResults}=await import('../scripts/requirements-evidence.mjs');
 const ref={path:'.overdrive/evidence/notes.json',sha256:'a'.repeat(64)},alias={...ref,path:'.hamon/evidence/notes.json'};
 assert.deepEqual(consumedResults([ref],[alias,ref]),[ref]);
 for(const explicit of [[ref,alias],[null],[{...ref,begin:0}],[{...ref,sha256:'bad'}],{}])
  assert.throws(()=>consumedResults(explicit));
 for(const conflicting of [{...ref,path:'different.json'},{...alias,sha256:'b'.repeat(64)}])
  assert.throws(()=>consumedResults([ref],[conflicting]));
});

test('mutable milestone drift cannot establish publication history for a cancelled finding',async t=>{
 const f=await milestoneQualityFixture(t,{stage:'review',qualityDecisionBy:'Owner'});
 const review=await managedReview(f.root,{work:{kind:'milestone',milestoneId:'M1'},stage:'review',domain:'overdrive',lens:'security',
  findings:[{id:'auth',lens:'security',summary:'Check report access',blocking:false,evidence:[f.revision]}]});
 await review.advance('cancel-requested',{decision:{by:'Owner',reason:'Stopped before Quality',reference:'cancel'}});
 await verifyMilestoneQuality(f.root,'M1',f.input('publish-original',f.evidence));
 const original=f.state(),row={id:'auth',sourceResult:review.result,blocking:false,disposition:'disproved',reference:'Checked'};
 const findings=await immutableJson(f.root,'.hamon/evidence/unpublished-finding.json',{...repoJson(f.root,original.findings.path),findings:[row]});
 const {recordMilestoneQualityDecision}=await import('../scripts/milestone-quality.mjs');
 for(const keepOperation of [true,false]){
  const drifted={...original,findings};
  if(!keepOperation)delete drifted.lastOperation;
  writeFileSync(join(f.root,f.stateProof().path),JSON.stringify(drifted));
  const input=f.input('owner-'+keepOperation,{by:'Owner',reference:'Reviewed',candidate:original.candidate,outcome:'approved'});
  await assert.rejects(recordMilestoneQualityDecision(f.root,'M1',input),/published|source finding|operation|state/i);
 }
});
