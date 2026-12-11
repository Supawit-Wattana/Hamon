import {sameStorageIdentity} from './storage-identity.ts';
import { createInfrastructureReview } from '../../../overdrive/assets/infrastructure-review.mjs';
import { renderPlanDocument } from '../../../overdrive/assets/plan-document.mjs';
import { fallbackLayout, graphView } from '../../lib/graph-model.mjs';
import type { Artifact, Flow, GraphEdge, GraphNode, Layout, ReviewData } from './types';

export const infrastructure = createInfrastructureReview();
export const { sourceLabels } = infrastructure;
export const designDetails = {
  frontend: {label: 'Frontend', item: 'screen', icon: 'panels-top-left'},
  backend: {label: 'Backend', item: 'service step', icon: 'server'},
};
export const testTypeLabels: Record<string,string> = {unit: 'Unit', integration: 'Integration', regression: 'Regression', e2e: 'E2E'};
export const mapChangeLabels = {added: 'Added', edited: 'Edited', deleted: 'Deleted'};

const candidateTabs = ['details', 'gates', 'tests', 'evidence'];
export const tabs = {
  roadmap: {
    title: 'Roadmap review', mapLabel: 'Task dependencies', caption: 'Task dependencies at review time',
    detailLabel: 'Task', inspectorTabs: ['overview', 'details', 'gates', 'evidence'],
    history: 'Roadmap revisions', workspace: 'Task map', inspector: 'Roadmap inspector',
    empty: 'No roadmap revisions saved yet.',
    evidence: {decision: 'Roadmap decision', source: 'Roadmap source', artifact: 'Frozen evidence'},
  },
  plan: {
    title: 'Plan review', detailLabel: 'Scope', inspectorTabs: candidateTabs,
    history: 'Plan revisions', workspace: 'Plan text', inspector: 'Plan inspector', empty: 'No task plans saved yet.',
    evidence: {source: 'Plan source', artifact: 'Workflow record', planSha256: 'Plan digest', termsSha256: 'Terms digest'},
  },
  design: {
    title: 'System Design', mapLabel: 'System boundaries and data flows',
    caption: 'Select a component to inspect its boundaries, connections, and acceptance criteria',
    flowName: 'Component review order', detailLabel: 'Component',
    inspectorTabs: ['details', 'supporting', 'traceability', 'suites', 'decisions', 'gates', 'evidence'],
    history: 'Design history', workspace: 'System map', inspector: 'Design inspector',
    empty: 'No design review evidence saved yet.',
    evidence: {decision: 'Design decision', source: 'Design source', artifact: 'Review evidence'},
  },
  architecture: {
    title: 'Architecture review', caption: 'Select a component or file to inspect its relationships',
    flowName: 'Architecture walkthrough', evidenceStep: {id: 'Verification', name: 'Candidate checks'},
    detailLabel: 'Details', inspectorTabs: ['details', 'traceability', 'gates', 'tests', 'evidence'],
    history: 'Architecture history', workspace: 'Code map', inspector: 'Code inspector',
    empty: 'No architecture snapshots saved yet.',
    evidence: {source: 'Snapshot and base', artifact: 'Frozen evidence', handoff: 'Git endpoint'},
  },
  infrastructure: {
    title: 'Infrastructure review', caption: 'Select a resource to inspect its sources',
    flowName: 'Resource dependencies and plan evidence', evidenceStep: {id: 'Plan evidence', name: 'Plan and policy results'},
    detailLabel: 'Resource', inspectorTabs: candidateTabs,
    history: 'Plan history', workspace: 'Resource map', inspector: 'Resource inspector',
    empty: 'Load a state file, plan file, or parsed IaC AST to start review.',
    evidence: {decision: 'Quality decision', source: 'Candidate and base', artifact: 'Saved evidence', handoff: 'Git endpoint'},
  },
};
export type DeliveryTab = keyof typeof tabs;
export type Fact = [string, any];
export type Change = keyof typeof mapChangeLabels;

