import {workspaceJoin} from './workspace-paths.mjs';
import { lstat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { readRepoFile, repoPath } from './evidence.mjs';
import { directories, entries } from './render-review.mjs';

const identifier = /[\p{ID_Start}_][\p{ID_Continue}-]*/uy;
const identifierName = /^[\p{ID_Start}_][\p{ID_Continue}-]*$/u;
const heredocStart = /<<(-?)([\p{ID_Start}_][\p{ID_Continue}-]*)\r?\n/uy;
const closing = {'{': '}', '[': ']', '(': ')'};
const closingTokens = new Set(Object.values(closing));

function tokenize(source, invalid) {
  let position = 0;
  let line = 1;

  function advance(end) {
    while (position < end) {
      if (source[position] === '\n') line++;
      position++;
    }
  }

  function lineEnd() {
    const end = source.indexOf('\n', position);
    return end === -1 ? source.length : end;
  }

  function interpolation(startLine) {
    let depth = 1;
    for (let token; (token = next());) {
      if (token.kind === '{') depth++;
      if (token.kind === '}' && --depth === 0) return;
    }
    invalid(startLine, 'unterminated template interpolation');
  }

  function quoted(startLine) {
    const start = ++position;
    while (position < source.length && source[position] !== '\n' && source[position] !== '\r') {
      if (source[position] === '"') return source.slice(start, position++);
      if (source[position] === '\\') {
        if (['\r', '\n', undefined].includes(source[position + 1])) break;
        position += 2;
      } else if (source.startsWith('$${', position) || source.startsWith('%%{', position)) {
        position += 3;
      } else if (source.startsWith('${', position) || source.startsWith('%{', position)) {
        position += 2;
        interpolation(startLine);
      } else {
        position++;
      }
    }
    invalid(startLine, 'unterminated quoted string');
  }

  function heredoc(start, marker, indented) {
    const startLine = line;
    advance(position + start.length);
    while (position < source.length) {
      const end = lineEnd();
      const text = source.slice(position, end).trimEnd();
      advance(Math.min(end + 1, source.length));
      if ((indented ? text.trimStart() : text) === marker) return;
    }
    invalid(startLine, 'unterminated heredoc');
  }

  function next() {
    while (position < source.length) {
      const char = source[position];
      if (char === ' ' || char === '\t' || char === '\r' || char === '\n' || (position === 0 && char === '\ufeff')) {
        advance(position + 1);
      } else if (char === '#' || source.startsWith('//', position)) {
        advance(lineEnd());
      } else if (source.startsWith('/*', position)) {
        const end = source.indexOf('*/', position + 2);
        if (end === -1) invalid(line, 'unterminated block comment');
        advance(end + 2);
      } else {
        break;
      }
    }
    if (position >= source.length) return undefined;
    const startLine = line;
    if (source[position] === '"') return {kind: 'string', value: quoted(line), line: startLine};
    heredocStart.lastIndex = position;
    const start = heredocStart.exec(source);
    if (start) {
      heredoc(start[0], start[2], Boolean(start[1]));
      return {kind: 'heredoc', line: startLine};
    }
    identifier.lastIndex = position;
    const name = identifier.exec(source);
    if (name) {
      position = identifier.lastIndex;
      return {kind: 'name', value: name[0], line: startLine};
    }
    return {kind: source[position++], line: startLine};
  }

  const tokens = [];
  const open = [];
  for (let token; (token = next());) {
    if (Object.hasOwn(closing, token.kind)) open.push(tokens.length);
    if (closingTokens.has(token.kind)) {
      const opening = tokens[open.pop()];
      if (!opening || closing[opening.kind] !== token.kind) invalid(token.line, 'unmatched delimiter');
      opening.end = tokens.length;
    }
    tokens.push(token);
  }
  if (open.length) invalid(tokens[open.at(-1)].line, 'unclosed delimiter');
  return tokens;
}

function dependencyAddresses(tokens, list) {
  const addresses = [];
  let index = list + 1;
  while (index < tokens[list].end) {
    const parts = [];
    while (tokens[index]?.kind === 'name') {
      parts.push(tokens[index++].value);
      // Instance selectors do not belong in declaration-level dependency addresses.
      if (tokens[index]?.kind === '[') index = tokens[index].end + 1;
      if (tokens[index]?.kind !== '.') break;
      index++;
      if (tokens[index]?.kind !== 'name') return undefined;
    }
    const length = ['data', 'ephemeral', 'resource'].includes(parts[0]) ? 3 : 2;
    if (parts.length !== length) return undefined;
    if (parts[0] === 'resource') parts.shift();
    addresses.push(parts.join('.'));
    if (index === tokens[list].end) break;
    if (tokens[index++]?.kind !== ',') return undefined;
  }
  return addresses;
}

function resourceDependencies(tokens, body) {
  const end = tokens[body].end;
  for (let index = body + 1; index < end; index = (tokens[index].end ?? index) + 1) {
    if (tokens[index].kind === 'name' && tokens[index].value === 'depends_on' &&
        tokens[index + 1]?.kind === '=' && tokens[index + 2]?.kind === '[') {
      return dependencyAddresses(tokens, index + 2);
    }
  }
  return undefined;
}

function readLabel(token) {
  if (token?.kind === 'name') return token.value;
  if (token?.kind !== 'string') return undefined;
  const name = token.value.replace(/\\(?:u([0-9a-f]{4})|U([0-9a-f]{8}))/gi, (escape, short, long) => {
    const value = Number.parseInt(short ?? long, 16);
    return value <= 0x10ffff ? String.fromCodePoint(value) : escape;
  });
  return identifierName.test(name) ? name : undefined;
}

function resourceDeclarations(source, file) {
  const invalid = (line, reason) => {
    throw new Error(`Terraform source ${file}:${line}: ${reason}.`);
  };
  const tokens = tokenize(source, invalid);
  const resources = [];
  for (let index = 0; index < tokens.length;) {
    const {kind, value, line} = tokens[index];
    let body = index + 1;
    while (['name', 'string'].includes(tokens[body]?.kind)) body++;
    if (kind !== 'name' || tokens[body]?.kind !== '{') invalid(line, 'expected a top-level block');
    if (value === 'resource' || value === 'data') {
      const type = readLabel(tokens[index + 1]);
      const name = readLabel(tokens[index + 2]);
      if (body !== index + 3 || !type || !name) invalid(line, 'expected a named resource or data block');
      resources.push({address: (value === 'data' ? 'data.' : '') + type + '.' + name, file, line,
        dependencies: resourceDependencies(tokens, body)});
    }
    index = tokens[body].end + 1;
  }
  return resources;
}

export async function readTerraformSource(root, source) {
  const path = relative(root, resolve(root, source)).split(sep).join('/');
  if (path) repoPath(path);
  const parent = path && dirname(path) !== '.' ? await directories(root, dirname(path)) : root;
  if (!parent) throw new Error('Terraform source directory does not exist.');
  const selected = workspaceJoin(root, path);
  const stats = await lstat(selected);
  let files;
  if (stats.isDirectory()) {
    files = (await entries(selected)).filter(entry => entry.isFile() && entry.name.endsWith('.tf'))
      .map(entry => path ? path + '/' + entry.name : entry.name).sort();
  } else {
    files = stats.isFile() && path.endsWith('.tf') ? [path] : [];
  }
  if (!files.length) throw new Error('Terraform source must contain a direct .tf file in the workspace.');
  const resources = files.flatMap(file => resourceDeclarations(readRepoFile(root, file).toString('utf8'), file));
  return {name: path ? basename(path) : '.', document: {resources}};
}
