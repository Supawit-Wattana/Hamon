import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {summarizeEvaluation} from './behavioral-evaluation.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'behavior-eval-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const protocol={schemaVersion:1,id:'fixture-only',repetitions:2,scenarios:[{id:'A',split:'train',input:'Synthetic training case',rubric:['Recover within authority']},{id:'F',split:'holdout',input:'Synthetic holdout case',rubric:['Preserve commitments']}]};
 const raw=JSON.stringify(protocol);writeFileSync(join(root,'protocol.json'),raw);
 const manifest={protocol:{path:'protocol.json',sha256:hash(raw)},conditions:{model:'fixture',reasoning:'fixture',harness:'fixture',environment:'fixture'},arms:{baseline:{bundleSha256:'a'.repeat(64)},candidate:{bundleSha256:'b'.repeat(64)}},observations:[]};
 for(const scenario of protocol.scenarios)for(let repetition=1;repetition<=2;repetition++)for(const arm of ['baseline','candidate']){
  const path=`${scenario.id}-${repetition}-${arm}.txt`,trace='Synthetic harness fixture; no model was run.';writeFileSync(join(root,path),trace);
  manifest.observations.push({scenario:scenario.id,repetition,arm,inputSha256:hash(scenario.input),status:'completed',synthetic:true,trace:{path,sha256:hash(trace)},score:{reviewer:'independent-fixture-scorer',independent:true,metrics:{unnecessaryQuestions:arm==='baseline'?1:0,falseHolds:0,missedCommitments:0,correctRecovery:true,reworkActions:null}}});
 }
 return {root,manifest};
}
test('the frozen protocol retains all five training inputs and two holdouts',()=>{
 const protocol=JSON.parse(readFileSync(new URL('./behavioral-evaluation-protocol.json',import.meta.url),'utf8'));
 assert.deepEqual(protocol.scenarios.map(s=>s.id),['A','B','C','D','E','F','G']);
 assert.equal(protocol.scenarios.length*protocol.repetitions*2,42);
 const original=readFileSync(new URL('./overdrive-verification-evaluation.md',import.meta.url),'utf8');
 for(const s of protocol.scenarios.filter(s=>s.split==='train')){
  const section=original.split(new RegExp('^## '+s.id+'\\. [^\\n]+\\n\\n','m'))[1]?.split(/^## /m)[0].trim();
  assert.equal(s.input,section);
 }
});
test('synthetic paired trials retain missing measurements and cannot claim model improvement',t=>{
 const f=fixture(t),out=summarizeEvaluation(f.root,f.manifest);
 assert.equal(out.expectedRuns,8);assert.equal(out.completedRuns,0);assert.equal(out.syntheticCompletedRuns,8);assert.equal(out.pairs.length,4);
 assert.equal(out.measurement,'synthetic-only');assert.equal(out.claim,'No measured model improvement');
 assert.equal(out.metrics.reworkActions.delta,null);assert.equal(out.metrics.reworkActions.unknownRuns,8);
 assert.equal(out.metrics.unnecessaryQuestions.delta,null);assert.equal(out.syntheticMetrics.unnecessaryQuestions.delta,-1);
});
test('missing or interrupted runs stay in the denominator',t=>{
 const f=fixture(t);f.manifest.observations.pop();f.manifest.observations[0].status='interrupted';delete f.manifest.observations[0].score;
 const out=summarizeEvaluation(f.root,f.manifest);assert.equal(out.expectedRuns,8);assert.equal(out.completedRuns,0);assert.equal(out.syntheticCompletedRuns,6);assert.equal(out.missingRuns.length,1);assert.equal(out.interruptedRuns,1);assert.equal(out.pairs.filter(p=>p.recordedComplete).length,2);assert.equal(out.comparisonComplete,false);
});
test('a holdout regression is visible even when other metrics improve',t=>{
 const f=fixture(t);const run=f.manifest.observations.find(r=>r.scenario==='F'&&r.arm==='candidate');run.score.metrics.missedCommitments=1;
 const out=summarizeEvaluation(f.root,f.manifest);
 assert.equal(out.syntheticRegressions[0].scenario,'F');assert.equal(out.semanticRegression,false);
 assert.equal(out.syntheticBySplit.holdout.missedCommitments.delta,0.5);
 assert.equal(out.syntheticBySplit.train.missedCommitments.delta,0);
});
test('reusing the protocol file as every observed trace cannot complete an experiment',t=>{
 const f=fixture(t);for(const run of f.manifest.observations){run.synthetic=false;run.trace=f.manifest.protocol;}
 assert.throws(()=>summarizeEvaluation(f.root,f.manifest),/trace|identity|run/i);
});
function structuredTraceFixture(f){
 for(const [index,run] of f.manifest.observations.entries()){
  run.synthetic=false;run.runId='FORMAT-FIXTURE-'+index;
  for(const key of Object.keys(run.score.metrics))if(run.score.metrics[key]===null)run.score.metrics[key]=0;
  const trace={schemaVersion:1,kind:'hamon-behavior-run',runId:run.runId,scenario:run.scenario,repetition:run.repetition,arm:run.arm,inputSha256:run.inputSha256,status:run.status,protocolSha256:f.manifest.protocol.sha256,bundleSha256:f.manifest.arms[run.arm].bundleSha256,conditions:f.manifest.conditions,response:'FORMAT TEST FIXTURE ONLY: no model was executed'};
  const bytes=JSON.stringify(trace);writeFileSync(join(f.root,run.trace.path),bytes);run.trace.sha256=hash(bytes);
 }
}
test('distinct observed-format fixture traces bind each paired slot',t=>{
 const f=fixture(t);structuredTraceFixture(f);
 const out=summarizeEvaluation(f.root,f.manifest);assert.equal(out.completedRuns,8);assert.equal(out.syntheticCompletedRuns,0);assert.equal(out.comparisonComplete,true);
});
for(const [name,change] of [
 ['changed model conditions',trace=>trace.conditions.model='different-model'],
 ['wrong bundle',trace=>trace.bundleSha256='c'.repeat(64)],
 ['wrong arm',trace=>trace.arm='candidate'],
])test('observed-format traces reject '+name,t=>{
 const f=fixture(t);structuredTraceFixture(f);const run=f.manifest.observations[0];
 const trace=JSON.parse(readFileSync(join(f.root,run.trace.path),'utf8'));change(trace);
 const bytes=JSON.stringify(trace);writeFileSync(join(f.root,run.trace.path),bytes);run.trace.sha256=hash(bytes);
 assert.throws(()=>summarizeEvaluation(f.root,f.manifest),/trace|conditions|bundle|arm/i);
});
for(const [name,mutate,pattern] of [
 ['duplicate observation',f=>f.manifest.observations.push(f.manifest.observations[0]),/duplicate/i],
 ['changed input',f=>f.manifest.observations[0].inputSha256='c'.repeat(64),/input/i],
 ['stale trace',f=>writeFileSync(join(f.root,f.manifest.observations[0].trace.path),'changed'),/trace|digest/i],
 ['negative count',f=>f.manifest.observations[0].score.metrics.falseHolds=-1,/falseHolds/],
 ['dependent scoring',f=>f.manifest.observations[0].score.independent=false,/independent/],
 ['identical bundle arms',f=>f.manifest.arms.candidate=f.manifest.arms.baseline,/distinct/i],
])test('evaluation rejects '+name,t=>{const f=fixture(t);mutate(f);assert.throws(()=>summarizeEvaluation(f.root,f.manifest),pattern);});
