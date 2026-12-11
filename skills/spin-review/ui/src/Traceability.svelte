<script lang="ts">
  import {sameStorageIdentity} from './storage-identity.ts';
  import { designView } from '../../lib/graph-model.mjs';
  import Icon from './Icon.svelte';
  import WorkspaceViews from './WorkspaceViews.svelte';
  import { artifactHash, designTraceTargets, qualityKind, reviewHash, snapshotLabel } from './delivery-model';
  import type { DeliveryTab, Fact } from './delivery-model';
  import type { Action, Artifact, GraphNode, ReviewData, Route } from './types';

  let {snapshot, route, live, actions, ondecision, onnavigate}: {
    snapshot: ReviewData, route: Route, live: boolean, actions: Action[],
    ondecision: (action: Action) => void, onnavigate: (hash: string) => void,
  } = $props();
  const descriptions = [
    {name: 'Requirements & scopes', icon: 'list-checks'}, {name: 'Roadmap', icon: 'clipboard-list'},
    {name: 'Plan', icon: 'file-check'}, {name: 'Design', icon: 'boxes'}, {name: 'Codebase & infrastructure', icon: 'file-code'},
  ];
  const icons = {roadmap: 'clipboard-list', plan: 'file-check', design: 'panels-top-left', architecture: 'file-code', infrastructure: 'file-diff'};
  let pinned = $state.raw<{query: string, roadmap?: string, task?: string, plan?: string}>();
  let query = $derived(route.query.toString());
  let priorSelection = $derived(pinned?.query === query ? pinned : undefined);
  let roads: Artifact[] = $derived(snapshot.roadmap ?? []);
  let current = $derived(snapshot.currentMilestone?{...snapshot.currentMilestone,id:snapshot.currentMilestone.milestoneId,revision:snapshot.currentMilestone.roadmap}:snapshot.currentTask);
  let roadmapId = $derived(route.query.get('roadmap') ?? priorSelection?.roadmap ??
    current?.revision ?? snapshot.governingRoadmap ?? roads[0]?.id);
  let roadmap = $derived(roads.find(item => sameStorageIdentity(item.id, roadmapId)));
  let tasks: GraphNode[] = $derived(roadmap?.nodes ?? []);
  let taskId = $derived((roadmap?.unitKind==='milestone'?route.query.get('milestone'):route.query.get('task')) ?? priorSelection?.task);
  let task = $derived(taskId ? tasks.find(item => item.id === taskId) :
    tasks.find(item => item.id === current?.id) ?? tasks[0]);
  let plans: Artifact[] = $derived(roadmap && task ? (snapshot.plan ?? []).filter(item => (roadmap.unitKind==='milestone'?item.unitKind==='milestone'&&item.milestoneId===task.id:item.unitKind!=='milestone'&&item.task===task.id) &&
    sameStorageIdentity(item.governingRoadmap, roadmap.id)) : []);
  let planId = $derived(route.query.get('plan') ?? priorSelection?.plan);
  let plan = $derived(planId ? plans.find(item => sameStorageIdentity(item.id, planId)) :
    plans.find(item => sameStorageIdentity(item.id, task?.governingPlan))??plans.find(item => sameStorageIdentity(item.id, current?.plan)) ?? (plans.length===1?plans[0]:undefined));
  let designRecord: Artifact = $derived(plan && roadmap && task && (snapshot.design ?? []).find(item =>
    sameStorageIdentity(plan.designArtifact?.path, item.id) && item.artifact?.endsWith(' · ' + plan.designArtifact.sha256) &&
    sameStorageIdentity(item.governingRoadmap, roadmap.id) && (roadmap.unitKind==='milestone'?item.unitKind==='milestone'&&item.milestoneId===task.id:item.unitKind!=='milestone'&&item.task===task.id)));
  let design: Artifact = $derived(designRecord && designView(designRecord));
  const isBound = (artifact: Artifact) => roadmap && task && plan?.status === 'Approved' &&
    sameStorageIdentity(artifact.governingPlan, plan.id) && sameStorageIdentity(artifact.governingRoadmap, roadmap.id) && (roadmap.unitKind==='milestone'?artifact.unitKind==='milestone'&&artifact.milestoneId===task.id:artifact.unitKind!=='milestone'&&artifact.task===task.id);
  let code: Artifact[] = $derived((snapshot.architecture ?? []).filter(isBound));
  let infrastructure: Artifact[] = $derived((snapshot.infrastructure ?? []).filter(isBound));
  let binding = $derived(plan?.requirements ?? roadmap?.requirements);

  $effect(() => {
    const next = {query, roadmap: priorSelection?.roadmap ?? roadmap?.id,
      task: priorSelection?.task ?? task?.id, plan: priorSelection?.plan ?? plan?.id};
    if (!pinned || pinned.query !== next.query || pinned.roadmap !== next.roadmap ||
      pinned.task !== next.task || pinned.plan !== next.plan) pinned = next;
  });

  function choose(field: 'roadmap' | 'task' | 'plan', id: string) {
    const query = field === 'roadmap' ? {roadmap: id} : field === 'task' ?
      {roadmap: roadmap?.id, task: id} : {roadmap: roadmap?.id, task: task?.id, plan: id};
    if(roadmap?.unitKind==='milestone'&&field!=='roadmap'){query.milestone=query.task;delete query.task;}
    onnavigate(reviewHash('traceability', query));
  }
