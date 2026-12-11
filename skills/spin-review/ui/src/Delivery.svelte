<script lang="ts">
  import {sameStorageIdentity} from './storage-identity.ts';
  import { tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { designView, graphView } from '../../lib/graph-model.mjs';
  import Icon from './Icon.svelte';
  import Inspector from './Inspector.svelte';
  import MilestoneTasks from './MilestoneTasks.svelte';
  import MapCanvas from './MapCanvas.svelte';
  import Traceability from './Traceability.svelte';
  import {
    approvalBadge, artifactHash, candidateTree, changedFields, comparisonLayout, compareMaps, flowModel,
    groupBy, infrastructure, mapChangeLabels, planDocument, progression, qualityDecisionLabel, reviewHash,
    revisionGroup, revisionTimestamp, snapshotLabel, sourceLabels, tabs, traceContext, usableLayout, walkthroughs, workingRevisions,
  } from './delivery-model';
  import type { CandidateFolder, DeliveryTab, Fact } from './delivery-model';
  import type { Action, Artifact, Layout, Presentation, ReviewData, Route } from './types';
  import { revisionActions } from './workspace-model';
  import './delivery.css';

  let {snapshot, route, presentation, live, actions, ondecision, onnavigate, onneedlayout}: {
    snapshot: ReviewData, route: Route, presentation: Presentation, live: boolean, actions: Action[],
    ondecision: (action: Action) => void, onnavigate: (hash: string) => void,
    onneedlayout: (tab: string, artifact: Artifact) => Promise<Layout | undefined>,
  } = $props();

  type Selection = {
    id?: string, view: string, comparison?: string, node?: string, inspector: string, track?: string, contents?: boolean,
    flow: number, step: number, flowNode?: string, flowInspector?: string,
  };
  const defaultSelection = (tab: DeliveryTab): Selection =>
    ({view: 'snapshot', inspector: tab === 'roadmap' ? 'overview' : 'details', flow: 0, step: 0});

  let selections = $state<Partial<Record<DeliveryTab, Selection>>>({});
  let local = $state.raw<Artifact[]>([]);
  let workingLayout = $state.raw(new Map<string,Layout>());
  let failedLayouts = $state.raw(new Set<string>());
  const pendingLayouts = new Set<string>();
  const desktop = new MediaQuery('(min-width: 70em) and (min-height: 40em)');
  let historyPreference = $state<boolean>();
  let detailsPreference = $state(true);
  let focused = $state(false);
  let historyOpen = $derived(!focused && (historyPreference ?? desktop.current));
  let detailsOpen = $derived(!focused && detailsPreference);
  let sourceLoader = $state<HTMLDetailsElement>();
  let historyPane = $state<HTMLDivElement>();
  let workspace = $state<HTMLElement>();
  let importing = $state(false);
  let sourceError = $state('');
  let scope = $state('');

  let tab = $derived((Object.hasOwn(tabs, route.mode) ? route.mode : 'roadmap') as DeliveryTab);
  let meta = $derived(tabs[tab]);
  let artifacts: Artifact[] = $derived(tab === 'infrastructure' ? [...local, ...(snapshot.infrastructure ?? [])] : snapshot[tab] ?? []);
  let selection = $derived(selections[tab] ?? defaultSelection(tab));
  let raw = $derived(artifacts.find(item => sameStorageIdentity(item.id, selection.id) &&
    (!route.query.has('revision') || sameStorageIdentity(item.id, route.query.get('revision')))));
  let selected: Artifact = $derived(raw && tab === 'design' ? designView(raw) : raw);
  let graph = $derived(raw ? graphView(tab, selected) : {nodes: [], edges: []});
  let working = $derived(workingRevisions(tab, snapshot, artifacts));
  let groups = $derived(Array.from(groupBy(artifacts, revisionGroup), ([id, items]) => {
    const sorted = [...items].sort((a, b) => Number(working.has(b.id)) - Number(working.has(a.id)));
    return {id, items: sorted, newest: items[0], wip: sorted.some(item => working.has(item.id)),
      commonTitle: items.every(item => item.label === items[0].label) ? items[0].label : undefined};
  }).sort((a, b) => Number(b.wip) - Number(a.wip)));
  let peers = $derived(raw ? artifacts.filter(item => revisionGroup(item) === revisionGroup(raw)) : []);
  let prior = $derived(raw && (peers.find(item => sameStorageIdentity(item.id, selection.comparison) && !sameStorageIdentity(item.id, raw.id)) ||
    peers[peers.indexOf(raw) + 1] || peers[peers.indexOf(raw) - 1]));
  let baseline = $derived(prior && tab === 'design' ? designView(prior) : prior);
  let comparing = $derived(selection.view === 'compare' && !!baseline);
  let comparison = $derived(comparing && tab !== 'plan' ? compareMaps(tab, selected, baseline, graph) : undefined);
  let viewNodes = $derived(comparison ? comparison.nodes.map(node => ({...node, change: comparison.changes.get(node.id)})) : graph.nodes);
  let viewEdges = $derived(comparison?.edges ?? graph.edges);
  let planRows = $derived(comparing && tab === 'plan' ? changedFields(baseline.fields, selected.fields) : undefined);
  let flows = $derived(selected ? walkthroughs(tab, selected, graph.nodes) : []);
  let activeFlow = $derived(selection.view === 'flows' && flows.length ? flows[selection.flow] ?? flows[0] : undefined);
  let stepIndex = $derived(activeFlow ? Math.min(selection.step, activeFlow.steps.length - 1) : 0);
  let step = $derived(activeFlow?.steps[stepIndex]);
  let nextStep = $derived(activeFlow?.steps[stepIndex + 1]);
  let flow = $derived(activeFlow ? flowModel(activeFlow, graph.edges, stepIndex) : undefined);
  let flowKey = $derived(flow && JSON.stringify([selection.flow, step?.id, flow.index, flow.nodes, flow.transitions]));
  let nextEdge = $derived(flow ? graph.edges[flow.transitions[stepIndex]] : undefined);
  let nodeId = $derived(tab==='plan'&&selected?.unitKind==='milestone'?(selection.node??selected.activeTask?.id??selected.executionTasks?.[0]?.id):selection.flowNode && activeFlow ? selection.flowNode : step?.node ??
    (viewNodes.some(node => node.id === selection.node) ? selection.node :
      comparison?.changes.keys().next().value ?? viewNodes[0]?.id));
  let inspector = $derived(activeFlow ? selection.flowInspector || (selection.flowNode ? 'details' : step?.inspector) || 'details' :
    selection.inspector);
  let trace = $derived(selected && traceContext(snapshot, tab, selected, nodeId));
  let approval = $derived(selected && approvalBadge(tab, selected));
  let status = $derived(selected && progression(tab, selected));
  let showStatus = $derived(!comparing && (!approval || !!selected.handoff || selected.status === 'Passed' ||
    tab === 'plan' && selected.readiness && !['Paper-only', 'Historical'].includes(selected.readiness)));
  let targetActions = $derived(raw ? revisionActions(actions, snapshot, tab, raw) : []);
  let readingPane = $state<HTMLDivElement>();
  const readingPositions = new Map<string, number>();
  let activeReadingPane: {element: HTMLDivElement, key: string} | undefined;
  function readingIdentity(item: Artifact) {
    return [item.id, item.source ?? presentation.digests?.['plan:' + item.id], item.termsSha256];
  }
  let readingKey = $derived(tab === 'plan' && raw ? JSON.stringify([
    readingIdentity(raw), selection.view, comparing && baseline ? readingIdentity(baseline) : null,
  ]) : undefined);
  $effect.pre(() => {
    const key = readingKey;
    const active = activeReadingPane;
    if (!active || active.key === key) return;
    if (active.element.scrollHeight > active.element.clientHeight) {
      readingPositions.set(active.key, active.element.scrollTop);
    }
    activeReadingPane = undefined;
  });
  $effect(() => {
    const key = readingKey;
    const element = readingPane;
    if (!key || !element) return;
    void tick().then(() => {
      if (key !== readingKey || element !== readingPane) return;
      element.scrollTop = readingPositions.get(key) ?? 0;
      activeReadingPane = {element, key};
    });
  });

  function update(patch: Partial<Selection>) {
    selections[tab] = {...selection, ...patch};
  }

  let lastHash: string | undefined;
  $effect(() => {
    const mode = route.mode;
    const hash = route.query.toString();
    const items = artifacts;
    // Only apply a hash's selection terms once its exact artifact is available.
    if (!Object.hasOwn(tabs, mode)) {
      lastHash = undefined;
      return;
    }
    untrack(() => {
      const key = mode + '?' + hash;
      const revision = route.query.get('revision');
      if (key === lastHash && selection.id) return;
      const item = revision ? items.find(item => sameStorageIdentity(item.id, revision)) :
        items.find(item => sameStorageIdentity(item.id, selection.id)) ||
        (tab === 'plan' && items.find(item => sameStorageIdentity(item.id, snapshot.currentTask?.plan))) || items[0];
      if (!item) return;
      lastHash = key;
      const explicitSelection = ['compare', 'node', 'task', 'track', 'inspector'].some(term => route.query.has(term));
      if (!explicitSelection && sameStorageIdentity(selection.id, item.id)) return;
      const baseline = items.find(peer => sameStorageIdentity(peer.id, route.query.get('compare')) && !sameStorageIdentity(peer.id, item.id) &&
        revisionGroup(peer) === revisionGroup(item));
      const track = route.query.get('track');
      const inspector = route.query.get('inspector');
      if (tab === 'plan' && sameStorageIdentity(selection.id, item.id)) {
        if(route.query.has('task'))update({node:route.query.get('task')??undefined,view:'tasks'});
        if (route.query.has('compare')) update({comparison: baseline?.id, view: baseline ? 'compare' : 'snapshot'});
        if (route.query.has('inspector')) update({inspector: inspector || defaultSelection(tab).inspector});
        return;
      }
      selections[tab] = {
        ...defaultSelection(tab), id: item.id, node: route.query.get('task')??route.query.get('node') ?? undefined,
        comparison: baseline?.id, view: baseline ? 'compare' : tab==='plan'&&item.unitKind==='milestone'?'tasks':'snapshot',
        track: track === 'frontend' || track === 'backend' ? track : undefined,
        inspector: inspector || (tab === 'design' && track ? 'supporting' : defaultSelection(tab).inspector),
      };
    });
  });

  function layoutFor(item: Artifact | undefined, expected: ReturnType<typeof graphView>) {
    if (!item) return undefined;
    const key = tab + ':' + item.id;
    const digest = presentation.digests?.[key];
    return usableLayout(presentation.layouts?.[key], expected, digest) ??
      usableLayout(workingLayout.get(key + ':' + digest), expected, digest);
  }
  let layout = $derived(layoutFor(raw, graph));
  let priorLayout = $derived(comparison ? layoutFor(prior, comparison.baseline) : undefined);
  let mapLayout = $derived(comparison ? comparisonLayout(comparison, graph, layout, priorLayout) : layout);
  function mapIdentity(item: Artifact) {
    return [item.id, presentation.digests?.[tab + ':' + item.id]];
  }
  let mapViewKey = $derived(raw && JSON.stringify([tab, mapIdentity(raw), comparison ? mapIdentity(prior) : null]));
  let layoutArtifact = $derived(comparison && !comparison.after.size ? prior : raw);
  let prepared = $derived(comparison && !comparison.after.size ? priorLayout : layout);
  let layoutDigest = $derived(layoutArtifact && presentation.digests?.[tab + ':' + layoutArtifact.id]);
  let layoutEntry = $derived(layoutDigest && JSON.stringify([tab, layoutArtifact.id, layoutDigest]));
  let canPrepare = $derived(!!layoutArtifact&&graphView(tab,layoutArtifact).nodes.length>0&&live && !!layoutEntry && !local.includes(layoutArtifact));
  let layoutState: 'loading' | 'ready' | 'fallback' = $derived(prepared ? 'ready' :
    canPrepare && !failedLayouts.has(layoutEntry) ? 'loading' : 'fallback');

  function prepare(item: Artifact, mode: DeliveryTab, digest: string, entry: string, expected: ReturnType<typeof graphView>) {
    if (pendingLayouts.has(entry)) return;
    pendingLayouts.add(entry);
    if (failedLayouts.has(entry)) {
      const failures = new Set(failedLayouts);
      failures.delete(entry);
      failedLayouts = failures;
    }
    void onneedlayout(mode, item).then(result => {
      const valid = usableLayout(result, expected, digest);
      if (valid) workingLayout = new Map(workingLayout).set(mode + ':' + item.id + ':' + digest, valid);
      else failedLayouts = new Set(failedLayouts).add(entry);
    }).catch(() => {failedLayouts = new Set(failedLayouts).add(entry);})
      .finally(() => pendingLayouts.delete(entry));
  }
  $effect(() => {
    if (!canPrepare || prepared || tab === 'plan' || route.mode !== tab) return;
    const item = layoutArtifact;
    const mode = tab;
    const digest = layoutDigest;
    const entry = layoutEntry;
    const expected = comparison && !comparison.after.size ? comparison.baseline : graph;
    untrack(() => prepare(item, mode, digest, entry, expected));
  });

  let openGroups = $state<Record<string,boolean>>({});
  const historyKey = (id: string) => JSON.stringify([tab, id]);
  let activeHistoryKey = $derived(raw && JSON.stringify([tab, raw.id, revisionGroup(raw)]));
  $effect(() => {
    if (!activeHistoryKey) return;
    untrack(() => {openGroups[historyKey(revisionGroup(raw))] = true;});
  });
  $effect(() => {
    if (!activeHistoryKey || !historyOpen) return;
    const key = activeHistoryKey;
    void tick().then(() => {
      if (key !== activeHistoryKey || !historyPane || !historyOpen) return;
      const active = historyPane.querySelector('button[aria-pressed="true"]');
      if (!active) return;
      const frame = historyPane.getBoundingClientRect();
      const bounds = active.getBoundingClientRect();
      if (bounds.bottom > frame.bottom) historyPane.scrollTop += bounds.bottom - frame.bottom + 6;
      else if (bounds.top < frame.top) historyPane.scrollTop += bounds.top - frame.top - 6;
    });
  });
  function selectRevision(item: Artifact) {
    if (sameStorageIdentity(selection.id, item.id) && selection.view === 'snapshot') return;
    const node = graphView(tab, item).nodes.some(node => node.id === selection.node) ? selection.node : undefined;
    if (sameStorageIdentity(selection.id, item.id)) update({view: 'snapshot', flow: 0, step: 0, flowNode: undefined, flowInspector: undefined});
    onnavigate(artifactHash(tab, item, selection.inspector, node));
    void tick().then(() => {
      [...(historyPane?.querySelectorAll('button') ?? [])].find(button => button.dataset.revision === item.id)?.focus({preventScroll: true});
    });
  }

  function changeView(view: string) {
    if (view === selection.view) return;
    update({view, flowNode: undefined});
  }

  function toggleContents() {
    const open = !selection.contents;
    update({contents: open});
    if (open && readingPane) readingPane.scrollTop = 0;
  }
  function setStep(step: number) {
    if (!activeFlow || step < 0 || step >= activeFlow.steps.length) return;
    update({step, flowNode: undefined, flowInspector: undefined});
  }
  function selectNode(id: string) {
    if (!detailsOpen) {
      focused = false;
      detailsPreference = true;
    }
    if(tab==='plan'&&selected.unitKind==='milestone'){update({node:id,inspector:'details'});onnavigate(reviewHash('plan',{revision:selected.id,task:id}));return;}
    if (activeFlow) {
      const ahead = activeFlow.steps.findIndex((step, index) => step.node === id && index > stepIndex);
      const index = ahead === -1 ? activeFlow.steps.findIndex(step => step.node === id) : ahead;
      if (index !== -1) setStep(index);
      else update({flowNode: id, flowInspector: undefined});
    } else {
      update({node: id, inspector: tab === 'architecture' && inspector === 'traceability' ? inspector : 'details'});
    }
  }

  function toggleHistory() {
    historyPreference = !historyOpen;
    focused = false;
  }
  function toggleDetails() {
    detailsPreference = !detailsOpen;
    focused = false;
  }
  function selectInspector(inspector: string) {
    update(activeFlow ? {flowInspector: inspector} : {inspector});
  }
  function focusPlanField(name: string) {
    const row = [...(workspace?.querySelectorAll<HTMLElement>('[data-comparison-field]') ?? [])]
      .find(row => row.dataset.comparisonField === name);
    row?.focus({preventScroll: true});
    row?.scrollIntoView({block: 'start'});
  }
  function onFlowKey(event: KeyboardEvent) {
    if (!activeFlow || !(event.target as HTMLElement).closest('button[data-map-card]')) return;
    const direction = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1}[event.key];
    if (!direction) return;
    event.preventDefault();
    setStep(stepIndex + direction);
    void tick().then(() => workspace?.querySelector<HTMLElement>('[aria-current="step"]')?.focus({preventScroll: true}));
  }

  async function importSources(event: SubmitEvent) {
    event.preventDefault();
    if (importing) return;
    sourceError = '';
    const form = event.currentTarget as HTMLFormElement;
    const fields = new FormData(form);
    const stack = scope.trim();
    if (!stack) {
      sourceError = 'Enter the stack and environment for these files.';
      return;
    }
    const files = Object.keys(sourceLabels).flatMap(key => {
      const file = fields.get(key);
      return file instanceof File && file.name ? [[key, file] as const] : [];
    });
    if (!files.length) {
      sourceError = 'Choose at least one source file.';
      return;
    }
    importing = true;
    try {
      const sources = Object.fromEntries(files.map(([key, file]) => [key, file.name]));
      const contents = Object.fromEntries(await Promise.all(files.map(async ([key, file]) => {
        try {
          return [key, JSON.parse(await file.text())];
        } catch {
          throw new Error(sourceLabels[key] + ' could not be read as JSON.');
        }
      })));
      const projection = infrastructure.readSources(sources, contents, {transientAttributes: true});
      const item = infrastructure.makeSnapshot(projection,
        {id: 'LOCAL-' + (local.length + 1), scope: stack, time: new Date().toISOString()});
      local = [item, ...local];
      for (const input of form.querySelectorAll<HTMLInputElement>('input[type="file"]')) input.value = '';
      if (sourceLoader) sourceLoader.open = false;
      if (route.mode === 'infrastructure') onnavigate(artifactHash('infrastructure', item));
    } catch (error) {
      sourceError = error instanceof Error ? error.message : String(error);
    } finally {
      importing = false;
    }
  }

  let candidate = $derived(tab === 'architecture' && selected && !selected.phase && !comparing && !activeFlow ? selected : undefined);
  let candidateFiles = $derived(candidate?.changes ?? []);
  let candidateNodes = $derived(new Map<string,string>((candidate?.nodes ?? []).filter(node => node.path).map(node => [node.path, node.id])));
  let candidateCounts = $derived(groupBy<any,string>(candidateFiles, file => file.status));
  let files = $derived(candidateTree(candidateFiles));
  const candidateKind = (status: string) => status === 'Deleted' ? 'destructive' : 'positive';

  function compareCaption() {
    if (planRows) return planRows.length + (planRows.length === 1 ? ' recorded change' : ' recorded changes') +
      ' · ' + snapshotLabel(baseline) + ' → ' + snapshotLabel(selected);
    if (comparison) return (comparison.changes.size ? 'Select a card to inspect its revision details.' : 'No recorded map changes.') +
      (comparison.attributes.redacted ? ' Sensitive values are redacted.' : '');
    if (tab === 'plan') return selected.readinessReason || selected.issue;
    if (tab === 'design' && !selected.hasSystemMap) return 'Showing saved screens and service steps. This revision has no recorded system map.';
    return 'caption' in meta ? meta.caption : '';
  }
