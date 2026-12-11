<script lang="ts">
 import type {MilestonePlanView} from './review-contracts';
 let {artifact,selected,onselect}:{artifact:MilestonePlanView,selected?:string,onselect:(id:string)=>void}=$props();
 let tasks=$derived(artifact.executionTasks??[]);
 let done=$derived(tasks.filter(task=>task.status==='done').length);
</script>
<section class="milestone-tasks" aria-label="Milestone execution tasks">
 <div class="milestone-task-summary"><strong>{artifact.milestoneId} · {artifact.version}</strong><span>{artifact.executionVerified===false?'Task progress unverified':done+'/'+tasks.length+' tasks complete'}</span></div>
 {#if artifact.milestoneStage}<p class="ov-time">Milestone stage: {artifact.milestoneStage} · {artifact.readinessReason}</p>{/if}
 {#if selected&&!tasks.some(task=>task.id===selected)}
  {@const prior=artifact.taskHistory?.find(task=>task.id===selected)}
  <section class="ov-review-callout" data-selected-task-history role="status">
   <h3>{selected} · {prior?'Replaced task':'Unavailable task'}</h3>
   {#if prior}<p>{prior.outcome}</p>{#each artifact.replacements?.find(group=>group.from===selected)?.children??[] as id}<button type="button" class="ov-button" onclick={()=>onselect(id)}>{id}</button>{/each}
   {:else}<p>This exact task is not present in the selected plan. Select a current task to inspect it.</p>{/if}
  </section>
 {/if}
 <ol class="milestone-task-list">
  {#each tasks as task,index (task.id)}
   <li><button type="button" data-execution-task={task.id} aria-pressed={selected===task.id} onclick={()=>onselect(task.id)}>
    <span class="milestone-task-order">{index+1}</span>
    <span class="milestone-task-copy"><strong>{task.outcome}</strong><span class="ov-time">{task.id} · {task.owner} · {task.estimateMinutes} min{task.dependencies.length?' · After '+task.dependencies.join(', '):''}</span>
     {#if task.hold}<span class="milestone-task-hold">{task.hold.reason} · {task.hold.owner}</span>{/if}
    </span>
    <span class="milestone-task-state"><span class="ov-badge" data-kind={task.active?'positive':task.hold?'attention':'neutral'}>{task.active?'Active':task.hold?'Blocked':task.status}</span><span class="ov-time">{task.verificationMode==='tdd'?'TDD · '+task.tddPhase:task.verificationMode}</span></span>
   </button></li>
  {/each}
 </ol>
 {#if artifact.replacements?.length}<details class="review-evidence"><summary>Task refinements · {artifact.replacements.length}</summary>
  {#each artifact.replacements as replacement}<p>{replacement.from} → {replacement.children.join(', ')}</p>{/each}
  <p class="ov-time">These refinements retain this plan’s approved obligations.</p>
 </details>{/if}
</section>
<style>
 .milestone-tasks{padding:var(--space-3,12px);min-width:0;overflow:auto}
 .milestone-task-summary{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;font-size:.85rem}
 .milestone-task-list{list-style:none;margin:12px 0;padding:0;display:grid;gap:4px}
 .milestone-task-list button{display:flex;align-items:flex-start;gap:10px;width:100%;min-height:48px;text-align:left;background:transparent;color:inherit;border:1px solid var(--border,#51475c);border-radius:6px;padding:9px;cursor:pointer;font:inherit}
 .milestone-task-list button[aria-pressed=true]{border-color:var(--accent,#d7bfe7);background:color-mix(in srgb,currentColor 5%,transparent)}
 .milestone-task-list button:focus-visible{outline:2px solid var(--accent,#d7bfe7);outline-offset:2px}
 .milestone-task-order{font-size:.8rem;opacity:.6;min-width:16px;padding-top:2px}
 .milestone-task-copy{min-width:0;flex:1;display:grid;gap:3px;overflow-wrap:anywhere;font-size:.85rem}
 .milestone-task-state{display:grid;gap:4px;justify-items:end;flex:none;font-size:.75rem}
 .milestone-task-hold{font-size:.75rem;color:var(--attention,#edc887)}
 @media(max-width:480px){.milestone-task-list button{flex-wrap:wrap}.milestone-task-state{padding-left:26px;display:flex;flex-wrap:wrap}}
</style>
