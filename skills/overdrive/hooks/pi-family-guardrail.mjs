import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const guardrail = fileURLToPath(new URL('./guardrail.py', import.meta.url));
const unicodeSpaces = /[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g;

export function plainPath(path) {
  return typeof path === 'string' && path.trim() !== '' && !path.includes('\0');
}

export function localPath(path) {
  path = path.replace(unicodeSpaces, ' ');
  if (path === '~') return homedir();
  if (path.startsWith('~/') || (process.platform === 'win32' && path.startsWith('~\\'))) {
    return join(homedir(), path.slice(2));
  }
  if (process.platform === 'win32' && !path.includes('\\')) {
    const shellDrive = /^\/(?:mnt\/|cygdrive\/)?([a-z])(?:\/(.*))?$/i.exec(path);
    if (shellDrive) return `${shellDrive[1]}:\\${(shellDrive[2] ?? '').replaceAll('/', '\\')}`;
  }
  if (path.startsWith('file://')) return fileURLToPath(path);
  return path;
}

function deny(reason) {
  return { block: true, reason };
}

export function registerGuardrail(pi, extractPaths) {
  pi.on('tool_call', (event, ctx) => {
    let paths;
    try {
      paths = extractPaths(event);
    } catch {
      return deny('Overdrive: cannot interpret the structured guardrail tool input');
    }
    if (paths === undefined) return;
    if (!ctx?.cwd || !isAbsolute(ctx.cwd)) return deny('Overdrive: guardrail requires an absolute tool context directory');

    try {
      const result = spawnSync('python3', [guardrail, '--paths'], {
        input: JSON.stringify({ cwd: ctx.cwd, paths, proposal: {tool: event.toolName, input: event.input} }),
        encoding: 'utf8',
        timeout: 15_000,
        killSignal: 'SIGKILL',
        maxBuffer: 65_536,
        windowsHide: true,
      });
      if (result.error || result.status !== 0) {
        const cause = result.error?.code ?? result.signal ?? `exit ${result.status}`;
        return deny(`Overdrive: guardrail process failed (${cause}); check the Python 3 installation and hook files`);
      }
      const decision = JSON.parse(result.stdout);
      if (decision && Object.getPrototypeOf(decision) === Object.prototype) {
        if (Object.keys(decision).length === 0) return;
        if (typeof decision.reason === 'string' && decision.reason.trim()) return deny(decision.reason);
      }
    } catch {
      // Never let an unreadable result authorize a known mutation.
    }
    return deny('Overdrive: guardrail did not return a valid decision');
  });
}