export function reviewHash(mode: string, query: Record<string,string | null | undefined> = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) search.set(key, value);
  return '#' + mode + (search.size ? '?' + search : '');
}
export function artifactHash(tab: string, artifact: Artifact, inspector?: string, node?: string) {
  return reviewHash(tab, {revision: artifact.id, inspector, node});
}
export function snapshotLabel(artifact: Artifact) {
  const version = artifact.version || artifact.id;
  return artifact.round ? version + ' · Round ' + artifact.round : version;
}
export const revisionGroup = (artifact: Artifact) => artifact.unitKind==='milestone'&&artifact.milestoneId?JSON.stringify(['milestone',artifact.milestoneId]):artifact.group || artifact.scope || artifact.id;

const date = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeZone: 'UTC'});
const dateTime = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
export function revisionTimestamp(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? (value.length === 10 ? date : dateTime).format(parsed) : value;
}

export function groupBy<T, K>(items: Iterable<T>, key: (item: T) => K) {
  const groups = new Map<K,T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}
export function workingRevisions(tab: DeliveryTab, data: ReviewData, artifacts: Artifact[]) {
  const closed = new Set(data.closedTasks ?? []);
  const latest = (items: Artifact[], key: string) => Array.from(groupBy(items, item => item[key]).values(), items => items[0]);
  let active: Artifact[];
  if (tab === 'roadmap') active = latest(artifacts.filter(item => item.status === 'Draft'), 'group');
  else if (tab === 'plan') active = Array.from(groupBy(artifacts,revisionGroup).values(),items=>items[0]).filter(item => item.status === 'Draft' && !closed.has(item.task));
  else if (tab === 'design') active = latest(artifacts, 'group').filter(item => !closed.has(item.task) &&
    ['In review', 'Changes requested', 'Reviewer mismatch', 'Source unverified', 'Trace unverified', 'Decision links unverified'].includes(item.status));
  else if (tab === 'architecture') active = artifacts.filter(item => sameStorageIdentity(item.id, data.currentTask?.architecture) && !item.handoff &&
    data.currentTask.stage !== 'done' && data.currentTask.status !== 'done');
  else active = latest(artifacts.filter(item => item.scope && item.sources?.plan), 'scope')
    .filter(item => item.planReadiness || (item.hasChanges && item.qualityStatus !== 'Approved' && !item.handoff));
  return new Set(active.map(item => item.id));
}

export function qualityKind(status: string) {
  if (['Passed', 'Approved', 'Checks verified'].includes(status)) return 'positive';
  if (['Failed', 'Error', 'Changes requested'].includes(status)) return 'destructive';
  if (['Pending', 'Unknown', 'Stale', 'Unverified', 'Stale evidence'].includes(status)) return 'attention';
  return 'neutral';
}
export function approvalBadge(tab: DeliveryTab, artifact: Artifact) {
  const state = artifact.approvalState;
  if (!state) return undefined;
  if (state === 'paper-only') return {label: 'Paper-only review', kind: 'attention'};
  if (state === 'conflict') return {label: 'Needs reconciliation', kind: 'attention'};
  const labels = tab === 'roadmap' ? ['Current acceptance', 'Previously accepted'] :
    ['architecture', 'infrastructure'].includes(tab) ? ['Current Quality', 'Previously verified'] :
      ['Current approval', 'Previously approved'];
  return state === 'current' ? {label: labels[0], kind: 'positive'} : {label: labels[1], kind: 'neutral'};
}
export function progression(tab: DeliveryTab, artifact: Artifact) {
  if (artifact.paperOnly) return {label: 'Paper-only', kind: 'attention'};
  if (tab === 'plan' && artifact.readiness) {
    const kind = {'Ready to implement': 'positive', 'In delivery': 'positive',Complete:'positive','Local testing pending':'attention', Paused: 'attention', Blocked: 'destructive',
      Unverified: 'attention'}[artifact.readiness] || 'neutral';
    return {label: artifact.readiness, kind};
  }
  if (artifact.planReadiness) return {label: artifact.planReadiness, kind: artifact.kind};
  if (artifact.handoff) return {label: 'Handed off', kind: 'positive'};
  if (artifact.status !== 'Passed' && artifact.qualityStatus) {
    const status = artifact.qualityStatus;
    const label = status === 'Approved' && artifact.finalQualityVerified === false ? 'Pre-commit verified' :
      ({Pending: 'Quality pending', Approved: 'Quality approved'}[status] ?? status);
    return {label, kind: qualityKind(status)};
  }
  return {label: artifact.status, kind: artifact.kind};
}
export function qualityDecisionLabel(artifact: Artifact) {
  const decision = artifact.qualityDecision;
  if (!decision) return artifact.qualityDecisionIssue || 'No human Quality decision verified';
  return (decision.outcome === 'approved' ? 'Approved' : 'Changes requested') + ' · ' + decision.by + ' · ' +
    decision.reference + (artifact.qualityStatus === 'Stale evidence' ? ' · Historical candidate' : '');
}

