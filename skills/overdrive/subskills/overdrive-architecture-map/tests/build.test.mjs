import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const build = fileURLToPath(new URL('../scripts/build.mjs', import.meta.url));

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'overdrive-architecture-'));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  const git = (...args) => run('git', args, {cwd});
  const write = (path, contents) => writeFile(join(cwd, path), contents);
  await git('init', '-q');
  await mkdir(join(cwd, 'src'));
  await write('src/api.js', 'export const old = true;\n');
  await write('src/removed.js', 'export const removed = true;\n');
  await write('src/config.js', 'export const enabled = true;\n');
  await git('add', 'src');
  await git('-c', 'user.name=Overdrive test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture base');
  await write('src/api.js', "import './worker.js';\nexport const api = true;\n");
  await write('src/worker.js', "import './api.js';\nexport const worker = true;\n");
  await rm(join(cwd, 'src/removed.js'));
  const model = {
    task: 'ARCH-MAP', plan: 'ARCH-MAP-P1', title: 'Worker review', summary: 'Trace the new worker.',
    changes: [
      {path: 'src/api.js', status: 'modified'}, {path: 'src/worker.js', status: 'added'},
      {path: 'src/removed.js', status: 'deleted'}
    ],
    nodes: [
      {id: 'server', kind: 'component', title: 'Server', summary: 'HTTP and scheduling.'},
      {id: 'api', kind: 'file', component: 'server', path: 'src/api.js', title: 'API', summary: 'Entry point.'},
      {id: 'worker', kind: 'file', component: 'server', path: 'src/worker.js', title: 'Worker', summary: 'Runs work.'},
      {id: 'config', kind: 'file', component: 'server', path: 'src/config.js', title: 'Config', summary: 'Controls availability.'}
    ],
    edges: [
      {from: 'api', to: 'worker', label: 'imports', confidence: 'confirmed', source: {path: 'src/api.js', line: 1}},
      {from: 'worker', to: 'api', label: 'imports', confidence: 'confirmed', source: {path: 'src/worker.js', line: 1}}
    ],
    entryPoints: ['api'],
    coverage: ['The removed script was outside the active path.']
  };
  const output = join(cwd, 'review/index.html');
  return {
    cwd, model, write,
    async render(input = model) {
      await write('architecture.json', JSON.stringify(input));
      return run(process.execPath, [build, 'architecture.json', output], {cwd});
    },
    check: () => run(process.execPath, [build, '--check', output], {cwd}),
    html: () => readFile(output, 'utf8'),
    base: async () => (await git('rev-parse', 'HEAD')).stdout.trim()
  };
}

test('renders cyclic architecture offline with an exact candidate manifest', async t => {
  const temp = await fixture(t);
  temp.model.title = '</script><script>alert(1)</script>';
  await temp.render();
  const html = await temp.html();
  const embedded = html.match(/<script type="application\/json" id="architecture-data">([^]*?)<\/script>/);
  assert.ok(embedded);
  const snapshot = JSON.parse(embedded[1]);
  assert.equal(snapshot.title, temp.model.title);
  assert.equal(snapshot.candidate.base, await temp.base());
  assert.match(snapshot.candidate.digest, /^[0-9a-f]{64}$/);
  const manifest = new Map(snapshot.candidate.files.map(file => [file.path, file]));
  assert.equal(manifest.get('src/worker.js').status, 'added');
  assert.equal(manifest.get('src/removed.js').sha256, null);
  assert.match(manifest.get('src/config.js').sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(snapshot.edges, temp.model.edges);
  assert.match(html, /Architecture review/);
  assert.ok(!html.includes(temp.model.title));
  assert.ok(!/<(?:script|link)\b[^>]*(?:src|href)=/i.test(html));
  await temp.check();
});

test('refuses unknown nodes, missing confirmed evidence, and unsafe paths', async t => {
  const temp = await fixture(t);
  const unknown = structuredClone(temp.model);
  unknown.edges[0].to = 'missing';
  await assert.rejects(temp.render(unknown), /unknown.*missing/i);
  const noSource = structuredClone(temp.model);
  delete noSource.edges[0].source;
  await assert.rejects(temp.render(noSource), /source/i);
  const missingLine = structuredClone(temp.model);
  missingLine.edges[0].source.line = 999;
  await assert.rejects(temp.render(missingLine), /line 999/i);
  const outside = structuredClone(temp.model);
  outside.nodes[1].path = '../outside.js';
  await assert.rejects(temp.render(outside), /path/i);
  await symlink(join(temp.cwd, 'src/api.js'), join(temp.cwd, 'src/alias.js'));
  outside.nodes[1].path = 'src/alias.js';
  await assert.rejects(temp.render(outside), /direct|symlink/i);
  await assert.rejects(temp.html(), {code: 'ENOENT'});
});

test('detects changed contextual evidence and preserves the earlier snapshot', async t => {
  const temp = await fixture(t);
  await temp.render();
  const before = await temp.html();
  await temp.render();
  await temp.check();
  await temp.write('src/config.js', 'export const enabled = false;\n');
  await assert.rejects(temp.check(), /stale/i);
  await assert.rejects(temp.render(), /already exists/i);
  assert.equal(await temp.html(), before);
});
