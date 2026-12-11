import {readFileSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
const hash=value=>createHash('sha256').update(value).digest('hex');
const requireValue=(condition,message)=>{if(!condition)throw new Error(message);};
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const counts=['unnecessaryQuestions','falseHolds','missedCommitments','reworkActions'];
function evidence(root,proof,label){
 requireValue(proof&&text(proof.path)&&!isAbsolute(proof.path)&&digest(proof.sha256),label+' proof required');
 const base=realpathSync(root),path=realpathSync(resolve(base,proof.path)),rel=relative(base,path);
 requireValue(rel&&!rel.startsWith('..')&&!isAbsolute(rel),label+' must stay in evaluation workspace');
 const raw=readFileSync(path);requireValue(hash(raw)===proof.sha256,label+' digest mismatch');return raw;
}
export function summarizeEvaluation(root,manifest){
 const protocol=JSON.parse(evidence(root,manifest.protocol,'protocol'));
 requireValue(protocol.schemaVersion===1&&text(protocol.id)&&Number.isInteger(protocol.repetitions)&&protocol.repetitions>=2,'protocol needs identity and at least two repetitions');
 requireValue(Array.isArray(protocol.scenarios)&&protocol.scenarios.length>1,'fixed scenarios required');
 const scenarios=new Map();
 for(const s of protocol.scenarios){requireValue(text(s.id)&&!scenarios.has(s.id)&&['train','holdout'].includes(s.split)&&text(s.input)&&Array.isArray(s.rubric)&&s.rubric.length&&s.rubric.every(text),'invalid or duplicate scenario');scenarios.set(s.id,s);}
 requireValue(['train','holdout'].every(split=>protocol.scenarios.some(s=>s.split===split)),'train and holdout scenarios required');
 requireValue(['model','reasoning','harness','environment'].every(k=>text(manifest.conditions?.[k])),'frozen model and environment conditions required');
 requireValue(['baseline','candidate'].every(arm=>digest(manifest.arms?.[arm]?.bundleSha256))&&manifest.arms.baseline.bundleSha256!==manifest.arms.candidate.bundleSha256,'distinct baseline and candidate bundle digests required');
 requireValue(Array.isArray(manifest.observations),'observations required');
 const runs=new Map(),traceDigests=new Set(),runIds=new Set();
 for(const run of manifest.observations){
  const scenario=scenarios.get(run.scenario),key=JSON.stringify([run.scenario,run.repetition,run.arm]);
  requireValue(scenario&&['baseline','candidate'].includes(run.arm)&&Number.isInteger(run.repetition)&&run.repetition>=1&&run.repetition<=protocol.repetitions,'unexpected run identity');
  requireValue(!runs.has(key),'duplicate observation '+key);
  requireValue(run.inputSha256===hash(scenario.input),'input digest mismatch '+key);
  requireValue(['completed','interrupted'].includes(run.status)&&typeof run.synthetic==='boolean','run status and synthetic declaration required');
  const raw=evidence(root,run.trace,'trace');
  if(!run.synthetic){
   let trace;try{trace=JSON.parse(raw);}catch{throw new Error('Observed trace must contain a structured run identity');}
   requireValue(trace.kind==='hamon-behavior-run'&&trace.schemaVersion===1&&text(run.runId)&&trace.runId===run.runId&&!runIds.has(run.runId),'observed trace needs a distinct run identity');
   requireValue(!traceDigests.has(run.trace.sha256),'repeated observed trace evidence');
   for(const field of ['scenario','repetition','arm','inputSha256','status'])requireValue(trace[field]===run[field],'trace '+field+' differs from run');
   requireValue(trace.protocolSha256===manifest.protocol.sha256&&trace.bundleSha256===manifest.arms[run.arm].bundleSha256&&isDeepStrictEqual(trace.conditions,manifest.conditions),'trace protocol, bundle or conditions differ');
   requireValue(text(trace.response)||(run.status==='interrupted'&&text(trace.error)),'captured trace response or interruption required');
   traceDigests.add(run.trace.sha256);runIds.add(run.runId);
  }
  if(run.status==='completed'){
   requireValue(run.score?.independent===true&&text(run.score.reviewer),'independent scoring required');
   const metrics=run.score.metrics;
   for(const name of counts)requireValue(metrics&&(metrics[name]===null||Number.isInteger(metrics[name])&&metrics[name]>=0),'invalid '+name+' measurement');
   requireValue(metrics.correctRecovery===null||typeof metrics.correctRecovery==='boolean','invalid correctRecovery measurement');
  }
  runs.set(key,run);
 }
 const missingRuns=[],pairs=[];
 for(const scenario of protocol.scenarios)for(let repetition=1;repetition<=protocol.repetitions;repetition++){
  const pair={scenario:scenario.id,split:scenario.split,repetition,complete:true,recordedComplete:true,measurement:'observed'};
  const origins=[];
  for(const arm of ['baseline','candidate']){const run=runs.get(JSON.stringify([scenario.id,repetition,arm]));if(!run)missingRuns.push({scenario:scenario.id,repetition,arm});if(run?.status!=='completed')pair.recordedComplete=false;if(run?.status!=='completed'||run.synthetic)pair.complete=false;pair[arm]=run?.status??'missing';origins.push(run?run.synthetic?'synthetic':'observed':'missing');}
  pair.measurement=origins.every(o=>o==='synthetic')?'synthetic':origins.every(o=>o==='observed')?'observed':origins.includes('missing')?'incomplete':'mixed';
  pairs.push(pair);
 }
 const completed=[...runs.values()].filter(r=>r.status==='completed');
 for(const pair of pairs){
  pair.metrics={};
  for(const name of [...counts,'correctRecovery']){
   const values=['baseline','candidate'].map(arm=>runs.get(JSON.stringify([pair.scenario,pair.repetition,arm]))?.score?.metrics?.[name]??null);
   pair.metrics[name]={baseline:values[0],candidate:values[1],delta:pair.recordedComplete&&!values.includes(null)?Number(values[1])-Number(values[0]):null};
  }
 }
 function aggregate(selected,origin='observed'){
  return Object.fromEntries([...counts,'correctRecovery'].map(name=>{
   const deltas=selected.filter(p=>p.measurement===origin).map(p=>p.metrics[name].delta).filter(value=>value!==null);
   const unknownRuns=selected.reduce((n,p)=>n+['baseline','candidate'].filter(arm=>p.measurement!==origin||p.metrics[name][arm]===null).length,0);
   return [name,{delta:selected.length&&deltas.length===selected.length?deltas.reduce((a,b)=>a+b,0)/deltas.length:null,measuredPairs:deltas.length,unknownRuns}];
  }));
 }
 const metrics=aggregate(pairs),bySplit=Object.fromEntries(['train','holdout'].map(split=>[split,aggregate(pairs.filter(p=>p.split===split))]));
 const syntheticMetrics=aggregate(pairs,'synthetic'),syntheticBySplit=Object.fromEntries(['train','holdout'].map(split=>[split,aggregate(pairs.filter(p=>p.split===split),'synthetic')]));
 const findRegressions=origin=>pairs.filter(p=>p.measurement===origin).flatMap(p=>['falseHolds','missedCommitments','correctRecovery'].filter(name=>p.metrics[name].delta!==null&&(name==='correctRecovery'?p.metrics[name].delta<0:p.metrics[name].delta>0)).map(metric=>({scenario:p.scenario,split:p.split,repetition:p.repetition,metric,...p.metrics[metric]})));
 const regressions=findRegressions('observed'),syntheticRegressions=findRegressions('synthetic');

 const synthetic=[...runs.values()].filter(r=>r.synthetic).length;
 return {protocol:manifest.protocol,conditions:manifest.conditions,arms:manifest.arms,expectedRuns:pairs.length*2,completedRuns:completed.filter(r=>!r.synthetic).length,syntheticCompletedRuns:completed.filter(r=>r.synthetic).length,recordedCompletedRuns:completed.length,interruptedRuns:[...runs.values()].filter(r=>r.status==='interrupted').length,missingRuns,pairs,metrics,bySplit,regressions,syntheticMetrics,syntheticBySplit,syntheticRegressions,semanticRegression:regressions.length>0,comparisonComplete:pairs.every(p=>p.complete)&&Object.values(metrics).every(m=>m.unknownRuns===0),measurement:!runs.size?'no-observations':synthetic?(synthetic===runs.size?'synthetic-only':'mixed-synthetic'):'observed',claim:'No measured model improvement',note:'Paired descriptive measurements only. Inspect holdout regressions and raw traces before making any claim; these counts do not establish population-level improvement.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const file=resolve(process.argv[2]);console.log(JSON.stringify(summarizeEvaluation(resolve(file,'..'),JSON.parse(readFileSync(file,'utf8'))),null,2));}catch(error){console.error(error.message);process.exitCode=1;}
}
