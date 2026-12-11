const priorities = new Set(['critical', 'high', 'medium', 'low']);
const text = value => typeof value === 'string' && value.trim().length > 0;

// Triage is optional only for compatibility with previously frozen records.
// New authoring guidance requires it; no accepted bytes are rewritten here.
export function decisionTriage(decision, {legacyBlocking = false} = {}) {
  const triage = decision?.triage;
  if (triage === undefined) return {priority:'untriaged', blocking:legacyBlocking, legacy:true};
  if (!triage || typeof triage !== 'object' || Array.isArray(triage) || !priorities.has(triage.priority)) {
    throw new Error('Decision triage needs a critical, high, medium, or low priority');
  }
  for (const field of ['rationale', 'revisit']) {
    if (!text(triage[field])) throw new Error('Decision triage needs a nonempty '+field);
  }
  for (const field of ['requiredNow', 'authorizedAlternative']) {
    if (typeof triage[field] !== 'boolean') throw new Error('Decision triage '+field+' must be boolean');
  }
  const blocking = ['critical', 'high'].includes(triage.priority) && triage.requiredNow && !triage.authorizedAlternative;
  if (decision.blocking !== undefined && decision.blocking !== blocking) {
    throw new Error('Decision blocking must match its triage priority, immediate need, and authorized alternative');
  }
  return {...triage, blocking, legacy:false};
}

export function blockingDecision(decision, legacyBlocking = true) {
  return decisionTriage(decision, {legacyBlocking}).blocking;
}

// Invalid records cannot hide a scoped hold behind an inconsistent outer flag.
// Valid advisory legacy records retain their nonblocking behavior.
export function unverifiedDecisionBlocking(decision) {
  if (!decision || decision.triage === undefined) return Boolean(decision?.blocking);
  try {
    const {blocking, ...withoutClaim} = decision;
    return Boolean(blocking) || decisionTriage(withoutClaim).blocking;
  } catch {
    return true;
  }
}

export function legacyRoadmapHold(model) {
  return model.decisions?.some(decision => decision.triage === undefined && decision.tasks?.length);
}

export function blockingDecisionForTask(model, taskId) {
  const tasks = new Map((model.tasks ?? []).map(task => [task.id, task]));
  const seen = new Set();
  function visit(id) {
    if (seen.has(id)) return;
    seen.add(id);
    const decision = model.decisions?.find(item => item.tasks?.includes(id) && (id === taskId || item.triage !== undefined) && blockingDecision(item));
    if (decision) return {decision, task:id, dependency:id !== taskId};
    for (const dependency of tasks.get(id)?.dependencies ?? []) {
      const hold = visit(dependency);
      if (hold) return hold;
    }
  }
  return visit(taskId);
}

export function promotedDecisionTasks(model) {
  return model.tasks.map(task => ({...task, status:blockingDecisionForTask(model, task.id) ? 'blocked' : 'ready'}));
}
