<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Action, ReviewData } from './types';
  import { actionDetails, actionInspection, sameDecisionTerms, type DecisionRequest, type RecordedDecision } from './workspace-model';
  import './dialog.css';

  let { action, actions, live, token, snapshot = {}, onclose, onrecorded }: {
    action: Action;
    actions: Action[];
    live: boolean;
    token?: string;
    snapshot?: ReviewData;
    onclose: () => void;
    onrecorded: () => Promise<void>;
  } = $props();

  let dialog: HTMLDialogElement;
  let heading: HTMLHeadingElement;
  let opener: HTMLElement | undefined;
  let openerRow: HTMLElement | null | undefined;
  let openerGroup: HTMLElement | null | undefined;
  let reviewed = $state.raw<Action>();
  let exact = $state.raw<Action>();
  let status = $state('');
  let stale = $state(false);
  let pending = $state(false);
  let saved = $state(false);
  let by = $state('');
  let comment = $state('');
  let confirmed = $state(false);
  let recoveryPayload = $state.raw<DecisionRequest>();
  let detail = $derived(exact ?? reviewed ?? action);
  let inspection = $derived(actionInspection(detail, snapshot));
  let terms = $derived(detail.detail);
  let summary = $derived(terms?.design?.summary ?? terms?.outcome);
  let plan = $derived(typeof terms?.plan === 'object' ? terms.plan : undefined);
  let revision = $derived(terms?.revision ?? terms?.version ?? detail.context?.revision);
  let candidate = $derived(detail.context?.candidate ?? terms?.candidate);
  let checks = $derived(Array.isArray(terms?.checks) ? terms.checks : []);
  let passed = $derived(checks.filter(check => check.outcome === 'passed').length);
  let writable = $derived(Boolean(live && token));
  let valid = $derived(writable && Boolean(exact?.eligible) && !stale && !saved && !pending && !recoveryPayload);
  let ready = $derived(valid && confirmed && Boolean(by.trim() && comment.trim()));
  const staleMessage = 'This reviewed evidence changed. Your text is preserved. Close and review the latest revision before submitting.';
  const recoveryMessage = 'Recover the result using the original request.';

  function invalidate() {
    stale = true;
    confirmed = false;
    status = recoveryPayload ? 'This reviewed evidence changed. ' + recoveryMessage : staleMessage;
  }

  $effect(() => {
    if (!writable || !reviewed || pending || saved || stale) return;
    const latest = actions.find(item => item.id === reviewed?.id);
    if (!sameDecisionTerms(latest, reviewed)) invalidate();
  });

  onMount(() => {
    const initial = action;
    reviewed = initial;
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    openerRow = opener?.closest<HTMLElement>('article, details[data-requirement-path]');
    openerGroup = openerRow?.parentElement;
    dialog.showModal();
    heading.focus({ preventScroll: true });
    if (!writable) {
      status = 'Snapshot only. Open the local interactive review to record a decision.';
      return;
    }
    const controller = new AbortController();
    status = 'Loading exact review details…';
    void (async () => {
      try {
        const url = new URL('detail.json', location.href);
        url.searchParams.set('id', initial.id);
        const response = await fetch(url, { cache: 'no-store', mode: 'same-origin', redirect: 'error', signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 404 || response.status === 409) {
          invalidate();
          return;
        }
        const result = await response.json();
        if (controller.signal.aborted || stale) return;
        if (!response.ok) throw new Error(result.error ?? 'Review details unavailable.');
        if (!sameDecisionTerms(result.action, initial)) {
          invalidate();
          return;
        }
        exact = result.action;
        status = exact?.eligible ? '' : exact?.reason ?? 'Decision prerequisites are pending.';
      } catch (error) {
        if (!controller.signal.aborted && !stale) {
          status = error instanceof Error ? error.message : 'Review details unavailable.';
        }
      }
    })();
    return () => controller.abort();
  });

  function close() {
    if (!pending) dialog.close();
  }

  async function restoreFocus() {
    onclose();
    await tick();
    if (opener instanceof HTMLButtonElement && !opener.disabled && visible(opener)) {
      opener.focus();
      return;
    }
    const root = document.getElementById('overdrive-review');
    const target = [
      openerRow?.querySelector<HTMLElement>('h3, summary'),
      ...openerGroup?.querySelectorAll<HTMLElement>('article h3') ?? [],
      ...root?.querySelectorAll<HTMLElement>('main :is(article h3, summary.review-row)') ?? [],
      ...root?.querySelectorAll<HTMLElement>('main :is(h1, h2)') ?? [],
      root?.querySelector<HTMLElement>('.spin-central-nav button[aria-pressed="true"]'),
    ].find(visible);
    if (target) {
      if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) {
        target.tabIndex = -1;
        target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
      }
      target.focus();
    }
  }

  function visible(element: HTMLElement | null | undefined): element is HTMLElement {
    return Boolean(element?.isConnected &&
      (element.checkVisibility?.({ visibilityProperty: true }) ?? element.getClientRects().length));
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!ready || !exact) return;
    void record({
      schemaVersion: 1, requestId: 'DECISION-' + crypto.randomUUID(),
      actionId: exact.id, expected: exact.expected, by: by.trim(), comment: comment.trim(),
    }, false);
  }

  function recover() {
    // A save can remove its action before this request is replayed. The
    // original payload already has the owner's explicit confirmation.
    if (recoveryPayload && writable && !pending && !saved) void record(recoveryPayload, true);
  }

  async function record(payload: DecisionRequest, recovering: boolean) {
    pending = true;
    status = recovering ? 'Recovering decision result…' : 'Recording decision…';
    try {
      const response = await fetch(new URL('decisions', location.href), {
        method: 'POST', mode: 'same-origin', redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-Spin-Review-Token': token! },
        body: JSON.stringify(payload),
      });
      const result: RecordedDecision & { error?: string } = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          confirmed = false;
          const error = result.error ?? '';
          if (/reviewed (?:target|evidence)|target changed|no longer offers|terms changed/i.test(error)) {
            recoveryPayload = undefined;
            invalidate();
            status += '\n' + error;
            return;
          }
        }
        // These rejections happen before a decision can be saved. For other
        // errors, permit recovery with the same request identity and payload.
        recoveryPayload = !recovering && [400, 403, 413].includes(response.status) ? undefined : payload;
        status = result.error ?? 'Decision result unavailable.';
        if (recoveryPayload) status += '\n' + recoveryMessage;
        return;
      }
      if (result.status !== 'recorded' || result.requestId !== payload.requestId) {
        throw new Error('Decision result is unverified. Inspect saved evidence before retrying.');
      }
      saved = true;
      recoveryPayload = undefined;
      const recovery = result.result?.recovery;
      status = [
        result.reused ? 'Decision recorded. Recovered the saved result.' : 'Decision recorded.',
        recovery && [recovery.reason, recovery.owner && 'Owner: ' + recovery.owner].filter(Boolean).join(' '),
        ...(result.auditWarnings ?? []),
      ].filter(Boolean).join('\n');
      try {
        await onrecorded();
      } catch {
        status += '\nReview refresh unavailable. The decision is recorded.';
      }
    } catch (error) {
      recoveryPayload = payload;
      status = (error instanceof Error ? error.message : 'Decision result unavailable.') + '\n' + recoveryMessage;
    } finally {
      pending = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  data-part="decision-dialog"
  class="review-decision-dialog"
  aria-labelledby="spin-decision-heading"
  onclose={restoreFocus}
  oncancel={(event) => { if (pending) event.preventDefault(); }}
>
  <form onsubmit={submit}>
    <header>
      <h2 id="spin-decision-heading" bind:this={heading} tabindex="-1">{detail.label}</h2>
      <button class="ov-button" type="button" disabled={pending} onclick={close}>Close</button>
    </header>
    <div class="review-decision-body">
      <section class="review-decision-target" aria-labelledby="spin-decision-target">
        <h3 id="spin-decision-target">{detail.title}</h3>
        <p class="review-row-meta">
          {[revision, candidate && typeof terms?.plan === 'string' && 'Plan ' + terms.plan, detail.domain, 'Owner ' + (detail.owner ?? 'unassigned')].filter(Boolean).join(' · ')}
        </p>
        {#if candidate && !detail.title.includes(candidate.slice(0, 12))}
          <p class="review-row-meta">Candidate {candidate.slice(0, 12)}</p>
        {/if}
        {#if summary}<p>{summary}</p>{/if}
        {#if terms?.scope?.in?.length}
          <p><strong>Included</strong> {terms.scope.in.join(', ')}</p>
        {:else if plan?.scope?.length}
          <p><strong>Scope</strong> {plan.scope.join(', ')}</p>
        {/if}
        {#if terms?.scope?.out?.length}
          <p><strong>Excluded</strong> {terms.scope.out.join(', ')}</p>
        {/if}
        {#if checks.length}
          <p><strong>Checks</strong> {passed} of {checks.length} passed</p>
        {:else if terms?.quality?.checks?.length}
          <p><strong>Required checks</strong> {terms.quality.checks.join(', ')}</p>
        {/if}
        <p>{detail.kind === 'review.requestChanges'
          ? 'Feedback goes to the owning workflow for this revision.'
          : 'This decision applies only to the displayed revision and terms.'}</p>
        {#if inspection.issue}
          <p class="review-row-meta">{inspection.issue}</p>
        {:else if pending}
          <span>Inspect this revision</span>
        {:else if inspection.href}
          <a href={inspection.href} onclick={close}>Inspect this revision</a>
        {/if}
      </section>
      <div class="review-decision-disclosures">
        <details class="review-evidence">
          <summary>Review details</summary>
          {#if detail.comparison}
            <p>Compared with {detail.comparison.label} · {detail.comparison.changes.join(', ')}</p>
          {/if}
          <div class="review-decision-detail">{actionDetails(detail)}</div>
        </details>
        <details class="review-evidence">
          <summary>Exact evidence</summary>
          <pre class="review-decision-detail">{JSON.stringify(detail.expected, null, 2)}</pre>
        </details>
      </div>
      <label>
        Record decision as
        <input type="text" name="by" bind:value={by} required autocomplete="off" placeholder={detail.owner ?? 'Named decision owner'} disabled={pending || saved || Boolean(recoveryPayload) || !writable} />
      </label>
      <label>
        Reason or decision reference
        <textarea name="comment" bind:value={comment} maxlength={8192} required disabled={pending || saved || Boolean(recoveryPayload) || !writable}></textarea>
      </label>
      <label class="review-decision-confirm">
        <input type="checkbox" bind:checked={confirmed} required disabled={!valid} />
        <span>I reviewed this exact revision</span>
      </label>
      <p class="review-decision-status" role="status" aria-live="polite">{status}</p>
    </div>
    <footer>
      <button class="ov-button" type="button" disabled={pending} onclick={close}>Cancel</button>
      {#if recoveryPayload}
        <button class="ov-button review-decision-primary" type="button" disabled={!writable || pending} onclick={recover}>Recover decision result</button>
      {:else}
        <button class="ov-button review-decision-primary" type="submit" disabled={!ready}>{detail.label}</button>
      {/if}
    </footer>
  </form>
</dialog>