export function traceContext(data: ReviewData, tab: string, artifact: Artifact, node?: string) {
  if(artifact.unitKind==='milestone'){if(tab==='roadmap')return artifact.nodes?.some(item=>item.id===node)?{roadmap:artifact.id,milestone:node}:undefined;return artifact.governingRoadmap?{roadmap:artifact.governingRoadmap,milestone:artifact.milestoneId,plan:tab==='plan'?artifact.id:artifact.governingPlan,...(tab==='plan'&&node?{task:node}:{})}:undefined;}
  if (tab === 'roadmap') {
    return artifact.nodes?.some(item => item.id === node) ? {roadmap: artifact.id, task: node} : undefined;
  }
  if (!artifact.governingRoadmap || !artifact.task) return undefined;
  const boundPlans: Artifact[] = tab === 'design' ? (data.plan ?? []).filter(plan =>
    sameStorageIdentity(plan.designArtifact?.path, artifact.id) && artifact.artifact?.endsWith(' · ' + plan.designArtifact.sha256)) : [];
  const plan = tab === 'plan' ? artifact.id : artifact.governingPlan ||
    (boundPlans.find(item => sameStorageIdentity(item.id, data.currentTask?.plan)) ?? boundPlans[0])?.id;
  return plan ? {roadmap: artifact.governingRoadmap, task: artifact.task, plan} : undefined;
}
export function designTraceTargets(row): Fact[] {
  return [['Quality rule', row.qualityRule],
    ...(row.testCases ? [['Planned case IDs', row.testCases.join(', ')] as Fact] : []),
    ...(row.testScenarios ? [['Planned scenario IDs', row.testScenarios.join(', ')] as Fact] : [])];
}
export function architectureDecisionFacts(decision): Fact[] {
  return [
    ['Owner', decision.owner], ['Choice', decision.choice], ['Context', decision.context],
    ['Rationale', decision.rationale], ['Tradeoff', decision.tradeoff],
    ['Components', decision.components?.join(', ')],
    ['Verification', decision.verification?.map(({node, check}) => node + ' · ' + check).join('\n')],
    ...(decision.alternatives ? [['Alternatives', decision.alternatives.map(({choice, reason}) =>
      choice + ' · ' + reason).join('\n')] as Fact] : []),
    ...(decision.revisit ? [['Revisit when', decision.revisit] as Fact] : []),
  ];
}
export function architectureDecisionStatus(artifact: Artifact, plans: Artifact[]) {
  if (artifact.status === 'Approved') return 'Design approved';
  if (['In review', 'Decision recorded'].includes(artifact.status) &&
      plans.some(plan => plan.status === 'Approved' && !plan.paperOnly && plan.designArtifact &&
        sameStorageIdentity(artifact.artifact, plan.designArtifact.path + ' · ' + plan.designArtifact.sha256))) return 'Plan approved';
  return artifact.status;
}
export const testSuiteFacts = ({layer, setup, verifier}): Fact[] => [['Layer', layer], ['Shared setup', setup], ['Verifier', verifier]];
export const testDesignFacts = ({setup, action, expected, cases}): Fact[] =>
  [['Setup', setup], ['Action', action], ['Expected result', expected], ['Linked cases', cases?.join(', ')]];
