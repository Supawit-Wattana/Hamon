import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {runHermesProbe} from './hermes.mjs';

export async function qualify(options) {
  return runHermesProbe(options,'oh-my-hermes',async ctx=>{
    const {root,runId,parent,observed,result,requests,sentinel}=ctx;
    const events=readFileSync(join(root,'omh-events.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
    const own=e=>e.dispatch_authority===true && e.run_id===runId && e.parent_run_id===parent;
    const running=events.find(e=>own(e) && e.status==='running' && Number.isInteger(e.pid) && e.pid>0);
    if (!running || !requests.length) return;
    observed('launch','OMH dispatched the live Hermes process and the loopback provider received its challenge.','omh-events.jsonl','provider.jsonl');
    if (/^session_id: \S+$/m.test(result.stderr) && result.run_id===runId && result.parent_run_id===parent)
      observed('identity','OMH captured the child PID and the Hermes CLI session ID in its child-only stderr.','omh-events.jsonl','result.json');
    const read=requests.some(r=>r.messages.some(m=>m.role==='tool' && JSON.stringify(m.content).includes(sentinel)));
    if (read) observed('instructions','The challenged CLI child sent the hidden instruction sentinel in tool output to the isolated provider.',
      'provider.jsonl','workspace/AGENTS.md');
    if (events.some(e=>own(e) && e.status==='completed') && result.run_id===runId && result.parent_run_id===parent &&
        result.exit_code===0 && result.cleanup_verified && !result.termination_signals.length && result.status==='completed') {
      observed('terminal','The OMH dispatcher verified process-group and pipe cleanup, clean exit and completed status.','omh-events.jsonl','result.json');
      if (result.stdout.split(/\r?\n/).includes('Finished '+runId))
        observed('result','OMH captured the challenge-bound response from its child stdout.','result.json','provider.jsonl');
    }
    const cancelId=runId+'-cancel';
    const cancelled=JSON.parse(readFileSync(join(root,'cancel-result.json'),'utf8'));
    const cancelEvents=events.filter(e=>e.dispatch_authority && e.run_id===cancelId && e.parent_run_id===parent);
    if (cancelEvents.some(e=>e.status==='running' && e.pid>0) && cancelEvents.some(e=>e.status==='cancelled') &&
        cancelled.status==='cancelled' && cancelled.run_id===cancelId && cancelled.parent_run_id===parent &&
        cancelled.cleanup_verified && JSON.parse(readFileSync(join(root,'cancel-request.jsonl'),'utf8')).run_id===cancelId)
      observed('cancellation','After the second child reached the provider, OMH cancelled the challenged dispatch and verified cleanup.',
        'omh-events.jsonl','cancel-request.jsonl','cancel-result.json','provider.jsonl');
    ctx.report.dimensions.permissions.reason='OMH isolated dispatch grants the Hermes file toolset, which includes write_file and patch.';
  });
}
