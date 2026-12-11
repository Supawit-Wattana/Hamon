import {sameStorageIdentity} from './storage-identity.ts';
import type { Action, Artifact, ReviewData } from './types';

export type Proof = { path: string; sha256: string; begin?: number; end?: number };
export type RequirementBinding = { revision: Proof; acceptance?: Proof };
export type Fact = [label: string, value: string | number | undefined];
type Target = { tab?: string; revision?: string; node?: string; inspector?: string; action?: string };
type CapturedTask = { path: string; inputDigest?: string; [field: string]: unknown };
export type OverviewItem = Target & {
  type?: string;
  title: string;
  context?: string;
  evidence?: string;
  status?: string;
  kind?: string;
  facts?: Fact[];
  record?: CapturedTask;
};
type OverviewReview = { item?: OverviewItem; decision?: Action };

export type ChangeFile = {
  path: string;
  previous?: string;
  untracked?: boolean;
  conflict?: string | boolean;
  staged?: string;
  unstaged?: string;
  sections?: DiffSection[];
};
export type ChangesSnapshot = { files?: ChangeFile[]; error?: string };
export type DiffKind = 'staged' | 'unstaged' | 'untracked' | 'conflict';
export type DiffSection = { kind: DiffKind; patch?: string; notice?: string };
export type ChangeFolder = { name: string; path: string; count: number; folders: ChangeFolder[]; files: ChangeFile[] };

const artifactList = (snapshot: ReviewData, section: string): Artifact[] => snapshot[section] ?? [];
export const revisionLabel = (snapshot: Artifact) => [
  snapshot.version || snapshot.id,
  snapshot.round && 'Round ' + snapshot.round,
].filter(Boolean).join(' · ');

function latestBy(items: Artifact[], field: string) {
  const latest = new Map<string, Artifact>();
  for (const artifact of items) {
    const key=artifact.unitKind==='milestone'&&field==='task'?JSON.stringify(['milestone',artifact.milestoneId]):artifact[field];
    if (!latest.has(key)) latest.set(key, artifact);
  }
  return [...latest.values()];
}

function qualityTone(status: string) {
  if (['Passed', 'Approved', 'Checks verified'].includes(status)) return 'positive';
  if (['Failed', 'Changes requested'].includes(status)) return 'destructive';
  if (['Pending', 'Unverified', 'Stale evidence'].includes(status)) return 'attention';
  return 'neutral';
}

function reviewRow(tab: string, artifact: Artifact, fields: Partial<OverviewItem> = {}): OverviewItem {
  return {
    tab,
    revision: artifact.id,
    type: tab[0].toUpperCase() + tab.slice(1),
    title: artifact.label,
    context: revisionLabel(artifact),
    evidence: artifact.note,
    status: artifact.status,
    kind: artifact.kind,
    action: 'Review ' + tab,
    ...fields,
  };
}

