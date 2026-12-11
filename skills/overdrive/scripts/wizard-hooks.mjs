import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from './workspace-paths.mjs';
import { execFile } from 'node:child_process';
import { constants, existsSync, realpathSync } from 'node:fs';
import { chmod, link, lstat, mkdir, open, readFile, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {parseArgs, promisify} from 'node:util';
import { sha256, worktree } from './evidence.mjs';
import { directories } from './render-review.mjs';
import { executionScope, harnessName } from './wizard-scope.mjs';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const hookDir = join(packageDir, 'hooks');
const plugin = 'overdrive-guardrail';
const enablePlugin = ['plugins', 'enable', '--no-allow-tool-override', plugin];
const hermes = promisify(execFile);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const missing = error => {
  if (error.code === 'ENOENT') return null;
  throw error;
};

function quoteCommand(path) {
  return process.platform === 'win32'
    ? "'" + path.replaceAll("'", "''") + "'"
    : "'" + path.replaceAll("'", "'\"'\"'") + "'";
}

async function jsonTarget(root, agent, settings) {
  if (!settings) return {root, folder: agent === 'codex' ? '.codex' : '.claude',
    name: agent === 'codex' ? 'hooks.json' : 'settings.json'};
  const path = resolve(settings);
  const local = relative(root, dirname(path));
  if (local !== '..' && !local.startsWith('..' + sep) && !isAbsolute(local)) {
    return {root, folder: local.split(sep).join('/'), name: basename(path)};
  }
  // An explicitly selected external preset is anchored at its existing, resolved parent.
  return {root: await realpath(dirname(path)), folder: '', name: basename(path)};
}

const pathOf = target => join(target.root, target.folder, target.name);
const parentOf = (target, create) =>
  target.folder ? directories(target.root, target.folder, create) : target.root;

async function readDirect(path) {
  const info = await lstat(path).catch(missing);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1) throw new Error('Expected an independent regular settings file at ' + path);
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const observed = await file.stat();
    if (!observed.isFile() || observed.nlink !== 1 || observed.dev !== info.dev || observed.ino !== info.ino) {
      throw new Error('Settings file changed during inspection at ' + path);
    }
    return {bytes: await file.readFile(), mode: info.mode & 0o777};
  } finally {
    await file.close();
  }
}

