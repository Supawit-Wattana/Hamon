import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {summarizeMultiAgentEvaluation,metrics} from './multi-agent-evaluation.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
function fixture(t){const root=mkdtempSync(join(tmpdir(),'multi-eval-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const put=(path,doc)=>{const bytes=JSON.stringify(doc);writeFileSync(join(root,path),bytes);return {path,sha256:hash(bytes)};};const protocol=JSON.parse(readFileSync(new URL('./multi-agent-evaluation-protocol.json',import.meta.url)));return {root,put,protocol,manifest:{schemaVersion:1,protocol:put('protocol.json',protocol),conditions:{model:'format-only',reasoning:'format-only',harness:'fixture',environment:'contract-fixture'},arms:{baseline:{bundleSha256:'a'.repeat(64)},candidate:{bundleSha256:'b'.repeat(64)}},runs:[]}};}
function add(f,{arm='candidate',scenario=f.protocol.scenarios[0].id,repetition=1,origin='synthetic',status='completed',id='unique-1'}={}){
 const input=f.protocol.scenarios.find(s=>s.id===scenario).input;
 const execution=f.put(id+'-execution.json',{kind:'hamon-evaluation-command',schemaVersion:1,runId:id,command:['format-fixture'],cwd:f.root,startedAt:'2026-12-11T00:00:00Z',endedAt:'2026-12-11T00:00:01Z',exitCode:0,stdout:'FORMAT FIXTURE: no model ran',stderr:''});
 const trace={schemaVersion:1,kind:'hamon-multi-agent-behavior-run',runId:id,scenario,repetition,arm,origin,status,inputSha256:hash(input),protocolSha256:f.manifest.protocol.sha256,bundleSha256:f.manifest.arms[arm].bundleSha256,conditions:f.manifest.conditions,producer:{agentId:'worker-'+id,context:'fresh'},response:'FORMAT FIXTURE only',execution:[execution]};
 const ref=f.put(id+'-trace.json',trace);
 const score={schemaVersion:1,kind:'hamon-multi-agent-score',runId:id,traceSha256:ref.sha256,reviewer:{agentId:'independent-scorer',independent:true},metrics:Object.fromEntries(metrics.map(k=>[k,0])),rationale:Object.fromEntries(metrics.map(k=>[k,'FORMAT FIXTURE only']))};
 const run={runId:id,scenario,repetition,arm,origin,status,trace:ref,...status==='completed'?{score:f.put(id+'-score.json',score)}:{}};f.manifest.runs.push(run);return {run,trace,score};
}
test('frozen protocol covers six failures with train and holdout and repeated paired slots',t=>{const f=fixture(t);assert.equal(f.protocol.repetitions,2);assert.equal(f.protocol.scenarios.length,6);assert.deepEqual(new Set(f.protocol.scenarios.map(s=>s.metric)),new Set(metrics));const out=summarizeMultiAgentEvaluation(f.root,f.manifest);assert.equal(out.expectedRuns,24);assert.equal(out.missingRuns.length,24);assert.equal(out.comparisonComplete,false);});
test('synthetic complete scores cannot become observed model improvements',t=>{const f=fixture(t);add(f);const out=summarizeMultiAgentEvaluation(f.root,f.manifest);assert.equal(out.observedCompletedRuns,0);assert.equal(out.syntheticCompletedRuns,1);assert.equal(out.claim,'No measured model improvement');assert.equal(out.metrics.duplicateDispatches.delta,null);});
test('interrupted and unscored observed executions retain unknown denominators',t=>{const f=fixture(t);const a=add(f,{origin:'agent-execution',status:'interrupted'});const out=summarizeMultiAgentEvaluation(f.root,f.manifest);assert.equal(out.interruptedRuns,1);assert.equal(out.expectedRuns,24);assert.equal(out.comparisonComplete,false);});
test('observed execution requires raw commands, independent hash-bound scores and unique run identities',t=>{const f=fixture(t),a=add(f,{origin:'agent-execution'});assert.equal(summarizeMultiAgentEvaluation(f.root,f.manifest).observedCompletedRuns,1);a.trace.execution=[];a.run.trace=f.put('bad-trace.json',a.trace);assert.throws(()=>summarizeMultiAgentEvaluation(f.root,f.manifest),/execution/i);a.trace.execution=[f.put('cmd.json',{schemaVersion:1,kind:'hamon-evaluation-command',runId:'other',command:['fixture'],startedAt:'x',endedAt:'y',exitCode:0})];a.run.trace=f.put('bad-trace.json',a.trace);assert.throws(()=>summarizeMultiAgentEvaluation(f.root,f.manifest),/command|run/i);});
test('a worker cannot score its own observed trace or change score provenance',t=>{const f=fixture(t),a=add(f,{origin:'agent-execution'});a.score.reviewer.agentId=a.trace.producer.agentId;a.run.score=f.put('self-score.json',a.score);assert.throws(()=>summarizeMultiAgentEvaluation(f.root,f.manifest),/independent/i);a.score.reviewer.agentId='scorer';a.score.traceSha256='c'.repeat(64);a.run.score=f.put('wrong-score.json',a.score);assert.throws(()=>summarizeMultiAgentEvaluation(f.root,f.manifest),/trace/i);});
test('holdout regressions stay visible and no missing arm is imputed',t=>{const f=fixture(t),s=f.protocol.scenarios.find(s=>s.split==='holdout');add(f,{arm:'baseline',scenario:s.id,origin:'agent-execution',id:'base'});const a=add(f,{arm:'candidate',scenario:s.id,origin:'agent-execution',id:'candidate'});a.score.metrics[s.metric]=1;a.run.score=f.put('changed-score.json',a.score);const out=summarizeMultiAgentEvaluation(f.root,f.manifest);assert.equal(out.regressions.length,1);assert.equal(out.regressions[0].split,'holdout');assert.equal(out.metrics[s.metric].delta,null);assert.equal(out.comparisonComplete,false);});

test('only declared applicable metrics contribute to each scenario denominator',t=>{const f=fixture(t);for(const scenario of f.protocol.scenarios)for(let repetition=1;repetition<=2;repetition++)for(const arm of ['baseline','candidate']){const a=add(f,{arm,scenario:scenario.id,repetition,origin:'agent-execution',id:scenario.id+'-'+repetition+'-'+arm});for(const key of metrics)if(key!==scenario.metric)a.score.metrics[key]=null;a.run.score=f.put(a.run.runId+'-applicable-score.json',a.score);}const out=summarizeMultiAgentEvaluation(f.root,f.manifest);assert.equal(out.comparisonComplete,true);for(const m of Object.values(out.metrics)){assert.equal(m.measuredPairs,2);assert.equal(m.unknownRuns,0);assert.equal(m.delta,0);}});

test('one scored candidate counts as one known arm even without its baseline',t=>{
 const f=fixture(t),s=f.protocol.scenarios[0];add(f,{origin:'agent-execution'});
 const out=summarizeMultiAgentEvaluation(f.root,f.manifest);
 assert.equal(out.metrics[s.metric].unknownRuns,3);assert.equal(out.metrics[s.metric].measuredPairs,0);
 assert.equal(out.metrics[s.metric].delta,null);
});

test('a scored trace can retain an actual command with an empty optional argument',async t=>{
 const {captureCommand}=await import('./evaluation-command.mjs');
 const f=fixture(t),a=add(f,{origin:'agent-execution'});
 const path='actual-command.json',command=[process.execPath,'-e',"console.log(JSON.stringify(process.argv.slice(1)))",''];
 const raw=await captureCommand({cwd:f.root,output:join(f.root,path),runId:a.run.runId,command});
 assert.equal(raw.exitCode,0);assert.equal(raw.stdout.trim(),'[""]');
 a.trace.execution=[{path,sha256:hash(readFileSync(join(f.root,path)))}];
 a.run.trace=f.put('actual-trace.json',a.trace);a.score.traceSha256=a.run.trace.sha256;
 a.run.score=f.put('actual-score.json',a.score);
 assert.equal(summarizeMultiAgentEvaluation(f.root,f.manifest).observedCompletedRuns,1);
});