function currentTask(snapshot: ReviewData, roads: Artifact[], architecture?: Artifact): OverviewItem | undefined {
  const checkpoint = snapshot.currentTask;
  if (!checkpoint) return;
  const roadmap = roads.find(item => sameStorageIdentity(item.id, checkpoint.revision))
    ?? roads.find(item => sameStorageIdentity(item.id, snapshot.governingRoadmap));
  const task = roadmap?.nodes?.find((node: Artifact) => node.id === checkpoint.id);
  const plan = artifactList(snapshot, 'plan').find(item => sameStorageIdentity(item.id, checkpoint.plan));
  const statuses: Record<string, string> = { pending: 'Pending', 'in-progress': 'In progress', blocked: 'Blocked', paused: 'Paused', done: 'Done (recorded)' };
  const stages: Record<string, string> = { groom: 'Groom', grind: 'Grind', plan: 'Plan', implementation: 'Implementation', review: 'Review', quality: 'Quality', handoff: 'Handoff', done: 'Done' };
  const status = statuses[checkpoint.status] || (task ? task.state + ' in ' + roadmap?.version : 'Status not recorded');
  let target: Target = {};
  if (checkpoint.stage === 'plan' && plan) {
    target = { tab: 'plan', revision: plan.id, inspector: 'details', action: 'Review plan' };
  } else if (architecture) {
    const blueprint = architecture.phase === 'implementation';
    target = { tab: 'architecture', revision: architecture.id, inspector: blueprint ? 'details' : 'gates', action: blueprint ? 'View blueprint' : 'View candidate gates' };
  } else if (task) {
    target = { tab: 'roadmap', revision: roadmap?.id, node: task.id, action: 'Open task' };
  }
  return {
    ...target,
    type: checkpoint.path ? 'Task checkpoint' : checkpoint.guarded ? 'Active task' : 'Roadmap',
    title: task?.name || checkpoint.id,
    context: [checkpoint.id, task && 'Governing roadmap ' + roadmap?.version].filter(Boolean).join(' · '),
    evidence: task?.summary,
    status,
    kind: status.startsWith('Blocked') ? 'destructive' : status === 'Paused' ? 'attention' : 'neutral',
    record: checkpoint.record,
    facts: [
      ['Stage', stages[checkpoint.stage]],
      ['Owner', checkpoint.owner || task?.owner],
      ['Blocker', checkpoint.blocker],
      ['Recovery stage', stages[checkpoint.recovery?.stage]],
      ['Recovery rule', checkpoint.recovery?.rule],
      ['Unblock condition', checkpoint.recovery?.condition],
      ['Next action', checkpoint.next],
      ['Quality', architecture?.qualityStatus],
      ['Git handoff', checkpoint.handoff || (!checkpoint.path && (architecture?.handoff || architecture?.handoffStatus))],
      ['Architecture', checkpoint.candidate && !architecture ? 'No saved brief matches this checkpoint candidate.' : undefined],
    ],
  };
}

function openItems(roads: Artifact[], designs: Artifact[], architecture: Artifact | undefined, plans: Artifact[]) {
  const decisions: OverviewItem[] = [];
  const issues: OverviewItem[] = [];
  for (const road of roads) {
    const context = ['Roadmap ' + revisionLabel(road), road.status, roads.length > 1 && road.label].filter(Boolean).join(' · ');
    for (const decision of road.review?.decisions ?? []) {
      const priority = decision.triage?.priority;
      decisions.push({
        title: decision.question, context: [context, decision.owner, priority && priority + ' priority'].filter(Boolean).join(' · '),
        evidence: decision.impact, tab: 'roadmap', revision: road.id, inspector: 'overview', action: 'Review decision',
      });
    }
    for (const task of (road.nodes ?? []).filter((item: Artifact) => item.blocker)) {
      issues.push({
        title: task.name, context, evidence: task.blocker, status: 'Blocked', kind: 'destructive',
        tab: 'roadmap', revision: road.id, node: task.id, inspector: 'details', action: 'Open task',
      });
    }
  }
  for (const design of designs) {
    const tracks = [['system', 'System Design'], ['frontend', 'Frontend'], ['backend', 'Backend']];
    const designDecisions = design.designDecisions ?? tracks.flatMap(([track, discipline]) =>
      (design[track]?.designDecisions ?? []).map((decision: Artifact) => ({ ...decision, discipline })));
    for (const decision of designDecisions.filter((item: Artifact) => item.status === 'Open')) {
      decisions.push({
        title: decision.question,
        context: [design.task, 'Design ' + revisionLabel(design), decision.owner, decision.discipline].filter(Boolean).join(' · '),
        evidence: decision.rationale, tab: 'design', revision: design.id, inspector: 'decisions', action: 'Review decision',
      });
    }
  }
  if (architecture && architecture.phase !== 'implementation') {
    const target = { tab: 'architecture', revision: architecture.id, inspector: 'gates', action: 'View gates' };
    if (architecture.plan && !architecture.approval) {
      issues.push({
        ...target, title: 'Approve decision missing for ' + architecture.plan, context: 'Architecture ' + revisionLabel(architecture),
        evidence: architecture.source, status: 'Not recorded', kind: 'attention',
      });
    }
    if (architecture.approval && !['Approved', 'Checks verified'].includes(architecture.qualityStatus)) {
      issues.push({
        ...target, title: 'Quality needs attention', context: architecture.task + ' · ' + revisionLabel(architecture),
        evidence: architecture.fields?.Verification || architecture.readiness,
        status: architecture.qualityStatus, kind: qualityTone(architecture.qualityStatus),
      });
    }
  }
  for (const plan of plans) {
    const context = 'IaC ' + revisionLabel(plan) + ' · ' + plan.scope;
    const target = { tab: 'infrastructure', revision: plan.id, context };
    if (plan.planReadiness) {
      const fields = plan.fields ?? {};
      issues.push({
        ...target, title: plan.planReadiness, status: plan.planReadiness, kind: plan.kind,
        evidence: [fields['Plan completeness'], fields['Plan applyability']].filter(Boolean).join(' · ') || fields.Verification,
        inspector: 'evidence', action: 'View evidence',
      });
    }
    const checks = [...(plan.testCases ?? []), ...(plan.workflowChecks ?? [])]
      .filter(test => ['Failed', 'Error', 'Pending', 'Unknown', 'Stale', 'Unverified'].includes(test.status));
    if (checks.length) {
      const failed = checks.some(test => ['Failed', 'Error'].includes(test.status));
      const only = checks.length === 1 ? checks[0] : undefined;
      issues.push({
        ...target, title: only?.name || checks.length + ' checks need attention', evidence: only?.detail,
        status: only?.status || (failed ? 'Check failures' : 'Pending'), kind: failed ? 'destructive' : 'attention',
        inspector: 'tests', action: 'View test cases',
      });
    }
  }
  return { decisions, issues };
}

