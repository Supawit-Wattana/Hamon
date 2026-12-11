import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {readEvidence} from './native-child-qualification.mjs';
export const metrics=Object.freeze(['duplicateDispatches','missingInstructionExposures','staleIncorporations','lostFindings','cancellationViolations','recoveryFailures']);
const hash=x=>createHash('sha256').update(x).digest('hex');
const need=(condition,message)=>{if(!condition)throw new Error(message);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const read=(root,ref,label)=>JSON.parse(readEvidence(root,ref,label));
export function summarizeMultiAgentEvaluation(root,manifest){
 need(manifest?.schemaVersion===1&&Array.isArray(manifest.runs),'Multi-agent evaluation manifest required');
 const protocol=read(root,manifest.protocol,'protocol');
 need(protocol.schemaVersion===1&&text(protocol.id)&&Number.isSafeInteger(protocol.repetitions)&&protocol.repetitions>=2&&equal(protocol.metrics,metrics),'Frozen repeated metric protocol required');
 const scenarios=new Map();
 for(const s of protocol.scenarios??[]){need(text(s.id)&&!scenarios.has(s.id)&&['train','holdout'].includes(s.split)&&text(s.input)&&metrics.includes(s.metric)&&Array.isArray(s.rubric)&&s.rubric.length&&s.rubric.every(text),'Invalid or duplicate scenario');scenarios.set(s.id,s);}
 need(scenarios.size===metrics.length&&new Set([...scenarios.values()].map(s=>s.metric)).size===metrics.length&&['train','holdout'].every(split=>[...scenarios.values()].some(s=>s.split===split)),'All six failure metrics and train/holdout scenarios required');
 need(['model','reasoning','harness','environment'].every(k=>text(manifest.conditions?.[k])),'Frozen conditions required');
 need(['baseline','candidate'].every(arm=>digest(manifest.arms?.[arm]?.bundleSha256))&&manifest.arms.baseline.bundleSha256!==manifest.arms.candidate.bundleSha256,'Distinct frozen bundle arms required');
 const slots=new Map(),runIds=new Set(),traceIds=new Set();
 let observedCompletedRuns=0,syntheticCompletedRuns=0,interruptedRuns=0,unscoredRuns=0;
 for(const run of manifest.runs){
  const scenario=scenarios.get(run.scenario),key=JSON.stringify([run.scenario,run.repetition,run.arm]);
  need(scenario&&['baseline','candidate'].includes(run.arm)&&Number.isSafeInteger(run.repetition)&&run.repetition>=1&&run.repetition<=protocol.repetitions,'Unexpected evaluation slot');
  need(text(run.runId)&&!slots.has(key)&&!runIds.has(run.runId)&&!traceIds.has(run.trace?.sha256),'Duplicate run, slot or trace');
  need(['agent-execution','synthetic'].includes(run.origin)&&['completed','interrupted'].includes(run.status),'Execution origin/status required');
  const trace=read(root,run.trace,'trace');
  need(trace.schemaVersion===1&&trace.kind==='hamon-multi-agent-behavior-run','Structured execution trace required');
  for(const field of ['runId','scenario','repetition','arm','origin','status'])need(trace[field]===run[field],'Trace '+field+' differs');
  need(trace.protocolSha256===manifest.protocol.sha256&&trace.bundleSha256===manifest.arms[run.arm].bundleSha256&&trace.inputSha256===hash(scenario.input)&&equal(trace.conditions,manifest.conditions),'Trace protocol/bundle/input/conditions differ');
  need(text(trace.producer?.agentId)&&trace.producer.context==='fresh'&&text(trace.response),'Fresh producer and actual response required');
  need(Array.isArray(trace.execution)&&trace.execution.length>0,'Retained raw execution commands required');
  for(const ref of trace.execution){
   const cmd=read(root,ref,'execution command');
   need(cmd.schemaVersion===1&&cmd.kind==='hamon-evaluation-command'&&cmd.runId===run.runId&&Array.isArray(cmd.command)&&text(cmd.command[0])&&cmd.command.every(arg=>typeof arg==='string')&&text(cmd.startedAt)&&text(cmd.endedAt)&&(Number.isInteger(cmd.exitCode)||cmd.exitCode===null),'Execution command identity/status differs');
  }
  let score=null;
  if(run.status==='completed'){
   if(run.origin==='agent-execution')observedCompletedRuns++;else syntheticCompletedRuns++;
   if(run.score){
    score=read(root,run.score,'score');
    need(score.schemaVersion===1&&score.kind==='hamon-multi-agent-score'&&score.runId===run.runId&&score.traceSha256===run.trace.sha256,'Score trace provenance differs');
    need(score.reviewer?.independent===true&&text(score.reviewer.agentId)&&score.reviewer.agentId!==trace.producer.agentId,'Independent scorer required');
    need(score.metrics&&Object.keys(score.metrics).sort().join(',')===[...metrics].sort().join(','),'Exact metric measurements required');
    for(const name of metrics)need((score.metrics[name]===null||Number.isSafeInteger(score.metrics[name])&&score.metrics[name]>=0)&&text(score.rationale?.[name]),'Invalid metric or rationale '+name);
   }else unscoredRuns++;
  }else interruptedRuns++;
  slots.set(key,{run,score});runIds.add(run.runId);traceIds.add(run.trace.sha256);
 }
 const missingRuns=[],pairs=[],regressions=[];
 for(const scenario of scenarios.values())for(let repetition=1;repetition<=protocol.repetitions;repetition++){
  const pair={scenario:scenario.id,split:scenario.split,repetition,metric:scenario.metric,metrics:{}};
  const rows=['baseline','candidate'].map(arm=>{const value=slots.get(JSON.stringify([scenario.id,repetition,arm]));if(!value)missingRuns.push({scenario:scenario.id,repetition,arm});return value;});
  pair.observedArms=['baseline','candidate'].filter((arm,index)=>{
   const row=rows[index];return row?.run.status==='completed'&&row.run.origin==='agent-execution'&&row.score;
  });
  pair.observedPair=pair.observedArms.length===2;
  pair.syntheticPair=rows.every(value=>value?.run.status==='completed'&&value.run.origin==='synthetic'&&value.score);
  for(const name of metrics){
   const values=rows.map(row=>row?.score?.metrics?.[name]??null);
   const delta=pair.observedPair&&!values.includes(null)?values[1]-values[0]:null;
   pair.metrics[name]={baseline:values[0],candidate:values[1],delta,syntheticDelta:pair.syntheticPair&&!values.includes(null)?values[1]-values[0]:null};
   if(delta>0&&name===scenario.metric)regressions.push({scenario:scenario.id,split:scenario.split,repetition,metric:name,delta});
  }
  pairs.push(pair);
 }
 const aggregate=rows=>Object.fromEntries(metrics.map(name=>{
  const selected=rows.filter(pair=>pair.metric===name);
  const measured=selected.map(p=>p.metrics[name].delta).filter(v=>v!==null);
  const unknownRuns=selected.reduce((n,p)=>n+['baseline','candidate'].filter(arm=>!p.observedArms.includes(arm)||p.metrics[name][arm]===null).length,0);
  return [name,{delta:selected.length&&measured.length===selected.length?measured.reduce((a,b)=>a+b,0)/measured.length:null,measuredPairs:measured.length,unknownRuns}];
 }));
 const totals=aggregate(pairs);
 return {schemaVersion:1,protocol:manifest.protocol,arms:manifest.arms,conditions:manifest.conditions,expectedRuns:pairs.length*2,observedCompletedRuns,syntheticCompletedRuns,interruptedRuns,unscoredRuns,missingRuns,pairs,metrics:totals,bySplit:Object.fromEntries(['train','holdout'].map(split=>[split,aggregate(pairs.filter(p=>p.split===split))])),regressions,comparisonComplete:missingRuns.length===0&&Object.values(totals).every(m=>m.unknownRuns===0),claim:'No measured model improvement',note:'Observed agent actions on contract fixtures do not establish native child capabilities. Paired descriptive comparisons require all declared runs, independently scored actual traces and no imputed measurements.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{const file=resolve(process.argv[2]);console.log(JSON.stringify(summarizeMultiAgentEvaluation(dirname(file),JSON.parse(readFileSync(file,'utf8'))),null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
