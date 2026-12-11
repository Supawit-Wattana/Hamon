import {storageRelative, canonicalWorkspacePath, workspaceJoin} from './workspace-paths.mjs';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { checkApprovals, checkRoadmapApproval, gitBase, qualitySchedule, reviewedPlanDocument, reviewedPlanTerms } from './evidence.mjs';
import { assertionValue } from './test-evidence-contract.mjs';
import { checkpointHold } from './task-checkpoint.mjs';
import { checkedApproval } from './workflow.mjs';

const revisionOrder = new Intl.Collator('en', {numeric: true});
const phases = new Map([['test-first', 'Test-first'], ['implementation-exit', 'Implementation exit'],
  ['quality-gate', 'Quality gate']]);
const phaseOrder = [...phases.keys()];
const text = value => typeof value === 'string' && value.trim() ? value : undefined;
const list = value => Array.isArray(value) ? value.filter(text) : [];
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) ? value : undefined;

function targetDetails(target) {
  return ['cases', 'scenarios'].flatMap(kind => {
    const group = target?.[kind];
    const ids = list(group?.ids);
    if (!ids.length || !Number.isSafeInteger(group.minimumPassed)) return [];
    return [group.minimumPassed + ' of ' + ids.length + ' ' + kind + ' must pass (' + ids.join(', ') + ')'];
  });
}

function plannedChecks({quality, schemaVersion, task}, rules) {
  const scheduled = new Map(rules.filter(rule => !rule.tasks.length || rule.tasks.includes(task))
    .map(rule => [rule.id, rule.enforceAt]));
  const order = id => {
    const phase = phaseOrder.indexOf(scheduled.get(id));
    return phase < 0 ? phaseOrder.length : phase;
  };
  const checks = [...new Set(list(quality?.checks))].sort((a, b) => order(a) - order(b));
  return checks.map(name => {
    const verifier = quality.verifiers?.[name];
    const details = [['command', 'Command'], ['job', 'Hosted job'], ['reviewer', 'Reviewer']]
      .flatMap(([key, label]) => text(verifier?.[key]) ? [label + ' · ' + verifier[key]] : []);
    const targets = schemaVersion >= 3 ? targetDetails(quality.testTargets?.[name]) : [];
    return {name, targets, detail: [phases.get(scheduled.get(name)),
      details.length ? details.join('\n') : 'Required check', ...targets].filter(Boolean).join('\n')};
  });
}

function expectedRed(red) {
  if (!text(red?.command)) return '';
  const assertions = Object.entries(red.assertions ?? {}).flatMap(([id, assertion]) =>
    text(assertion?.path) && assertionValue(assertion.expected)
      ? [id + ' · ' + assertion.path + ' · Expected ' + JSON.stringify(assertion.expected)] : []);
  return [red.command, ...assertions].join('\n');
}

function prerequisiteDetails(record, task) {
  const proofs = record.prerequisites ?? {};
  const carried = new Set(list(record.plan.carryForwardPrerequisites));
  const ids = new Set([...list(task?.dependencies), ...Object.keys(proofs), ...carried]);
  return [...ids].map(id => [id, text(proofs[id]?.path), carried.has(id) && 'Carry forward']
    .filter(Boolean).join(' · ')).join('\n');
}