export function overviewModel(snapshot: ReviewData) {
  const closed = new Set(snapshot.closedTasks ?? []);
  const roadmaps = artifactList(snapshot, 'roadmap');
  const plans = artifactList(snapshot, 'plan');
  const designs = latestBy(artifactList(snapshot, 'design'), 'group').filter(item => !closed.has(item.task) &&
    ['In review', 'Changes requested', 'Reviewer mismatch', 'Source unverified', 'Trace unverified', 'Decision links unverified'].includes(item.status));
  const candidates = artifactList(snapshot, 'architecture');
  const activeCandidate = candidates.find(item => sameStorageIdentity(item.id, snapshot.currentTask?.architecture));
  const architecture = (activeCandidate && !activeCandidate.handoff && snapshot.currentTask.stage !== 'done' && snapshot.currentTask.status !== 'done')
    ? activeCandidate : candidates.find(item => item.phase !== 'implementation' && !item.handoff && !closed.has(item.task));
  const latestPlans = latestBy(artifactList(snapshot, 'infrastructure').filter(item => item.scope && item.sources?.plan), 'scope');
  const drafts = latestBy(roadmaps.filter(item => item.status === 'Draft'), 'group');
  const review = [
    ...drafts.filter(item => !item.paperOnly && item.reviewReady !== false).map(item => reviewRow('roadmap', item)),
    ...latestBy(plans, 'task').filter(item => item.status === 'Draft' && !closed.has(item.task))
      .map(item => reviewRow('plan', item, { inspector: 'details' })),
    ...designs.map(item => reviewRow('design', item, { context: revisionLabel(item) + ' · ' + item.task, kind: qualityTone(item.status) })),
  ];
  if (architecture && architecture.phase !== 'implementation' && !architecture.handoff) {
    review.push(reviewRow('architecture', architecture, {
      context: revisionLabel(architecture) + ' · ' + architecture.task,
      evidence: architecture.fields?.Verification,
      status: architecture.status === 'Passed' ? architecture.status : architecture.qualityStatus || architecture.status,
      kind: qualityTone(architecture.qualityStatus),
    }));
  }
  for (const item of latestPlans.filter(plan => plan.planReadiness || (plan.hasChanges && plan.qualityStatus !== 'Approved' && !plan.handoff))) {
    review.push(reviewRow('infrastructure', item, {
      title: 'Review Terraform changes', context: revisionLabel(item) + ' · ' + item.scope,
      evidence: item.fields?.['Planned changes'], status: item.planReadiness || item.qualityStatus || 'Review status unknown',
      kind: item.planReadiness ? item.kind : qualityTone(item.qualityStatus), action: 'Review plan',
    }));
  }
  const governing = roadmaps.find(item => sameStorageIdentity(item.id, snapshot.governingRoadmap));
  const openRoads = latestBy([...drafts, ...(governing ? [governing] : []), ...roadmaps.filter(item => item.status === 'Accepted')], 'group');
  const milestone=snapshot.currentMilestone,plan=plans.find(p=>p.id===milestone?.plan);
  const currentMilestone:OverviewItem|undefined=milestone?{type:'Milestone',title:roadmaps.find(r=>sameStorageIdentity(r.id,milestone.roadmap))?.nodes?.find(n=>n.id===milestone.milestoneId)?.name??milestone.milestoneId,context:milestone.milestoneId+' · '+milestone.stage,status:milestone.status,tab:milestone.plan?'plan':'roadmap',revision:milestone.plan??milestone.roadmap,node:milestone.plan?undefined:milestone.milestoneId,action:milestone.plan?'Open milestone plan':'Review milestone roadmap',facts:[['Active task',milestone.activeTask?.id],['Task progress',milestone.progress?milestone.progress.done+'/'+milestone.progress.total+' complete':undefined],['Next action',milestone.next],['Owner',milestone.owner],['Independent ready tasks',milestone.eligibility?.ready.map(r=>r.taskId).join(', ')],['Required holds',milestone.eligibility?.blocked.map(b=>b.task.taskId+': '+b.reason+' · '+b.owner).join('\n')]]}:undefined;
  return { milestone:currentMilestone,task: currentTask(snapshot, roadmaps, activeCandidate), review, ...openItems(openRoads, designs, architecture, latestPlans) };
}

