<script lang="ts">
  import {sameStorageIdentity} from './storage-identity.ts';
  import { designView, graphView } from '../../lib/graph-model.mjs';
  import Icon from './Icon.svelte';
  import {
    approvalBadge, architectureDecisionFacts, architectureDecisionStatus, artifactHash, candidateGateFacts,
    changedFields, designDetails, designTraceTargets, mapCardFields, mapChangeLabels, progression, qualityKind,
    ruleFacts, snapshotLabel, sourceLabels, tabs, testDesignFacts, testSuiteCount, testSuiteFacts, testTypeLabels, testTypesFor,
  } from './delivery-model';
  import type { Change, Comparison, DeliveryTab, Fact } from './delivery-model';
  import type { Artifact, GraphEdge, GraphNode, ReviewData } from './types';

  let {snapshot, tab, artifact, baseline, comparing, comparison, nodeId, inspector, track, gate, planRows, hidden = false,
    onselect, oninspect, onfield, onnavigate}: {
    snapshot: ReviewData, tab: DeliveryTab, artifact: Artifact, baseline?: Artifact, comparing: boolean, comparison?: Comparison,
    nodeId?: string, inspector: string, track?: string, gate?: string, planRows?: [string,any,any][], hidden?: boolean,
    onselect: (id: string) => void, oninspect: (name: string) => void, onfield: (name: string) => void, onnavigate: (hash: string) => void,
  } = $props();

  const labels = {
    overview: ['Review', 'clipboard-check'], details: ['', 'list-checks'], supporting: ['Design details', 'clipboard-list'],
    traceability: ['Traceability', 'list-checks'], suites: ['Test suite', 'flask-conical'], decisions: ['Decisions', 'circle-help'],
    gates: ['Gates', 'shield-check'], tests: ['Test cases', 'flask-conical'], evidence: ['Evidence', 'file-search'],
  };
  let choices = $derived(tabs[tab].inspectorTabs.filter(name =>
    (name !== 'supporting' || !!(artifact.frontend?.nodes?.length || artifact.backend?.nodes?.length)) &&
    (name !== 'traceability' || tab === 'architecture' || !!(artifact.governingRoadmap || artifact.traceability?.length || artifact.traceIssue))));
  let active = $derived(choices.includes(inspector) ? inspector : 'details');
  let selected: GraphNode = $derived((comparison?.nodes ?? artifact.nodes ?? []).find(item => item.id === nodeId));
  let status = $derived(progression(tab, artifact));
  let approval = $derived(approvalBadge(tab, artifact));
  let change = $derived(selected && comparison?.changes.get(selected.id));
  let origin = $derived(change === 'deleted' ? baseline : artifact);
  let before = $derived(selected && comparison?.before.get(selected.id));
  let connections = $derived(selected ? (comparison?.edges ?? graphView(tab, origin).edges)
    .filter(edge => edge.from === selected.id || edge.to === selected.id) : []);
  let pane = $state<HTMLDivElement>();
  let paneKey = $derived(JSON.stringify([tab, artifact.id, comparing && baseline?.id, active, nodeId, gate, track]));
  $effect(() => {
    if (pane && paneKey) pane.scrollTop = 0;
  });

  const roadFor = (item: Artifact): Artifact => snapshot.roadmap?.find(road => sameStorageIdentity(road.id, item.governingRoadmap));
  const taskFor = (item: Artifact, road = roadFor(item)): GraphNode => road?.nodes?.find(node => node.id === (item.unitKind==='milestone'?item.milestoneId:item.task));
  const linkedDesign = (item: Artifact): Artifact => {
    const saved = snapshot.design?.find(design => sameStorageIdentity(design.id, item.governingDesign));
    return saved && designView(saved);
  };
  const revisionIcons = {roadmap: 'clipboard-list', plan: 'file-check', design: 'panels-top-left', architecture: 'file-code', infrastructure: 'file-diff'};
  let evidenceFacts: Fact[] = $derived([
    ...Object.entries(tabs[tab].evidence).map(([key,label]): Fact => [label, artifact[key]]),
    ...(tab === 'infrastructure' ? Object.entries(sourceLabels)
      .map(([source,label]): Fact => [label, artifact.sources?.[source] || 'Unavailable']) : []),
  ].filter(([,value]) => value !== undefined && value !== null && value !== ''));

  let verificationFacts: Fact[] = $derived((tab === 'architecture' ? ['Verification', 'Coverage'] :
    tab === 'infrastructure' ? ['Planned changes', 'Verification', 'Apply status'] : [])
    .map((label): Fact => [label, artifact.fields?.[label]]).filter(([,value]) => value));
  function resourceFacts(item: Artifact, node: GraphNode): Fact[] {
    const {inventory, dependencySource, pathSource} = node.provenance;
    const observed = inventory === 'state' ? 'Recorded in state' :
      item.sources?.state ? 'No match in supplied state' : 'State file unavailable';
    return [
      ['Resource source', sourceLabels[inventory]], ['Observed state', observed],
      ['Planned action', node.planned ? node.planned + ' · Plan file' : 'No action recorded'],
      ['Terraform file', node.path ? node.path + ' · ' + sourceLabels[pathSource] : 'Source location unavailable'],
      ['Dependencies', dependencySource
        ? (node.dependencies?.join(', ') || 'None recorded') + ' · ' + sourceLabels[dependencySource]
        : 'Dependency information unavailable'],
    ];
  }
