import workspaceMappings from '../../../overdrive/scripts/workspace-paths.json' with {type: 'json'};

const mappings = [...workspaceMappings].sort(([left], [right]) => right.length - left.length);
const hasPrefix = (value: string, prefix: string) => value === prefix || value.startsWith(prefix + '/');

// Compare metadata locations only. Keep frozen proofs, hashes, source text and
// live API request/response identities in their original form.
export function canonicalStorageKey(value: string | null | undefined) {
  if (typeof value !== 'string') return value;
  const path = hasPrefix(value, '.hamon') ? '.overdrive' + value.slice(6) : value;
  for (const [from, to] of mappings) if (hasPrefix(path, from)) return to + path.slice(from.length);
  return path;
}

export function sameStorageIdentity(left: string | null | undefined, right: string | null | undefined) {
  return canonicalStorageKey(left) === canonicalStorageKey(right);
}