const missingInspection = 'Exact revision is unavailable in this review.';
const ambiguousInspection = 'Several saved revisions match this decision.';

function decisionDomain(action: Action) {
  return (action.context?.decisionKind ?? action.kind).split('.')[0];
}

export function actionInspectionTabs(action: Action): string[] {
  const domain = decisionDomain(action);
  return domain==='quality'&&action.context?.unitKind==='milestone'?['plan']:domain === 'quality' ? ['architecture', 'infrastructure'] : [domain];
}

function matchesDecisionProof(domain: string, artifact: Artifact, action: Action) {
  const target = action.target;
  if (!target?.path || !target.sha256) return false;
  if(domain==='quality'&&action.context?.unitKind==='milestone')return artifact.unitKind==='milestone'&&artifact.milestoneId===action.context.milestoneId&&sameProof(artifact.sourceProof,target)&&sameProof(artifact.candidate,action.expected.candidate);
  if (domain === 'quality') {
    const {workflow, candidate} = action.context ?? {};
    return Boolean(candidate && candidate === action.expected?.candidate && sameStorageIdentity(target.path, workflow) &&
      sameStorageIdentity(artifact.workflow, workflow) && artifact.qualityCandidate === candidate);
  }
  if (!sameStorageIdentity(artifact.id, target.path)) return false;
  if (domain === 'requirements') {
    return artifact.status !== 'Unverified' && sameProof(artifact.revisionProof ?? artifact.binding?.revision, target);
  }
  if (domain === 'plan') {
    const source = action.expected?.source;
    return Boolean(!artifact.issue && source?.sha256 && artifact.termsSha256 &&
      artifact.termsSha256 === action.expected.termsSha256 && sameStorageIdentity(artifact.source, source.path + ' · ' + source.sha256));
  }
  return sameStorageIdentity(artifact.artifact, target.path + ' · ' + target.sha256);
}

function decisionArtifact(action: Action, snapshot: ReviewData, scope?: string): { tab?: string; artifact?: Artifact; issue?: string } {
  const domain = decisionDomain(action);
  const matches = actionInspectionTabs(action).filter(tab => !scope || tab === scope).flatMap(tab => {
    const artifacts = tab === 'requirements' ? requirementViews(snapshot) : artifactList(snapshot, tab);
    return artifacts.filter(artifact => matchesDecisionProof(domain, artifact, action))
      .map(artifact => ({ tab, artifact, artifacts }));
  });
  if (!matches.length) return { issue: missingInspection };
  const [{ tab, artifact, artifacts }] = matches;
  // Revision routes identify an artifact by ID. An ambiguous ID cannot pin its proof.
  if (matches.length > 1 || artifacts.filter(item => sameStorageIdentity(item.id, artifact.id)).length > 1) {
    return { issue: ambiguousInspection };
  }
  return { tab, artifact };
}

