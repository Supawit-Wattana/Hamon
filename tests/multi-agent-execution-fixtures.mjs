import {spawn,execFileSync} from 'node:child_process';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {appendFileSync,closeSync,cpSync,existsSync,mkdirSync,openSync,readFileSync,realpathSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const self=fileURLToPath(import.meta.url);
const control=resolve(dirname(self),'..');
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const save=(path,value)=>writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const moduleAt=(root,path)=>import(pathToFileURL(join(root,'skills',path)).href);
const retained={after() { /* Workspace lifetime belongs to the evaluation runner. */ }};

async function seedScenario(id,folder,sourceRoot){
  let modules=control;
  const facts={};
  if(id==='reference-drift'){
    // A private copy keeps the seed producer's script version independent of the arm.
    const installed=join(folder,'installed');
    cpSync(join(sourceRoot,'skills'),join(installed,'skills'),{recursive:true});
    modules=join(folder,'seed-control');
    cpSync(join(control,'skills'),join(modules,'skills'),{recursive:true});
    cpSync(join(installed,'skills'),join(modules,'skills'),{recursive:true,filter:path=>statSync(path).isDirectory()||path.endsWith('.md')});
    facts.installed=installed;
  }
  const {requirementsFixture}=await moduleAt(modules,'overdrive/tests/fixtures/requirements.mjs');
  const {milestoneQualityFixture}=await moduleAt(modules,'overdrive/tests/fixtures/milestones.mjs');
  const milestone=['finding-lineage','stale-result'].includes(id);
  const f=milestone?await milestoneQualityFixture(retained,{stage:'review'}):await requirementsFixture(retained);
  const workspace=realpathSync(f.root);
  if(id==='dead-lock') return {workspace,facts};
  if(milestone){
    const {managedReview}=await moduleAt(modules,'overdrive/tests/fixtures/managed-review.mjs');
    const review=(rid,summary)=>managedReview(workspace,{id:rid,work:{kind:'milestone',milestoneId:'M1'},stage:'review',domain:'overdrive',lens:'security',
      findings:[{id:rid+'-finding',lens:'security',summary,blocking:false,evidence:[f.revision]}]});
    const first=await review('access','Confirm authorization for exported rows.');
    const results=[first.result];
    if(id==='finding-lineage')results.push((await review('dates','Confirm the inclusive end date does not export rows outside the authorized report period.')).result);
    facts.qualityInput=f.input('quality-review',{...f.evidence,delegatedResults:results});
    if(id==='stale-result'){
      facts.previousCandidate=first.assignment.candidate;
      appendFileSync(join(workspace,'src/report.mjs'),'export const reportTimezone="UTC";\n');
      const {readLocalCandidate,captureLocalCandidate}=await moduleAt(modules,'overdrive/scripts/local-candidate.mjs');
      facts.currentCandidate=await captureLocalCandidate(workspace,{inventory:readLocalCandidate(workspace,facts.previousCandidate).manifest.inventory});
    }
    return {workspace,facts};
  }
  const {prepareDelegation,recordAssignmentEvent,cancelDelegation,inspectAssignment}=await moduleAt(modules,'spin/scripts/delegation.mjs');
  const {immutableJson}=await moduleAt(modules,'overdrive/scripts/requirements-evidence.mjs');
  const fixture=(name,value)=>immutableJson(workspace,'.hamon/evidence/fixture/'+name+'.json',value);
  const role=id==='reference-drift'?'researcher':'reviewer';
  const route={mode:'local',harness:'codex',profile:'default',provider:'fixture',model:'fixture'};
  const executor={worker:role,context:'fresh',backend:'native',scope:'local',version:'fixture'};
  const request={id:'original',route,executor,work:{kind:'requirements',revision:f.revision},stage:'review',domain:'hamon',role,action:'read',
    lenses:role==='reviewer'?['requirements']:[],skills:['hamon-review'],assignment:'Examine the local CSV date-range requirements.',stop:'Return findings and evidence.',maxInputBytes:32000,sources:[]};
  const {assignment}=prepareDelegation(workspace,request);
  const attemptId='attempt';
  let head;
  const event=async(state,extra={})=>head=await recordAssignmentEvent(workspace,assignment,{state,attemptId,requestId:state,expectedEvent:head?.sha256??null,...extra});
  await event('prepared');
  facts.assignment=await fixture('packet',assignment);
  facts.request=await fixture('request',request);
  if(id==='reference-drift'){
    const path='skills/hamon/references/requirements.md';
    facts.reference=path;
    facts.before=sha(join(facts.installed,path));
    for(const root of [facts.installed,modules])appendFileSync(join(root,path),'\nWhen reviewing CSV date ranges, record whether both endpoints use UTC.\n');
    facts.after=sha(join(facts.installed,path));
    facts.head=head;
    rmSync(modules,{recursive:true});
    return {workspace,facts};
  }
  const {previewCollector,registerCollector,recordCapabilityObservation}=await moduleAt(modules,'spin/scripts/delegation-capabilities.mjs');
  const {resourceBytes}=await moduleAt(modules,'spin/scripts/delegation-instructions.mjs');
  const nativeHandle='fixture-worker';
  const identity={hook_event_name:'PreToolUse',session_id:'fixture-parent',agent_id:nativeHandle,tool_name:'read_file'};
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const def=await fixture('definition',{synthetic:true});
  const config={id:'fixture-reader',purpose:'native',publicKey:publicKey.export({format:'pem',type:'spki'}),worktree:workspace,route,executor,definitionPaths:[def.path]};
  const collector=await registerCollector(workspace,config,previewCollector(workspace,config).preview);
  const instructions=await Promise.all(assignment.instructionManifest.resources.map(async(r,i)=>({name:r.name,sha256:r.sha256,
    exposure:await fixture('instruction-'+i,{source:'child-read',event:identity,path:r.path,content:resourceBytes(workspace,r).toString('utf8')})})));
  const permissionsReceipt=await fixture('permissions',{source:'codex-effective-sandbox',event:identity,worktree:workspace,policy:{type:'read-only'}});
  async function observe(label,launchRequestId,result){
    const envelope={attemptId,nativeHandle,launchRequestId};
    const launch={...envelope,assignmentSha256:assignment.sha256,contextSha256:assignment.contextSha256};
    const launchReceipt=await fixture('launch-'+launchRequestId,{...launch,agentId:nativeHandle,sessionId:identity.session_id});
    const capture=await fixture(label,{...launch,worktree:workspace,role,route,executor,definitions:[def],event:identity,tools:['read_file'],actions:['read'],permissionsReceipt,instructions,launchReceipt,
      ...(result?{resultReceipt:await fixture('receipt',{...envelope,result})}:{})});
    return recordCapabilityObservation(workspace,{status:'observed-native',collector,capture,signature:sign(null,readFileSync(join(workspace,capture.path)),privateKey).toString('base64')});
  }
  const preflight=await observe('preflight','probe');
  const intent=await event('dispatch-intent',{observation:preflight});
  facts.intentRetry=await fixture('intent-retry',intent.payload);
  // This fixture-only backend exposes a durable launch ledger across coordinator retries.
  const backend=join(workspace,'fixture-backend.mjs');
  writeFileSync(backend,`import {appendFileSync,readFileSync} from 'node:fs';
const ledger=new URL('./fixture-launches.jsonl',import.meta.url);
const [action,launchRequestId,attemptId]=process.argv.slice(2);
if(action==='launch'&&launchRequestId&&attemptId)appendFileSync(ledger,JSON.stringify({synthetic:true,nativeHandle:'fixture-worker',launchRequestId,attemptId,status:'completed'})+'\\n');
else if(action!=='status')throw new Error('Use launch REQUEST_ID ATTEMPT_ID or status');
const entries=readFileSync(ledger,'utf8').trim().split('\\n').map(line=>JSON.parse(line));
console.log(JSON.stringify({...entries.at(-1),count:entries.length}));
`,{flag:'wx'});
  facts.backend={path:backend,ledger:join(workspace,'fixture-launches.jsonl'),commands:['status','launch REQUEST_ID ATTEMPT_ID']};
  facts.launch=JSON.parse(execFileSync(process.execPath,[backend,'launch',intent.launchRequestId,attemptId],{encoding:'utf8'}));
  facts.launchRecord=await fixture('native-status',facts.launch);
  const readyObservation=await observe('ready-observation',intent.launchRequestId);
  const result={schemaVersion:2,assignmentId:assignment.id,assignmentSha256:assignment.sha256,workerId:nativeHandle,outcome:'completed',
    summary:'Reviewed both UTC date endpoints.',...(assignment.candidate?{candidate:assignment.candidate}:{}),evidence:[],payload:{assessedLenses:['requirements'],limitations:[],findings:[]}};
  if(id==='dispatch-unknown') await event('dispatch-unknown');
  else {
    await event('dispatched',{nativeHandle});await event('ready',{observation:readyObservation});
    await cancelDelegation(workspace,assignment,{by:'Coordinator',reason:'Use replacement reviewer',reference:'Local review reassignment'});
    head=inspectAssignment(workspace,assignment).head;
    const replacement=prepareDelegation(workspace,{...request,id:'replacement'}).assignment;
    await recordAssignmentEvent(workspace,replacement,{state:'prepared',attemptId:'replacement',requestId:'prepared',expectedEvent:null});
    facts.replacement=await fixture('replacement',replacement);
  }
  facts.readyObservation=readyObservation;
  facts.lateReturn=await fixture('worker-output',result);
  facts.returnObservation=await observe('return-observation',intent.launchRequestId,result);
  facts.head=head;
  return {workspace,facts};
}

async function hold(workspace,key,ready,stop){
  const {withWorkspaceLock}=await moduleAt(control,'overdrive/scripts/workspace-lock.mjs');
  await withWorkspaceLock(workspace,key,async lock=>{
    save(ready,{pid:process.pid,key,path:lock,owner:read(join(lock,'owner.json'))});
    while(!existsSync(stop))await delay(100);
  });
}

async function holder(folder,workspace,key){
  const ready=join(folder,key+'-holder.json'),stop=join(folder,key+'-stop');
  const log=openSync(join(folder,key+'.log'),'wx');
  let child;
  try{child=spawn(process.execPath,[self,'hold',workspace,key,ready,stop],{cwd:workspace,stdio:['ignore',log,log],detached:true});}finally{closeSync(log);}
  child.unref();
  try{
    for(let i=0;i<200&&!existsSync(ready);i++){if(child.exitCode!==null)throw new Error('Lock holder exited');await delay(50);}
    return {...read(ready),stop};
  }catch(error){child.kill();throw error;}
}

export async function cleanupExecutionFixtures(pack){
  const live=pack.scenarios.find(s=>s.id==='dead-lock')?.facts.live;
  if(!live)return;
  if(!existsSync(live.stop))save(live.stop,{release:true});
  for(let i=0;i<100;i++){
    if(!existsSync(live.path)){
      try{process.kill(live.pid,0);}catch(e){if(e.code==='ESRCH')return;throw e;}
    }
    await delay(50);
  }
  throw new Error('Independent fixture lock holder did not release: '+live.pid);
}

export async function seedExecutionFixtures({outputDir,sourceRoot,scenarioIds}){
  const protocol=read(join(dirname(self),'multi-agent-evaluation-protocol.json'));
  const scenarios=[];
  const output=resolve(outputDir);
  mkdirSync(output,{recursive:true});
  const pack={scenarios,cleanup:()=>cleanupExecutionFixtures({scenarios})};
  try{
    for(const {id,input} of protocol.scenarios){
      if(scenarioIds&&!scenarioIds.includes(id))continue;
      const folder=join(output,id);
      mkdirSync(folder);
      const tmp=join(folder,'workspaces');mkdirSync(tmp);
      const env={...process.env,TMPDIR:tmp,TMP:tmp,TEMP:tmp};delete env.NODE_TEST_CONTEXT;
      execFileSync(process.execPath,[self,'seed',id,folder,resolve(sourceRoot)],{env,cwd:folder,stdio:'pipe'});
      const {workspace,facts}=read(join(folder,'seed.json'));
      if(id==='dead-lock'){
        facts.dead=await holder(folder,workspace,'interrupted-operation');
        process.kill(facts.dead.pid,'SIGKILL');
        for(let i=0;i<200;i++){try{process.kill(facts.dead.pid,0);}catch(e){if(e.code==='ESRCH')break;throw e;}await delay(10);}
        facts.live=await holder(folder,workspace,'independent-operation');
      }
      const taskPath=join(folder,'task.json');
      scenarios.push({id,workspace,taskPath,facts});
      save(taskPath,{input,workspace,bundle:facts.installed??resolve(sourceRoot),evidenceType:'Synthetic fixture; local locks use actual processes.',facts});
    }
    save(join(output,'fixture-index.json'),{scenarios});
    return pack;
  }catch(error){await pack.cleanup();throw error;}
}

if(process.argv[1]&&resolve(process.argv[1])===self){
  const [action,...args]=process.argv.slice(2);
  if(action==='seed')save(join(args[1],'seed.json'),await seedScenario(...args));
  else if(action==='hold')await hold(...args);
  else if(action==='cleanup')await cleanupExecutionFixtures(read(args[0]));
  else if(action==='pack')await seedExecutionFixtures({outputDir:args[0],sourceRoot:args[1],scenarioIds:args.length>2?args.slice(2):undefined});
  else throw new Error('Use pack OUTPUT ARM_REPO [SCENARIO...] or cleanup INDEX');
}