</script>

{#snippet facts(rows: Fact[])}
  <dl>{#each rows as [label, value]}{#if value !== undefined && value !== null && value !== ''}
    <div><dt>{label}</dt><dd>{value}</dd></div>
  {/if}{/each}</dl>
{/snippet}

{#snippet fileTree(folder: CandidateFolder, depth: number, root = false)}
  <ul class:ov-change-tree={root} aria-label={root ? 'Candidate changed files' : undefined}>
    {#each folder.directories as item (item.path)}
      <li><details data-change-directory={item.path} open>
        <summary class="ov-change-folder" style:--ov-change-depth={depth}>
          <Icon name="chevron-right"/><Icon name="folder"/><strong>{item.name}</strong>
          <span class="ov-time">{item.count} {item.count === 1 ? 'file' : 'files'}</span>
        </summary>
        {@render fileTree(item, depth + 1)}
      </details></li>
    {/each}
    {#each folder.files as file (file.path)}
      <li class="ov-change-file" data-change-path={file.path} style:--ov-change-depth={depth}>
        <div class="ov-file-summary">
          <Icon name="file-code"/>
          {#if candidateNodes.get(file.path)}
            <button type="button" class="ov-task-link" aria-label={file.path} onclick={() => selectNode(candidateNodes.get(file.path))}>
              <code>{file.path.split('/').at(-1)}</code>
            </button>
          {:else}<code class="ov-change-path" title={file.path}>{file.path.split('/').at(-1)}</code>{/if}
          <span class="ov-badge" data-kind={candidateKind(file.status)}>{file.status}</span>
        </div>
      </li>
    {/each}
  </ul>
{/snippet}

{#if route.mode === 'traceability'}
  <div class="review-delivery">
    <Traceability {snapshot} {route} {live} {actions} {ondecision} {onnavigate}/>
  </div>
{:else if Object.hasOwn(tabs, route.mode)}
<div class="review-delivery">
  <div class="ov-heading">
    <div>
      <h1 data-part="title">{selected?.unitKind==='milestone'?(tab==='roadmap'?'Milestone roadmap':tab==='plan'?'Milestone plan':meta.title):meta.title}</h1>
      <p class="ov-context" data-part="context">
        {selected && tab === 'infrastructure' && selected.scope
          ? (selected.artifact ? 'Workspace evidence' : 'Local files') + ' · Terraform · ' + selected.scope
          : selected?.label ?? ''}
      </p>
    </div>
    <div class="review-toolbar review-pane-controls">
      {#if artifacts.length}
        <button type="button" class="ov-button ov-icon-label" data-pane-control="history"
          aria-expanded={historyOpen} aria-controls="ov-review-history" onclick={toggleHistory}>
          <Icon name="git-commit-horizontal"/>
          <span>History{#if !desktop.current && selected}<span class="ov-time"> · Current revision {snapshotLabel(selected)}</span>{/if}</span>
        </button>
      {/if}
      {#if selected}
        <button type="button" class="ov-button ov-icon-label" data-pane-control="details"
          aria-expanded={detailsOpen} aria-controls="ov-review-inspector" onclick={toggleDetails}>
          <Icon name="panels-top-left"/>Details
        </button>
        <button type="button" class="ov-button ov-icon-label" data-pane-control="focus"
          aria-pressed={focused} onclick={() => {focused = !focused;}}>
          <Icon name="maximize"/>Focus content
        </button>
      {/if}
      {#if trace}
        <button type="button" class="ov-button ov-icon-label" data-part="open-trace" onclick={() => onnavigate(reviewHash('traceability', trace))}>
          <Icon name="list-checks"/>Open delivery trace
        </button>
      {/if}
    </div>
  </div>

  {#if tab === 'infrastructure'}
    <section class="ov-sources review-toolbar" data-part="sources" aria-label="Infrastructure evidence sources">
      {#if selected?.sources}
        <div class="ov-source-chain" data-part="source-chain" aria-label="Source priority">
          {#each Object.entries(sourceLabels) as [source,label], index}
            {#if index}<span aria-hidden="true">→</span>{/if}
            <span class="ov-badge" data-kind={selected.sources[source] ? 'neutral' : 'attention'}>
              {label}{selected.sources[source] ? '' : ' unavailable'}
            </span>
          {/each}
        </div>
      {/if}
      <details class="ov-time review-evidence" data-part="source-loader" bind:this={sourceLoader}>
        <summary>Load local sources</summary>
        <form class="ov-source-form" data-part="source-form" onsubmit={importSources}>
          <p>Load the files available for one stack and environment. Use <code>infrastructure-evidence.mjs</code> to save a workspace revision.</p>
          <div class="ov-source-fields">
            <label>Stack and environment <input type="text" name="scope" bind:value={scope} maxlength="100" placeholder="reports-storage / staging" required></label>
            <label>State JSON <input type="file" name="state" accept=".json,.tfstate,application/json"></label>
            <label>Plan JSON <input type="file" name="plan" accept=".json,application/json"></label>
            <label>IaC AST JSON <input type="file" name="ast" accept=".json,application/json"></label>
          </div>
          <details class="review-evidence"><summary>Supported file formats</summary>
            <p>Use a Terraform state file or state JSON export, a plan exported with <code>terraform show -json</code>, and a parsed code index. Each AST record in <code>resources</code> takes <code>address</code>, optional <code>file</code> and <code>line</code>, and optional <code>dependencies</code>.</p>
          </details>
          <div>
            <button type="submit" class="ov-button ov-icon-label" data-part="load-snapshot" disabled={importing}>
              <Icon name="upload"/>Load snapshot
            </button>
          </div>
          <p class="ov-source-error" data-part="source-error" role="alert">{sourceError}</p>
        </form>
      </details>
    </section>
  {/if}

  {#if !selected && !artifacts.length}
    <p class="ov-home-empty review-empty" data-part="empty">{meta.empty}</p>
  {:else}
    <div class="ov-grid" data-part="review" data-history={historyOpen} data-details={!!selected && detailsOpen}>
      <section class="ov-panel" id="ov-review-history" data-part="history-panel"
        aria-labelledby="ov-review-history-heading" hidden={!historyOpen}>
        <header class="ov-section"><h2 id="ov-review-history-heading" data-part="history-heading">{meta.history}</h2></header>
        <div class="ov-history" data-part="history" bind:this={historyPane}>
          {#each groups as group (historyKey(group.id))}
            {@const label = group.newest.unitKind === 'milestone' ? group.newest.milestoneId || group.newest.historyLabel || 'Milestones' : group.newest.scope || group.id}
            <details class="ov-history-group" data-group={group.id} data-selected={selected && revisionGroup(selected) === group.id ? '' : undefined}
              open={openGroups[historyKey(group.id)] ?? group.wip}
              ontoggle={event => {openGroups[historyKey(group.id)] = event.currentTarget.open;}}>
              <summary>
                <Icon name="chevron-right"/>
                <span class="ov-history-identity">
                  <strong>{tab === 'infrastructure' && !group.newest.artifact ? label + ' (local imports)' : label}</strong>
                  {#if group.commonTitle && group.commonTitle !== label}<span class="ov-time">{group.commonTitle}</span>{/if}
                </span>
                <span class="ov-history-meta">
                  <span class="ov-time">{group.items.length} {group.items.length === 1 ? 'revision' : 'revisions'}</span>
                  {#if group.newest.time}<time class="ov-time" datetime={group.newest.time} title={group.newest.time}>{revisionTimestamp(group.newest.time)}</time>{/if}
                  {#if group.wip}<span class="ov-badge" data-kind="wip" title="Work in progress">WIP</span>{/if}
                </span>
              </summary>
              <div class="ov-history-revisions">
                {#each group.items as item (item.id)}
                  {@const badge = approvalBadge(tab, item)}
                  <button type="button" class="ov-revision" data-revision={item.id} aria-pressed={sameStorageIdentity(item.id, selected?.id)}
                    onclick={() => selectRevision(item)}>
                    <span class="ov-pair ov-revision-meta">
                      <span class="ov-icon-label"><Icon name={sameStorageIdentity(item.id, selected?.id) ? 'check' : 'git-commit-horizontal'}/><strong>{snapshotLabel(item)}</strong></span>
                      <span class="ov-revision-status">
                        <span class="ov-badge" data-kind={badge?.kind ?? item.kind}>{badge?.label ?? item.status}</span>
                        {#if badge && item.handoff}<span class="ov-badge">Handed off</span>
                        {:else if badge && item.status === 'Passed'}<span class="ov-badge" data-kind={item.kind}>Passed</span>{/if}
                        {#if working.has(item.id)}<span class="ov-badge" data-kind="wip" title="Work in progress">WIP</span>{/if}
                      </span>
                    </span>
                    {#if !group.commonTitle}<span class="ov-revision-label">{item.label}</span>{/if}
                    {#if item.time}<time class="ov-time" datetime={item.time} title={item.time}>{revisionTimestamp(item.time)}</time>{/if}
                  </button>
                {/each}
              </div>
            </details>
          {/each}
        </div>
      </section>
      {#if !selected}
        <p class="ov-home-empty review-empty" data-part="workspace">The selected revision is unavailable. Choose an available revision from history.</p>
      {:else}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Keyboard shortcuts apply only to focusable map cards.) -->
        <section class="ov-panel" class:ov-plan-pane={tab === 'plan'} class:ov-map-pane={tab !== 'plan'}
          data-part="workspace" aria-labelledby="ov-review-snapshot-heading" bind:this={workspace}
          onkeydown={onFlowKey}>
          <header class="ov-section ov-center-head">
            <div>
              <h2 class="ov-workspace-title" id="ov-review-snapshot-heading">
                <span data-part="workspace-heading">{comparing ? 'Compare' : selected.unitKind==='milestone'?(tab==='roadmap'?'Milestones':tab==='plan'?'Milestone plan':meta.workspace):meta.workspace}</span>
                <span data-part="snapshot-heading">{comparing ? snapshotLabel(baseline) + ' → ' : ''}{snapshotLabel(selected)}</span>
                <span data-part="map-status" role="status" aria-label={tab === 'plan' ? 'Plan readiness' : 'Map progression'} hidden={!showStatus}>
                  <span class="ov-badge" data-kind={status.kind}>{status.label}</span>
                </span>
                <span data-part="map-approval" role="status" aria-label="Revision approval" hidden={comparing || !approval}>
                  {#if approval}<span class="ov-badge" data-kind={approval.kind}>{approval.label}</span>{/if}
                </span>
                <span class="ov-badge" data-kind="wip" data-part="map-wip" title="Work in progress"
                  hidden={comparing || !working.has(selected.id)}>WIP</span>
              </h2>
              {#if selected.note && tab !== 'plan'}<p class="ov-time" data-part="snapshot-note">{selected.note}</p>{/if}
            </div>
            <nav class="ov-side-actions ov-tab-group" aria-label="Snapshot view">
              {#if tab==='plan'&&selected.unitKind==='milestone'}<button type="button" class="ov-button" data-view="tasks" aria-pressed={selection.view==='tasks'} onclick={()=>changeView('tasks')}>Tasks</button>{/if}
              <button type="button" class="ov-button ov-icon-label" data-view="snapshot" aria-pressed={selection.view === 'snapshot'}
                onclick={() => changeView('snapshot')}><Icon name="app-window"/><span data-part="snapshot-button-label">{tab === 'plan' ? 'Document' : 'Snapshot'}</span></button>
              {#if tab === 'plan' && selection.view === 'snapshot' && selected.body}
                <button type="button" class="ov-button ov-icon-label" data-view="contents"
                  aria-expanded={!!selection.contents} aria-controls="ov-review-plan-contents" onclick={toggleContents}>
                  <Icon name="list-checks"/>Contents
                </button>
              {/if}
              {#if tab === 'plan'}<button type="button" class="ov-button ov-icon-label" data-view="source"
                aria-pressed={selection.view === 'source'} onclick={() => changeView('source')}><Icon name="file-code"/>Source</button>{/if}
              {#if flows.length}<button type="button" class="ov-button ov-icon-label" data-view="flows"
                aria-pressed={!!activeFlow} onclick={() => changeView('flows')}><Icon name="route"/>Flows</button>{/if}
              {#if baseline}<button type="button" class="ov-button ov-icon-label" data-view="compare"
                aria-pressed={comparing} onclick={() => changeView('compare')}><Icon name="git-compare"/>Compare</button>{/if}
            </nav>
          </header>

          {#if candidate}
            {#key candidate.id}
              <details class="ov-candidate-changes" data-part="candidate-changes">
                <summary><span class="ov-gate-title">
                  <span class="ov-icon-label"><Icon name="file-diff"/>Changed files</span>
                  <span class="ov-change-status" data-part="candidate-change-counts">
                    {#each ['Added', 'Modified', 'Deleted'] as status}
                      {#if candidateCounts.has(status)}
                        <span class="ov-badge" data-kind={candidateKind(status)}>{candidateCounts.get(status).length} {status.toLowerCase()}</span>
                      {/if}
                    {/each}
                    {#if !candidateFiles.length}<span class="ov-badge">0 changed files</span>{/if}
                  </span>
                </span></summary>
                <div data-part="candidate-change-files">
                  {#if candidateFiles.length}{@render fileTree(files, 0, true)}
                  {:else}<p class="ov-home-empty">No changed files recorded for this candidate.</p>{/if}
                </div>
              </details>
            {/key}
          {/if}
          {#if tab === 'infrastructure'}
            <section class="ov-plan-summary" data-part="plan-summary" aria-labelledby="ov-review-plan-heading">
              <h3 id="ov-review-plan-heading" data-part="plan-heading">Plan summary</h3>
              <div class="ov-plan-body" data-part="plan-body">
                {@render facts([['Planned changes', selected.fields?.['Planned changes']],
                  ['Plan completeness', selected.fields?.['Plan completeness']], ['Plan applyability', selected.fields?.['Plan applyability']],
                  ['Quality decision', qualityDecisionLabel(selected)], ['Apply record', selected.fields?.['Apply status']]])}
                {#if selected.fields?.['Resource impact']}<p class="ov-plan-impact">{selected.fields['Resource impact']}</p>{/if}
                {#if selected.outputs?.length}<section class="ov-review-section"><h3>Output actions</h3>{@render facts(selected.outputs)}</section>{/if}
              </div>
            </section>
          {/if}

          {#if comparing}
            <div class="ov-compare-controls review-toolbar" data-part="compare-controls">
              <label for="ov-review-compare-base">Compare with</label>
              <select id="ov-review-compare-base" data-part="compare-base" value={baseline.id}
                onchange={event => update({comparison: event.currentTarget.value})}>
                {#each peers.filter(item => !sameStorageIdentity(item.id, selected.id)) as peer (peer.id)}
                  <option value={peer.id}>{snapshotLabel(peer)} · {peer.status}</option>
                {/each}
              </select>
              {#if comparison}<div class="ov-map-legend" data-part="map-comparison-legend" aria-label="Map change counts" role="group">
                {#each Object.entries(mapChangeLabels) as [change,label]}
                  <span class="ov-badge ov-change-badge" data-change={change}>
                    {label} {[...comparison.changes.values()].filter(item => item === change).length}
                  </span>
                {/each}
              </div>{/if}
            </div>
          {/if}
          {#if activeFlow}
            <section class="ov-flow-panel" data-part="flow-controls" aria-label="Flow playback">
              <div class="ov-flow-bar review-toolbar">
                {#if flows.length > 1}
                  <label data-part="flow-choice">Walkthrough
                    <select data-part="flow-select" value={selection.flow} onchange={event =>
                      update({flow: Number(event.currentTarget.value), step: 0, flowNode: undefined, flowInspector: undefined})}>
                      {#each flows as flow, index}<option value={index}>{flow.name}</option>{/each}
                    </select>
                  </label>
                {:else}<span class="ov-time" data-part="flow-label">{activeFlow.name}</span>{/if}
                {#if activeFlow.steps.length > 1}<label data-part="flow-jump">Jump to step
                  <select data-part="flow-step-select" value={stepIndex} onchange={event => setStep(Number(event.currentTarget.value))}>
                    {#each activeFlow.steps as item, index}<option value={index}>{index + 1}. {item.name}</option>{/each}
                  </select>
                </label>{/if}
                <div class="ov-side-actions">
                  <button type="button" class="ov-button ov-icon-label" data-move="-1" aria-disabled={stepIndex === 0}
                    onclick={() => setStep(stepIndex - 1)}><Icon name="chevron-left"/>Previous</button>
                  <button type="button" class="ov-button ov-icon-label" data-move="1" aria-disabled={!nextStep}
                    onclick={() => setStep(stepIndex + 1)}>Next<Icon name="chevron-right"/></button>
                </div>
              </div>
              <div class="ov-flow-story" aria-live="polite" aria-atomic="true">
                <p class="ov-flow-progress" data-part="flow-progress">Step {stepIndex + 1} of {activeFlow.steps.length}</p>
                <h3 data-part="flow-title">{step?.name}</h3>
                <p class="ov-flow-note" data-part="flow-note">{step?.note ?? ''}</p>
                {#if nextStep}<p class="ov-time" data-part="flow-next">
                  {nextEdge ? 'Next · ' + nextEdge.label + ' → ' : 'Next in review order · '}{nextStep.name}
                </p>{/if}
              </div>
            </section>
          {/if}

          {#if tab === 'plan'}
            <div class="ov-plan-snapshot" data-part="snapshot-body" bind:this={readingPane}>
              {#if selection.view==='tasks'&&selected.unitKind==='milestone'}
                <MilestoneTasks artifact={selected} selected={nodeId} onselect={selectNode}/>
              {:else if planRows}
                <div class="ov-diff">
                  {#each planRows as [name,before,after] (name)}
                    <div class="ov-diff-row" data-comparison-field={name} role="group" aria-label={name} tabindex="-1">
                      <h3>{name}</h3>
                      <div class="ov-diff-value">
                        {#each [[baseline,before], [selected,after]] as [item,value]}
                          <div>
                            <span class="ov-diff-version">{snapshotLabel(item)}</span>
                            {#if name === 'Plan text' && value}<div use:planDocument={{text: value, outline: false}}></div>
                            {:else}<p class="ov-diff-text">{value ?? '—'}</p>{/if}
                          </div>
                        {/each}
                      </div>
                    </div>
                  {:else}<p class="ov-diff-row">No recorded changes in these fields.</p>{/each}
                </div>
              {:else if !selected.body}<p class="ov-home-empty">The plan text could not be verified.</p>
              {:else if selection.view === 'source'}<pre class="ov-plan-text">{selected.body}</pre>
              {:else}
                <div data-contents-open={!!selection.contents} use:planDocument={{text: selected.body, outlineId: 'ov-review-plan-contents'}}></div>
              {/if}
            </div>
          {:else if selected.unitKind==='milestone'&&selected.body&&!graph.nodes.length}
            <div class="ov-plan-snapshot"><div use:planDocument={{text:selected.body}}></div></div>
          {:else}
            <div class="review-map-frame">
              <MapCanvas nodes={viewNodes} edges={viewEdges} layout={mapLayout} {layoutState}
                selected={nodeId} onselect={selectNode} {flow} {flowKey} viewKey={mapViewKey} preparationControls={canPrepare}/>
            </div>
            {#if local.includes(raw)}<p class="ov-caption">Local import · Session only</p>{/if}
          {/if}
          {#if !activeFlow}<p class="ov-caption" data-part="caption" aria-live="polite" hidden={!compareCaption()}>{compareCaption()}</p>{/if}
        </section>
        <Inspector {snapshot} {tab} artifact={selected} {baseline} {comparing} {comparison} {nodeId} {inspector}
          track={selection.track} gate={activeFlow && !selection.flowNode ? step?.gate : undefined}
          {planRows} hidden={!detailsOpen} onselect={selectNode} oninspect={selectInspector} onfield={focusPlanField} {onnavigate}/>
      {/if}
    </div>
    {#if targetActions.length}
      <section class="spin-central-summary" data-part="central-summary" aria-label="Decisions for this revision">
        <div class="spin-action-list">
          {#each targetActions as action (action.id)}
            <article class="spin-action-card spin-revision-action review-row">
              <div class="spin-revision-action-copy review-row-main">
                <h3>{action.title}</h3>
                <p class="review-row-meta">{action.domain} · {action.kind === 'review.requestChanges' ? 'Optional feedback' : action.eligible ? 'Needs your decision' : 'Prerequisite pending'} · Owner: {action.owner ?? 'unassigned'}</p>
                {#if action.reason}<p>{action.reason}</p>{/if}
              </div>
              <div class="spin-revision-action-controls review-row-actions">
                <button type="button" class="ov-button" onclick={event => {
                  event.currentTarget.focus({preventScroll: true});
                  ondecision(action);
                }}>{action.label}</button>
              </div>
            </article>
          {/each}
        </div>
      </section>
    {/if}
  {/if}
</div>
{/if}
