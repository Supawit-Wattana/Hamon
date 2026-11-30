// oh-my-pi extension: omp --extension /path/to/overdrive/hooks/omp-guardrail.js
import { localPath, plainPath, registerGuardrail } from './pi-family-guardrail.mjs';

const patchStart = '*** Begin Patch';
const patchEnd = '*** End Patch';
const patchHeader = /^\*{3}\s+(Add File|Update File|Delete File|Move to):\s*(.*)$/;
const targetNoise = /^\*{3}\s*(?:(?:Add|Update|Delete)\s+File|Move\s+to)\s*:\s*/i;
const hashlineHeader = /^\[(.+)#[0-9a-f]{4}\]$/i;
const sloppyHeader = /^\*{3}[ \t]+Edit[ \t]+File(?=[: \t]|$):?\s*(.*)$/i;
const sloppyAlias = /^\*{3}[ \t]+Update[ \t]+File:\s*(.*)$/i;
const sloppySelector = /^\*{3}[ \t]+(?:Find|(?:Replace|Delete|Cut|Paste (?:Before|After)) Block)\b/i;

function directPath(path) {
  if (!plainPath(path)) return;
  const wrapped = /^\[(.+)\]$/.exec(path.trimEnd());
  if (wrapped) {
    const tagged = wrapped[1].replace(/#[0-9a-f]{4}$/i, '');
    if (tagged !== wrapped[1] || !wrapped[1].includes('#')) path = tagged;
  }

  // Resolution for internal URLs, archive members and database selectors may
  // depend on host state. Don't check the selector as if it were a filename.
  if (path.replace(/^[a-z]:[/\\]/i, '').includes(':')) return;

  // These forms differ between OMP's native editor and JS write tool. Check
  // canonical direct spellings, or make the caller use one unambiguous path.
  if (/^(?:@|~[^/\\]|\\\\\?\\)/.test(path)) return;
  return localPath(path);
}

function directTargets(input, toolName) {
  const path = input?.path ?? (toolName === 'edit' ? input?._path : undefined);
  const targets = [path];
  if (toolName === 'edit' && 'edits' in (input ?? {})) {
    if (!Array.isArray(input.edits)) return [];
    for (const edit of input.edits) {
      if (!edit || typeof edit !== 'object') return [];
      if ('rename' in edit) targets.push(edit.rename);
    }
  }
  return targets;
}

function quotedPath(input) {
  if (!/^['"]/.test(input)) return input;
  if (input.at(-1) !== input[0] || input.length < 2) return;
  const inner = input.slice(1, -1);
  // Do not guess how the native lexer would interpret escaped quotes/slashes.
  if (inner.includes(input[0]) || inner.includes('\\')) return;
  return inner;
}

function patchTargets(lines, wrapped) {
  if (!wrapped) return [];
  const targets = [];
  let previous = '';
  for (const line of lines) {
    const match = patchHeader.exec(line.trim());
    if (match) {
      const [, verb, raw] = match;
      if (verb === 'Move to' && previous !== 'Update File') return [];
      targets.push(raw.replace(targetNoise, '').trim());
      previous = verb;
    } else if (line.trimStart().startsWith('***') &&
      line.trim() !== '*** End of File') {
      return [];
    } else {
      previous = '';
    }
  }
  return targets;
}

function sloppyTargets(lines, recovered) {
  const targets = [];
  for (const line of lines) {
    const canonical = sloppyHeader.exec(line.trim());
    const match = canonical ?? (recovered ? sloppyAlias.exec(line.trim()) : undefined);
    if (!match) continue;
    let path = match[1];
    if (canonical) path = path.replace(/(?:^|\s+)all$/i, '').trimEnd();
    if (path.startsWith('"')) {
      try {
        path = JSON.parse(path);
      } catch {
        return [];
      }
    }
    if (!plainPath(path)) return [];
    targets.push(path);
  }
  return targets;
}

function hashlineTargets(lines) {
  const targets = [];
  for (const raw of lines) {
    const line = raw.trim();
    const header = hashlineHeader.exec(line);
    const move = /^MV\s+(.*)$/i.exec(line);
    if (header) targets.push(quotedPath(header[1].replace(targetNoise, '').trim()));
    else if (move) targets.push(quotedPath(move[1].trim()));
    // Stop on noncanonical syntax instead of checking an incomplete batch.
    else if (line && !/^(?:\+|(?:PUT|CUT)\s|REM$)/.test(line)) return [];
  }
  return targets;
}

function magicTargets(lines) {
  let fenced = false;
  const targets = [];
  for (const line of lines) {
    const match = !fenced && /^# +(\S.*?)\s*$/.exec(line);
    if (match) targets.push(match[1]);
    else if (/^\s*```/.test(line)) fenced = !fenced;
  }
  return targets;
}

function textTargets(input, toolName) {
  if (!plainPath(input)) return [];
  const lines = input.trim().split(/\r?\n/);
  // The native apply-patch grammar also permits an EOF envelope in its
  // structured text argument. This never handles a bash/command tool call.
  if (/^<<(['"]?)EOF\1$/.test(lines[0]) && lines.at(-1) === 'EOF') {
    lines.shift();
    lines.pop();
  }
  const wrapped = lines[0]?.trim() === patchStart && lines.at(-1)?.trim() === patchEnd;
  if (wrapped) {
    lines.shift();
    lines.pop();
  }
  const first = lines.find(line => line.trim())?.trim() ?? '';
  if (toolName === 'apply_patch') return patchTargets(lines, wrapped);
  if (first.startsWith('[')) return hashlineTargets(lines);
  if (first.startsWith('# ')) return magicTargets(lines);
  if (sloppyHeader.test(first)) return sloppyTargets(lines, false);
  if ((sloppyAlias.test(first) || /^\*{3} (?:Begin|Input|Start Patch)$/.test(first))
    && lines.some(line => sloppySelector.test(line.trim()))) {
    return sloppyTargets(lines, true);
  }
  return patchTargets(lines, wrapped);
}

function extractPaths({ toolName, input }) {
  if (toolName !== 'write' && toolName !== 'edit' && toolName !== 'apply_patch') return;
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return [];

  const text = input.input ?? input._input;
  let paths;
  if (toolName !== 'write' && (text !== undefined || toolName === 'apply_patch')) {
    // Use the actual text, never the synthetic input.paths compatibility
    // field, which doesn't necessarily include rename destinations.
    paths = textTargets(text, toolName);
    if (toolName === 'edit' && ('edits' in input || 'old_string' in input)) {
      // A mixed payload could name targets in two different wire contracts.
      const direct = directTargets(input, toolName);
      if (!paths.length || !direct.length) return [];
      paths.push(...direct);
    }
  } else {
    paths = directTargets(input, toolName);
  }

  try {
    paths = paths.map(directPath);
    return paths.every(plainPath) ? [...new Set(paths)] : [];
  } catch {
    return [];
  }
}

export default function overdrive(omp) {
  registerGuardrail(omp, extractPaths);
}
