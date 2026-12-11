<script module lang="ts">
  import { SvelteMap } from 'svelte/reactivity';
  const expanded = new SvelteMap<string, boolean>();
</script>

<script lang="ts">
  import {sameStorageIdentity} from './storage-identity.ts';
  import { onMount, tick } from 'svelte';
  import type { Action, Artifact, ReviewData } from './types';
  import Icon from './Icon.svelte';
  import Changes from './Changes.svelte';
  import {
    actionInspection, actionRevision, artifactHash, containsWords, decisionQueues, defaultExchange, deferredQuestions,
    exchangeViews, overviewModel, overviewReviewRows, requirementHash, requirementViews, revisionLabel,
    type Fact, type OverviewItem, type Proof, type RequirementBinding,
  } from './workspace-model';
  import './workspace.css';

  let { snapshot, section, actions = [], decisions = [], live, ondecision, onnavigate, binding, taskId, milestoneId }: {
    snapshot: ReviewData;
    section: string;
    actions: Action[];
    decisions: Artifact[];
    live: boolean;
    ondecision: (action: Action) => void;
    onnavigate: (hash: string) => void;
    binding?: RequirementBinding;
    taskId?: string;milestoneId?:string;
    readAt?: string;
  } = $props();

  let overview = $derived(section === 'overview' ? overviewModel(snapshot) : undefined);
  let needsReview = $derived(overview ? overviewReviewRows(overview.review, actions, snapshot) : []);
  let revisions = $derived(requirementViews(snapshot, binding));
  let exchanges = $derived(exchangeViews(snapshot, binding, taskId,milestoneId));
  let openExchange = $derived(defaultExchange(exchanges, binding, taskId,milestoneId));
  let queues = $derived(decisionQueues(actions));
  let deferred = $derived(section === 'decisions' ? deferredQuestions(snapshot) : []);
  let decisionSearch = $state('');
  let decisionType = $state('');
  let decisionState = $state('');
  let exchangeSearch = $state('');
  let exchangeType = $state('');
  let exchangeState = $state('');
  let filteringDecisions = $derived(Boolean(decisionSearch.trim() || decisionType || decisionState));
  let filteringExchanges = $derived(Boolean(exchangeSearch.trim() || exchangeType || exchangeState));
  let shownActions = $derived({
    ready: queues.ready.filter(action => decisionMatches(action, 'ready')),
    blocked: queues.blocked.filter(action => decisionMatches(action, 'blocked')),
    optional: queues.optional.filter(action => decisionMatches(action, 'optional')),
  });
  let shownDeferred = $derived(deferred.filter(question => decisionMatches(question, 'deferred')));
  let shownHistory = $derived(decisions.filter(decision => decisionMatches(decision, 'history')));
  let decisionTotal = $derived(queues.ready.length + queues.blocked.length + queues.optional.length + deferred.length + decisions.length);
  let shownDecisionCount = $derived(shownActions.ready.length + shownActions.blocked.length + shownActions.optional.length +
    shownDeferred.length + shownHistory.length);
  let shownExchanges = $derived(exchanges.filter(view => !filteringExchanges || (
    (!exchangeState || exchangeState === view.status) && (!exchangeType || exchangeType === view.request?.kind) &&
    containsWords(exchangeSearch, view.id, view.request?.question, view.request?.from, view.request?.to, view.nextOwner)
  )));
  let exchangeTypes = $derived([...new Set<string>(exchanges.map(item => item.request?.kind).filter(Boolean))].sort());
  const requirementPageSize = 3, exchangePageSize = 5;
  let pages = $state<Record<string, number>>({ Decisions: 0, Issues: 0 });
  function requirementPageKey(mode = section) { return JSON.stringify(['requirements', mode, binding?.revision, binding?.acceptance]); }
  function exchangePageKey() { return JSON.stringify(['exchanges', section, binding, milestoneId, taskId]); }
  function pageFor(key: string, count: number, size: number, initial = 0) { return Math.min(pages[key] ?? initial, Math.max(0, Math.ceil(count / size) - 1)); }
  let lastExchangeFilters = '["","",""]';
  $effect(() => {
    const filters = JSON.stringify([exchangeSearch, exchangeType, exchangeState]);
    if (filters !== lastExchangeFilters) { lastExchangeFilters = filters; pages[exchangePageKey()] = 0; }
  });
  let requested = $state<{ id: string; sha256?: string }>();
  let root: HTMLDivElement;
  const tabs: Record<string, string> = {
    roadmap: 'clipboard-list', plan: 'file-check', design: 'panels-top-left',
    architecture: 'file-code', infrastructure: 'file-diff', changes: 'file-diff',
  };
  const exchangeLabels: Record<string, string> = {
    open: 'Open', waiting: 'Waiting', responded: 'Response recorded',
    incorporated: 'Incorporated', cancelled: 'Cancelled', unverified: 'Unverified',
  };
  const exchangeNext: Record<string, string> = {
    open: 'Answer the request', waiting: 'Resolve the open question',
    responded: 'Review the response for incorporation', unverified: 'Verify the exchange evidence',
  };
  const decisionTypes: Record<string, string> = {
    'requirements.accept': 'Requirements', 'roadmap.accept': 'Roadmap', 'plan.approve': 'Plan',
    'design.approve': 'Design', 'quality.approve': 'Quality', 'review.requestChanges': 'Feedback',
    question: 'Deferred question',
  };
  const decisionStates: Record<string, string> = {
    ready: 'Ready', blocked: 'Blocked', optional: 'Optional feedback', deferred: 'Deferred', history: 'History',
  };

  function decisionMatches(item: Artifact, state: string) {
    return (!decisionState || decisionState === state) &&
      (!decisionType || decisionType === (state === 'deferred' ? 'question' : item.kind)) &&
      containsWords(decisionSearch, item.id, item.title, item.question, item.target?.path, item.detail?.revision,
        item.detail?.version, item.detail?.task, item.detail?.plan?.id, item.context?.revision, item.context?.candidate);
  }

  function toggle(key: string, node: HTMLDetailsElement, defaultOpen = false) {
    if (node.open !== (expanded.get(key) ?? defaultOpen)) expanded.set(key, node.open);
  }

  function queryRequirement() {
    const [mode, search] = location.hash.slice(1).split('?');
    const query = new URLSearchParams(search);
    const id = query.get('requirements');
    requested = (mode === 'requirements' || mode === 'overview') && id
      ? { id, sha256: query.get('sha256') ?? undefined } : undefined;
    if (requested) {
      expanded.delete('overview:requirement:' + requested.id);
      expanded.delete('requirements:requirement:' + requested.id);
      void tick().then(async () => {
        const index = revisions.findIndex(matchingRequirement);
        if (index >= 0) pages[requirementPageKey(mode)] = Math.floor(index / requirementPageSize);
        await tick();
        const card = [...root.querySelectorAll<HTMLDetailsElement>('details[data-requirement-path][open]')]
          .find(item => sameStorageIdentity(item.dataset.requirementPath, requested?.id));
        card?.scrollIntoView({ block: 'nearest' });
      });
    }
  }

  onMount(() => {
    queryRequirement();
    window.addEventListener('hashchange', queryRequirement);
    return () => window.removeEventListener('hashchange', queryRequirement);
  });

  function matchingRequirement(view: Artifact) {
    return sameStorageIdentity(requested?.id, view.id) && (!requested.sha256 ||
      [view.revisionProof?.sha256, view.binding?.revision.sha256].includes(requested.sha256));
  }

  function actionMatchesRequirement(action: Action, view: Artifact) {
    return action.context?.decisionKind === 'requirements.accept' &&
      sameStorageIdentity(action.target?.path, view.id) && action.target.sha256 === view.revisionProof?.sha256;
  }

  function navigationLabel(item: OverviewItem) {
    const target = item.tab && snapshot[item.tab]?.find((candidate: Artifact) => sameStorageIdentity(candidate.id, item.revision));
    return target ? item.action + ' for ' + item.title + ' (' + revisionLabel(target) + ')' : item.action;
  }
