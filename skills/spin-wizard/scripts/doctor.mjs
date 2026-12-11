import {workspaceJoin} from '../../overdrive/scripts/workspace-paths.mjs';
import {readCommunicationEvidence,communicationSummary} from '../../overdrive/scripts/communication-review.mjs';
import { execFile } from 'node:child_process';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {parseArgs, promisify} from 'node:util';
import { worktree } from '../../overdrive/scripts/evidence.mjs';
import { directories, directFile } from '../../overdrive/scripts/render-review.mjs';
import { workspaceReviewPath } from '../../overdrive/scripts/review-page.mjs';
import { harnessName } from '../../overdrive/scripts/wizard-scope.mjs';
import { inspectWorkspaceVersion, workspaceVersionBlocker } from '../../overdrive/scripts/workspace-layout.mjs';

const run = promisify(execFile);
const packagePath = fileURLToPath(new URL('../../overdrive/', import.meta.url));
const essentialFiles = [
  '../spin-review/scripts/review-server.mjs', '../spin-review/scripts/review-state.mjs', '../spin-review/scripts/review-actions.mjs', '../spin-review/scripts/review-decisions.mjs',
  '../spin-review/assets/review-app.html', '../spin-review/assets/central-review.css', '../spin-review/assets/workspace-review.css', '../spin-review/lib/graph-model.mjs', '../spin-review/scripts/review-layout.mjs', '../spin-review/scripts/layout-worker.mjs', '../spin-review/assets/vendor/elk.bundled.js', '../spin-review/assets/vendor/package.json', 'scripts/quality-decision.mjs',
  '../spin-review/scripts/workspace-review.mjs', '../spin-review/scripts/review-page.mjs',
  '../spin-workspace-setup/scripts/workspace.mjs', '../spin/scripts/operations.mjs',
  '../hamon/scripts/operations.mjs', 'scripts/operations.mjs',
  'SKILL.md', 'bundle.json', 'references/commands.md', 'scripts/workflow.mjs', 'scripts/workspace.mjs', 'scripts/workspace-layout.mjs', 'scripts/workspace-paths.mjs', 'scripts/workspace-paths.json', 'scripts/workspace-lock.mjs', 'scripts/workspace-migrate.mjs',
  'scripts/workspace-review.mjs', 'scripts/review-records.mjs', 'scripts/handoff-report.mjs', 'scripts/wizard-hooks.mjs', 'scripts/wizard-agents.mjs',
  'scripts/wizard-instructions.mjs', 'scripts/worker-context.mjs', 'hooks/guardrail.py',
  '../spin/scripts/delegation-packet.mjs', '../spin/scripts/delegation-instructions.mjs', '../spin/scripts/delegation-results.mjs', '../spin/scripts/delegation-lifecycle.mjs', '../spin/scripts/delegation-capabilities.mjs', '../spin/scripts/delegation-collector.mjs', '../spin/scripts/delegation-writer.mjs', '../spin/scripts/delegation-domain-receipt.mjs',
  'scripts/requirements-evidence.mjs', 'scripts/requirements-intake.mjs', 'scripts/spin-evidence.mjs', 'scripts/communication-state.mjs',
];
const skillName = /^(?:hamon(?:-(?:discover|specify|review))?|spin(?:-(?:migrate|wizard|workspace-setup|review))?|overdrive-(?:grind|groom|implement|plan|review))$/;
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

async function version(binary, cwd) {
  try {
    const result = await run(binary, ['--version'], {cwd, timeout: 5000});
    return (result.stdout || result.stderr).trim().split(/\r?\n/, 1)[0];
  } catch {
    return null;
  }
}

