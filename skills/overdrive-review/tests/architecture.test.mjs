import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const build = fileURLToPath(new URL('../scripts/build-architecture.mjs', import.meta.url));
const roadmapBuild = fileURLToPath(new URL('../scripts/build-roadmap.mjs', import.meta.url));
const refreshReview = fileURLToPath(new URL('../../overdrive/scripts/workspace-review.mjs', import.meta.url));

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

test('workspace architecture reuses an identical map and records changed file proof', async t => {
  const {cwd, model, write} = await fixture(t);
  await write('architecture.json', JSON.stringify(model));
  const buildVersion = version => run(process.execPath, [build, 'architecture.json',
    '.hamon/evidence/architecture-review/ARCH-MAP/' + version + '/index.html'], {cwd});
  await buildVersion('C1');
  const reused = await buildVersion('C2');
  assert.match(reused.stdout, /No material changes.*C1\/index\.html/);
  await assert.rejects(readFile(join(cwd, '.hamon/evidence/architecture-review/ARCH-MAP/C2/index.html')),
    {code: 'ENOENT'});
  await write('src/config.js', 'export const enabled = false;\n');
  assert.match((await buildVersion('C2')).stdout, /Rendered.*C2\/index\.html/);
});

test('roadmap and architecture builds update one review page and keep immutable evidence', async t => {
  const {cwd, model, write} = await fixture(t);
  const rule = {title: 'Check scope', applies: 'All tasks', pass: 'Meets criteria',
    evidence: 'Task record', decider: 'Human', onFail: 'Revise'};
  const task = {id: model.task, title: 'Build worker', summary: 'Run work', owner: 'Delivery',
    priority: 'High', status: 'ready', dependencies: [], acceptance: ['Worker runs']};
  const digest = value => createHash('sha256').update(value).digest('hex');
  const source = {path: 'roadmap.md', sha256: digest('Schedule work')};
  await write(source.path, 'Schedule work');
  const roadmap = {title: 'Delivery roadmap', summary: 'Schedule work', version: 'R1',
    state: 'proposed', source: source.path, sourceProof: source, scope: {in: ['Worker'], out: []},
    git: {state: 'proposed', endpoint: 'Local commit'},
    tasks: [task], gates: {approve: [rule], quality: [rule]}, decisions: []};
  const output = '.hamon/review/index.html';
  const road = '.hamon/delivery/roadmaps/delivery/R1/index.html';
  const map = '.hamon/evidence/architecture-review/ARCH-MAP/first/index.html';
  const read = path => readFile(join(cwd, path), 'utf8');
  const cli = (script, ...args) => run(process.execPath, [script, ...args], {cwd});
  const buildRoadmap = async (version, snapshot) => {
    await write('roadmap.json', JSON.stringify({...roadmap, version,
      tasks: version === 'R1' ? roadmap.tasks : [{...task, acceptance: ['Worker runs on schedule']}]}));
    await cli(roadmapBuild, 'roadmap.json', snapshot);
  };

  await buildRoadmap('R1', road);
  const frozenRoadmap = await read(road);
  assert.match(await read(output), /Delivery roadmap/);
  const artifact = {path: road, sha256: digest(frozenRoadmap)};
  await mkdir(join(cwd, '.hamon/evidence/workflow'), {recursive: true});
  await write('.hamon/evidence/workflow/ARCH-MAP.json', JSON.stringify({task: model.task, roadmap: {
    id: 'R1', source, artifact, approval: {by: 'Reviewer', reference: 'review decision',
      sha256: source.sha256, artifactSha256: artifact.sha256},
  }}));
  await cli(refreshReview);
  await write('architecture.json', JSON.stringify(model));
  await cli(build, 'architecture.json', map);
  const frozenArchitecture = await read(map);
  await buildRoadmap('R2', road.replace('/R1/', '/R2/'));
  const html = await read(output);
  const data = JSON.parse(html.match(/id="review-data">([^]*?)<\/script>/)[1]);
  assert.deepEqual(data.roadmap.map(item => item.label), ['Delivery roadmap', 'Delivery roadmap']);
  assert.equal(data.roadmap.find(item => item.version === 'R1').status, 'Accepted');
  assert.equal(data.roadmap.find(item => item.version === 'R2').status, 'Draft');
  assert.equal(data.architecture[0].label, model.title);
  // Navigation is mounted by the offline Svelte runtime. Its visible
  // Infrastructure action is exercised by tests/review-browser.test.mjs;
  // this CLI test checks the transport and immutable evidence instead.
  assert.match(html, /data-renderer="svelte"/);
  assert.deepEqual(data.infrastructure, []);
  for (const snapshot of [frozenRoadmap, frozenArchitecture]) {
    assert.doesNotMatch(snapshot, /<script(?! type="application\/json")|<button\b/);
  }
  assert.equal(await read(road), frozenRoadmap);
  assert.equal(await read(map), frozenArchitecture);
  await cli(build, '--check', map);
  await assert.rejects(cli(roadmapBuild, 'roadmap.json', output), /Choose an evidence path/);
  assert.equal(await read(output), html);
});