</script>

{#snippet facts(entries: Fact[], className = '')}
  {#if entries.some(([, value]) => value || value === 0)}
    <dl class={className}>
      {#each entries as [label, value]}
        {#if value || value === 0}<div data-fact={label}><dt>{label}</dt><dd>{value}</dd></div>{/if}
      {/each}
    </dl>
  {/if}
{/snippet}

{#snippet proof(reference: Proof | undefined)}
  <code class="ov-time spin-proof">{reference ? [reference.path, reference.sha256,
    reference.begin && reference.end ? `Lines ${reference.begin}–${reference.end}` : undefined].filter(Boolean).join('\n') : 'No verified proof'}</code>
{/snippet}

{#snippet reviewButton(item: OverviewItem)}
  {#if item.tab}
    <button
      class="ov-button ov-icon-label"
      type="button"
      data-open-review={item.tab}
      data-target-revision={item.revision}
      data-target-node={item.node}
      data-target-inspector={item.inspector}
      aria-label={navigationLabel(item)}
      onclick={() => onnavigate(artifactHash(item))}
    >
      <Icon name={tabs[item.tab] ?? 'arrow-right'} />
      <span>{item.action}</span>
    </button>
  {/if}
{/snippet}

{#snippet taskStrip(item: OverviewItem)}
  {@const context = item.facts?.filter(([name]) => ['Stage', 'Owner'].includes(name)).map(([, value]) => value)}
  {@const primary = item.facts?.filter(([name]) => !['Stage', 'Owner'].includes(name))}
  {@const holds = primary?.find(([name]) => name === 'Required holds')?.[1]}
  <article class="review-row review-current-task">
    <div class="review-row-main">
      <h3>{item.title}</h3>
      <p class="review-row-meta">{[item.context, ...(context ?? [])].filter(Boolean).join(' · ')}
        {#if item.status}<span class="ov-badge" data-kind={item.kind}>{item.status}</span>{/if}
      </p>
    </div>
    <div class="review-row-actions">{@render reviewButton(item)}</div>
    <div class="review-current-body">
      {#if primary}{@render facts(primary.filter(([name]) => name !== 'Required holds'), 'review-current-facts')}{/if}
      {#if holds}
        <details class="review-work-holds">
          <summary>Required holds · {String(holds).split('\n').length}</summary>
          {@render facts([['Required holds', holds]])}
        </details>
      {/if}
      {#if item.record}
        {@const {path, inputDigest, ...fields} = item.record}
        {@const key = 'task-record:' + path}
        {#key path}
          <details class="spin-task-record" open={expanded.get(key) ?? false}
            ontoggle={event => toggle(key, event.currentTarget)}>
            <summary class="ov-task-link">Read task record</summary>
            <section aria-label="Captured task record">
              {@render facts([['Checkpoint source', path], ['Checkpoint input digest', inputDigest]])}
              <pre class="spin-detail-text">{JSON.stringify(fields, null, 2)}</pre>
            </section>
          </details>
        {/key}
      {/if}
    </div>
  </article>
{/snippet}

{#snippet pagination(key: string, count: number, size: number, label: string, initial = 0)}
  {@const page = pageFor(key, count, size, initial)}
  {@const last = Math.max(0, Math.ceil(count / size) - 1)}
  {#if count}
    <nav class="review-list-page" aria-label={label + ' pagination'}>
      <span class="ov-time" role="status">{page * size + 1}–{Math.min((page + 1) * size, count)} of {count}</span>
      <div class="ov-page-controls">
        <button type="button" class="ov-button ov-icon-label" aria-label={'Previous ' + label + ' page'} aria-disabled={page === 0}
          onclick={() => { if (page > 0) pages[key] = page - 1; }}><Icon name="chevron-left" />Previous</button>
        <button type="button" class="ov-button ov-icon-label" aria-label={'Next ' + label + ' page'} aria-disabled={page === last}
          onclick={() => { if (page < last) pages[key] = page + 1; }}>Next<Icon name="chevron-right" /></button>
      </div>
    </nav>
  {/if}
{/snippet}

{#snippet reviewRow(item: OverviewItem, decision?: Action)}
  <article class="review-row">
    <div class="review-row-main">
      <h3>{item.title}</h3>
      <p class="review-row-meta">
        {[item.type, item.context].filter(Boolean).join(' · ')}
        {#if decision}<span>Owner {decision.owner ?? 'unassigned'}</span>{/if}
        {#if item.status}<span class="ov-badge" data-kind={item.kind}>{item.status}</span>{/if}
        {#if decision}{@render actionStatus(decision)}{/if}
      </p>
      {#if decision?.reason}<p class="review-row-reason">{decision.reason}</p>{/if}
    </div>
    <div class="review-row-actions">
      {@render reviewButton(item)}
      {#if decision}{@render decisionButton(decision)}{/if}
    </div>
  </article>
{/snippet}

{#snippet openItems(title: 'Decisions' | 'Issues', items: OverviewItem[], empty: string)}
  {@const name = title.toLowerCase()}
  {@const last = Math.max(0, Math.ceil(items.length / 3) - 1)}
  {@const page = Math.min(pages[title], last)}
  {@const start = page * 3}
  {@const end = Math.min(start + 3, items.length)}
  <section class="ov-open-group" aria-labelledby={'ov-open-' + name}>
    <h3 id={'ov-open-' + name}>{title}</h3>
    {#if items.length}
      <div class="ov-open-items">
        {#each items.slice(start, end) as item}
          <article class="review-row review-open-row">
            <div class="review-row-main">
              <h4>{item.title}</h4>
              <p class="review-row-meta">
                {item.context}
                {#if item.status}<span class="ov-badge" data-kind={item.kind}>{item.status}</span>{/if}
              </p>
              {#if item.evidence}<p class="ov-home-evidence">{item.evidence}</p>{/if}
            </div>
            <div class="review-row-actions">{@render reviewButton(item)}</div>
          </article>
        {/each}
      </div>
      <footer class="ov-open-page ov-pair">
        <span class="ov-time" role="status">{start + 1 === end ? end : (start + 1) + '–' + end} of {items.length}</span>
        <div class="ov-page-controls">
          <button class="ov-button ov-icon-label" type="button" aria-label={'Previous ' + name + ' page'}
            aria-disabled={page === 0} tabindex={last ? 0 : -1} onclick={() => { if (page > 0) pages[title] = page - 1; }}>
            <Icon name="chevron-left" />Previous
          </button>
          <button class="ov-button ov-icon-label" type="button" aria-label={'Next ' + name + ' page'}
            aria-disabled={page === last} tabindex={last ? 0 : -1} onclick={() => { if (page < last) pages[title] = page + 1; }}>
            Next<Icon name="chevron-right" />
          </button>
        </div>
      </footer>
    {:else}
      <p class="review-empty">{empty}</p>
    {/if}
  </section>
{/snippet}

{#snippet actionStatus(action: Action)}
  <span class="ov-badge" data-kind={!action.eligible ? 'attention' : 'neutral'}>
    {action.kind === 'review.requestChanges' ? (action.eligible ? 'Optional feedback' : 'Feedback unavailable')
      : action.eligible ? 'Ready' : 'Prerequisite pending'}
  </span>
{/snippet}

{#snippet decisionButton(action: Action)}
  <button class="ov-button" type="button" data-spin-action onclick={event => {
    event.currentTarget.focus({ preventScroll: true });
    ondecision(action);
  }}>{action.label}</button>
{/snippet}

{#snippet decisionRow(action: Action, inspect = false)}
  {@const inspection = inspect ? actionInspection(action, snapshot) : undefined}
  <article class="review-row spin-action-card">
    <div class="review-row-main">
      <h3>{action.title}</h3>
      <p class="review-row-meta">
        {[decisionTypes[action.kind] ?? action.domain, actionRevision(action, snapshot)].filter(Boolean).join(' · ')}
        <span>Owner {action.owner ?? 'unassigned'}</span>
        {@render actionStatus(action)}
      </p>
      {#if action.reason}<p class="review-row-reason">{action.reason}</p>{/if}
      {#if inspection?.issue}<p class="review-row-meta">{inspection.issue}</p>{/if}
    </div>
    <div class="review-row-actions">
      {#if inspection?.href}<a class="ov-button" href={inspection.href}>Inspect revision</a>{/if}
      {@render decisionButton(action)}
    </div>
  </article>
{/snippet}

{#snippet group(title: string, count: number, content: import('svelte').Snippet, defaultOpen = false)}
  {@const filtered = section === 'decisions' && filteringDecisions}
  {@const key = section + ':group:' + title + (filtered ? ':filtered' : '')}
  <details class="ov-panel review-secondary" open={expanded.get(key) ?? (filtered || defaultOpen)}
    ontoggle={event => toggle(key, event.currentTarget, filtered || defaultOpen)}>
    <summary class="review-row">
      <span class="review-row-main">{title}</span>
      <span class="ov-badge">{count}</span>
    </summary>
    {@render content()}
  </details>
{/snippet}

{#snippet decisionRows(items: Action[])}
  {#each items as action (action.id)}{@render decisionRow(action)}{/each}
{/snippet}

{#snippet decisionsView()}
  <section class="spin-decision-queue" aria-labelledby="decision-queue-title">
    <header class="review-page-header"><h1 id="decision-queue-title" data-part="title">Decisions</h1></header>
    <div class="review-toolbar review-filters">
      <label>Search decisions<input type="search" placeholder="Title or ID" bind:value={decisionSearch}></label>
      <label>Decision type<select bind:value={decisionType}>
        <option value="">All types</option>
        {#each Object.entries(decisionTypes) as [value, label]}<option {value}>{label}</option>{/each}
      </select></label>
      <label>Decision state<select bind:value={decisionState}>
        <option value="">All states</option>
        {#each Object.entries(decisionStates) as [value, label]}<option {value}>{label}</option>{/each}
      </select></label>
      <button class="ov-button" type="button" disabled={!filteringDecisions}
        onclick={() => { decisionSearch = ''; decisionType = ''; decisionState = ''; }}>Reset filters</button>
      <p class="review-row-meta" role="status">{shownDecisionCount} of {decisionTotal} {decisionTotal === 1 ? 'decision' : 'decisions'}</p>
    </div>
    {#if !shownDecisionCount}
      <p class="review-empty">{filteringDecisions ? 'No decisions match these filters.' : 'No decision actions or history recorded.'}</p>
    {:else}
      {#if shownActions.ready.length}
        <section class="ov-panel review-ready" aria-label="Ready decisions">
          {@render decisionRows(shownActions.ready)}
        </section>
      {:else if !filteringDecisions}
        <p class="review-empty">No human approval is currently ready for submission.</p>
      {/if}
      {#if shownActions.blocked.length}
        {#snippet blockedRows()}{@render decisionRows(shownActions.blocked)}{/snippet}
        {@render group('Prerequisites needing attention', shownActions.blocked.length, blockedRows, true)}
      {/if}
      {#if shownActions.optional.length}
        {#snippet optionalRows()}{@render decisionRows(shownActions.optional)}{/snippet}
        {@render group('Optional feedback', shownActions.optional.length, optionalRows)}
      {/if}
      {#if shownDeferred.length}
        {@render group('Deferred decisions · nonblocking', shownDeferred.length, deferredRows, true)}
      {/if}
      {#if shownHistory.length}
        {@render group('Decision history', shownHistory.length, historyRows, shownHistory.some(item => item.feedback))}
      {/if}
    {/if}
  </section>
{/snippet}

{#snippet deferredRows()}
  {#each shownDeferred as decision}
    <article class="review-row">
      <div class="review-row-main">
        <h3>{decision.question ?? decision.title}</h3>
        <p class="review-row-meta">{[decision.triage.priority, decision.owner, decision.triage.revisit].filter(Boolean).join(' · ')}</p>
        {#if decision.triage.rationale}<p>{decision.triage.rationale}</p>{/if}
      </div>
    </article>
  {/each}
{/snippet}

{#snippet historyRows()}
  {#each shownHistory as decision (decision.id)}
    <article class="review-row">
      <div class="review-row-main">
        <h3>{decision.feedback ? 'Changes requested · ' : ''}{decision.title ?? decision.id}</h3>
        <p class="review-row-meta">{[decisionTypes[decision.kind], decision.status, decision.by].filter(Boolean).join(' · ')}</p>
        {#if decision.comment}<p>{decision.comment}</p>{/if}
        {#if decision.feedback}<p>Next owner {decision.feedback.owner ?? decision.domain} · {decision.domain} review pending</p>{/if}
        {#if decision.issue}<p class="review-row-reason">{decision.issue}</p>{/if}
        {#if decision.target}
          <details class="review-evidence">
            <summary>Evidence</summary>
            {@render proof(decision.target)}
          </details>
        {/if}
      </div>
    </article>
  {/each}
{/snippet}

{#snippet requirements()}
  {@const key = requirementPageKey()}
  {@const start = pageFor(key, revisions.length, requirementPageSize) * requirementPageSize}
  <section class="review-workspace-section ov-communication" aria-label="Requirements and direction">
    {#if section === 'requirements'}
      <header class="review-page-header"><h1 data-part="title">Requirements</h1></header>
    {:else}<h2>Requirements and direction</h2>{/if}
    {#if requested && !binding && !revisions.some(matchingRequirement)}
      <p class="review-empty" role="status">The linked requirements revision could not be verified in this review.</p>
    {/if}
    {#each revisions.slice(start, start + requirementPageSize) as view (view.id)}
      {@const key = section + ':requirement:' + view.id}
      {@const listed = actions.filter(action => actionMatchesRequirement(action, view))}
      {@const defaultOpen = Boolean(binding) || matchingRequirement(view)}
      <details class="ov-panel" data-requirement-path={view.id}
        open={expanded.get(key) ?? defaultOpen}
        ontoggle={event => toggle(key, event.currentTarget, defaultOpen)}>
        <summary class="review-row">
          <div class="review-row-main">
            <h3>{view.title}</h3>
            <p class="review-row-meta">{[view.stream, view.revision, view.owner && 'Owner ' + view.owner].filter(Boolean).join(' · ')}</p>
            {#if view.issue}<p class="review-row-reason">{view.issue}</p>{/if}
          </div>
          <span class="ov-badge" data-kind={view.accepted ? 'positive' : view.status === 'Unverified' ? 'attention' : 'neutral'}>{view.status}</span>
        </summary>
        <div class="spin-communication-detail review-reading">
          {#if view.problem || view.outcome}
            <section>
              <h4>Intent</h4>
              {#if view.problem}<p>{view.problem}</p>{/if}
              {#if view.outcome}<p>{view.outcome}</p>{/if}
            </section>
          {/if}
          {@render facts([
            ['Users', view.users?.join(', ')], ['Success measures', view.successMeasures?.join('\n')],
            ['Assumptions', view.assumptions?.join('\n')], ['Included scope', view.scope?.in?.join('\n')],
            ['Excluded scope', view.scope?.out?.join('\n')],
          ])}
          {#if view.features?.length}
            <section>
              <h4>Features</h4>
              <ul>
                {#each view.features as feature}
                  <li>
                    {#if typeof feature === 'string'}{feature}
                    {:else}
                      <strong>{[feature.id, feature.title ?? feature.name].filter(Boolean).join(' · ')}</strong>
                      {#if feature.behavior ?? feature.summary ?? feature.description}
                        <p>{feature.behavior ?? feature.summary ?? feature.description}</p>
                      {/if}
                      {@render facts([
                        ['Origin', feature.origin], ['Scope', feature.scope], ['Priority', feature.priority],
                        ['Requirements', (feature.requirementIds ?? feature.requirements)?.join(', ')],
                        ['Acceptance criteria', feature.criterionIds?.join(', ')],
                      ])}
                    {/if}
                  </li>
                {/each}
              </ul>
            </section>
          {/if}
          {#if view.requirements?.length}
            <section>
              <h4>Requirements and acceptance criteria</h4>
              <ul>
                {#each view.requirements as requirement}
                  <li>
                    {requirement.id} · {requirement.behavior}
                    {#if requirement.priority !== undefined}<span class="ov-badge">Priority {requirement.priority}</span>{/if}
                    <ul>{#each requirement.acceptance ?? [] as criterion}<li>{criterion.id} · {criterion.text}</li>{/each}</ul>
                  </li>
                {/each}
              </ul>
            </section>
          {/if}
          <section>
            <h4>Technical direction and preferences</h4>
            {#if view.direction?.length}
              {#each [...new Set<string>(view.direction.map((entry: Artifact) => entry.kind))] as kind}
                <section>
                  <h5>{kind === 'constraint' ? 'Constraints' : kind === 'preference' ? 'Preferences' : kind}</h5>
                  <ul>
                    {#each view.direction.filter((entry: Artifact) => entry.kind === kind) as entry}
                      <li>
                        {entry.text}
                        {#if entry.priority !== undefined}<span class="ov-badge">Priority {entry.priority}</span>{/if}
                        {#if entry.rationale}<p class="ov-time">{entry.rationale}</p>{/if}
                      </li>
                    {/each}
                  </ul>
                </section>
              {/each}
            {:else}
              <p class="ov-time">{view.directionDisposition ?? 'No additional direction recorded.'}</p>
            {/if}
          </section>
          {#each view.decisions ?? [] as decision}
            <section>
              <h4>Open requirement decision</h4>
              <p>{decision.question}</p>
              {@render facts([
                ['Decision owner', decision.owner], ['Priority', decision.triage?.priority || 'Untriaged (historical)'],
                ['Delivery impact', decision.blocking ? 'Dependent actions held' : 'Deferred; no workflow hold'],
                ['Triage rationale', decision.triage?.rationale], ['Revisit', decision.triage?.revisit],
                ['Affected requirements', decision.requirements?.join(', ')],
              ])}
            </section>
          {/each}
          {#if view.status !== 'Unverified' && listed.length}
            <div class="spin-decision-actions review-row-actions">
              {#each listed as action (action.id)}{@render decisionButton(action)}{/each}
            </div>
          {/if}
          {#snippet requirementEvidence()}
            <section>
              <h4>Exact requirement proof</h4>
              {@render proof(view.binding?.revision || view.revisionProof)}
            </section>
            {#if view.binding?.acceptance}
              <section>
                <h4>Acceptance proof</h4>
                {@render facts([['Acceptance reference', view.acceptanceReference]])}
                {@render proof(view.binding.acceptance)}
              </section>
            {/if}
          {/snippet}
          {@render evidence(key, requirementEvidence)}
        </div>
      </details>
    {:else}
      <p class="review-empty">No Hamon requirements recorded.</p>
    {/each}
    {@render pagination(key, revisions.length, requirementPageSize, 'requirements')}
  </section>
{/snippet}

{#snippet evidence(key: string, content: import('svelte').Snippet)}
  <details class="review-evidence" open={expanded.get(key + ':evidence') ?? false}
    ontoggle={event => toggle(key + ':evidence', event.currentTarget)}>
    <summary>Evidence</summary>
    {@render content()}
  </details>
{/snippet}

{#snippet exchangeEvidence(view: Artifact)}
  {@const request = view.request}
  {#if request?.proof}<section><h4>Request proof</h4>{@render proof(request.proof)}</section>{/if}
  {#if request?.requirements?.revision}
    <section>
      <h4>Requirements binding</h4>
      {@render proof(request.requirements.revision)}
      {#if request.requirements.acceptance}{@render proof(request.requirements.acceptance)}{/if}
    </section>
  {/if}
  {#each view.responses ?? [] as response}
    <section>
      <h4>{response.disposition === 'proposed-change' ? 'Proposed change proof' : 'Response proof'}</h4>
      {@render proof(response.proof)}
      {#each response.evidence ?? [] as source}{@render proof(source)}{/each}
      {#if response.replacement?.revision}{@render proof(response.replacement.revision)}{/if}
      {#if response.replacement?.acceptance}{@render proof(response.replacement.acceptance)}{/if}
    </section>
  {/each}
  {#if view.resolution}
    <section>
      <h4>Incorporation proof</h4>
      {@render proof(view.resolution.proof)}
      {#each view.resolution.evidence ?? [] as source}{@render proof(source)}{/each}
    </section>
  {/if}
  {#each view.dispositions ?? [] as disposition}
    <section><h4>Disposition proof · {disposition.task}</h4>{@render proof(disposition.proof)}</section>
  {/each}
{/snippet}

{#snippet exchangeCards()}
  {@const listed = section === 'overview' ? exchanges : shownExchanges}
  {@const key = exchangePageKey()}
  {@const initial = Math.max(0, Math.floor(listed.findIndex(view => view.id === openExchange) / exchangePageSize))}
  {@const start = pageFor(key, listed.length, exchangePageSize, initial) * exchangePageSize}
  <section class="review-workspace-section ov-communication" aria-label="Spin exchanges">
    {#if section === 'exchanges'}
      <header class="review-page-header"><h1 data-part="title">Exchanges</h1></header>
    {:else}<h2>Spin exchanges</h2>{/if}
    {#if section === 'exchanges' || section === 'communication'}
      <div class="review-toolbar review-filters">
        <label>Search exchanges<input type="search" placeholder="Question or ID" bind:value={exchangeSearch}></label>
        <label>Exchange type<select bind:value={exchangeType}>
          <option value="">All types</option>
          {#each exchangeTypes as type}<option value={type}>{type}</option>{/each}
        </select></label>
        <label>Exchange state<select bind:value={exchangeState}>
          <option value="">All states</option>
          {#each Object.entries(exchangeLabels) as [value, label]}<option {value}>{label}</option>{/each}
        </select></label>
        <button class="ov-button" type="button" disabled={!filteringExchanges}
          onclick={() => { exchangeSearch = ''; exchangeType = ''; exchangeState = ''; }}>Reset filters</button>
        <p class="review-row-meta" role="status">{shownExchanges.length} of {exchanges.length} {exchanges.length === 1 ? 'exchange' : 'exchanges'}</p>
      </div>
    {/if}
    {#each listed.slice(start, start + exchangePageSize) as view (view.id)}
      {@const key = [section,milestoneId, taskId, binding?.revision.sha256, binding?.acceptance?.sha256, 'exchange', view.id].join(':')}
      {@const request = view.request}
      {@const held = view.effectiveBlocking ?? view.blocking ?? request?.blocking}
      {@const defaultOpen = view.id === openExchange}
      <details class="ov-panel" data-exchange-id={view.id} open={expanded.get(key) ?? defaultOpen}
        ontoggle={event => toggle(key, event.currentTarget, defaultOpen)}>
        <summary class="review-row">
          <div class="review-row-main">
            <h3>{typeof request?.question === 'string' ? request.question : 'Exchange evidence'}</h3>
            <p class="review-row-meta">
              {request?.from && request.to ? request.from + ' → ' + request.to : ''}
              {#if view.nextOwner}<span>Next owner {view.nextOwner}</span>{/if}
              <span>{view.id}</span>
              {#if held}<span class="ov-badge" data-kind="destructive">Blocking question</span>{/if}
            </p>
            {#if view.issue}<p class="review-row-reason">{view.issue}</p>{/if}
          </div>
          <span class="ov-badge" data-kind={view.status === 'unverified' ? 'attention' : 'neutral'}>{exchangeLabels[view.status] ?? 'Unverified'}</span>
        </summary>
        <div class="spin-communication-detail review-reading spin-exchange-detail">
          {#if view.status === 'unverified'}
            {@render facts([['Next action', exchangeNext.unverified]])}
          {:else if request}
            <div class="exchange-request-grid">
            <section>
              <h4>Request and next action</h4>
              {@render facts([
                ['Decision owner', request.owner], ['Next owner', view.nextOwner || 'No transport action pending'], ['Kind', request.kind],
                ['Next action', exchangeNext[view.status] || (view.status === 'cancelled' && held ? 'Resolve the disposition of affected work' : undefined)],
              ])}
            </section>
            <section>
              <h4>Affected work</h4>
              {@render facts([
                ['Scope', request.schemaVersion===2?request.affectedWork.map(w=>w.milestoneId+(w.taskIds?.length?' / '+w.taskIds.join(', '):' · all tasks')).join('\n')||'Requirement scope':(view.affectedTasks ?? request.affectedTasks ?? []).join(', ') || 'Requirements discovery'],
                ['Origin milestone',request.origin?.milestoneId],['Origin task', request.origin?.taskId??request.origin?.task], ['Origin stage', request.origin?.stage],
              ])}
            </section>
            <section>
              <h4>Decision context</h4>
              {@render facts([
                ['Delivery impact', (view.blocking ?? request.blocking) ? (held ? 'Blocking question' : 'Blocking question disposed') : 'Advisory feedback'],
                ['Priority', request.triage?.priority], ['Triage rationale', request.triage?.rationale], ['Revisit', request.triage?.revisit],
              ])}
            </section>
            </div>
            <div class="exchange-context-grid">
            <section>
              <h4>Rationale and response</h4>
              {@render facts([['Rationale', request.rationale], ['Expected response', request.expectedResponse]])}
            </section>
            <section>
              <h4>Linked requirements</h4>
              {@render facts([
                ['Requirements', request.requirementIds?.join(', ')], ['Acceptance criteria', request.criterionIds?.join(', ')],
                ['Direction', request.directionIds?.join(', ')],
              ])}
              {#if request.requirements?.revision}
                <a href={requirementHash(request.requirements.revision)}>Inspect these requirements</a>
              {/if}
            </section>
            </div>
            {#each view.responses ?? [] as response}
              <section>
                <h4>{response.disposition === 'proposed-change' ? 'Proposed change' : 'Response'}</h4>
                <p>{response.answer}</p>
                {@render facts([['Disposition', response.disposition], ['Recorded by', response.by], ['Reference', response.reference]])}
                {#if response.disposition === 'proposed-change'}
                  <p class="ov-time">{response.replacement?.acceptance
                    ? 'Replacement acceptance recorded; adoption still needs verification.' : 'Requirement acceptance pending.'}</p>
                {/if}
                {#if response.replacement?.revision}
                  <a href={requirementHash(response.replacement.revision)}>Inspect the replacement requirements</a>
                {/if}
              </section>
            {/each}
            {#if view.status === 'responded'}<p>Incorporation pending</p>{/if}
            {#if view.status === 'cancelled' && held}<p>Affected work still needs a disposition.</p>{/if}
            {#if view.resolution}
              <section>
                <h4>Incorporation</h4>
                {@render facts([
                  ['Outcome', view.resolution.outcome], ['Recorded by', view.resolution.by],
                  ['Reason', view.resolution.reason], ['Reference', view.resolution.reference],
                ])}
              </section>
            {/if}
            {#each view.dispositions ?? [] as disposition}
              <section>
                <h4>Disposition · {disposition.task}</h4>
                {@render facts([['Outcome', disposition.outcome], ['Reason', disposition.reason], ['Recorded by', disposition.by]])}
              </section>
            {/each}
          {/if}
          {#snippet rawProofs()}{@render exchangeEvidence(view)}{/snippet}
          {@render evidence(key, rawProofs)}
        </div>
      </details>
    {:else}
      <p class="review-empty">{filteringExchanges ? 'No exchanges match these filters.' : 'No communication recorded for this selection.'}</p>
    {/each}
    {@render pagination(key, listed.length, exchangePageSize, 'exchanges', initial)}
  </section>
{/snippet}

<div bind:this={root} class="review-workspace" class:ov-home={section === 'overview'} class:spin-central={section !== 'overview'}
  data-part={section === 'overview' ? 'home' : section === 'changes' || section === 'none' ? undefined : 'central'}
  hidden={section === 'none'}>
  {#if overview}
    <header class="review-page-header"><h1 data-part="title">Overview</h1></header>
    <section class="review-workspace-section" aria-labelledby="ov-current-task">
      <h2 id="ov-current-task">{overview.milestone?'Current work':'Current task'}</h2>
      {#if overview.milestone}<section class="ov-panel" data-current-milestone aria-label="Current milestone">{@render taskStrip(overview.milestone)}</section>{/if}
      {#if overview.task}<div class="ov-panel">{@render taskStrip(overview.task)}</div>
      {:else if !overview.milestone}<p class="review-empty">No current workspace task recorded.</p>{/if}
    </section>
  {/if}
  <Changes snapshot={snapshot.changes} {section} {live} practice={Boolean(snapshot.practice)} {onnavigate} />
  {#if overview}
    <section class="review-workspace-section">
      <div class="ov-pair">
        <h2 id="ov-needs-review">Needs review</h2>
        <span class="ov-badge">{needsReview.length} {needsReview.length === 1 ? 'item' : 'items'}</span>
      </div>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Allow keyboard scrolling of the independently scrolling review queue.) -->
      <div class="ov-panel review-queue-scroll" role="region" aria-labelledby="ov-needs-review" tabindex="0">
        {#each needsReview as {item, decision}}
          {#if item}{@render reviewRow(item, decision)}
          {:else if decision}{@render decisionRow(decision, true)}{/if}
        {:else}<p class="review-empty">No changes awaiting review.</p>{/each}
      </div>
      {#if queues.optional.length}
        {#snippet overviewFeedback()}{@render decisionRows(queues.optional)}{/snippet}
        {@render group('Optional feedback', queues.optional.length, overviewFeedback)}
      {/if}
    </section>
    <section class="review-workspace-section" data-part="open-items">
      <h2>Open decisions &amp; issues</h2>
      <div class="ov-panel ov-open-columns">
        {@render openItems('Decisions', overview.decisions, 'No open decisions in the current snapshots.')}
        {@render openItems('Issues', overview.issues, 'No open issues in the current snapshots.')}
      </div>
    </section>
    {#if snapshot.communication}
      {@render requirements()}
      {@render exchangeCards()}
    {/if}
    {#if snapshot.warnings?.length}
      <section class="review-workspace-section">
        <h2>Evidence that could not be loaded</h2>
        {#each snapshot.warnings as warning}<p class="review-row-reason">{warning}</p>{/each}
      </section>
    {/if}
  {:else if section === 'requirements'}
    {@render requirements()}
  {:else if section === 'exchanges'}
    {@render exchangeCards()}
  {:else if section === 'communication'}
    {@render requirements()}
    {@render exchangeCards()}
  {:else if section === 'decisions'}
    {@render decisionsView()}
  {/if}
</div>