async function probe(script, args, cwd) {
  try {
    const result = await run(process.execPath, [join(packagePath, 'scripts', script), ...args],
      {cwd, timeout: 20_000, maxBuffer: 2 * 1024 * 1024});
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

async function directoryState(root, path) {
  try { return await directories(root, path) ? 'present' : 'missing'; }
  catch { return 'conflict'; }
}

async function skillStatus() {
  const checks = await Promise.all(essentialFiles.map(async path => {
    try { return await directFile(join(packagePath, path)) ? null : path; }
    catch { return path; }
  }));
  let stages;
  try {
    stages = JSON.parse(await readFile(join(packagePath, 'bundle.json'), 'utf8'));
    if (!Array.isArray(stages) || !stages.length || !stages.every(name => typeof name === 'string' && skillName.test(name)) ||
        new Set(stages).size !== stages.length) throw new Error('Invalid bundle manifest');
    const parent = join(packagePath, '..');
    checks.push(...await Promise.all(stages.map(async name => {
      const path = `../${name}/SKILL.md`;
      try { return await directories(parent, name) && await directFile(join(packagePath, path)) ? null : path; }
      catch { return path; }
    })));
  } catch {
    stages = undefined;
    if (!checks.includes('bundle.json')) checks.push('bundle.json');
  }
  const receipt = join(packagePath, '.hamon-install.json');
  let installation = 'unmanaged';
  try {
    const stat = await directFile(receipt);
    if (stat) {
      if (stat.size > 4096) throw new Error('Unexpected install receipt');
      const result = JSON.parse(await readFile(receipt, 'utf8'));
      const names = stages && ['overdrive', ...stages];
      installation = result?.format === 'hamon-overdrive-v2' && names && result.skills &&
        Object.keys(result.skills).length === names.length && names.every(name => digest(result.skills[name])) ?
        'receipt-present' : 'invalid-receipt';
    }
  } catch {
    installation = 'invalid-receipt';
  }
  return {path: packagePath, installation, missingOrInvalid: checks.filter(Boolean)};
}

function summarizeCheckpoint(checkpoint) {
  if (!checkpoint) return null;
  return {
    task: checkpoint.task && {
      id: checkpoint.task.id, path: checkpoint.task.path, stage: checkpoint.task.stage,
      status: checkpoint.task.status, owner: checkpoint.task.owner, next: checkpoint.task.next,
      blocker: checkpoint.task.blocker, issue: checkpoint.task.issue,
      recovery: checkpoint.task.recovery, closure: checkpoint.task.closure,
    },
    unfinished: checkpoint.unfinishedCount, ready: checkpoint.readyCount,
    awaitingRoadmapDecision: checkpoint.awaitingRoadmapDecisionCount,
    needsReconciliation: checkpoint.needsReconciliationCount,
    syncIssues: checkpoint.syncIssueCount, warningCount: checkpoint.warningCount,
    approval: checkpoint.approval?.state, candidate: checkpoint.candidate?.state,
    handoff: checkpoint.handoff?.state, contextDispatch: checkpoint.contextDispatch,
  };
}

function nextAction({agent, git, python, storage, layout, layoutBlocker, skill, workflow, registration, trust, checkpoint, hasWorktree, selectedTask}) {
  const user = 'Workspace owner';
  const task = checkpoint?.task;
  const action = (message, command, owner = user) => ({owner, message, ...(command && {command})});
  const setup = agent && '$spin wizard setup --agent ' + agent;
  const status = '$overdrive status' + (task ? ' ' + task.id : '');

  if (skill.missingOrInvalid.length || skill.installation === 'invalid-receipt') {
    return action('Verify or restore the Overdrive package loaded by the harness.');
  }
  if (layoutBlocker) return action(layoutBlocker, layout.status === 'older' ? '$spin migrate' : undefined);
  if (!git) return action('Make Git available to the harness before delivery.');
  if (Object.values(storage).includes('conflict')) return action('Resolve the reported workspace storage conflict.');
  if (Object.values(storage).includes('missing')) return action('Prepare the workspace and gather project context.', '$spin init');
  if (!hasWorktree) return action('Open or initialize the intended Git worktree before delivery.');
  if (checkpoint && selectedTask && !task) return action('Choose an existing task from the worktree queue.', status);
  if (['blocked', 'paused'].includes(task?.status) && !task.issue) {
    return action(task.next ?? task.blocker ?? 'Review the saved pause with the task owner.', status, task.owner ?? user);
  }
  if (!workflow || !checkpoint || task?.issue || checkpoint.syncIssues || checkpoint.needsReconciliation) {
    return action('Inspect the reported evidence or configuration before resuming delivery.', status);
  }
  if (workflow.guardrail.required && !python) return action('Make Python 3 available to the executing harness.');
  if (workflow.guardrail.required && trust !== 'trusted') {
    return action('Verify the required adapter is registered and trusted in the executing session.',
      agent === 'codex' && registration?.status === 'matching' ? '/hooks' : setup);
  }
  if (workflow.blockers.length) return action(workflow.blockers[0], status);
  if (task?.stage === 'done') {
    return checkpoint.handoff === 'verified' ? action('Review the recorded handoff.', '$overdrive review ' + task.id) :
      action('Reconcile the unverified handoff receipt.', status);
  }
  if (task?.stage) return action('Recheck the saved task before continuing.', status);
  if (checkpoint.unfinished || checkpoint.ready) return action('Choose a task from the worktree queue.', status);
  if (checkpoint.awaitingRoadmapDecision) return action('Inspect the proposed roadmap and its open decisions.', '$overdrive review');
  return action('Start by grooming the next change you want to deliver.', '$overdrive groom <request>');
}

async function main(args) {
  const {values, tokens} = parseArgs({args, tokens: true, options: Object.fromEntries(
    ['agent', 'profile', 'config-dir', 'settings', 'trust', 'task'].map(name => [name, {type: 'string'}]))});
  if (new Set(tokens.map(token => token.name)).size !== tokens.length) throw new Error('Repeated option');
  const agent = values.agent === undefined ? null : harnessName(values.agent);
  if (!agent && ['profile', 'config-dir', 'settings'].some(key => values[key] !== undefined)) {
    throw new Error('Select the harness with --agent before passing scope options');
  }
  if (values.settings !== undefined && agent !== 'claude-code') throw new Error('--settings requires Claude Code');
  const trust = values.trust ?? 'unknown';
  if (!['unknown', 'trusted', 'untrusted', 'unavailable'].includes(trust)) throw new Error('Invalid observed hook trust');
  if (values.task !== undefined && !/^[a-z0-9][a-z0-9._-]*$/i.test(values.task)) throw new Error('Supply an exact task ID');

  let root;
  let hasWorktree = true;
  try { root = worktree(); } catch { root = await realpath(process.cwd()); hasWorktree = false; }
  const native = agent ? ['--agent', agent] : [];
  for (const option of ['profile', 'config-dir']) {
    if (values[option] !== undefined) native.push('--' + option, values[option]);
  }
  const hookArgs = values.settings === undefined ? native : [...native, '--settings', values.settings];
  const [git, python, skill, layout, tasks, scratch, review, workflow, rawCheckpoint, registration, instructions, workers] =
    await Promise.all([
      version('git', root), version('python3', root), skillStatus(),
      inspectWorkspaceVersion(root).catch(error => ({status: 'unreadable', error: error.message})),
      directoryState(root, '.hamon/delivery/tasks'), directoryState(root, '.hamon/scratch'),
      directoryState(root, '.hamon/review').then(async state => {
        if (state !== 'present') return state;
        try { return await directFile(workspaceJoin(root, workspaceReviewPath)) ? 'present' : 'missing'; }
        catch { return 'conflict'; }
      }),
      probe('workflow.mjs', ['status', trust], root),
      hasWorktree && probe('workflow.mjs', values.task ? ['checkpoint', values.task] : ['checkpoint'], root),
      hasWorktree && agent && probe('wizard-hooks.mjs', ['inspect', ...hookArgs], root),
      hasWorktree && probe('wizard-instructions.mjs', ['inspect'], root),
      hasWorktree && agent && probe('wizard-agents.mjs', ['inspect', ...native], root),
    ]);
  const checkpoint = summarizeCheckpoint(rawCheckpoint);
  const storage = {tasks, scratch};
  const layoutBlocker = layout.error ?? workspaceVersionBlocker(layout);
  const next = nextAction({agent, git, python, storage, layout, layoutBlocker, skill, workflow, registration, trust, checkpoint,
    hasWorktree, selectedTask: values.task});
  const issues = [...(workflow?.blockers ?? ['Workflow status could not be read. Check the worktree policy and active state.'])];
  if (layoutBlocker) issues.push(layoutBlocker);
  if (!python) issues.push('Python 3 is required by the guardrail adapters.');
  if (hasWorktree && !rawCheckpoint) issues.push('The task checkpoint or queue could not be read.');
  if (values.task && rawCheckpoint && !rawCheckpoint.task) issues.push('No task record for ' + values.task + '.');
  if (hasWorktree && !instructions) issues.push('Project instructions could not be inspected.');
  if (hasWorktree && agent && !registration) issues.push('Adapter registration could not be inspected in the selected scope.');
  if (hasWorktree && agent && !workers) issues.push('Worker configuration could not be inspected in the selected scope.');
  const communication = await readCommunicationEvidence(root, issues);
  return {
    entrypoints: ["hamon", "overdrive", "spin"], communication: communicationSummary(communication),
    worktree: root, gitWorktree: workflow?.git ?? (hasWorktree ? 'unverified' : 'missing-worktree'),
    skill, tools: {git, node: process.version, python}, agent, profile: registration?.profile ?? workers?.profile ?? null,
    workspace: {...storage, version: layout, milestoneSupport: layout.workspace === 3 ? 'ready' : 'requires-layout-3', review, reviewPath: review === 'present' ? workspaceJoin(root, workspaceReviewPath) : null,
      reviewSync: rawCheckpoint?.reviewSync ?? 'unknown'},
    guardrail: workflow?.guardrail ?? null, implementationMap: workflow?.implementationMap ?? 'unknown',
    registration: registration ? {status: registration.status, path: registration.path, reason: registration.reason,
      session: registration.session, enforcement: registration.enforcement} : null,
    instructions: instructions || null,
    delegation: workers ? {binding: workers.binding.status, available: workers.available, verified: workers.verified,
      configurationSources: workers.sources.length} : null,
    checkpoint, issues, next,
  };
}

main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