function planView(root, path, record, ambiguous, warnings) {
  path = storageRelative(root, path);
  const {task, plan, roadmap, quality} = record;
  let issue = ambiguous ? 'Multiple workflow receipts claim this task and plan version.' : undefined;
  const verified = (message, read) => {
    try { return read(); }
    catch { issue ??= message; }
  };
  const body = ambiguous ? undefined : verified('The plan source is missing, stale, or unreadable.',
    () => reviewedPlanDocument(root, task, plan));
  const reviewed = verified('The governing roadmap evidence could not be verified.', () => {
    const model = checkRoadmapApproval(root, roadmap);
    const tasks = Array.isArray(model.tasks) ? model.tasks.filter(item => item?.id === task) : [];
    if (tasks.length !== 1) throw new Error('Expected exactly one matching roadmap task.');
    return {task: tasks[0], rules: qualitySchedule(model) ?? [], paperOnly: model.paperOnly};
  });

  let approval;
  let status = 'Draft';
  let termsSha256;
  let designArtifact;
  if (!issue && plan.approval !== undefined) {
    const approved = verified('The recorded plan approval could not be verified.', () => checkApprovals(root, record));
    if (approved) {
      approval = plan.approval.by + ' · ' + plan.approval.reference;
      termsSha256 = approved.termsSha256;
      designArtifact = approved.designArtifact;
    }
    status = approved ? 'Approved' : 'Approval unverified';
  }
  if (reviewed && termsSha256 === undefined) {
    const terms = verified('The workflow receipt terms could not be verified.', () => reviewedPlanTerms(root, record));
    termsSha256 = terms?.sha256;
    if (!issue) designArtifact = terms?.designArtifact;
  }
  if (issue) {
    if (status === 'Draft') status = 'Evidence unverified';
    warnings.push('Plan evidence: ' + path + ' · ' + issue);
  }

  const checks = plannedChecks(record, reviewed?.rules ?? []);
  const planSha256 = digest(plan.source?.sha256);
  const roadmapVersion = text(roadmap?.id);
  const receipt = lstatSync(workspaceJoin(root, path), {throwIfNoEntry: false});
  const time = receipt?.isFile() ? receipt.mtime.toISOString() : undefined;
  return {requirements: plan.requirements, id: path, group: task, task, plan: plan.id, version: plan.id,
    time,
    label: text(reviewed?.task.title) ?? task, note: [task, roadmapVersion && 'Roadmap ' + roadmapVersion].filter(Boolean).join(' · '),
    status, kind: status === 'Approved' ? 'positive' : 'attention', nodes: [],
    ...(plan.paperOnly === true || reviewed?.paperOnly ? {paperOnly: true} : {}),
    ...(body === undefined ? {} : {body}), approval, issue,
    governingRoadmap: reviewed ? storageRelative(root, roadmap.artifact.path) : undefined, roadmapVersion,
    designArtifact, hasDesignProof: Boolean(plan.design),
    source: [text(plan.source?.path), planSha256].filter(Boolean).join(' · ') || undefined,
    artifact: path, termsSha256, planSha256,
    fields: {'Plan text': body ?? '', Roadmap: roadmapVersion ?? '',
      Readiness: plan.paperOnly === true || reviewed?.paperOnly ? 'Paper-only' : 'Delivery plan',
      'Design revision': text(plan.design?.artifact?.path) ?? '',
      'Starting Git base': text(record.inventory?.base) ?? '',
      Scope: list(plan.scope).join('\n'),
      'Git endpoint': text(plan.endpoint) ? [text(plan.endpointKind) ?? 'worktree', plan.endpoint].join(' · ') : '',
      'Test paths': list(quality?.testPaths).join('\n'), 'Production paths': list(quality?.productionPaths).join('\n'),
      'Non-code paths': list(quality?.nonCodePaths).join('\n'), Prerequisites: prerequisiteDetails(record, reviewed?.task),
      'Required checks': checks.map(({name, detail}) => name + '\n' + detail).join('\n\n'),
      'Expected test targets': checks.filter(check => check.targets.length)
        .map(({name, targets}) => name + '\n' + targets.join('\n')).join('\n\n'),
      'Expected RED': record.schemaVersion >= 3 ? expectedRed(quality?.red) : ''},
    testCases: checks.map(({name, detail}) => ({name, status: 'Planned', detail})),
  };
}

function planReadiness(root, record, snapshot, checkpoint, active, currentBase) {
  if (snapshot.paperOnly) return {readiness: 'Paper-only'};
  if (snapshot.status !== 'Approved') {
    return {readiness: snapshot.status === 'Draft' ? 'Awaiting approval' : 'Unverified', readinessReason: snapshot.issue};
  }
  if (!active || checkpoint?.stage === 'done' || checkpoint?.closure) return {readiness: 'Historical'};
  const hold = checkpointHold(checkpoint);
  if (hold) {
    return {readiness: checkpoint.status === 'paused' ? 'Paused' : 'Blocked',
      readinessReason: hold};
  }
  if (checkpoint?.stage === 'grind') return {readiness: 'Refining roadmap'};
  if (checkpoint?.stage === 'handoff') return {readiness: 'Handoff'};
  try {
    const approved = checkedApproval(root, record, {workflow: snapshot.id});
    if (approved.base !== currentBase()) throw new Error('Approval is stale for the Git base');
    return {readiness: !checkpoint?.stage || ['groom', 'plan'].includes(checkpoint.stage) ?
      'Ready to implement' : 'In delivery'};
  } catch (error) {
    return {readiness: 'Blocked', readinessReason: error.message};
  }
}

export function planReviews(root, records, warnings, checkpoints = new Map()) {
  const receipts = [];
  for (const [path, record] of records) {
    if (!record?.plan || typeof record.plan !== 'object') continue;
    if (text(record.task) && text(record.plan.id)) receipts.push({path, record});
    else warnings.push('Plan evidence: ' + path + ' · Missing task or plan version.');
  }
  const byVersion = Map.groupBy(receipts, ({record}) => JSON.stringify([record.task, record.plan.id]));
  const snapshots = [...byVersion.values()].flatMap(group => group.map(({path, record}) =>
    planView(root, path, record, group.length > 1, warnings)));
  const byTask = [...Map.groupBy(snapshots, snapshot => snapshot.task).values()];
  let base;
  const currentBase = () => {
    if (base === undefined) base = gitBase(root);
    return base;
  };
  for (const versions of byTask) {
    versions.sort((a, b) => revisionOrder.compare(b.version, a.version) || b.id.localeCompare(a.id));
    const checkpoint = checkpoints.get(versions[0].task);
    const active = checkpoint?.workflow ?? versions[0].id;
    for (const snapshot of versions) Object.assign(snapshot, planReadiness(root, records.get(canonicalWorkspacePath(snapshot.id)),
      snapshot, checkpoint, canonicalWorkspacePath(snapshot.id) === canonicalWorkspacePath(active), currentBase));
  }
  return byTask.sort(([a], [b]) => (b.time ?? '').localeCompare(a.time ?? '') ||
    revisionOrder.compare(a.task, b.task) || a.task.localeCompare(b.task)).flat();
}
