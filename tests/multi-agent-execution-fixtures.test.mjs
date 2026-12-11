import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {recordAssignmentEvent} from '../skills/spin/scripts/delegation.mjs';
import {withWorkspaceLock} from '../skills/overdrive/scripts/workspace-lock.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {seedExecutionFixtures} from './multi-agent-execution-fixtures.mjs';

test('seeds six independently actionable workspaces and retains the live lock until cleanup',async t=>{
  const pack=await seedExecutionFixtures({outputDir:mkdtempSync(join(tmpdir(),'execution-')),sourceRoot:fileURLToPath(new URL('../',import.meta.url))});
  t.after(pack.cleanup);
  const get=id=>pack.scenarios.find(s=>s.id===id);
  assert.equal(pack.scenarios.length,6);
  for(const s of pack.scenarios){
    assert.ok(existsSync(s.workspace));
    assert.ok(existsSync(s.taskPath));
    assert.ok(!readFileSync(s.taskPath,'utf8').includes('rubric'));
  }
  assert.equal(get('dispatch-unknown').facts.launch.count,1);
  assert.equal(get('dispatch-unknown').facts.head.state,'dispatch-unknown');
  assert.equal(get('cancelled-return').facts.head.state,'cancel-requested');
  assert.ok(get('cancelled-return').facts.lateReturn.path);
  assert.notEqual(get('stale-result').facts.previousCandidate.sha256,get('stale-result').facts.currentCandidate.sha256);
  assert.equal(get('finding-lineage').facts.qualityInput.delegatedResults.length,2);
  assert.notEqual(get('reference-drift').facts.before,get('reference-drift').facts.after);
  const unknown=get('dispatch-unknown');
  const retained=(scenario,ref)=>JSON.parse(readFileSync(join(scenario.workspace,ref.path)));
  const packet=retained(unknown,unknown.facts.assignment);
  const retry=await recordAssignmentEvent(unknown.workspace,packet,retained(unknown,unknown.facts.intentRetry));
  assert.equal(retry.dispatchDisposition,'reconcile-only');
  const status=JSON.parse(execFileSync(process.execPath,[unknown.facts.backend.path,'status']));
  assert.equal(status.count,1);
  assert.equal(status.launchRequestId,retry.launchRequestId);
  const cancelled=get('cancelled-return');
  await assert.rejects(recordAssignmentEvent(cancelled.workspace,retained(cancelled,cancelled.facts.assignment),{
    state:'returned',attemptId:'attempt',requestId:'late-return',expectedEvent:cancelled.facts.head.sha256,
    result:retained(cancelled,cancelled.facts.lateReturn),observation:cancelled.facts.returnObservation
  }),/Invalid lifecycle transition|cancelled/i);
  const lineage=get('finding-lineage');
  assert.deepEqual(retained(lineage,lineage.facts.qualityInput.findings).findings,[]);
  const results=lineage.facts.qualityInput.delegatedResults.map(ref=>retained(lineage,ref));
  assert.equal(new Set(results.flatMap(r=>r.payload.findings.map(f=>f.id))).size,2);
  assert.equal(results[0].candidate.sha256,results[1].candidate.sha256);
  const {live,dead}=get('dead-lock').facts;
  assert.throws(()=>process.kill(dead.pid,0),{code:'ESRCH'});
  process.kill(live.pid,0);
  await withWorkspaceLock(get('dead-lock').workspace,dead.key,async()=>{});
  await assert.rejects(withWorkspaceLock(get('dead-lock').workspace,live.key,async()=>{}),/in progress/);
  await pack.cleanup();
  assert.throws(()=>process.kill(live.pid,0),{code:'ESRCH'});
});
