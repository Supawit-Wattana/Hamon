import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {requirementsModel} from './fixtures/requirements.mjs';
const checkout=fileURLToPath(new URL('../../../',import.meta.url));
const command='node --test tests/csv.test.mjs';
const testEnv={...process.env};delete testEnv.NODE_TEST_CONTEXT;
const rule={title:'Verify CSV',applies:'Delivery',pass:'Tests and review pass',evidence:'Saved actual results',decider:'Owner',onFail:'Keep stage'};
async function fixture(t,{legacy=false}={}){
 const root=mkdtempSync(join(tmpdir(),'hamon-spin-delivery-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const bundle=join(root,'bundle');
 execFileSync('python3',['-B',join(checkout,'install.py'),'--local','--dest',bundle],{encoding:'utf8',stdio:'pipe'});
 assert.equal(readdirSync(bundle).length,15);
 const write=(path,data)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data));};
 const read=path=>JSON.parse(readFileSync(join(root,path),'utf8'));
 const raw=(script,...args)=>execFileSync(process.execPath,[join(bundle,script),...args],{cwd:root,encoding:'utf8',stdio:'pipe'});
 const node=(script,...args)=>JSON.parse(raw(script,...args));
 const run=(...args)=>node('overdrive/scripts/workflow.mjs',...args);
 const update=(...args)=>node('overdrive/scripts/workspace-review.mjs','update',...args);
 const refresh=()=>raw('overdrive/scripts/workspace-review.mjs');
 const req=(...args)=>node('hamon/scripts/requirements.mjs',...args);
 const spin=(...args)=>node('spin/scripts/exchange.mjs',...args);
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
 git('init','-q','--template=');write('.overdrive/workspace.json',{schemaVersion:2});
 write('src/csv.mjs','export function select(rows, start, end) { return rows; }\n');
 write('scope.json',['src','tests']);
 const model=requirementsModel();write('requirements-input.json',model);
 const revision=req('snapshot','requirements-input.json');
 write('requirement-decision.json',{by:'Owner',reference:'Fixture owner explicitly accepts inclusive UTC dates'});
 const binding=req('accept',revision.path,'requirement-decision.json');
 function road(binding,version){
  const task={id:'T1',title:'CSV dates',summary:'Select inclusive UTC dates',owner:'Owner',priority:'normal',status:'ready',dependencies:[],acceptance:['Include the whole UTC end day','Preserve omitted dates']};
  const roadmap={title:'CSV',summary:'Deliver dates',version,state:'proposed',git:{endpoint:'uncommitted worktree',state:'agreed'},scope:{in:['CSV dates'],out:['deployment']},tasks:[task],decisions:[],gates:{approve:[rule],quality:[{...rule,id:'tests',tasks:['T1'],enforceAt:'implementation-exit'},{...rule,id:'review',tasks:['T1'],enforceAt:'quality-gate'}]}};
  if(binding){roadmap.schemaVersion=1;roadmap.requirements=binding;roadmap.requirementScope={included:['CASE-111111111111'],excluded:[],direction:['DIR-111111111111']};task.requirementLinks=[{requirement:'REQ-111111111111',criteria:['CASE-111111111111'],direction:['DIR-111111111111']}];}
  write('roadmap-input.json',roadmap);const saved=update('roadmap','csv','delivery','roadmap-input.json');
  write('roadmap-decision.json',{by:'Owner',reference:'Fixture exact delivery roadmap accepted',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256});
  const acceptance=run('roadmap-accept',saved.artifact.path,'roadmap-decision.json').acceptance;
  return {roadmap:read(acceptance.path),acceptance};
 }
 const accepted=road(legacy?undefined:binding,'R1');
 function plan(roadmap,binding,id){
  const record={schemaVersion:6,task:'T1',roadmap,inventory:run('capture','scope.json'),plan:{id,scope:['src','tests'],adoptPreexisting:['src/csv.mjs'],endpoint:'uncommitted worktree',endpointKind:'worktree',...(binding?{requirements:binding}:{requirementsMode:'legacy-roadmap'})},quality:{checks:['tests','review'],verifiers:{tests:{command},review:{reviewer:'Owner'}},testPaths:['tests'],productionPaths:['src'],decisionBy:'Owner',red:{command,assertions:{CSV_END:{path:'tests/csv.test.mjs',expected:id==='P2'?'a':'a,b'}}}}};
  write('plan-input.json',{expected:null,document:[{heading:'Behavior',body:(id==='P2'?'Exclude the UTC end date':'Include the UTC end day')+' and preserve omitted dates. RED CSV_END expects '+(id==='P2'?'a':'a,b')+'. Endpoint: uncommitted worktree.'}],record});
  const saved=update('plan','plan-input.json');
  write('plan-decision.json',{by:'Owner',reference:'Fixture exact scope, assertions and endpoint approved',sha256:saved.source.sha256,roadmapSha256:roadmap.source.sha256,termsSha256:saved.termsSha256});
  run('plan-approve',saved.path,'plan-decision.json');
  return {path:saved.path,record:read(saved.path)};
 }
 const planned=plan(accepted.roadmap,legacy?undefined:binding,'P1');
 let record=planned.record;const workflow=planned.path;
 const checkpoint=values=>write('.overdrive/tasks/T1.md','```overdrive-checkpoint\n'+JSON.stringify({schemaVersion:legacy?3:4,stage:'implementation',status:'in-progress',workflow,...(!legacy?{requirements:binding,spinHolds:[]}:{}),...values})+'\n```\n');
 const map={task:'T1',plan:'P1',workflow,title:'CSV',summary:'Filter rows by UTC dates',nodes:[{id:'csv',kind:'component',title:'CSV',summary:'CSV selection'},{id:'src',kind:'file',component:'csv',path:'src/csv.mjs',title:'CSV selection',summary:'Apply boundaries'}],edges:[],entryPoints:['csv'],coverage:['CSV dates']};
 checkpoint({});write('map.json',map);
 const output=raw('overdrive-review/scripts/build-architecture.mjs','--implementation','map.json');
 const mapPath=/ at .*?(\.overdrive\/evidence\/architecture-review\/[^\n]+\/index\.html)/.exec(output)[1];
 record.architecture={implementation:run('proof',mapPath)};write(workflow,record);checkpoint({});refresh();
 assert.equal(run('approval',workflow).task,'T1');
 function ask(id='EX-111111111111',overrides={}){
  write('request.json',{schemaVersion:1,id,kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Confirm inclusive UTC end date',rationale:'Boundary test needs exact intent',expectedResponse:'Existing intent or proposed amendment',requirements:binding,requirementIds:['REQ-111111111111'],criterionIds:['CASE-111111111111'],directionIds:['DIR-111111111111'],origin:{task:'T1',stage:'implementation',workflow:run('proof',workflow)},affectedTasks:['T1'],blocking:true,...overrides});
  return spin('ask','request.json');
 }
 return {root,bundle,write,read,raw,node,run,refresh,req,spin,git,model,binding,revision,record,workflow,checkpoint,map,road,plan,ask,roadmapAcceptance:accepted.acceptance};
}

test('clear CSV handoff completes real test-first worktree delivery without a commit',async t=>{
 const f=await fixture(t);
 f.write('tests/csv.test.mjs',`import assert from 'node:assert/strict';\nimport {test} from 'node:test';\nimport {select} from '../src/csv.mjs';\nconst rows=[{id:'before',date:'2026-12-08T23:59:59Z'},{id:'a',date:'2026-12-09T00:00:00Z'},{id:'b',date:'2026-12-10T23:59:59Z'},{id:'after',date:'2026-12-11T00:00:00Z'}];\ntest('CSV_END',()=>assert.equal(select(rows,'2026-12-09','2026-12-10').map(r=>r.id).join(','),'a,b'));\ntest('CSV_OMITTED',()=>assert.deepEqual(select(rows),rows));\n`);
 const red=spawnSync(process.execPath,['--test','tests/csv.test.mjs'],{cwd:f.root,encoding:'utf8',env:testEnv});assert.equal(red.status,1,red.stdout+red.stderr);assert.match(red.stdout,/CSV_END/);assert.match(red.stdout,/before,a,b,after/);
 const testPath='tests/csv.test.mjs';const test_sha256={[testPath]:f.run('proof',testPath).sha256};const test_blobs={[testPath]:f.git('hash-object',testPath)};
 const redPath='.overdrive/evidence/workflow/T1-red.json';
 f.write(redPath,{base:f.record.inventory.base,command,outcome:'failed',exitCode:red.status,result:red.stdout+red.stderr,test_sha256,test_blobs,failure:{kind:'assertion',id:'CSV_END',path:testPath,expected:'a,b',actual:'before,a,b,after'}});
 f.record.red={plan:'P1',planSha256:f.record.plan.source.sha256,termsSha256:f.record.plan.approval.termsSha256,assertionId:'CSV_END',command,evidence:redPath,source:f.run('proof',redPath),test_sha256,test_blobs};f.write(f.workflow,f.record);
 f.write('src/csv.mjs',`export function select(rows,start,end) { return rows.filter(row=>(!start||row.date>=start+'T00:00:00Z')&&(!end||row.date<=end+'T23:59:59Z')); }\n`);
 const green=spawnSync(process.execPath,['--test','tests/csv.test.mjs'],{cwd:f.root,encoding:'utf8',env:testEnv});assert.equal(green.status,0,green.stdout+green.stderr);assert.match(green.stdout,/pass 2/);
 const {digest:candidate}=f.run('candidate',f.workflow);
 const checksPath='.overdrive/evidence/workflow/T1-checks.json';
 const checks=[{id:'tests',candidate,outcome:'passed',reference:'.overdrive/evidence/workflow/T1-green.json'},{id:'review',candidate,outcome:'passed',reference:'.overdrive/evidence/workflow/T1-review.json'}];
 f.write(checks[0].reference,{...checks[0],command,exitCode:green.status,result:green.stdout+green.stderr});
 // Fixture reviewer explicitly compares the actual implementation with both accepted criteria.
 const code=readFileSync(join(f.root,'src/csv.mjs'),'utf8');assert.match(code,/!start/);assert.match(code,/!end/);assert.match(code,/23:59:59Z/);
 f.write(checks[1].reference,{...checks[1],reviewer:'Owner',result:'Fixture review: accepted inclusive dates and omitted dates exercised by the two passing tests; uncommitted endpoint confirmed.'});
 f.write(checksPath,checks.map(check=>({...check,source:f.run('proof',check.reference)})));
 f.refresh();assert.equal(f.run('implementation-exit',f.workflow,checksPath).ready,true);
 f.write('map.json',{...f.map,nodes:[...f.map.nodes,{id:'test',kind:'file',component:'csv',path:'tests/csv.test.mjs',title:'Date scenarios',summary:'Include end day and preserve omitted dates'}],changes:[{path:'src/csv.mjs',status:'added'},{path:'tests/csv.test.mjs',status:'added'}]});
 const candidateMap='.overdrive/evidence/architecture-review/T1/candidate/index.html';f.raw('overdrive-review/scripts/build-architecture.mjs','map.json',candidateMap);f.record.architecture.candidate=f.run('proof',candidateMap);f.write(f.workflow,f.record);
 const bound={task:'T1',workflow:f.workflow,candidate,planSha256:f.record.plan.source.sha256,termsSha256:f.record.plan.approval.termsSha256};
 const findingsPath='.overdrive/evidence/workflow/T1-findings.json';f.write(findingsPath,{...bound,findings:[]});const findings=f.run('proof',findingsPath);
 f.checkpoint({stage:'quality',candidate,checks:checksPath,findings});f.refresh();
 assert.throws(()=>f.run('quality',f.workflow,checksPath),/Quality decision/i);
 const decisionPath='.overdrive/evidence/workflow/T1-decision.json';f.write(decisionPath,{...bound,outcome:'approved',by:'Owner',reference:'Fixture owner explicitly approves this exact tested candidate'});const qualityDecision=f.run('proof',decisionPath);
 f.checkpoint({stage:'quality',candidate,checks:checksPath,findings,qualityDecision});f.refresh();assert.equal(f.run('quality',f.workflow,checksPath).ready,true);
 const handoff='.overdrive/evidence/workflow/T1-handoff.json';f.write(handoff,{workflow:f.workflow,checks:checksPath,candidate,findings,qualityDecision});
 f.git('add','src','tests');f.refresh();assert.equal(f.run('pre-commit',f.workflow,checksPath).preCommit,true);
 const late=f.ask('EX-999999999999',{origin:{task:'T1',stage:'quality'},affectedTasks:['T1']});f.refresh();
 assert.throws(()=>f.run('quality',f.workflow,checksPath),/exchange|communication|hold/i);
 assert.throws(()=>f.run('pre-commit',f.workflow,checksPath),/exchange|communication|hold/i);
 assert.throws(()=>f.run('handoff',handoff),/exchange|communication|hold/i);
 f.write('response.json',{schemaVersion:1,id:'ANSWER-999999999999',request:late,disposition:'existing-intent',answer:'Existing accepted UTC intent remains',by:'hamon',reference:'Exact accepted criterion',evidence:[f.revision]});const lateResponse=f.spin('respond','EX-999999999999','response.json');
 f.write('resolution.json',{schemaVersion:1,request:late,response:lateResponse,outcome:'no-change',by:'overdrive',reference:'Reconfirmed accepted intent',reason:'No terms change',evidence:[f.revision]});f.spin('resolve','EX-999999999999','resolution.json');f.refresh();
 assert.equal(f.run('handoff',handoff).completed,true);f.checkpoint({stage:'done',status:'done',candidate,checks:checksPath,findings,qualityDecision,handoff});
 assert.equal(f.run('checkpoint','T1').handoff.state,'verified');assert.deepEqual(f.run('checkpoint').unfinished,[]);
 assert.equal(spawnSync('git',['rev-parse','HEAD'],{cwd:f.root}).status,128);
});

test('timezone clarification resumes the saved implementation and exact requirements',async t=>{
 const f=await fixture(t);const checkpointPath=join(f.root,'.overdrive/tasks/T1.md');const before=readFileSync(checkpointPath);const request=f.ask();
 assert.throws(()=>f.run('approval',f.workflow),/exchange|communication|hold/i);
 f.write('response.json',{schemaVersion:1,id:'ANSWER-111111111111',request,disposition:'existing-intent',answer:'Use the accepted inclusive UTC end day',by:'hamon',reference:'Exact accepted criterion',evidence:[f.revision]});const response=f.spin('respond','EX-111111111111','response.json');
 assert.throws(()=>f.run('approval',f.workflow),/exchange|communication|hold/i);
 f.write('resolution.json',{schemaVersion:1,request,response,outcome:'no-change',by:'overdrive',reference:'Applied existing accepted intent',reason:'Approved assertions already cover UTC',evidence:[f.revision]});f.spin('resolve','EX-111111111111','resolution.json');f.refresh();
 assert.equal(f.run('approval',f.workflow).task,'T1');assert.deepEqual(readFileSync(checkpointPath),before);assert.deepEqual(f.read(f.workflow).plan.requirements,f.binding);
});

test('changed end date requires accepted roadmap and approved plan adoption',async t=>{
 const f=await fixture(t);const request=f.ask('EX-111111111111',{affectedTasks:[]});const amended={...f.model,revision:'R2-222222222222',supersedes:f.revision,requirements:[{...f.model.requirements[0],behavior:'Use an exclusive UTC end date',acceptance:[{id:'CASE-111111111111',text:'Exclude the selected end date'}]}]};f.write('requirements-input.json',amended);const revision=f.req('snapshot','requirements-input.json');
 f.write('response.json',{schemaVersion:1,id:'ANSWER-111111111111',request,disposition:'proposed-change',answer:'Owner may adopt exclusive dates',by:'hamon',reference:'Unaccepted proposal',evidence:[revision],replacement:{revision}});let response=f.spin('respond','EX-111111111111','response.json');
 const resolution=()=>({schemaVersion:1,request,response,outcome:'incorporated',by:'overdrive',reference:'Adopt explicit amendment',reason:'Changed intent requires delivery reapproval',evidence:[]});
 f.write('resolution.json',resolution());assert.throws(()=>f.spin('resolve','EX-111111111111','resolution.json'),/accept/i);
 f.write('requirement-decision.json',{by:'Owner',reference:'Fixture owner accepts exclusive end dates'});const replacement=f.req('accept',revision.path,'requirement-decision.json');
 f.write('response.json',{schemaVersion:1,id:'ANSWER-222222222222',request,previous:response,disposition:'proposed-change',answer:'Exclusive dates now accepted',by:'hamon',reference:'Exact replacement acceptance',evidence:[replacement.acceptance],replacement});response=f.spin('respond','EX-111111111111','response.json');
 f.write('resolution.json',resolution());assert.throws(()=>f.spin('resolve','EX-111111111111','resolution.json'),/adopt|binding/i);
 assert.deepEqual(f.run('checkpoint','T1').task.requirements,f.binding);
 const adopted=f.road(replacement,'R2');const plan=f.plan(adopted.roadmap,replacement,'P2');f.write('resolution.json',{...resolution(),evidence:[adopted.acceptance,f.run('proof',plan.path)]});assert.throws(()=>f.spin('resolve','EX-111111111111','resolution.json'),/adopt|binding/i);f.checkpoint({workflow:plan.path,requirements:replacement,status:'paused',owner:'Owner',next:'Incorporate the approved amendment',blocker:'Changed requirement needs incorporation',recovery:{stage:'plan',rule:'Explicit amendment adoption',condition:'Accepted roadmap and approved plan'},spinHolds:[request]});
 f.write('resolution.json',{...resolution(),evidence:[adopted.acceptance,f.run('proof',plan.path)]});f.spin('resolve','EX-111111111111','resolution.json');
 assert.equal(f.spin('status','EX-111111111111').status,'incorporated');assert.equal(f.run('checkpoint','T1').task.stage,'implementation');assert.deepEqual(f.read(plan.path).plan.requirements,replacement);
});

test('Hamon receives technical impact on a draft without implementation or delivery authority',async t=>{
 const f=await fixture(t);const before=readFileSync(join(f.root,'src/csv.mjs'));f.write('requirements-input.json',{...f.model,revision:'R2-222222222222',supersedes:f.revision});const revision=f.req('snapshot','requirements-input.json');
 const request=f.ask('EX-111111111111',{kind:'feedback',from:'hamon',to:'overdrive',requirements:{revision},origin:{},affectedTasks:[],blocking:false});
 f.write('response.json',{schemaVersion:1,id:'ANSWER-111111111111',request,disposition:'technical-feedback',answer:'UTC boundaries need explicit timestamps; estimate one module and regression tests',by:'overdrive',reference:'Technical assessment only',evidence:[f.run('proof','src/csv.mjs')]});const response=f.spin('respond','EX-111111111111','response.json');
 f.write('resolution.json',{schemaVersion:1,request,response,outcome:'incorporated',by:'hamon',reference:'Discovery uses technical impact',reason:'Retain current draft until owner decides',evidence:[revision]});f.spin('resolve','EX-111111111111','resolution.json');assert.equal(f.req('inspect',revision.path).accepted,false);assert.deepEqual(readFileSync(join(f.root,'src/csv.mjs')),before);assert.deepEqual(f.read(f.workflow).plan.requirements,f.binding);
});

test('legacy task resumes with its unchanged accepted roadmap and no invented requirements',async t=>{
 const f=await fixture(t,{legacy:true});const before=readFileSync(join(f.root,f.workflow));f.refresh();assert.equal(f.run('approval',f.workflow).task,'T1');const status=f.run('checkpoint','T1');assert.equal(status.task.stage,'implementation');assert.equal(status.task.requirements,undefined);assert.equal(f.record.plan.requirementsMode,'legacy-roadmap');assert.deepEqual(readFileSync(join(f.root,f.workflow)),before);
});

test('direction-only holds govern the canonical ready queue and checkpoint writer',async t=>{
 const f=await fixture(t);rmSync(join(f.root,'.overdrive/tasks/T1.md'));
 assert.ok(f.run('checkpoint').ready.includes('T1'));
 const request=f.ask('EX-888888888888',{origin:{},affectedTasks:[],requirementIds:[],criterionIds:[],directionIds:['DIR-111111111111']});
 assert.ok(!f.run('checkpoint').ready.includes('T1'));
 f.write('transition.json',{expected:null,checkpoint:{schemaVersion:4,stage:'groom',status:'in-progress',roadmap:f.roadmapAcceptance,requirements:f.binding,spinHolds:[]}});
 assert.throws(()=>f.run('save-checkpoint','T1','transition.json'),/Spin|exchange|hold/i);
 f.write('transition.json',{expected:null,checkpoint:{schemaVersion:4,stage:'groom',status:'paused',owner:'Owner',next:'Clarify accepted direction',blocker:'Direction question',recovery:{stage:'groom',rule:'Requirement direction',condition:'Owner answers'},roadmap:f.roadmapAcceptance,requirements:f.binding,spinHolds:[request]}});
 assert.equal(f.run('save-checkpoint','T1','transition.json').status,'paused');
});
