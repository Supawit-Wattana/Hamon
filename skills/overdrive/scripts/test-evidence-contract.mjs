const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const positiveCount = value => Number.isSafeInteger(value) && value > 0;
const text = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
export const assertionValue = value => value === null || typeof value === 'boolean' ||
  typeof value === 'string' || Number.isFinite(value);

function targetGroups(value, label) {
  if (!object(value) || Object.keys(value).length === 0 ||
      Object.keys(value).some(kind => !['cases', 'scenarios'].includes(kind))) {
    throw new Error(label + ' requires cases or scenarios');
  }
  return Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
}

export function roadmapTestTargets(value) {
  return Object.fromEntries(targetGroups(value, 'Roadmap test target').map(([kind, count]) => {
    if (count !== 'all' && !positiveCount(count)) throw new Error('Invalid Roadmap test target for ' + kind);
    return [kind, count];
  }));
}

function planTestTargets(value, checks) {
  if (!object(value) || Object.keys(value).length === 0) throw new Error('Declare the approved named test targets');
  return Object.fromEntries(Object.keys(value).sort().map(check => {
    if (!checks.includes(check)) throw new Error('Test targets require an approved Quality check: ' + check);
    const groups = targetGroups(value[check], 'Test target for ' + check).map(([kind, group]) => {
      const ids = group?.ids;
      const minimumPassed = group?.minimumPassed;
      if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
          ids.some(id => typeof id !== 'string' || !idPattern.test(id))) {
        throw new Error('Declare distinct, stable test IDs for ' + check + ' ' + kind);
      }
      if (!positiveCount(minimumPassed) || minimumPassed > ids.length) {
        throw new Error('Invalid minimum passing count for ' + check + ' ' + kind);
      }
      return [kind, {ids: [...ids].sort(), minimumPassed}];
    });
    return [check, Object.fromEntries(groups)];
  }));
}

function plannedRed(value) {
  if (!text(value?.command) || !object(value.assertions) || Object.keys(value.assertions).length === 0) {
    throw new Error('Declare an approved RED command and assertion IDs');
  }
  const assertions = Object.fromEntries(Object.keys(value.assertions).sort().map(id => {
    const {path, expected} = value.assertions[id] ?? {};
    if (!idPattern.test(id) || !text(path) || !assertionValue(expected)) {
      throw new Error('Declare a test path and expected assertion value for ' + id);
    }
    return [id, {path, expected}];
  }));
  return {command: value.command, assertions};
}

export function testEvidenceTerms(quality) {
  return {
    ...(quality.testTargets === undefined ? {} : {testTargets: planTestTargets(quality.testTargets, quality.checks)}),
    ...(quality.red === undefined ? {} : {red: plannedRed(quality.red)}),
  };
}
