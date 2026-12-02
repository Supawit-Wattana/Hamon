import { readdirSync, realpathSync, statSync } from 'node:fs';
import { link, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { sha256, worktree } from './evidence.mjs';
import { directories, directFile } from './render-review.mjs';

const bindingDirectory = '.overdrive/multi-agent';

const aliases = new Map([
  ['codex', 'codex'], ['claude', 'claude-code'], ['claude-code', 'claude-code'],
  ['pi', 'pi'], ['omp', 'oh-my-pi'], ['oh-my-pi', 'oh-my-pi'],
  ['hermes', 'hermes'], ['hermes-agent', 'hermes'], ['oh-my-hermes', 'oh-my-hermes'],
]);

function configuredPath(value, fallback) {
  if (!value) return fallback;
  if (value === '~') return homedir();
  return resolve(value.replace(/^~[/\\]/, () => homedir() + sep));
}

function canonicalPath(path) {
  try {
    return realpathSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = dirname(path);
    return parent === path ? path : join(canonicalPath(parent), basename(path));
  }
}

function executionScope(agent, profile, override) {
  const env = process.env;
  const home = homedir();
  let config;
  switch (agent) {
    case 'codex':
      config = configuredPath(env.CODEX_HOME, join(home, '.codex'));
      break;
    case 'claude-code':
      config = configuredPath(env.CLAUDE_CONFIG_DIR, join(home, '.claude'));
      break;
    case 'pi':
      config = configuredPath(env.PI_CODING_AGENT_DIR, join(home, '.pi', 'agent'));
      break;
    case 'oh-my-pi': {
      const setting = env.PI_CONFIG_DIR || '.omp';
      const base = isAbsolute(setting) ? setting : join(home, setting);
      profile ??= (env.OMP_PROFILE ?? env.PI_PROFILE ?? '').trim() || 'default';
      config = profile === 'default'
        ? configuredPath(env.PI_CODING_AGENT_DIR, join(base, 'agent'))
        : join(base, 'profiles', profile, 'agent');
      break;
    }
    case 'hermes':
    case 'oh-my-hermes': {
      const base = process.platform === 'win32'
        ? join(configuredPath(env.LOCALAPPDATA, join(home, 'AppData', 'Local')), 'hermes')
        : join(home, '.hermes');
      config = configuredPath(env.HERMES_HOME, profile && profile !== 'default' ? join(base, 'profiles', profile) : base);
      const selected = configuredPath(override, config);
      if (basename(dirname(selected)) === 'profiles') profile ??= basename(selected);
      break;
    }
  }
  profile ??= 'default';
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(profile) || profile.endsWith('.') ||
      /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?$/i.test(profile) ||
      (agent === 'oh-my-pi' && profile !== profile.toLowerCase())) {
    throw new Error('Invalid profile name');
  }
  return {profile, config: canonicalPath(configuredPath(override, config))};
}