export function overviewReviewRows(review: OverviewItem[], actions: Action[], snapshot: ReviewData): OverviewReview[] {
  const required = actions.filter(action => action.kind !== 'review.requestChanges' && !action.context?.historical);
  const candidates = required.map(action => ({ action, ...decisionArtifact(action, snapshot) }));
  const linked = new Set<Action>();
  const rows: OverviewReview[] = review.map(item => {
    const matches = candidates.filter(({ tab, artifact }) => tab === item.tab && sameStorageIdentity(artifact?.id, item.revision));
    const decision = matches.length === 1 ? matches[0].action : undefined;
    if (decision) linked.add(decision);
    return { item, decision };
  });
  for (const decision of required) {
    if (!linked.has(decision)) rows.push({ decision });
  }
  return rows;
}

export function artifactHash({ tab, revision, node, inspector }: Target) {
  const query = new URLSearchParams();
  if (revision) query.set('revision', revision);
  if (node) query.set('node', node);
  if (inspector) query.set('inspector', inspector);
  return '#' + tab + (query.size ? '?' + query : '');
}

export function requirementHash(proof: Proof) {
  return '#requirements?' + new URLSearchParams({ requirements: proof.path, sha256: proof.sha256 });
}

export function actionInspection(action: Action, snapshot: ReviewData) {
  const { tab, artifact, issue } = decisionArtifact(action, snapshot);
  if (!artifact) return { issue };
  if (tab === 'requirements') return { href: requirementHash(action.target) };
  const inspector = decisionDomain(action) === 'quality' ? 'gates' : undefined;
  return { href: artifactHash({ tab, revision: artifact.id, inspector }) };
}

export function revisionActions(actions: Action[], snapshot: ReviewData, tab: string, revision: Artifact) {
  return actions.filter(action => decisionArtifact(action, snapshot, tab).artifact === revision);
}

export function actionRevision(action: Action, snapshot: ReviewData) {
  const { artifact } = decisionArtifact(action, snapshot);
  const domain = decisionDomain(action);
  if (domain === 'requirements') return action.detail?.revision ?? artifact?.revision ?? action.target?.path;
  if (domain === 'quality') return artifact ? revisionLabel(artifact) : action.context?.candidate;
  if (artifact?.version) return revisionLabel(artifact);
  return action.context?.revision ?? action.detail?.version ?? action.detail?.plan?.id ?? action.target?.path;
}

export function decisionQueues(actions: Action[]) {
  const current = actions.filter(action => !action.context?.historical);
  const candidates = current.filter(action => action.kind !== 'review.requestChanges');
  return {
    ready: candidates.filter(action => action.eligible),
    blocked: candidates.filter(action => !action.eligible),
    optional: current.filter(action => action.kind === 'review.requestChanges'),
  };
}

export function deferredQuestions(snapshot: ReviewData) {
  const questions = [
    ...(snapshot.communication?.requirements ?? []).flatMap((item: Artifact) => item.decisions ?? []),
    ...artifactList(snapshot, 'roadmap').flatMap(item => item.review?.decisions ?? []),
  ];
  return questions.filter(question => ['medium', 'low'].includes(question.triage?.priority) && !question.blocking);
}

export function requirementViews(snapshot: ReviewData, binding?: RequirementBinding): Artifact[] {
  const revisions: Artifact[] = snapshot.communication?.requirements ?? [];
  if (!binding) return revisions;
  const selected = revisions.find(view => sameStorageIdentity(view.id, binding.revision.path));
  if (selected?.accepted && sameProof(selected.binding?.revision, binding.revision) &&
      (!binding.acceptance || sameProof(selected.binding?.acceptance, binding.acceptance))) return [selected];
  return [{
    id: binding.revision.path, stream: 'Bound requirements', revision: binding.revision.path,
    title: 'Bound requirements could not be verified', status: 'Unverified', accepted: false,
    issue: 'The selected delivery binding does not match verified requirements evidence.', revisionProof: binding.revision,
  }];
}