export function testTypesFor(item, layer = ''): string[] {
  const types: string[] = item.types ?? [];
  if (types.some(type => type !== 'regression')) return types;
  const key = layer.toLowerCase().replace(/[\s_-]+/g, '');
  const inherited = key === 'endtoend' ? 'e2e' : key;
  return Object.hasOwn(testTypeLabels, inherited) ? [...new Set([inherited, ...types])] : types;
}
export function testSuiteCount(suites) {
  const count = (number, label) => number + ' ' + label + (number === 1 ? '' : 's');
  return [count(suites.reduce((sum, suite) => sum + suite.scenarios.length, 0), 'scenario'),
    count(suites.reduce((sum, suite) => sum + suite.cases.length, 0), 'case')].join(' · ');
}
export function ruleFacts(rule): Fact[] {
  const timing = {'test-first': 'During test-first work', 'implementation-exit': 'Before candidate review',
    'quality-gate': 'At the final Quality Gate'}[rule.enforceAt];
  const schedule: Fact[] = timing ? [['Enforced', timing], ['Tasks', rule.tasks?.join(', ') || 'All tasks']] : [];
  const metric: Fact[] = rule.metric ? [['Metric target', rule.metric.operator + ' ' + rule.metric.target + ' ' + rule.metric.unit]] : [];
  return [['Applies', rule.applies], ...schedule, ['Passes when', rule.pass], ...metric, ['Evidence', rule.evidence],
    ['Decider', rule.decider], ['If unmet', rule.onFail]];
}
export function candidateGateFacts(tab: DeliveryTab, artifact: Artifact, roadmap?: Artifact) {
  const rules = roadmap?.gates || {};
  const reviewingDesign = tab === 'design';
  const reviewingPlan = tab === 'plan';
  const implementation = artifact.phase === 'implementation';
  const scoped = rule => artifact.unitKind==='milestone'?(!rule.milestones?.length||rule.milestones.includes(artifact.milestoneId)):!rule.tasks?.length||rule.tasks.includes(artifact.task);
  const declared = (rules = []): Fact[] => rules.flatMap(rule => [['Declared rule', rule.title], ...ruleFacts(rule)]);
  const approve: Fact[] = [['Decision', artifact.approval || (reviewingPlan ? artifact.status : 'No Approve decision recorded')]];
  if (reviewingPlan) approve.push(['Delivery readiness', artifact.readiness], ['Reason', artifact.readinessReason]);
  approve.push(['Task plan', artifact.plan],
    ...declared(reviewingPlan || reviewingDesign ? rules.approve?.filter(scoped) : rules.approve));

  const quality: Fact[] = [['Decision', implementation || reviewingPlan&&!artifact.qualityCandidate ? 'Evaluate on the delivery candidate' : qualityDecisionLabel(artifact)]];
  if (!reviewingDesign && !reviewingPlan && !implementation) quality.push(['Candidate and base', artifact.source]);
  quality.push(['Workflow candidate', artifact.qualityCandidate]);
  if (reviewingDesign) quality.push(['Implementation evidence', 'No implementation candidate linked']);
  else if (!reviewingPlan) quality.push(['Check results', artifact.fields?.['Workflow verification'] || artifact.fields?.Verification]);
  if (!reviewingPlan||artifact.unitKind==='milestone'&&artifact.qualityCandidate) quality.push(['Gate verification', artifact.qualityReadiness??artifact.readiness],['Check results',artifact.fields?.['Workflow verification']],['Quality status',artifact.qualityStatus]);
  if (artifact.sources) quality.push(['Terraform plan', artifact.sources.plan || 'Unavailable'],
    ['Plan completeness', artifact.fields?.['Plan completeness']], ['Plan applyability', artifact.fields?.['Plan applyability']],
    ['Apply record', artifact.fields?.['Apply status']], ['Saved evidence', artifact.artifact]);
  quality.push([artifact.unitKind==='milestone'?'Local handoff':'Git handoff', artifact.handoff ? 'Verified · ' + artifact.handoff : artifact.handoffStatus],
    ...declared(rules.quality?.filter(rule => !artifact.task || !rule.enforceAt || scoped(rule))));
  return {approve, quality};
}

// The plan formatter creates a local document fragment entirely from text nodes and
// allowlisted HTTP(S) anchors. Svelte controls its lifecycle and surrounding view.
export function planDocument(host: HTMLElement, options: {text: string, outline?: boolean, outlineId?: string}) {
  function render({text, outline = true, outlineId}: typeof options) {
    const document = renderPlanDocument(text, {outline});
    const contents = document.querySelector('.ov-plan-outline');
    if (contents && outlineId) contents.id = outlineId;
    host.replaceChildren(document);
  }
  render(options);
  return {update: render};
}