function nativeSources(agent, root, config) {
  const sources = [];
  function probe(path, metadata, read) {
    try {
      const entries = read(path);
      if (entries) sources.push({path, ...metadata, status: 'present', entries});
    } catch (error) {
      if (error.code !== 'ENOENT') sources.push({path, ...metadata, status: 'unreadable', entries: []});
    }
  }
  function file(path, scope, kind = 'settings') {
    probe(path, {scope, kind}, name => statSync(name).isFile() ? [] : null);
  }
  function directory(path, scope, kind, names, recursive = false) {
    probe(path, {scope, kind}, name => readdirSync(name, {withFileTypes: true, recursive})
      .filter(entry => !entry.name.startsWith('.') && names(entry))
      .map(entry => relative(name, join(entry.parentPath ?? entry.path, entry.name))).sort());
  }
  function agents(path, scope, extension, recursive = false) {
    directory(join(path, 'agents'), scope, 'agent definitions',
      entry => entry.name.endsWith(extension) && (entry.isFile() || entry.isSymbolicLink()), recursive);
  }
  function pi(path, scope) {
    file(join(path, 'settings.json'), scope);
    directory(join(path, 'extensions'), scope, 'extension candidates', entry =>
      entry.isDirectory() || entry.isSymbolicLink() || /\.(?:[cm]?ts|[cm]?js)$/.test(entry.name));
  }
  function projectConfigs(name) {
    const parts = relative(root, realpathSync(process.cwd())).split(sep).filter(Boolean);
    let dir = root;
    return ['', ...parts].map(component => {
      dir = join(dir, component);
      return [join(dir, name), 'project'];
    });
  }

  switch (agent) {
    case 'codex':
      for (const [path, scope] of [[join(root, '.codex'), 'project'], [config, 'account']]) {
        file(join(path, 'config.toml'), scope);
        agents(path, scope, '.toml');
      }
      break;
    case 'claude-code':
      for (const [path, scope] of [...projectConfigs('.claude'), [config, 'account']]) {
        agents(path, scope, '.md', true);
        for (const name of ['settings.json', 'settings.local.json']) file(join(path, name), scope);
      }
      break;
    case 'pi':
      pi(join(root, '.pi'), 'project');
      pi(config, 'account');
      break;
    case 'oh-my-pi':
      for (const [path, scope] of [...projectConfigs('.omp'), [config, 'account']]) {
        pi(path, scope);
        agents(path, scope, '.md');
        file(join(path, 'config.yml'), scope);
        file(join(path, 'config.yaml'), scope);
      }
      break;
    case 'hermes':
    case 'oh-my-hermes':
      file(join(root, '.hermes', 'config.yaml'), 'project');
      file(join(config, 'config.yaml'), 'account');
      break;
  }
  return sources;
}

async function bindingStatus(root, filename, binding) {
  try {
    const parent = await directories(root, bindingDirectory);
    if (!parent) return 'missing';
    const file = join(parent, filename);
    const stats = await directFile(file);
    if (!stats) return 'missing';
    if (stats.size > 4096) return 'conflict';
    return isDeepStrictEqual(JSON.parse(await readFile(file, 'utf8')), binding) ? 'enabled' : 'conflict';
  } catch {
    return 'conflict';
  }
}

async function enable(root, filename, binding) {
  const status = await bindingStatus(root, filename, binding);
  const path = bindingDirectory + '/' + filename;
  if (status === 'conflict') throw new Error('Binding conflict at ' + path);
  if (status === 'enabled') return;
  const parent = await directories(root, bindingDirectory, true);
  const destination = join(parent, filename);
  const temp = await mkdtemp(join(parent, '.wizard-'));
  try {
    const file = join(temp, 'binding.json');
    await writeFile(file, JSON.stringify(binding, null, 2) + '\n', {flag: 'wx'});
    try {
      await link(file, destination);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (await bindingStatus(root, filename, binding) !== 'enabled') throw new Error('Binding conflict at ' + path);
  } finally {
    await rm(temp, {recursive: true, force: true});
  }
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  if (action !== 'inspect' && action !== 'enable') {
    throw new Error('Usage: wizard-agents.mjs inspect|enable --agent NAME [--profile NAME] [--config-dir PATH]');
  }
  const {values, tokens} = parseArgs({
    args, tokens: true,
    options: Object.fromEntries(['agent', 'profile', 'config-dir', 'confirmed'].map(name => [name, {type: 'string'}])),
  });
  if (new Set(tokens.map(token => token.name)).size !== tokens.length) throw new Error('Repeated option');
  const agent = aliases.get(values.agent?.trim().toLowerCase().replace(/\s+/g, '-'));
  if (!agent) throw new Error('Select one supported harness with --agent');
  const root = worktree();
  const {profile, config} = executionScope(agent, values.profile, values['config-dir']);
  const scope = sha256(JSON.stringify([root, agent, profile, config]));
  const binding = {schema: 1, agent, profile, scope};
  const filename = agent + '-' + scope + '.json';
  const sources = nativeSources(agent, root, config);
  if (action === 'enable') {
    if (values.confirmed !== scope) throw new Error('Exact scope confirmation required. Run inspect first.');
    await enable(root, filename, binding);
  } else if (values.confirmed !== undefined) {
    throw new Error('Confirmation applies only to enable');
  }
  console.log(JSON.stringify({agent, profile, config, worktree: root, scope, sources,
    available: 'unknown', verified: 'unverified',
    binding: {path: bindingDirectory + '/' + filename, status: await bindingStatus(root, filename, binding)}}, null, 2));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
