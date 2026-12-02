import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { git, worktree } from './evidence.mjs';
import { directories, directFile } from './render-review.mjs';
import { refreshWorkspaceReview } from './workspace-review.mjs';

const storage = ['.overdrive/tasks', '.overdrive/scratch'];
const ignored = ['scratch/', 'review/', 'guardrail.json', 'multi-agent/'];
const ignoredPaths = ignored.map(path => '.overdrive/' + path);
const rules = ignored.map(path => '/' + path);

async function locateWorkspace() {
  try { return {workdir: worktree(), inGit: true}; }
  catch (error) {
    // Distinguish a project that predates Git from a broken or inaccessible repository.
    if (error.code !== 'ENOENT' &&
        !(error.status === 128 && /^fatal: not a git repository\b/.test(String(error.stderr)))) throw error;
    return {workdir: await realpath(process.cwd()), inGit: false};
  }
}

function isIgnored(root, path) {
  try { git(root, 'check-ignore', '--no-index', '-q', '--', path); }
  catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
  return true;
}

async function ensureIgnoreFile(filename, root, inGit) {
  const file = await open(filename, constants.O_CREAT | constants.O_RDWR | constants.O_APPEND | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Expected a regular workspace ignore file: ' + filename);
    const contents = await file.readFile('utf8');
    const lines = contents.split(/\r?\n/);
    // Before Git exists, only a trailing block of required rules guarantees that earlier negations lose.
    const tail = new Set();
    if (!inGit) {
      for (const line of lines.reverse()) {
        if (rules.includes(line)) tail.add(line);
        else if (line && !line.startsWith('#')) break;
      }
    }
    const missing = rules.filter((rule, index) => inGit
      ? !lines.includes(rule) || !isIgnored(root, ignoredPaths[index])
      : !tail.has(rule));
    if (missing.length) {
      if (stat.nlink > 1) throw new Error('Expected an independent workspace ignore file: ' + filename);
      const newline = contents.includes('\r\n') ? '\r\n' : '\n';
      const separator = contents && !contents.endsWith('\n') ? newline : '';
      await file.appendFile(separator + missing.join(newline) + newline, 'utf8');
    }
  } finally {
    await file.close();
  }
}

async function updateWorkspace(mode) {
  const {workdir, inGit} = await locateWorkspace();
  const workspace = await directories(workdir, '.overdrive');
  if (mode === 'migrate' && !workspace) throw new Error('No existing .overdrive workspace. Run Overdrive init first.');
  const rebuildReview = mode !== 'prepare';
  const ignoreFile = join(workdir, '.overdrive', '.gitignore');
  for (const path of [...storage, '.overdrive/review']) await directories(workdir, path);
  await directFile(ignoreFile);
  await directFile(join(workdir, '.overdrive', 'guardrail.json'));
  if (rebuildReview) await directFile(join(workdir, '.overdrive', 'review', 'index.html'));

  for (const path of storage) await directories(workdir, path, true);
  await ensureIgnoreFile(ignoreFile, workdir, inGit);
  const tracked = [];
  if (inGit) {
    for (const path of ignoredPaths) {
      if (!isIgnored(workdir, path)) throw new Error('Git does not ignore ' + path + '. Check the workspace ignore rules.');
    }
    tracked.push(...new Set(git(workdir, 'ls-files', '-z', '--', ...ignoredPaths).toString().split('\0').filter(Boolean)));
  }
  const result = {workdir, paths: [...storage, '.overdrive/.gitignore'], tracked};
  if (rebuildReview) result.review = await refreshWorkspaceReview(workdir, {onWarnings(warnings) {
    result.warningCount = warnings.length;
    result.warnings = warnings.slice(0, 10);
  }});
  return result;
}

const mode = process.argv[2];
if (process.argv.length !== 3 || !['init', 'prepare', 'migrate'].includes(mode)) {
  console.error('Usage: node workspace.mjs <init|prepare|migrate>');
  process.exitCode = 1;
} else {
  // Git localizes the diagnostic used when the selected project has no repository.
  process.env.LC_ALL = 'C';
  updateWorkspace(mode).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