function typedExchangeMatch(snapshot:ReviewData,request:any,binding:RequirementBinding|undefined,milestoneId:string,taskId?:string){
 if(request?.schemaVersion!==2)return false;
 const plan=(snapshot.plan??[]).find(p=>p.unitKind==='milestone'&&p.milestoneId===milestoneId&&p.approvalState==='current'),ids=new Set<string>(),pending=taskId?[taskId]:[];
 for(const id of pending){if(ids.has(id))continue;ids.add(id);for(const group of plan?.replacements??[])if(group.children.includes(id))pending.push(group.from);const task=plan?.taskHistory?.find(t=>t.id===id);for(const dep of task?.dependencies??[])pending.push(dep,...(plan?.replacements?.find(r=>r.from===dep)?.children??[]));}
 if(request.affectedWork?.length)return request.affectedWork.some(w=>w.milestoneId===milestoneId&&(!taskId||!w.taskIds?.length||w.taskIds.some(id=>ids.has(id))));
 if(!binding||!sameProof(binding.revision,request.requirements?.revision)||!sameProof(binding.acceptance,request.requirements?.acceptance))return false;
 const obligations=taskId?new Set((plan?.taskHistory??[]).filter(t=>ids.has(t.id)).flatMap(t=>t.obligationIds)):undefined;
 const links=plan?(plan.obligations??[]).filter(o=>!obligations||obligations.has(o.id)).flatMap(o=>o.requirementLinks):(snapshot.roadmap??[]).filter(r=>r.unitKind==='milestone').flatMap(r=>r.nodes??[]).find(n=>n.id===milestoneId)?.requirementLinks??[];
 return links.some(link=>request.requirementIds?.includes(link.requirement)||link.criteria?.some(id=>request.criterionIds?.includes(id))||link.direction?.some(id=>request.directionIds?.includes(id)));
}
export function exchangeViews(snapshot: ReviewData, binding?: RequirementBinding, taskId?: string,milestoneId?:string): Artifact[] {
  const exchanges: Artifact[] = snapshot.communication?.exchanges ?? [];
  if(milestoneId)return exchanges.filter(view=>typedExchangeMatch(snapshot,view.request,binding,milestoneId,taskId));
  if (!taskId) return exchanges;
  return exchanges.filter(view => {
    if (!view.request||view.request.schemaVersion===2) return false;
    const affected = Array.isArray(view.affectedTasks) ? view.affectedTasks : [];
    return affected.includes(taskId) || view.request.origin?.task === taskId ||
      (!affected.length && binding && view.request.requirements?.revision?.sha256 === binding.revision.sha256);
  });
}

function sameProof(left?: Proof, right?: Proof) {
  return sameStorageIdentity(left?.path, right?.path) && left?.sha256 === right?.sha256;
}

export function defaultExchange(exchanges: Artifact[], binding?: RequirementBinding, taskId?: string,milestoneId?:string) {
  if ((!taskId&&!milestoneId) || !binding) return;
  const pending = exchanges.filter(view => {
    const request = view.request;
    if (!request || !['open', 'waiting', 'responded'].includes(view.status)) return false;
    const exactTask = milestoneId?request.schemaVersion===2:(view.affectedTasks ?? request.affectedTasks ?? []).includes(taskId) || request.origin?.task === taskId;
    return exactTask && sameProof(request.requirements?.revision, binding.revision) &&
      sameProof(request.requirements?.acceptance, binding.acceptance);
  });
  return pending.length === 1 ? pending[0].id : undefined;
}

export function containsWords(query: string, ...fields: unknown[]) {
  const text = fields.filter(field => typeof field === 'string').join(' ').toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => text.includes(word));
}

export function changedFileCount(files: ChangeFile[]) {
  return files.length + (files.length === 1 ? ' changed file' : ' changed files');
}

export function changeTree(files: ChangeFile[]) {
  const order = new Intl.Collator(undefined, { numeric: true });
  const root: ChangeFolder = { name: '', path: '', count: files.length, folders: [], files: [] };
  const folders = new Map([['', root]]);
  for (const file of files) {
    const parts = file.path.split('/').slice(0, -1);
    let branch = root;
    for (const name of parts) {
      const path = branch.path ? branch.path + '/' + name : name;
      let child = folders.get(path);
      if (!child) {
        child = { name, path, count: 0, folders: [], files: [] };
        folders.set(path, child);
        branch.folders.push(child);
      }
      child.count++;
      branch = child;
    }
    branch.files.push(file);
  }
  for (const folder of folders.values()) {
    folder.folders.sort((a, b) => order.compare(a.name, b.name));
    folder.files.sort((a, b) => order.compare(a.path, b.path));
  }
  return root;
}