export type FlowStep = {id: string, name: string, node?: string, inspector: string, gate?: string, note?: string};
export type Walkthrough = {name: string, steps: FlowStep[], connections?: string[]};
export function walkthroughs(tab: DeliveryTab, artifact: Artifact, nodes: GraphNode[]): Walkthrough[] {
  if (tab === 'plan') return [];
  const data = tabs[tab];
  const steps: FlowStep[] = nodes.map(node => ({
    id: node.id, name: node.name || node.id, node: node.id, inspector: 'details',
    note: node.blocker || node.summary || (node.checks?.length ? node.checks.join('. ') + '.' :
      [node.state, sourceLabels[node.provenance?.inventory]].filter(Boolean).join(' · ')),
  }));
  const byId = new Map(steps.map(step => [step.id, step]));
  if (artifact.designFlows?.length) return artifact.designFlows.map(({name, steps, connections}) =>
    ({name, steps: steps.map(id => byId.get(id)).filter(Boolean), connections})).filter(flow => flow.steps.length);
  const flows: Walkthrough[] = [];
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  for (const id of new Set<string>(artifact.entryPoints ?? [])) {
    if (!nodeById.has(id)) continue;
    const visited = new Set([id]);
    const pending = [id];
    for (const current of pending) {
      for (const edge of nodeById.get(current)?.relationships ?? []) {
        if (edge.from !== current || edge.confidence !== 'confirmed' || visited.has(edge.to) || !byId.has(edge.to)) continue;
        visited.add(edge.to);
        pending.push(edge.to);
      }
    }
    flows.push({name: 'From ' + byId.get(id).name, steps: pending.map(key => byId.get(key))});
  }
  if ('evidenceStep' in data) steps.push({...data.evidenceStep, inspector: 'evidence', note: artifact.fields?.Verification});
  if (steps.length) flows.unshift({name: 'flowName' in data ? data.flowName : data.mapLabel, steps});
  if (artifact.review) flows.push({name: 'Gate rules', steps: Object.entries<any[]>(artifact.gates ?? {}).map(([key, rules]) => ({
    id: key, name: key === 'approve' ? 'Approve Gate' : 'Quality Gate',
    inspector: 'gates', gate: key, note: rules.map(rule => rule.title).join(' · '),
  }))});
  return flows.filter(flow => flow.steps.length);
}
export function flowModel(flow: Walkthrough, edges: GraphEdge[], index: number): Flow {
  const indexed = edges.map((edge, index): GraphEdge & {index: number} => ({...edge, index}));
  const directed = groupBy(indexed, edge => JSON.stringify([edge.from, edge.to]));
  return {
    index,
    nodes: flow.steps.map(step => step.node ?? ''),
    transitions: flow.steps.slice(1).map((target, offset) => {
      const candidates = directed.get(JSON.stringify([flow.steps[offset].node, target.node])) ?? [];
      const links = candidates.filter(edge => flow.connections ? edge.label === flow.connections[offset] :
        ['dependency', 'relationship', 'confirmed'].includes(edge.kind));
      return links.length === 1 ? links[0].index : -1;
    }),
  };
}

export function changedFields(before = {}, after = {}): [string, any, any][] {
  return [...new Set([...Object.keys(after), ...Object.keys(before)])]
    .filter(key => before[key] !== after[key]).map(key => [key, before[key], after[key]]);
}
export function mapCardFields(node: GraphNode) {
  const lines = (values?: any[]) => values?.length ? values.join('\n') : undefined;
  const record = (values?) => lines(Object.entries(values ?? {}).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => key + ' · ' + value));
  return {
    Name: node.name, Summary: node.summary, Status: node.state, Owner: node.owner, Priority: node.priority,
    'Coarse card': node.coarseCard, Estimate: node.estimateMinutes && node.estimateMinutes + ' min',
    Blocker: node.blocker, 'Acceptance criteria': node.provenance ? undefined : lines(node.checks),
    Dependencies: lines(node.dependencies?.slice().sort()), Path: node.path, Component: node.component,
    'Design links': lines(node.designNodes), 'Design links inherited': node.designNodesInherited === undefined
      ? undefined : node.designNodesInherited ? 'Yes' : 'No',
    'Design details': record(node.details), Contract: record(node.contract), 'Screen preview': record(node.preview),
    'Architecture decisions': lines(node.architectureDecisions?.map(decision => [
      decision.id + ' · ' + decision.title, ...architectureDecisionFacts(decision).map(([label, value]) => label + ' · ' + value),
      decision.supersedes && 'Supersedes · ' + decision.supersedes.id].filter(Boolean).join('\n'))),
    'Planned action': node.planned, 'Resource source': sourceLabels[node.provenance?.inventory],
    'Dependency source': sourceLabels[node.provenance?.dependencySource], 'Path source': sourceLabels[node.provenance?.pathSource],
  };
}