</script>

{#snippet facts(rows: Fact[], className?: string)}
  <dl class={className}>{#each rows as [name,value]}{#if value !== null && value !== undefined && value !== ''}
    <div><dt>{name}</dt><dd>{value}</dd></div>
  {/if}{/each}</dl>
{/snippet}

{#snippet nodeLink(id: string, label = id)}
  <button type="button" class="ov-task-link ov-icon-label" data-node={id} onclick={() => onselect(id)}>
    <Icon name="corner-down-right"/>{label}
  </button>
{/snippet}

{#snippet reviewLink(mode: DeliveryTab, item: Artifact, label: string, title: string, inspector = 'details', node?: string)}
  <button type="button" class="ov-button ov-icon-label" data-open-review={mode}
    aria-label={label + ' for ' + title + ' (' + snapshotLabel(item) + ')'}
    onclick={() => onnavigate(artifactHash(mode, item, inspector, node))}>
    <Icon name={revisionIcons[mode]}/>{label}
  </button>
{/snippet}

{#snippet roadmapLink(item: Artifact)}
  {@const road = roadFor(item)}
  {@const task = taskFor(item, road)}
  {#if road && task}{@render reviewLink('roadmap', road, 'Open roadmap task', task.name, 'details', task.id)}{/if}
{/snippet}

{#snippet entity(node: GraphNode, showName = true)}
  <div class="ov-inspector-entity">
    {#if showName && node.name && node.name !== node.id}<h3>{node.name}</h3>{/if}
    <code>{node.id}</code>
    {#if node.summary && !node.provenance}<p>{node.summary}</p>{/if}
  </div>
{/snippet}

{#snippet list(items: string[])}
  <ul>{#each items ?? [] as item}<li>{item}</li>{/each}</ul>
{/snippet}

{#snippet gateRules(name: string, rows: Fact[], open: boolean, status?: string)}
  <details class="ov-gate" {open}>
    <summary>
      {#if status}<span class="ov-gate-title"><span>{name}</span><span class="ov-badge" data-kind={qualityKind(status)}>{status}</span></span>
      {:else}{name}{/if}
    </summary>
    {@render facts(rows)}
  </details>
{/snippet}

{#snippet designNode(node: GraphNode, showName = true)}
  {@render entity(node, showName)}
  {#if node.preview}
    <figure class="ov-screen-preview">
      <figcaption>Screen preview</figcaption>
      <div class="ov-pair"><p data-kind={node.preview.error ? 'error' : undefined}>{node.preview.message}</p>
        <span class="ov-screen-action">{node.preview.action}</span></div>
    </figure>
  {:else if node.contract || Object.keys(node.details ?? {}).length}
    <section class="ov-review-section"><h3>{node.contract ? 'Contract' : 'System details'}</h3>
      {@render facts(Object.entries(node.contract ?? node.details))}</section>
  {/if}
  <section class="ov-review-section"><h3>Acceptance criteria</h3>{@render list(node.checks)}</section>
{/snippet}

{#snippet architectureDecision(item: Artifact, decision)}
  {@const status = architectureDecisionStatus(item, snapshot.plan ?? [])}
  {@const approved = status === 'Design approved' || status === 'Plan approved'}
  <section class="ov-review-callout">
    <div class="ov-pair"><code class="ov-time">{decision.id}</code>
      <span class="ov-badge" data-kind={approved ? 'positive' : 'attention'}>{status}</span></div>
    <h3>{decision.title}</h3>
    {@render facts(architectureDecisionFacts(decision))}
    {#if decision.supersedes}
      {@const target = snapshot.design?.find(item => sameStorageIdentity(item.id, decision.supersedes.artifact.path))}
      {@const label = (approved ? 'Supersedes ' : 'Proposes to supersede ') + decision.supersedes.id}
      {#if target}{@render reviewLink('design', target, label, decision.title, 'decisions')}
      {:else}<p>{label} · Revision unavailable</p>{/if}
    {/if}
  </section>
{/snippet}

{#snippet mapNode(item: Artifact, node: GraphNode, links: GraphEdge[], nodes: GraphNode[], historical = false)}
  {#if tab === 'roadmap'}
    {@render entity(node)}
    {#if item.unitKind==='milestone'}
      {@render facts([['Delivery outcome',node.outcome],['Milestone scope',Array.isArray(node.scope)?node.scope.join('\n'):node.scope],['Plan',node.planStatus],['Stage',node.stage],['Task progress',node.progress?node.progress.done+'/'+node.progress.total+' complete':undefined]])}
      {#if node.governingPlan||node.draftPlan}<button type="button" class="ov-button" onclick={()=>onnavigate('#plan?revision='+encodeURIComponent(node.governingPlan??node.draftPlan))}>Open milestone plan</button>{/if}
    {/if}
    {@render facts([['Status at review', node.state], ['Owner', node.owner], ['Priority', node.priority],
      ['Coarse card', node.coarseCard], ['Estimate', node.estimateMinutes && node.estimateMinutes + ' min']], 'ov-task-facts')}
    {#if node.blocker}<section class="ov-review-callout"><h3>What is blocking it</h3><p>{node.blocker}</p></section>{/if}
    <section class="ov-review-section"><h3>Acceptance criteria</h3>
      {#if node.checks?.length}{@render list(node.checks)}{:else}<p>No acceptance criteria saved.</p>{/if}
    </section>
    {#if node.dependencies?.length}<section class="ov-review-section"><h3>Prerequisites</h3>
      {#each node.dependencies as id}{@render nodeLink(id)}{/each}</section>{/if}
    {@const downstream = item.nodes?.filter(peer => peer.dependencies?.includes(node.id)) ?? []}
    {#if downstream.length}<section class="ov-review-section"><h3>Unlocks</h3>
      {#each downstream as peer}{@render nodeLink(peer.id)}{/each}</section>{/if}
    {@const decision = item.review?.decisions?.find(decision => decision.tasks?.includes(node.id))}
    {#if decision}<section class="ov-review-section"><h3>Open decision</h3><p>{decision.question}</p>
      {#if !historical}<button type="button" class="ov-task-link ov-icon-label" data-inspector="overview" onclick={() => oninspect('overview')}>
        <Icon name="circle-help"/>See the decision in Review
      </button>{/if}
    </section>{/if}
  {:else if tab === 'design'}
    {#if node.discipline}<p class="ov-time">{designDetails[node.discipline]?.label}</p>{/if}
    {@render designNode(node)}
    {#if node.architectureDecisions?.length}
      <section class="ov-review-section"><h3>Architecture decisions</h3>
        {#each node.architectureDecisions as decision}{@render architectureDecision(item, decision)}{/each}
      </section>
    {/if}
    {#if links.length}
      <section class="ov-review-section"><h3>Connections</h3>
        {#each links as link}
          {@const outbound = link.from === node.id}
          {@const peer = outbound ? link.to : link.from}
          <div class:ov-review-callout={!!link.contract} class:ov-map-change-line={!!link.change && !link.contract}>
            {#if link.change}<span class="ov-badge ov-change-badge" data-change={link.change}>{mapChangeLabels[link.change]}</span>{/if}
            <p>{outbound ? 'Outgoing' : 'Incoming'} · {link.label} · {@render nodeLink(peer, nodes.find(node => node.id === peer)?.name ?? peer)}</p>
            {#if link.contract}<details class="ov-data-contract">
              <summary aria-label={'Data contract for ' + link.label}>Data contract</summary>
              {@render facts(Object.entries(link.contract))}
            </details>{/if}
          </div>
        {/each}
      </section>
    {/if}
    {#if item.traceability?.some(row => row.node === node.id)}{@render roadmapLink(item)}{/if}
  {:else}
    {@render entity(node)}
    {#if node.provenance}
      {@render facts(resourceFacts(item, node))}
    {:else}
      {#if node.path}
        {@render facts([[node.state === 'Planned' ? 'Planned path' : 'Source path', node.path],
          ['Candidate change', node.state !== 'Planned' && node.state || undefined]])}
      {/if}
      {#if node.component}<section class="ov-review-section"><h3>Component</h3>{@render nodeLink(node.component)}</section>{/if}
      {#if node.relationships?.length}
        <section class="ov-review-section"><h3>Relationships</h3>
          {#each [...new Set<string>(node.relationships.map(edge => edge.from === node.id ? edge.to : edge.from))] as id}
            {@render nodeLink(id)}
          {/each}
          {#each node.relationships as edge}
            {@const outbound = edge.from === node.id}
            {@render facts([[outbound ? 'To' : 'From', outbound ? edge.to : edge.from],
              ['Relationship', edge.label + ' · ' + edge.confidence], ['Source', edge.source && edge.source.path + ':' + edge.source.line]])}
          {/each}
        </section>
      {/if}
    {/if}
    {#if node.checks?.length}{@render list(node.checks)}{/if}
  {/if}
{/snippet}

{#snippet architectureTrace(item: Artifact, node: GraphNode)}
  {@const design = linkedDesign(item)}
  {@const road = roadFor(item)}
  {@const task = taskFor(item, road)}
  {@const plan = snapshot.plan?.find(plan => sameStorageIdentity(plan.id, item.governingPlan))}
  <h3>{node.name}</h3>
  {#if node.path}<code>{node.path}</code>{/if}
  {#if node.designNodesInherited}<p class="ov-time">Design links from {item.nodes?.find(peer => peer.id === node.component)?.name ?? node.component}</p>{/if}
  <section class="ov-review-section">
    <h3>Design{design ? ' ' + snapshotLabel(design) : ''}</h3>
    {#if design}
      {@const linked = (node.designNodes ?? []).map(id => design.nodes.find(item => item.id === id)).filter(Boolean)}
      {#each linked as component}
        <section class="ov-review-section">
          <h3>{component.name}</h3>
          {@render reviewLink('design', design, 'Open design component', component.name, 'details', component.id)}
          {#each (design.traceability ?? []).filter(row => row.node === component.id) as row}
            {@render facts([['Roadmap criterion', row.criterion], ['Design check', row.check], ...designTraceTargets(row)])}
          {:else}<p>No roadmap criterion linked to this component.</p>{/each}
          {#if component.architectureDecisions?.length}
            <section class="ov-review-section"><h3>Architecture constraints</h3>
              {@render facts(component.architectureDecisions.map(({id,choice}) => [id,choice]))}</section>
          {/if}
        </section>
      {:else}<p>No component mapping saved for this card.</p>
        {@render reviewLink('design', design, 'Open design revision', design.label)}
      {/each}
    {:else}<p>{item.designIssue || 'No verified Design revision is linked to this map.'}</p>{/if}
  </section>
  {#if road && task}
    <section class="ov-review-section"><h3>Roadmap {snapshotLabel(road)}</h3>
      {@render facts([['In scope', road.fields?.Scope], ['Out of scope', road.fields?.Excluded]])}
      {@render roadmapLink(item)}
    </section>
  {/if}
  {#if item.planScope}
    <section class="ov-review-section"><h3>Approved plan scope</h3>
      {@render facts([['Plan', item.plan], ['Paths', item.planScope.join('\n')]])}
      {#if plan}{@render reviewLink('plan', plan, 'Open plan scope', task?.name || item.task)}{/if}
    </section>
  {/if}
{/snippet}

{#snippet diffValues(before, after, baselineLabel: string, selectedLabel: string)}
  <div class="ov-diff-value">
    <div><span class="ov-diff-version">{baselineLabel}</span><p class="ov-diff-text">{before ?? '—'}</p></div>
    <div><span class="ov-diff-version">{selectedLabel}</span><p class="ov-diff-text">{after ?? '—'}</p></div>
  </div>
{/snippet}

{#snippet cardChanges(item: Artifact, node: GraphNode, comparison: Comparison, change?: Change)}
  <div class="ov-compare-card" role="group" aria-label="Card changes">
    {#if change}
      <div class="ov-map-change-line">
        <span class="ov-badge ov-change-badge" data-change={change}>{mapChangeLabels[change]}</span>
        <span class="ov-time">{snapshotLabel(item)}</span>
      </div>
    {:else}<span class="ov-badge">Unchanged</span>{/if}
    {#if change === 'added'}<p>Only in the selected revision.</p>
    {:else if change === 'deleted'}<p>Only in the baseline revision.</p>
    {:else if change === 'edited'}
      {@const fields = changedFields(mapCardFields(comparison.before.get(node.id)), mapCardFields(node))}
      {@const count = connections.filter(edge => edge.change).length}
      {@const paths = comparison.attributePaths.get(node.id)}
      {@const proofChanged = comparison.proofChanges.has(node.id)}
      {#if fields.length}<details class="ov-card-diff">
        <summary>Changed fields ({fields.length})</summary>
        {#each fields as [name,before,after]}
          <div class="ov-card-diff-row"><h4>{name}</h4>
            {@render diffValues(before, after, 'Baseline · ' + snapshotLabel(comparison.prior), 'Selected · ' + snapshotLabel(item))}
          </div>
        {/each}
      </details>{/if}
      {#if count}<p>{count} {count === 1 ? 'changed connection' : 'changed connections'}</p>{/if}
      {#if proofChanged}<p>Saved file content or mode changed.</p>{/if}
      {#if paths}<section class="ov-review-section"><h3>Planned attribute changes</h3><p>{paths}</p></section>{/if}
      {#if !fields.length && !count && !proofChanged && !paths}<p>Saved card metadata changed.</p>{/if}
    {/if}
  </div>
{/snippet}

{#snippet revisionDiff()}
  {@const fields = changedFields(baseline.fields, artifact.fields)}
  <div class="ov-diff">
    {#if tab === 'architecture' && (artifact.base !== baseline.base || artifact.plan !== baseline.plan)}
      <p class="ov-diff-note">Different plan or Git base. Comparing saved review details.</p>
    {/if}
    {#if tab === 'infrastructure' && artifact.artifact}
      <p class="ov-diff-note">Comparing saved metadata. Redacted instance numbers are assigned independently in each revision.</p>
    {/if}
    {#each fields as [name,before,after]}
      <div class="ov-diff-row"><h3>{name}</h3>{@render diffValues(before, after, snapshotLabel(baseline), snapshotLabel(artifact))}</div>
    {/each}
    {#if comparison?.attributes.rows.length}
      <div class="ov-diff-row"><h3>Planned attribute changes</h3>{@render facts(comparison.attributes.rows)}</div>
    {/if}
    {#if comparison?.attributes.redacted}<p class="ov-diff-note">Sensitive values are redacted in this comparison.</p>{/if}
    {#if !fields.length && !comparison?.attributes.rows.length && !comparison?.attributes.redacted}
      <p class="ov-diff-row">No recorded changes in these fields.</p>
    {/if}
  </div>
{/snippet}

{#snippet checks(source: string, cases)}
  {@const counts = ['Passed','Failed','Error','Planned','Pending','Stale','Unverified','Unknown','Not recorded']
    .map(status => ({status, count: cases.filter(item => item.status === status).length}))
    .filter(item => item.count).map(item => item.count + ' ' + item.status.toLowerCase())}
  <p class="ov-time">{source}</p><p>{counts.join(' · ')}</p>
  <ul class="ov-tests">
    {#each cases as test}
      <li class="ov-test-row">
        <div class="ov-test-row-head"><strong>{test.name}</strong><span class="ov-badge" data-kind={qualityKind(test.status)}>{test.status}</span></div>
        {#if test.detail}<p class="ov-test-detail">{test.detail}</p>{/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet testTypes(types: Iterable<string>)}
  {#each [...types] as type}
    <span class="ov-badge" data-test-type={type}>{testTypeLabels[type] ?? type}</span>
  {/each}
{/snippet}

<aside class="ov-panel ov-inspector" id="ov-review-inspector" data-part="inspector-panel" {hidden} aria-labelledby="ov-review-inspector-heading">
  <header class="ov-section ov-inspector-head">
    <div class="ov-inspector-heading">
      <h2 id="ov-review-inspector-heading" data-part="inspector-heading">{tabs[tab].inspector}</h2>
      <span class="ov-inspector-revision" data-part="inspector-revision" hidden={comparing}>{snapshotLabel(artifact)}</span>
    </div>
    {#if selected || !comparing}
      <div class="ov-inspector-selection">
        {#if selected}<strong>{selected.name || selected.id}</strong>{/if}
        <div class="ov-pair">
          {#if selected && change}
            <span class="ov-badge ov-change-badge" data-change={change}>{mapChangeLabels[change]}</span>
          {:else if selected?.state}
            <span class="ov-badge" data-kind={qualityKind(selected.state)}>{selected.state}</span>
          {/if}
          {#if !comparing && status.label && status.label !== approval?.label && status.label !== selected?.state}
            <span class="ov-badge" data-kind={status.kind}>{status.label}</span>
          {/if}
          {#if !comparing && approval}<span class="ov-badge" data-kind={approval.kind}>{approval.label}</span>{/if}
        </div>
      </div>
    {/if}
    {#if comparing && baseline}
      <div class="ov-inspector-range" data-part="inspector-range" role="group" aria-label="Compared revisions">
        {#each [{item: baseline, key: 'baseline', label: 'Baseline'}, {item: artifact, key: 'selected', label: 'Selected'}] as side}
          {@const badge = approvalBadge(tab, side.item)}
          {#if side.key === 'selected'}<Icon name="arrow-right"/>{/if}
          <div><span>{side.label}</span><strong data-part={'inspector-' + side.key}>{snapshotLabel(side.item)}</strong>
            <div data-part={'inspector-' + side.key + '-approval'} hidden={!badge}>
              {#if badge}<span class="ov-badge" data-kind={badge.kind}>{badge.label}</span>{/if}
            </div>
          </div>
        {/each}
      </div>
    {/if}
    <nav class="ov-side-actions ov-tab-group ov-inspector-nav" aria-label="Inspector views">
      {#each choices as name}
        <button type="button" class="ov-button ov-icon-label" data-inspector={name} aria-pressed={active === name} onclick={() => oninspect(name)}>
          <Icon name={labels[name][1]}/><span>{name === 'details' ? (tab === 'roadmap' && artifact.unitKind === 'milestone' ? 'Milestone' : tabs[tab].detailLabel) : labels[name][0]}</span>
        </button>
      {/each}
    </nav>
  </header>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Make the independently scrolling inspector keyboard accessible.) -->
  <div class="ov-side-body" class:ov-trace-inspector={tab === 'architecture' && active === 'traceability'}
    data-part="inspector" role="region" aria-label="Inspector content" tabindex="0" aria-live="polite" bind:this={pane}>
    {#key paneKey}
      {#if planRows}
        <section class="ov-compare-card"><h3>Plan changes</h3>
          {#if planRows.length}<div class="ov-compare-links">
            {#each planRows as [name]}
              <button type="button" class="ov-button ov-icon-label" data-plan-compare-field={name} onclick={() => onfield(name)}>
                <Icon name="arrow-right"/>{name}
              </button>
            {/each}
          </div>{:else}<p>No recorded plan changes.</p>{/if}
        </section>
      {/if}
      {#if active === 'overview'}
        <h3>Review {snapshotLabel(artifact)}</h3>
        <p>{artifact.review?.outcome}</p>
        {#each artifact.review?.decisions ?? [] as decision}
          <section class="ov-review-callout">
            <h3>{decision.triage ? (decision.blocking ? 'Blocking decision' : 'Deferred decision') : 'Open decision'}</h3>
            <p>{decision.question}</p>
            {@render facts([['Priority',decision.triage?.priority], ['Triage rationale',decision.triage?.rationale],
              ['Revisit',decision.triage?.revisit], ['Decision owner',decision.owner],
              ['Recommendation',decision.recommendation], ['Impact',decision.impact]])}
            <div class="ov-side-actions">{#each decision.tasks ?? [] as id}{@render nodeLink(id)}{/each}</div>
          </section>
        {/each}
        <section class="ov-review-section"><h3>Scope</h3>
          {@render facts([['Included',artifact.fields?.Scope], ['Excluded',artifact.review?.out], ['Git endpoint',artifact.review?.endpoint]])}
        </section>
        <section class="ov-review-section"><h3>Review outcome</h3>
          {@render facts([['Decision',artifact.decision], ['Next at this review',artifact.review?.next || 'See the task record']])}
        </section>
      {:else if active === 'gates'}
        {#if tab === 'roadmap'}
          <h3>{snapshotLabel(artifact)} gate rules</h3>
          {#each Object.entries<any[]>(artifact.gates ?? {}) as [name,rules]}
            {#each rules as rule}
              {@render gateRules((name === 'approve' ? 'Approve' : 'Quality') + ' · ' + rule.title,
                ruleFacts(rule), name === (gate ?? 'approve'))}
            {/each}
          {/each}
        {:else}
          {@const road = roadFor(artifact)}
          {@const rows = candidateGateFacts(tab, artifact, road)}
          <h3>{snapshotLabel(artifact)} gate decisions</h3>
          <p class="ov-time">{road ? 'Rules from governing roadmap ' + road.version : 'Governing roadmap and gate rules unavailable.'}</p>
          {#if tab === 'design'}{@render facts([['Design review',artifact.status],
            ['Recorded decision',artifact.decision], ['Verification',artifact.decisionIssue]])}{/if}
          {@render gateRules('Approve', rows.approve, tab === 'plan' || tab === 'design',
            artifact.approval ? 'Passed' : tab === 'plan' ? artifact.status : 'Not recorded')}
          {@render gateRules('Quality', rows.quality, tab !== 'plan' && tab !== 'design', artifact.qualityStatus || 'Not recorded')}
        {/if}
      {:else if active === 'tests'}
        <h3>{snapshotLabel(artifact)} test cases</h3>
        {#if artifact.testCases?.length}
          {@render checks(tab === 'plan' ? artifact.unitKind==='milestone'&&artifact.qualityCandidate?'Recorded milestone check results':'Planned checks and verifiers' : tab === 'architecture' ?
            'Recorded candidate check results' : 'Plan-time checks · ' + (artifact.sources?.plan ?? 'Unavailable'), artifact.testCases)}
        {:else}<p>{tab === 'plan' ? 'No planned checks are available.' : artifact.sources?.plan ?
          'This plan contains no readable check results.' : 'No test or check results recorded for this snapshot.'}</p>{/if}
        {#if tab === 'plan' && artifact.fields?.['Expected RED']}
          <section class="ov-review-section"><h3>Expected RED</h3><p class="ov-test-detail">{artifact.fields['Expected RED']}</p></section>
        {/if}
        {#if artifact.workflowChecks?.length}{@render checks('Approved workflow checks', artifact.workflowChecks)}{/if}
      {:else if active === 'evidence'}
        <h3>{snapshotLabel(artifact)} evidence</h3>
        {#each new Set([artifact.issue, artifact.decisionIssue, artifact.traceIssue, artifact.readinessReason].filter(Boolean)) as issue}
          <p class="ov-diff-note">{issue}</p>
        {/each}
        {#if verificationFacts.length}{@render facts(verificationFacts)}{/if}
        {#if evidenceFacts.length}
          <details class="ov-gate review-evidence"><summary>Source and proofs</summary>{@render facts(evidenceFacts)}</details>
        {:else if !verificationFacts.length && !comparison}
          <p class="ov-time">No source evidence recorded for this revision.</p>
        {/if}
        {#if comparison}<details class="ov-gate review-evidence"><summary>Revision field changes</summary>{@render revisionDiff()}</details>{/if}
      {:else if active === 'supporting'}
        <h3>{snapshotLabel(artifact)} design details</h3>
        {#each Object.entries(designDetails) as [key,discipline]}
          {@const nodes = artifact[key]?.nodes ?? []}
          {#if nodes.length}
            <details class="ov-gate" open={key === track}>
              <summary><span class="ov-icon-label"><Icon name={discipline.icon}/>
                {discipline.label} · {nodes.length} {discipline.item}{nodes.length === 1 ? '' : 's'}</span></summary>
              {#each nodes as node (node.id)}
                {@const links = (artifact[key].edges ?? []).filter(edge => edge.from === node.id)}
                <details class="ov-gate"><summary>{node.name}</summary>
                  <div class="ov-previous-details">
                    {@render designNode(node, false)}
                    {#if links.length}<section class="ov-review-section"><h3>Connections</h3>
                      {#each links as edge}<p>{edge.label} → {nodes.find(node => node.id === edge.to)?.name ?? edge.to}</p>{/each}
                    </section>{/if}
                  </div>
                </details>
              {/each}
            </details>
          {/if}
        {/each}
      {:else if active === 'decisions'}
        <h3>{snapshotLabel(artifact)} design decisions</h3>
        {#if artifact.architectureDecisions?.length}
          <section class="ov-review-section"><h3>Architecture decisions</h3>
            {#each artifact.architectureDecisions as decision}{@render architectureDecision(artifact, decision)}{/each}
          </section>
        {:else if artifact.status === 'Decision links unverified'}<p>{artifact.decisionIssue}</p>{/if}
        {#each artifact.designDecisions ?? [] as decision}
          <section class="ov-review-callout">
            <div class="ov-pair"><span class="ov-time">{decision.discipline} · {decision.owner}</span>
              <span class="ov-badge" data-kind={decision.status === 'Open' ? 'attention' : 'positive'}>{decision.status}</span>
            </div>
            <h3>{decision.question}</h3><p>{decision.rationale}</p>
          </section>
        {:else}<p>No open decisions saved for this revision.</p>{/each}
      {:else if active === 'traceability' && tab === 'design'}
        <h3>Requirements and planned checks</h3>
        {@render roadmapLink(artifact)}
        {#if artifact.traceIssue}<p class="ov-diff-note">{artifact.traceIssue}</p>{/if}
        {#each artifact.traceability ?? [] as row}
          <section class="ov-review-section"><h3>{row.criterion}</h3>
            {@render nodeLink(row.node, artifact.nodes?.find(node => node.id === row.node)?.name ?? row.node)}
            {@render facts([['Design check',row.check], ...designTraceTargets(row)])}
          </section>
        {/each}
        {#if artifact.untracedCriteria?.length}
          <section class="ov-review-section"><h3>Criteria without a saved trace</h3>{@render list(artifact.untracedCriteria)}</section>
        {/if}
      {:else if active === 'suites'}
        {@const suites = artifact.testSuites ?? []}
        <h3>Test suite design</h3>
        {#if !suites.length}<p>No test suite design saved for this revision.</p>
          {#if artifact.traceability?.length}<p class="ov-time">Open Traceability for the saved planned test IDs.</p>{/if}
        {:else}
          <p class="ov-time">{suites.length} {suites.length === 1 ? 'suite' : 'suites'} · {testSuiteCount(suites)}</p>
          {#each suites as suite, index (suite.id)}
            <details class="ov-gate ov-test-suite" open={index === 0}>
              <summary><span class="ov-gate-title">
                <span class="ov-icon-label"><Icon name="flask-conical"/>{suite.name}</span><span class="ov-badge">{testSuiteCount([suite])}</span>
                {@render testTypes(new Set([...suite.scenarios, ...suite.cases].flatMap(item => testTypesFor(item, suite.layer))))}
              </span></summary>
              <div class="ov-previous-details">
                {@render facts([['Suite ID',suite.id], ...testSuiteFacts(suite)])}
                {#each [{label: 'Scenarios', items: suite.scenarios, refs: 'testScenarios'}, {label: 'Cases', items: suite.cases, refs: 'testCases'}] as {label,items,refs}}
                  {#if items.length}<section class="ov-review-section"><h3>{label}</h3>
                    {#each items as item (item.id)}
                      {@const traced = (artifact.traceability ?? []).filter(row => row[refs]?.includes(item.id))}
                      <details class="ov-gate">
                        <summary><span class="ov-gate-title"><span>{item.name}</span><code class="ov-time">{item.id}</code>
                          {@render testTypes(testTypesFor(item, suite.layer))}</span></summary>
                        {@render facts([...testDesignFacts(item), ['Roadmap criteria', [...new Set(traced.map(row => row.criterion))].join('\n')],
                          ['Quality rules', [...new Set(traced.map(row => row.qualityRule))].join(', ')]])}
                      </details>
                    {/each}
                  </section>{/if}
                {/each}
              </div>
            </details>
          {/each}
        {/if}
      {:else if tab === 'plan'}
        {@const road = roadFor(artifact)}
        {@const task = taskFor(artifact, road)}
        {#if artifact.unitKind==='milestone'}
          {@const child=artifact.executionTasks?.find(task=>task.id===nodeId)??artifact.taskHistory?.find(task=>task.id===nodeId)}
          {#if child}<h3>{child.outcome}</h3>
            {@render facts([['Milestone',artifact.milestoneId],['Task',child.id],['Status',child.superseded?'Replaced group':child.status],['TDD phase',child.tddPhase],['Verification',child.verificationMode],['Owner',child.owner],['Estimate',child.estimateMinutes+' min'],['Depends on',child.dependencies.join(', ')||'None'],['Task scope',child.scope.join('\n')],['Obligations',child.obligationIds.join(', ')],['Required checks',child.checkIds.join(', ')]])}
            {#if child.hold}<section class="ov-review-callout"><h3>Required next action</h3><p>{child.hold.reason}</p><p>{child.hold.owner} · {child.hold.next}</p></section>{/if}
            <details class="review-evidence"><summary>Task evidence</summary>{@render facts([['Epoch',child.epoch],['Starting snapshot',child.baseline?.path],['RED',child.red?.path],['GREEN',child.green?.path],['Result',child.result?.path]])}</details>
          {/if}
        {/if}
        <h3>Plan scope</h3>
        {#if artifact.note}<p>{artifact.note}</p>{/if}
        {@render facts([[artifact.unitKind==='milestone'?'Milestone':'Task',artifact.milestoneId??artifact.task], ['Roadmap',artifact.roadmapVersion], ['Acceptance criteria',task?.checks?.join('\n')],
          ...['Scope','Git endpoint','Test paths','Production paths','Non-code paths','Prerequisites']
            .map((label): Fact => [label, artifact.fields?.[label]])])}
        {#if road}{@render reviewLink('roadmap', road, 'Review roadmap task', artifact.label, 'details', artifact.milestoneId??artifact.task)}{/if}
      {:else if selected}
        {#if comparison}{@render cardChanges(origin, selected, comparison, change)}{/if}
        {#if tab === 'architecture' && active === 'traceability'}
          {@render architectureTrace(origin, selected)}
        {:else}
          {@render mapNode(origin, selected, connections, comparison?.nodes ?? origin.nodes ?? [], origin !== artifact)}
          {#if tab !== 'design' && connections.some(edge => edge.change)}
            <section class="ov-review-section"><h3>Connection changes</h3>
              {#each connections.filter(edge => edge.change) as edge}
                <div class="ov-map-change-line">
                  <span class="ov-badge ov-change-badge" data-change={edge.change}>{mapChangeLabels[edge.change]}</span>
                  <span>{edge.from === selected.id ? edge.label + ' → ' : '← ' + edge.label + ' · '}
                    {@render nodeLink(edge.from === selected.id ? edge.to : edge.from)}
                  </span>
                </div>
              {/each}
            </section>
          {/if}
          {#if change === 'edited' && before}
            <details class="ov-gate">
              <summary>Previous details</summary><p class="ov-time">{snapshotLabel(baseline)}</p>
              <div class="ov-previous-details">
                {@render mapNode(baseline, before, graphView(tab, baseline).edges.filter(edge => edge.from === before.id || edge.to === before.id),
                  baseline.nodes ?? [], true)}
              </div>
            </details>
          {/if}
        {/if}
      {:else}<p>No items in this snapshot.</p>{/if}
    {/key}
  </div>
</aside>