export const diffLabels: Record<DiffKind, [string, string]> = {
  staged: ['Staged', 'HEAD → index'],
  unstaged: ['Unstaged', 'Index → worktree'],
  untracked: ['Untracked', 'New file'],
  conflict: ['Conflict', 'Combined diff'],
};

export function patchLines(patch: string) {
  let columns = 0;
  return patch.split('\n').map(line => {
    if (line.startsWith('diff --')) columns = 0;
    const hunk = line.match(/^(@@+) /);
    if (hunk) columns = hunk[1].length - 1;
    const prefix = columns && !hunk && !line.startsWith('\\') ? line.slice(0, columns) : '';
    const style = !prefix ? 'ov-patch-meta' : prefix.includes('+') ? 'ov-patch-add' : prefix.includes('-') ? 'ov-patch-remove' : '';
    return { line, style };
  });
}

export type ExpectedTerms = { target: Proof; [term: string]: unknown };
export type DecisionRequest = {
  schemaVersion: 1;
  requestId: string;
  actionId: string;
  expected: ExpectedTerms;
  by: string;
  comment: string;
};
export type RecordedDecision = {
  status: 'recorded';
  requestId: string;
  result?: { recovery?: { reason?: string; owner?: string } };
  auditWarnings?: string[];
  reused?: boolean;
};

function canonicalJson(value: unknown) {
  return JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
}

export function sameDecisionTerms(current: Action | undefined, reviewed: Action) {
  return current?.id === reviewed.id && current.kind === reviewed.kind && current.eligible === reviewed.eligible &&
    current.owner === reviewed.owner && canonicalJson(current.expected) === canonicalJson(reviewed.expected);
}

export function actionDetails(action: Action) {
  const detail = action.detail ?? {};
  const lines: string[] = [];
  if (detail.problem) lines.push(detail.problem);
  if (detail.outcome) lines.push('Intended outcome: ' + detail.outcome);
  if (detail.summary) lines.push(detail.summary);
  if (detail.document) lines.push(detail.document);
  if (detail.reviewStatus) lines.push('Current review: ' + detail.reviewStatus);
  if (typeof detail.decision === 'string') lines.push(detail.decision);
  if (detail.scope?.in?.length) lines.push('Included: ' + detail.scope.in.join(', '));
  if (detail.scope?.out?.length) lines.push('Excluded: ' + detail.scope.out.join(', '));
  for (const requirement of Array.isArray(detail.requirements) ? detail.requirements : []) {
    if (requirement && typeof requirement === 'object') lines.push(requirement.behavior,
      ...(requirement.acceptance ?? []).map((criterion: Artifact) => '• ' + criterion.text));
  }
  for (const direction of detail.direction ?? []) lines.push(direction.kind + ': ' + direction.text);
  for (const task of Array.isArray(detail.tasks)?detail.tasks:[]) lines.push(task.title, ...(task.acceptance ?? []).map((criterion: string) => '• ' + criterion));
  if (typeof detail.plan === 'string') lines.push('Plan: ' + detail.plan);
  if (detail.plan && typeof detail.plan === 'object') {
    lines.push('Plan: ' + detail.plan.id, 'Approved scope: ' + (detail.plan.scope ?? []).join(', '),
      'Endpoint: ' + detail.plan.endpoint, 'Required checks: ' + (detail.quality?.checks ?? []).join(', '));
  }
  if (detail.candidate) lines.push('Candidate: ' + detail.candidate);
  for (const check of detail.checks ?? []) lines.push('Check ' + check.id + ': ' + check.outcome + ' · ' + check.reference);
  if (detail.design) lines.push(detail.design.title, detail.design.summary);
  return lines.filter(Boolean).join('\n\n') || 'Inspect the exact evidence in its owning review view before deciding.';
}
