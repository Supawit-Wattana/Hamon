import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const build = fileURLToPath(new URL('../scripts/build-roadmap.mjs', import.meta.url));

function fixture() {
  const rule = {
    title: 'Review the evidence', applies: 'All tasks', pass: 'Evidence meets the plan',
    evidence: 'The task record', decider: 'Human reviewer', onFail: 'Return for revision'
  };
  const task = {
    id: 'A', title: 'Prepare the plan', summary: 'Set the approved scope', status: 'ready',
    owner: 'Delivery team', priority: 'High', dependencies: [], acceptance: ['Record the scope']
  };
  return {
    title: 'Example', summary: 'Deliver the roadmap', version: 'v1', state: 'proposed',
    source: '.overdrive/roadmap.md', git: {state: 'agreed', endpoint: 'Local commit'},
    tasks: [task, {...task, id: 'B', title: 'Deliver the plan', dependencies: ['A']}],
    gates: {approve: [rule], quality: [rule]}, decisions: []
  };
}

async function sandbox(t) {
  const dir = await mkdtemp(join(tmpdir(), 'overdrive-roadmap-test-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const input = join(dir, 'roadmap.json');
  const output = join(dir, 'review', 'index.html');
  return {
    output,
    async render(data) {
      await writeFile(input, JSON.stringify(data));
      return run(process.execPath, [build, input, output]);
    }
  };
}

test('renders an offline snapshot with computed dependency layers and safe text', async (t) => {
  const temp = await sandbox(t);
  const data = fixture();
  data.title = '</script><script>alert(1)</script>';
  await temp.render(data);
  const html = await readFile(temp.output, 'utf8');
  const embedded = html.match(/<script type="application\/json" id="roadmap-data">([^]*?)<\/script>/);
  assert.ok(embedded);
  const snapshot = JSON.parse(embedded[1]);
  assert.deepEqual(snapshot.layers, [['A'], ['B']]);
  assert.equal(snapshot.title, data.title);
  assert.ok(!html.includes(data.title));
  assert.ok(!/<(?:script|link)\b[^>]*(?:src|href)=/i.test(html));
  assert.match(html, /Task dependencies/);
});

test('accepts a roadmap with one task and no open decisions', async (t) => {
  const temp = await sandbox(t);
  const data = fixture();
  data.tasks.pop();
  await temp.render(data);
  assert.match(await readFile(temp.output, 'utf8'), /"layers":\[\["A"\]\]/);
});

test('rejects missing gate fields and broken or cyclic dependency references', async (t) => {
  const temp = await sandbox(t);
  const invalid = fixture();
  delete invalid.gates.approve[0].onFail;
  await assert.rejects(temp.render(invalid), /onFail/);
  invalid.gates = fixture().gates;
  invalid.tasks[1].dependencies = ['MISSING'];
  await assert.rejects(temp.render(invalid), /MISSING/);
  invalid.tasks[1].dependencies = ['A'];
  invalid.tasks[0].dependencies = ['B'];
  await assert.rejects(temp.render(invalid), /cycle/);
  await assert.rejects(readFile(temp.output), {code: 'ENOENT'});
});

test('preserves an existing version and reuses an identical render', async (t) => {
  const temp = await sandbox(t);
  const data = fixture();
  await temp.render(data);
  const first = await readFile(temp.output, 'utf8');
  await temp.render(data);
  await assert.rejects(temp.render({...data, summary: 'A changed roadmap'}), /already exists/);
  assert.equal(await readFile(temp.output, 'utf8'), first);
});

test('renders blocked and decision-only drafts without inventing acceptance criteria', async (t) => {
  const temp = await sandbox(t);
  const data = fixture();
  data.tasks[1].status = 'blocked';
  data.tasks[1].acceptance = [];
  data.decisions = [{title: 'Choose an endpoint', question: 'What should be delivered?', owner: 'Human', tasks: ['B']}];
  await temp.render(data);
  assert.match(await readFile(temp.output, 'utf8'), /"status":"blocked".+"acceptance":\[\]/);

  const decisionOnly = await sandbox(t);
  data.tasks = [];
  data.decisions[0].tasks = [];
  await decisionOnly.render(data);
  assert.match(await readFile(decisionOnly.output, 'utf8'), /"layers":\[\]/);

  data.state = 'accepted';
  await assert.rejects(decisionOnly.render(data), /at least one task/);
  const ready = fixture();
  ready.tasks[0].acceptance = [];
  await assert.rejects(decisionOnly.render(ready), /acceptance/);
});