export type Attributes = {rows: Fact[], redacted: boolean};
function comparePlanAttributes(artifact: Artifact, prior: Artifact): Attributes {
  const rows: Fact[] = [];
  let redacted = false;
  if (!prior.planAttributes || !artifact.planAttributes) return {rows, redacted};
  for (const id of new Set<string>([...prior.planAttributes.keys(), ...artifact.planAttributes.keys()])) {
    const before = prior.planAttributes.get(id) || new Map();
    const after = artifact.planAttributes.get(id) || new Map();
    const paths: string[] = [];
    for (const path of new Set<string>([...before.keys(), ...after.keys()])) {
      const previous = before.get(path);
      const current = after.get(path);
      if (previous === null || current === null) redacted = true;
      else if (previous !== current) paths.push(path);
    }
    if (paths.length) rows.push([id, paths.sort().join(', ')]);
  }
  return {rows, redacted};
}
const contentKey = (value: unknown) => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
function compareEdges(after: GraphEdge[], before: GraphEdge[]) {
  const identity = (edge: GraphEdge) => JSON.stringify([edge.from, edge.to, edge.label]);
  const groups = groupBy(before, identity);
  const compared: GraphEdge[] = [];
  const signature = ({id, ...edge}: GraphEdge) => contentKey(edge);
  for (const [id, current] of groupBy(after, identity)) {
    const previous = groups.get(id) || [];
    const changed = [];
    for (const edge of current) {
      const key = signature(edge);
      const match = previous.findIndex(item => signature(item) === key);
      if (match === -1) changed.push(edge);
      else {
        compared.push(edge);
        previous.splice(match, 1);
      }
    }
    compared.push(...changed.map((edge, index) => ({...edge, change: index < previous.length ? 'edited' : 'added'})));
    previous.splice(0, changed.length);
  }
  for (const previous of groups.values()) {
    compared.push(...previous.map(edge => ({...edge, previousId: edge.id, id: JSON.stringify(['baseline', edge.id]), change: 'deleted'})));
  }
  return compared;
}
export function compareMaps(tab: DeliveryTab, artifact: Artifact, prior: Artifact, current: ReturnType<typeof graphView>) {
  const baseline = graphView(tab, prior);
  // A candidate can retain a deleted path as a review card after removing the file.
  const present = (node: GraphNode) => tab !== 'architecture' || node.state !== 'Deleted';
  const before = new Map<string,GraphNode>(baseline.nodes.filter(present).map(node => [node.id, node]));
  const after = new Map<string,GraphNode>(current.nodes.filter(present).map(node => [node.id, node]));
  const edges = compareEdges(current.edges.filter(edge => after.has(edge.from) && after.has(edge.to)),
    baseline.edges.filter(edge => before.has(edge.from) && before.has(edge.to)));
  const changedEndpoints = new Set(edges.filter(edge => edge.change).flatMap(edge => [edge.from, edge.to]));
  const attributes = comparePlanAttributes(artifact, prior);
  const attributePaths = new Map(attributes.rows);
  const changes = new Map<string,Change>();
  const proofChanges = new Set<string>();
  const content = ({fileProof, relationships, dependencies, ...node}: GraphNode) => contentKey({
    ...node, dependencies: dependencies?.slice().sort(), relationships: relationships?.map(contentKey).sort(),
  });
  for (const [id, node] of after) {
    const previous = before.get(id);
    if (!previous) changes.set(id, 'added');
    else {
      if (node.fileProof && previous.fileProof && contentKey(node.fileProof) !== contentKey(previous.fileProof)) proofChanges.add(id);
      if (changedEndpoints.has(id) || attributePaths.has(id) || proofChanges.has(id) || content(node) !== content(previous)) {
        changes.set(id, 'edited');
      }
    }
  }
  const nodes = [...after.values()];
  for (const [id, node] of before) {
    if (after.has(id)) continue;
    nodes.push(node);
    changes.set(id, 'deleted');
  }
  return {nodes, edges, changes, prior, before, after, baseline, attributes, attributePaths, proofChanges};
}
export type Comparison = ReturnType<typeof compareMaps>;

