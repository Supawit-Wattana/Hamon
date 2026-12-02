import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';

const aliases = new Map([
  ['codex', 'codex'], ['claude', 'claude-code'], ['claude-code', 'claude-code'],
  ['pi', 'pi'], ['omp', 'oh-my-pi'], ['oh-my-pi', 'oh-my-pi'],
  ['hermes', 'hermes'], ['hermes-agent', 'hermes'], ['oh-my-hermes', 'oh-my-hermes'],
]);

export function harnessName(value) {
  const agent = aliases.get(value?.trim().toLowerCase().replace(/\s+/g, '-'));
  if (!agent) throw new Error('Select one supported harness with --agent');
  return agent;
}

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

export function executionScope(agent, profile, override) {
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