async function readSettings(target) {
  const file = await parentOf(target, false) ? await readDirect(pathOf(target)) : null;
  if (!file) return {data: {}, version: null};
  let contents;
  let data;
  try {
    contents = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(file.bytes);
    data = JSON.parse(contents.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Invalid UTF-8 JSON in the selected settings file');
  }
  if (!object(data) || ('hooks' in data && !object(data.hooks)) ||
      (data.hooks && 'PreToolUse' in data.hooks && !Array.isArray(data.hooks.PreToolUse))) {
    throw new Error('Invalid hooks configuration in the selected settings file');
  }
  return {data, contents, version: sha256(file.bytes), mode: file.mode};
}

function ownedHandler(handler, guardrail) {
  return [handler?.command, ...(Array.isArray(handler?.args) ? handler.args : [])].some(value =>
    typeof value === 'string' && (value.includes(guardrail) ||
      /(?:^|[/\\])overdrive[/\\]hooks[/\\]guardrail\.py(?:['"\s]|$)/i.test(value)));
}

async function jsonPlan(root, agent, settings) {
  const target = await jsonTarget(root, agent, settings);
  const path = pathOf(target);
  const preset = agent === 'codex' ? 'hooks.json' : 'claude-settings.json';
  const guardrail = join(hookDir, 'guardrail.py');
  if (!(await stat(guardrail).catch(missing))?.isFile()) throw new Error('Missing installed guardrail at ' + guardrail);
  const bundled = JSON.parse(await readFile(join(hookDir, preset), 'utf8')).hooks.PreToolUse[0];
  const [handler] = bundled.hooks;
  const defaultDir = await realpath(workspaceJoin(root, '.agents', 'skills', 'overdrive')).catch(missing);
  const usesDefault = defaultDir === await realpath(packageDir);
  const desired = agent === 'codex'
    ? {...handler, command: usesDefault && process.platform !== 'win32' ? handler.command : 'python3 ' + quoteCommand(guardrail)}
    : {...handler, args: usesDefault ? handler.args : [guardrail, '--claude']};
  const alternatives = [desired];
  if (agent === 'codex') {
    alternatives.push({...handler, command: 'python3 ' + quoteCommand(guardrail)});
    if (!/["$`\r\n\\]/.test(guardrail)) alternatives.push({...handler, command: 'python3 "' + guardrail + '"'});
  } else {
    alternatives.push({...handler, args: [guardrail, '--claude']});
  }
  const {data, contents, mode, version} = await readSettings(target);
  const groups = data.hooks?.PreToolUse ?? [];
  if (groups.some(group => !object(group) || !Array.isArray(group.hooks))) {
    throw new Error('Invalid PreToolUse groups in the selected settings file');
  }
  const owned = groups.flatMap(group => group.hooks.filter(candidate => ownedHandler(candidate, guardrail) ||
    alternatives.some(option => candidate?.command === option.command &&
      isDeepStrictEqual(candidate?.args, option.args)))
    .map(candidate => ({group, candidate})));
  const matching = owned.length === 1 && owned.every(({group, candidate}) =>
    group.matcher === bundled.matcher && Object.keys(group).every(key => ['matcher', 'hooks'].includes(key)) &&
    Object.keys(candidate).every(key => ['type', 'command', 'args', 'timeout', 'statusMessage'].includes(key)) &&
    alternatives.some(option => candidate.type === option.type && candidate.command === option.command &&
      isDeepStrictEqual(candidate.args, option.args)));
  if (owned.length && !matching) throw new Error('Conflicting or duplicate Overdrive handler in the selected settings file');
  const launchArgs = settings ? ['--settings', path] : undefined;
  if (matching) return {path, target, version, status: 'matching', launchArgs};

  const group = groups.find(item => item.matcher === bundled.matcher &&
    Object.keys(item).every(key => ['matcher', 'hooks'].includes(key)));
  if (group) group.hooks.push(desired);
  else groups.push({...bundled, hooks: [desired]});
  data.hooks = {...data.hooks, PreToolUse: groups};
  const indent = contents?.match(/\n([ \t]+)"/)?.[1] ?? 2;
  const newline = contents?.includes('\r\n') ? '\r\n' : '\n';
  const bom = contents?.startsWith('\uFEFF') ? '\uFEFF' : '';
  const updated = bom + JSON.stringify(data, null, indent).replaceAll('\n', newline) + newline;
  return {path, target, mode, version, status: 'missing', launchArgs, updated,
    changes: [{action: 'merge-handler', path, event: 'PreToolUse', matcher: bundled.matcher, handler: desired}]};
}

async function pluginPlan(config) {
  const target = {root: config, folder: 'plugins', name: plugin};
  const path = pathOf(target);
  const packagePlugin = join(hookDir, plugin);
  if (!(await stat(join(packagePlugin, 'plugin.yaml')).catch(missing))?.isFile()) {
    throw new Error('Missing installed Hermes plugin at ' + packagePlugin);
  }
  const home = await stat(config).catch(missing);
  if (!home?.isDirectory()) throw new Error('The selected Hermes profile directory is missing');
  const info = await parentOf(target, false) ? await lstat(path).catch(missing) : null;
  const linked = info !== null;
  if (linked && (!info.isSymbolicLink() || await realpath(path).catch(missing) !== await realpath(packagePlugin))) {
    throw new Error('Conflicting Hermes plugin link at ' + path);
  }
  const profileConfig = await readDirect(join(config, 'config.yaml'));
  return {path, target, packagePlugin, linked,
    version: [linked, profileConfig && sha256(profileConfig.bytes), profileConfig?.mode].join(':'),
    status: linked ? 'linked' : 'missing',
    changes: [...(linked ? [] : [{action: 'link-plugin', path, destination: packagePlugin}]),
      {action: 'enable-plugin', argv: ['hermes', ...enablePlugin], config}]};
}

async function plan(root, agent, {config, profile}, settings) {
  if (agent === 'codex' || agent === 'claude-code') return jsonPlan(root, agent, settings);
  if (agent === 'hermes' || agent === 'oh-my-hermes') return pluginPlan(config);
  const executable = agent === 'pi' ? 'pi' : 'omp';
  const path = join(hookDir, executable + '-guardrail.js');
  if (!(await stat(path).catch(missing))?.isFile()) throw new Error('Missing installed extension at ' + path);
  const launchArgs = ['--extension', path];
  const profileArgs = agent === 'oh-my-pi' && profile !== 'default' ? ['--profile', profile] : [];
  return {path, status: 'launch-required', launchArgs,
    changes: [{action: 'launch-extension', argv: [executable, ...profileArgs, ...launchArgs]}]};
}

export async function inspectCodexRegistration(root) {
  try { return (await jsonPlan(root, 'codex')).status; }
  catch { return 'conflict'; }
}

async function apply(root, agent, scope, settings, preview) {
  const pluginSetup = agent === 'hermes' || agent === 'oh-my-hermes';
  const {target} = preview;
  if (!target || !preview.changes?.length) return preview.status;
  const parent = await parentOf(target, true);
  const lock = join(parent, '.' + target.name + '.hamon-lock');
  await mkdir(lock);
  try {
    const current = await plan(root, agent, scope, settings);
    if (canonicalWorkspacePath(current.path) !== preview.path || current.version !== preview.version ||
        current.mode !== preview.mode || !isDeepStrictEqual(current.changes, preview.changes)) {
      throw new Error('Registration changed since preview. Preview again.');
    }
    if (pluginSetup) {
      if (!current.linked) {
        await symlink(current.packagePlugin, current.path, process.platform === 'win32' ? 'junction' : 'dir');
      }
      try {
        await hermes('hermes', enablePlugin, {cwd: root, env: {...process.env, HERMES_HOME: scope.config}, timeout: 20_000});
      } catch {
        throw new Error('Plugin link is ready at ' + current.path + '. Hermes enablement failed in ' + scope.config +
          '. Check the native enable command, then retry.');
      }
      return 'enable-command-succeeded';
    }
    const staged = join(lock, target.name);
    await writeFile(staged, current.updated, {flag: 'wx', mode: current.mode ?? 0o600});
    if (current.mode !== undefined) await chmod(staged, current.mode);
    const latest = await readSettings(target);
    if (latest.version !== current.version || latest.mode !== current.mode) {
      throw new Error('Settings changed since preview. Preview again.');
    }
    if (current.version === null) await link(staged, current.path);
    else await rename(staged, current.path);
    return 'registered';
  } finally {
    await rm(lock, {recursive: true});
  }
}

async function main([action, ...args]) {
  if (!['inspect', 'preview', 'apply'].includes(action)) {
    throw new Error('Usage: wizard-hooks.mjs inspect|preview|apply --agent NAME [--profile NAME] [--config-dir PATH] [--settings PATH] [--confirmed PREVIEW]');
  }
  const {values, tokens} = parseArgs({args, tokens: true,
    options: Object.fromEntries(['agent', 'profile', 'config-dir', 'settings', 'confirmed'].map(name => [name, {type: 'string'}]))});
  if (new Set(tokens.map(token => token.name)).size !== tokens.length) throw new Error('Repeated option');
  const agent = harnessName(values.agent);
  if (values.settings !== undefined && (agent !== 'claude-code' || !values.settings)) {
    throw new Error('--settings requires Claude Code and a settings file path');
  }
  if (action !== 'apply' && values.confirmed !== undefined) throw new Error('Confirmation applies only to apply');
  const root = worktree();
  const scope = executionScope(agent, values.profile, values['config-dir']);
  const report = {agent, worktree: root, ...scope, session: 'unobserved', enforcement: 'unverified'};
  let registration;
  try { registration = await plan(root, agent, scope, values.settings); }
  catch (error) {
    if (action === 'apply') throw error;
    return {...report, status: 'conflict', reason: error.message};
  }
  const {path, status, launchArgs, changes, version, mode} = registration;
  const preview = sha256(JSON.stringify([root, agent, scope, path, status, version, mode, launchArgs, changes]));
  if (action === 'apply') {
    if (values.confirmed !== preview) throw new Error('An exact, current preview is required before applying registration');
    return {...report, path, launchArgs, status: await apply(root, agent, scope, values.settings, registration)};
  }
  return {...report, path, status, launchArgs, ...(action === 'preview' && {preview, changes: changes ?? []})};
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