export function usableLayout(layout: Layout | undefined, graph: {nodes: GraphNode[], edges: GraphEdge[]}, digest?: string) {
  if (!layout || digest && layout.digest !== digest) return undefined;
  const {width, height, nodes, edges} = layout;
  const positive = (value: number) => Number.isFinite(value) && value > 0;
  if (!positive(width) || !positive(height) || !Array.isArray(nodes) || nodes.length !== graph.nodes.length ||
      !Array.isArray(edges) || edges.length !== graph.edges.length) return undefined;
  const boxes = new Map(nodes.map(box => [box?.id, box]));
  const routes = new Map(edges.map(edge => [edge?.id, edge]));
  const coversNodes = graph.nodes.every(({id}) => {
    const box = boxes.get(id);
    return box && positive(box.width) && positive(box.height) && Number.isFinite(box.x) && Number.isFinite(box.y) &&
      box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;
  });
  const coversEdges = graph.edges.every(({id,from,to}) => {
    const edge = routes.get(id);
    return edge && edge.from === from && edge.to === to && typeof edge.path === 'string' && edge.path.startsWith('M');
  });
  return coversNodes && coversEdges ? layout : undefined;
}

export function comparisonLayout(comparison: Comparison, currentGraph: ReturnType<typeof graphView>,
  currentLayout?: Layout, baselineLayout?: Layout): Layout {
  const {nodes, edges, changes, after, baseline} = comparison;
  const base: Layout = after.size ? (currentLayout ?? fallbackLayout(currentGraph.nodes, currentGraph.edges)) :
    (baselineLayout ?? fallbackLayout(baseline.nodes, baseline.edges));
  const boxes = base.nodes.filter(box => (after.size ? after : comparison.before).has(box.id));
  const deleted = after.size ? nodes.filter(node => changes.get(node.id) === 'deleted') : [];
  const reserved: Layout | undefined = deleted.length ? fallbackLayout(deleted, []) : undefined;
  const offset = base.height + 40;
  if (reserved) boxes.push(...reserved.nodes.map(box => ({...box, y: box.y + offset})));
  const byId = new Map(boxes.map(box => [box.id, box]));
  const paths = new Map(base.edges.map(edge => [edge.id, edge.path]));
  const routed = edges.flatMap(edge => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) return [];
    const preserved = edge.change === 'deleted' ? (!after.size && paths.get(edge.previousId)) : paths.get(edge.id);
    if (preserved) return [{...edge, path: preserved}];
    const ascending = to.y >= from.y;
    const x1 = from.x + from.width / 2;
    const x2 = to.x + to.width / 2;
    const y1 = ascending ? from.y + from.height : from.y;
    const y2 = ascending ? to.y : to.y + to.height;
    const middle = (y1 + y2) / 2;
    const path = from === to
      ? 'M ' + x1 + ' ' + y1 + ' V ' + (y1 + 12) + ' H ' + (from.x + from.width + 12) + ' V ' + (from.y + from.height / 2) + ' H ' + (from.x + from.width)
      : 'M ' + x1 + ' ' + y1 + ' V ' + middle + ' H ' + x2 + ' V ' + y2;
    return [{...edge, path}];
  });
  return {key: 'compare:' + base.key + ':' + comparison.prior.id, nodes: boxes, edges: routed,
    width: Math.max(base.width, reserved?.width ?? 0), height: reserved ? offset + reserved.height : base.height};
}

type ChangeFile = {path: string, status: string};
export type CandidateFolder = {path: string, name: string, files: ChangeFile[], directories: CandidateFolder[], count: number};
export function candidateTree(files: ChangeFile[]): CandidateFolder {
  const root: CandidateFolder = {path: '', name: '', files: [], directories: [], count: 0};
  const sort = new Intl.Collator(undefined, {numeric: true});
  for (const file of files.slice().sort((a, b) => sort.compare(a.path, b.path))) {
    let current = root;
    current.count += 1;
    for (const name of file.path.split('/').slice(0, -1)) {
      let next = current.directories.find(folder => folder.name === name);
      if (!next) {
        next = {path: current.path ? current.path + '/' + name : name, name, files: [], directories: [], count: 0};
        current.directories.push(next);
      }
      current = next;
      current.count += 1;
    }
    current.files.push(file);
  }
  return root;
}
