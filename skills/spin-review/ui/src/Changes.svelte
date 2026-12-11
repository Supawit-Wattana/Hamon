<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import Icon from './Icon.svelte';
  import { changeTree, changedFileCount, diffLabels, patchLines, type ChangeFile, type ChangeFolder, type ChangesSnapshot, type DiffSection } from './workspace-model';

  let { snapshot, section, live, practice = false, onnavigate }: {
    snapshot?: ChangesSnapshot | null;
    section: string;
    live: boolean;
    practice?: boolean;
    onnavigate: (hash: string) => void;
  } = $props();

  type DiffState = { loading?: boolean; notice?: string; sections?: DiffSection[] };
  let liveChanges = $state.raw<ChangesSnapshot>();
  let gitStatus = $state('Git worktree · Connecting…');
  let changes = $derived(live ? liveChanges ?? snapshot : snapshot);
  let files = $derived(changes?.files ?? []);
  let tree = $derived(section === 'changes' ? changeTree(files) : undefined);
  const collapsed = new SvelteSet<string>();
  const expanded = new SvelteSet<string>();
  const diffs = new SvelteMap<string, DiffState>();
  const activeDiffs = new Map<string, AbortController>();
  const observed = new Map<string, string>();
  const liveStatus = 'Git worktree · Live sync';

  $effect(() => {
    if (!live || (section !== 'overview' && section !== 'changes')) return;
    const controller = new AbortController();
    let busy = false;
    async function sync() {
      if (busy || document.hidden || controller.signal.aborted) return;
      busy = true;
      try {
        const response = await fetch(new URL('changes.json', location.href), {
          cache: 'no-store', mode: 'same-origin', redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Git status unavailable');
        const result: ChangesSnapshot = await response.json();
        if (!Array.isArray(result?.files)) throw new Error('Git status must contain a file list');
        if (controller.signal.aborted) return;
        if (JSON.stringify(result) !== JSON.stringify(liveChanges)) liveChanges = result;
        if (gitStatus !== liveStatus) gitStatus = liveStatus;
      } catch {
        if (!controller.signal.aborted) gitStatus = 'Git sync interrupted · Showing last known changes';
      } finally {
        busy = false;
      }
    }
    void sync();
    const timer = window.setInterval(sync, 1500);
    document.addEventListener('visibilitychange', sync);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  });

  async function loadDiff(path: string) {
    if (!live || section !== 'changes') return;
    activeDiffs.get(path)?.abort();
    const controller = new AbortController();
    activeDiffs.set(path, controller);
    diffs.set(path, { loading: true });
    try {
      const url = new URL('file-diff.json', location.href);
      url.searchParams.set('path', path);
      const response = await fetch(url, {
        mode: 'same-origin', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
      if (controller.signal.aborted) return;
      if (response.status === 404) {
        diffs.set(path, { notice: 'This file is no longer in the current change list.' });
        return;
      }
      if (!response.ok) throw new Error('Diff unavailable');
      const detail: { path: string; sections: DiffSection[] } = await response.json();
      if (controller.signal.aborted) return;
      if (detail.path !== path || !Array.isArray(detail.sections) || !detail.sections.length ||
          detail.sections.some(item => !Object.hasOwn(diffLabels, item.kind))) throw new Error('Diff unavailable');
      diffs.set(path, { sections: detail.sections });
    } catch {
      if (!controller.signal.aborted) diffs.set(path, { notice: 'Diff unavailable. Refresh to try again.' });
    } finally {
      if (activeDiffs.get(path) === controller) activeDiffs.delete(path);
    }
  }

  $effect(() => {
    if (!live || section !== 'changes') return;
    return () => {
      for (const controller of activeDiffs.values()) controller.abort();
      activeDiffs.clear();
      observed.clear();
    };
  });

  $effect(() => {
    if (!live || section !== 'changes') return;
    const openFiles = new Set<string>();
    for (const file of files) {
      if (!expanded.has(file.path)) continue;
      const signature = JSON.stringify(file);
      openFiles.add(file.path);
      if (observed.get(file.path) !== signature) {
        observed.set(file.path, signature);
        untrack(() => void loadDiff(file.path));
      }
    }
    for (const path of observed.keys()) {
      if (openFiles.has(path)) continue;
      observed.delete(path);
      activeDiffs.get(path)?.abort();
      diffs.delete(path);
    }
  });
</script>

{#snippet fileLabel(file: ChangeFile)}
  <span class="ov-change-path">
    <span class="ov-icon-label" title={file.path}>
      <Icon name="file-code" />
      <code>{file.path.split('/').at(-1)}</code>
    </span>
    {#if file.previous}<span class="ov-time ov-change-origin">From {file.previous}</span>{/if}
  </span>
  <span class="ov-change-status">
    {#if file.conflict}<span class="ov-badge" data-kind="destructive">Conflict</span>{/if}
    {#if file.untracked}<span class="ov-badge">Untracked</span>{/if}
    {#if file.staged}<span class="ov-badge" data-kind="positive">Staged · {file.staged}</span>{/if}
    {#if file.unstaged}<span class="ov-badge" data-kind="attention">Unstaged · {file.unstaged}</span>{/if}
  </span>
{/snippet}

{#snippet patches(sections: DiffSection[])}
  <div class="ov-file-patches">
    {#each sections as { kind, patch, notice }}
      {@const labels = diffLabels[kind]}
      {#if labels}
        <section class="ov-file-patch">
          <div class="ov-pair">
            <h3>{labels[0]}</h3>
            <span class="ov-time">{labels[1]}</span>
          </div>
          {#if patch}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users can scroll the bounded patch) -->
            <pre class="ov-patch-lines" tabindex="0" aria-label={labels[0] + ' diff'}><code>{#each patchLines(patch) as { line, style }}<span class={style}>{line}{'\n'}</span>{/each}</code></pre>
          {/if}
          {#if notice}<p class="ov-time">{notice}</p>{/if}
        </section>
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet branch(folder: ChangeFolder, depth: number)}
  {#each folder.folders as child (child.path)}
    <li>
      <details
        data-change-directory={child.path}
        open={!collapsed.has(child.path)}
        ontoggle={(event) => {
          if (event.currentTarget.open) collapsed.delete(child.path);
          else collapsed.add(child.path);
        }}
      >
        <summary class="ov-change-folder cursor-interaction" style:--ov-change-depth={Math.min(depth, 6)}>
          <Icon name="chevron-right" />
          <span class="ov-icon-label ov-change-path" title={child.path}><Icon name="folder" />{child.name}</span>
          <span class="ov-time">{child.count} {child.count === 1 ? 'file' : 'files'}</span>
        </summary>
        <ul>
          {@render branch(child, depth + 1)}
        </ul>
      </details>
    </li>
  {/each}
  {#each folder.files as file (file.path)}
    {@const diff = diffs.get(file.path)}
    {#if live || practice}
      <li data-change-path={file.path} style:--ov-change-depth={Math.min(depth, 6)}>
        <details
          class="ov-file-details"
          open={expanded.has(file.path)}
          ontoggle={(event) => {
            if (event.currentTarget.open) expanded.add(file.path);
            else expanded.delete(file.path);
          }}
        >
          <summary class="ov-change-file ov-pair ov-file-summary cursor-interaction">
            <Icon name="chevron-right" />
            {@render fileLabel(file)}
          </summary>
          {#if expanded.has(file.path)}
            <div class="ov-file-diff">
              {#if practice}
                {@render patches(file.sections ?? [])}
              {:else}
                <div class="ov-pair">
                  <code class="ov-change-path">{file.path}</code>
                  <button type="button" class="ov-button ov-icon-label" data-diff-refresh
                    aria-label={'Refresh diff for ' + file.path} aria-disabled={diff?.loading}
                    onclick={() => { if (!diff?.loading) void loadDiff(file.path); }}>
                    <Icon name="refresh-cw" />Refresh diff
                  </button>
                </div>
                {#if diff?.loading || diff?.notice}
                  <p class="ov-time" role="status">{diff.loading ? 'Loading diff…' : diff.notice}</p>
                {/if}
                {@render patches(diff?.sections ?? [])}
              {/if}
            </div>
          {/if}
        </details>
      </li>
    {:else}
      <li data-change-path={file.path} style:--ov-change-depth={Math.min(depth, 6)} class="ov-change-file ov-pair">
        {@render fileLabel(file)}
      </li>
    {/if}
  {/each}
{/snippet}

{#if section === 'overview' && (live || files.length)}
  <section class="ov-panel review-row" data-part="home-changes" aria-label="Current code changes">
    <div class="review-row-main">
      <p><strong>{changes?.files ? changedFileCount(files) : 'Changes unavailable'}</strong></p>
      {#if live}<p class="review-row-meta" data-part="home-git-status">{gitStatus}</p>{/if}
    </div>
    <div class="review-row-actions">
      <button type="button" class="ov-button ov-icon-label" data-open-review="changes" onclick={() => onnavigate('#changes')}>
        <Icon name="file-diff" />View changes
      </button>
    </div>
  </section>
{:else if section === 'changes'}
  <div class="spin-workspace-changes" data-part="changes">
    <header class="review-page-header">
      <h1 data-part="title">Changes</h1>
      {#if practice}
        <p class="ov-time">Practice · Synthetic candidate changes</p>
      {:else if live || changes}
        <p class="ov-time" role="status">{live ? gitStatus : 'Git worktree · Captured snapshot'}</p>
      {/if}
    </header>
    <section class="ov-panel">
      {#if tree && files.length}
        <header class="ov-section">
          <h2>{changedFileCount(files)}</h2>
          {#if !practice && !live}<p class="ov-time">Open the live preview to see file diffs.</p>{/if}
        </header>
        <ul class="ov-change-tree" aria-label="Changed files">
          {@render branch(tree, 0)}
        </ul>
      {:else}
        <p class="ov-home-empty">{changes?.error ?? (changes ? 'No code changes in this worktree.' : 'No Git worktree is available for this workspace.')}</p>
      {/if}
    </section>
  </div>
{/if}