</script>

{#snippet facts(rows: Fact[])}
  <dl>{#each rows as [label,value]}{#if value !== undefined && value !== null && value !== ''}
    <div><dt>{label}</dt><dd>{value}</dd></div>
  {/if}{/each}</dl>
{/snippet}

{#snippet select(label: string, field: 'roadmap' | 'task' | 'plan', value: string | undefined, options: [string,string][], placeholder: string)}
  <label>{label}
    <select data-trace-field={field} disabled={!options.length} value={value ?? ''}
      onchange={event => choose(field, event.currentTarget.value)}>
      {#if !value}<option value="" disabled>{placeholder}</option>{/if}
      {#each options as [id,name] (id)}<option value={id}>{name}</option>{/each}
    </select>
  </label>
{/snippet}

{#snippet status(item: Artifact, label = item.status)}
  <div class="ov-pair ov-trace-revision"><strong>{snapshotLabel(item)}</strong>
    <span class="ov-badge" data-kind={qualityKind(label)}>{label}</span>
  </div>
{/snippet}

{#snippet open(mode: DeliveryTab, item: Artifact, action: string, title: string, inspector = 'details', node?: string, visible?: string)}
  <button type="button" class="ov-button ov-icon-label" data-open-review={mode}
    aria-label={action + ' for ' + title + ' (' + snapshotLabel(item) + ')'}
    onclick={() => onnavigate(artifactHash(mode, item, inspector, node))}>
    <Icon name={icons[mode]}/>{visible ?? action}
  </button>
{/snippet}

{#snippet stage(name: string, icon: string, contents)}
  <li class="ov-trace-stage">
    <h2 class="ov-icon-label"><Icon name={icon}/>{name}</h2>
    <div class="ov-trace-content">{@render contents()}</div>
  </li>
{/snippet}

{#snippet requirements()}
  <section class="ov-review-section">
    <h3>Acceptance criteria</h3>
    {#if task.checks?.length}<ul class="ov-trace-criteria">{#each task.checks as check}<li>{check}</li>{/each}</ul>
    {:else}<p class="ov-time">No criteria saved for this task.</p>{/if}
  </section>
  {@render facts([['In scope',roadmap.fields?.Scope || 'No entries recorded'],
    ['Out of scope',roadmap.fields?.Excluded || 'No entries recorded']])}
  {@render open('roadmap', roadmap, 'Open requirements evidence', task.name, 'evidence', task.id)}
{/snippet}

{#snippet road()}
  {@render status(roadmap)}<p>{roadmap.note ?? ''}</p>
  {@render facts([['Task',task.name], ['Owner',task.owner], ['Task status',task.state]])}
  {@render open('roadmap', roadmap, 'Open roadmap task', task.name, 'details', task.id)}
{/snippet}

{#snippet planStage()}
  {#if plan}
    {@render status(plan)}
    {#if plan.issue}<p class="ov-time">{plan.issue}</p>{/if}
    {@render facts([['Paths',plan.fields?.Scope || 'No paths recorded'],
      ['Git endpoint',plan.fields?.['Git endpoint']], ['Expected test targets',plan.fields?.['Expected test targets']]])}
    {@render open('plan', plan, 'Open plan scope', plan.label)}
    {#if plan.unitKind==='milestone'}<section class="ov-review-section"><h3>Execution tasks → approved obligations</h3>
      {#each plan.executionTasks??[] as child}<div class="ov-review-section"><button type="button" class="ov-task-link" onclick={()=>onnavigate(reviewHash('plan',{revision:plan.id,task:child.id}))}>{child.id} · {child.outcome}</button>
        {@render facts([['Status',child.status],['TDD',child.tddPhase],['Obligations',child.obligationIds.join(', ')],['Required checks',child.checkIds.join(', ')]])}
        {#each (plan.obligations??[]).filter(o=>child.obligationIds.includes(o.id)) as obligation}<p>{obligation.id} · {obligation.outcome}</p>{@render facts(obligation.requirementLinks.map(link=>[link.requirement,[...link.criteria,...link.direction].join(', ')]))}{/each}
      </div>{/each}
    </section>{/if}
  {:else}<p class="ov-trace-gap">{plans.length ? 'Select a plan revision for this task.' : 'No plan bound to this roadmap task.'}</p>{/if}
{/snippet}

{#snippet designStage()}
  {#if design}
    {@render status(design)}<p>{design.note ?? ''}</p>
    {@render open('design', design, 'Open Design traceability', design.label, 'traceability')}
    {#each task.checks ?? [] as criterion}
      <section class="ov-review-section"><h3>{criterion}</h3>
        {#each (design.traceability ?? []).filter(row => row.criterion === criterion) as row}
          {@render facts([['Component',design.nodes?.find(node => node.id === row.node)?.name || row.node],
            ['Design check',row.check], ...designTraceTargets(row)])}
        {:else}<p class="ov-trace-gap">No saved Design trace for this criterion.</p>{/each}
      </section>
    {/each}
  {:else}<p class="ov-trace-gap" data-unverified={plan?.hasDesignProof || undefined}>{plan?.hasDesignProof ? 'Design link could not be verified against the selected plan.' :
    'No Design revision is bound to this plan.'}</p>{/if}
{/snippet}

{#snippet endpoints()}
  <div class="ov-trace-endpoints">
    <section class="ov-review-section">
      <h3>Codebase</h3>
      {#each code as item (item.id)}
        {@const mapped = design && sameStorageIdentity(item.governingDesign, design.id) ? item.nodes.filter(node => node.designNodes?.length) : []}
        <section class="ov-review-section">
          <h3>{item.label}</h3>{@render status(item)}
          {@render open('architecture', item, 'Open code map', item.label)}
          {#if item.qualityCandidate}{@render facts([['Candidate',item.qualityCandidate]])}{/if}
          {#if mapped.length}
            <div class="ov-trace-links">
              {#each mapped as node (node.id)}
                {@render open('architecture', item, 'Open code card', node.name, 'traceability', node.id, node.name)}
              {/each}
            </div>
          {:else}<p class="ov-trace-gap">No saved Design component mapping for this map.</p>{/if}
        </section>
      {:else}<p class="ov-trace-gap">No code map bound to this plan.</p>{/each}
    </section>
    <section class="ov-review-section">
      <h3>Infrastructure</h3>
      {#each infrastructure as item (item.id)}
        {@const same = code.some(map => map.qualityCandidate === item.qualityCandidate)}
        <section class="ov-review-section">
          <h3>{item.scope}</h3>
          {@render status(item, item.planReadiness || item.qualityStatus || item.status)}
          {@render facts([['Candidate',item.qualityCandidate]])}
          <p class="ov-time">{same ? 'Matches a saved code candidate.' :
            code.some(map => map.qualityCandidate) ? 'Separate candidate under this plan.' : 'Linked to this plan’s Terraform candidate.'}</p>
          {@render open('infrastructure', item, 'Open infrastructure revision', item.label || item.scope)}
        </section>
      {:else}<p class="ov-trace-gap">No infrastructure revision bound to this plan.</p>{/each}
    </section>
  </div>
{/snippet}

{#snippet communication()}
  <WorkspaceViews {snapshot} section="communication" {binding} taskId={roadmap.unitKind==='milestone'?route.query.get('task')??undefined:task.id} milestoneId={roadmap.unitKind==='milestone'?task.id:undefined} {actions}
    decisions={snapshot.central?.decisions ?? []} {live} {ondecision} {onnavigate}/>
  <a class="ov-task-link" href={reviewHash('overview', {requirements: binding.revision.path, sha256: binding.revision.sha256})}>
    Inspect governing requirements
  </a>
{/snippet}

<div class="ov-heading"><div><h1 data-part="title">Delivery trace</h1>
  <p class="ov-context" data-part="context">{task ? task.name + ' · ' + task.id : ''}</p></div></div>
<section class="ov-delivery-trace" data-part="delivery-trace" aria-label="Delivery trace">
  <div class="ov-trace-controls ov-panel">
    {@render select('Roadmap revision', 'roadmap', roadmap?.id,
      roads.map(item => [item.id, item.label + ' · ' + snapshotLabel(item) + ' · ' + item.status]), 'Select a roadmap revision')}
    {@render select(roadmap?.unitKind==='milestone'?'Milestone':'Task', 'task', task?.id, tasks.map(item => [item.id, item.name + ' · ' + item.id]), 'Select a task')}
    {@render select('Plan revision', 'plan', plan?.id, plans.map(item => [item.id, snapshotLabel(item) + ' · ' + item.status]),
      plans.length ? 'Select a plan revision' : 'No plan bound')}
  </div>
  {#if task}
    <ol class="ov-trace-steps ov-panel">
      {#if binding}{@render stage('Hamon requirements and direction', 'list-checks', communication)}{/if}
      {#each [requirements, road, planStage, designStage, endpoints] as body, index}
        {@render stage(descriptions[index].name, descriptions[index].icon, body)}
      {/each}
    </ol>
  {:else}<p class="ov-home-empty review-empty">{!roads.length ? 'No saved roadmap revisions.' :
    !roadmap ? 'Select an available roadmap revision.' : 'Select a task in this roadmap revision to start a trace.'}</p>{/if}
</section>
