import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const roadmap = fileURLToPath(new URL('../subskills/overdrive-roadmap-review/scripts/build.mjs', import.meta.url));
const architecture = fileURLToPath(new URL('../subskills/overdrive-architecture-map/scripts/build.mjs', import.meta.url));
const guard = fileURLToPath(new URL('../hooks/guardrail.py', import.meta.url));
const hashRule = {title: 'Verify', applies: 'All tasks', pass: 'Checks pass', evidence: 'Test result', decider: 'Owner', onFail: 'Revise'};

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-workflow-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  function write(path, content) {
    mkdirSync(join(cwd, path, '..'), {recursive: true});
    writeFileSync(join(cwd, path), typeof content === 'string' ? content : JSON.stringify(content));
  }
  const git = (...args) => execFileSync('git', args, {cwd, stdio: 'pipe'});
  git('init', '-q');
  write('.overdrive/.gitignore', '/scratch/\n/guardrail.json\n');
  const invoke = (file, ...args) => execFileSync(process.execPath, [file, ...args], {cwd, stdio: 'pipe', encoding: 'utf8'});
  const run = (...args) => JSON.parse(invoke(workflow, ...args));
  const read = path => JSON.parse(readFileSync(join(cwd, path), 'utf8'));
  return {cwd, write, git, invoke, run, read};
}

function accepted(f, allowLegacyDisposition = false) {
  f.write('roadmap.md', 'Before\n<!-- start -->scope and gate rules<!-- end -->\nAfter\n');
  const source = f.run('proof', 'roadmap.md', '<!-- start -->', '<!-- end -->');
  f.write('roadmap.json', {
    title: 'Fixture', summary: 'Fixture', scope: {in: ['src/main.js'], out: ['deployment']},
    version: 'R1', source: 'roadmap.md', sourceProof: source, state: 'proposed',
    git: {endpoint: 'local commit', state: 'proposed'}, tasks: [],
    gates: {approve: [hashRule], quality: [hashRule]},
    decisions: [{title: 'Review', question: 'Review draft', owner: 'Human', tasks: []}]
  });
  f.invoke(roadmap, 'roadmap.json', 'roadmap.html');
  f.write('plan.md', 'Plan for R1');
  f.write('scope.json', ['src', 'tests']);
  const artifact = f.run('proof', 'roadmap.html');
  const planProof = f.run('proof', 'plan.md');
  const record = {
    task: 'T1', roadmap: {id: 'R1', source, artifact, approval: {
      by: 'Human', reference: 'chat/R1', sha256: source.sha256, artifactSha256: artifact.sha256
    }},
    plan: {id: 'P1', source: planProof, scope: ['src', 'tests'], endpoint: 'local worktree', approval: {
      by: 'Human', reference: 'chat/P1', sha256: planProof.sha256, roadmapSha256: source.sha256
    }},
    inventory: f.run('capture', 'scope.json'),
    quality: {checks: ['tests'], allowLegacyDisposition}
  };
  f.write('task.json', record);
  record.plan.approval.termsSha256 = f.run('terms', 'task.json').sha256;
  f.write('task.json', record);
  return record;
}

test('groom, approve, resume and hand off using the same evidence on an unborn branch', t => {
  const f = fixture(t);
  f.write('src/prior.js', 'preexisting user work');
  const record = accepted(f);
  assert.equal(record.inventory.base, null);
  assert.equal(f.run('status', 'missing', 'unknown').git, 'first-commit');
  assert.equal(f.run('approval', 'task.json').plan, 'P1');
  f.write('roadmap.md', 'Changed metadata\n<!-- start -->scope and gate rules<!-- end -->\n');
  assert.equal(f.run('approval', 'task.json').roadmap, 'R1');
  f.write('src/main.js', 'export {};\n');
  const candidate = f.run('candidate', 'task.json');
  f.write('checks.json', [{id: 'tests', outcome: 'passed', candidate: candidate.digest, reference: 'test log'}]);
  assert.throws(() => f.run('quality', 'task.json', 'checks.json', 'index'), /index|staged/i);
  f.git('add', 'src');
  assert.throws(() => f.run('quality', 'task.json', 'checks.json', 'index'), /preexisting/i);
  f.git('rm', '--cached', 'src/prior.js');
  assert.equal(readFileSync(join(f.cwd, 'src/prior.js'), 'utf8'), 'preexisting user work');
  f.git('add', 'src/main.js');
  assert.equal(f.run('quality', 'task.json', 'checks.json', 'index').candidate, candidate.digest);
  chmodSync(join(f.cwd, 'src/main.js'), 0o755);
  assert.throws(() => f.run('quality', 'task.json', 'checks.json', 'index'), /index|staged/i);
  f.write('src/extra.js', 'export {};\n');
  assert.notEqual(f.run('candidate', 'task.json').digest, candidate.digest);
  chmodSync(join(f.cwd, 'src/main.js'), 0o644);
  rmSync(join(f.cwd, 'src/extra.js'));
  f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'handoff');
  assert.equal(f.run('quality', 'task.json', 'checks.json', 'commit').commit, f.git('rev-parse', 'HEAD').toString().trim());
  f.write('plan.md', 'Revised plan');
  assert.throws(() => f.run('approval', 'task.json'), /stale|changed/i);
});

test('rejects stale roadmap proof and checks legacy evidence without rewriting history', t => {
  const f = fixture(t);
  const record = accepted(f, true);
  f.write('roadmap.md', '<!-- start -->changed rules<!-- end -->');
  assert.throws(() => f.invoke(roadmap, 'roadmap.json', 'new.html'), /stale|changed/i);
  f.write('roadmap.md', '<!-- start -->scope and gate rules<!-- end -->');
  f.write('legacy.md', 'Human-approved disposition for missing historical RED');
  f.write('src/main.js', 'export {};\n');
  const candidate = f.run('candidate', 'task.json');
  f.write('checks.json', [{id: 'tests', outcome: 'passed', candidate: candidate.digest, reference: 'test log'}]);
  record.legacy = {red: 'missing'};
  f.write('task.json', record);
  assert.throws(() => f.run('quality', 'task.json', 'checks.json'), /historical|legacy/i);
  record.legacy.disposition = {decision: 'accept-gap', by: 'Human', reference: 'chat/legacy',
    planSha256: record.plan.source.sha256, candidate: candidate.digest, source: f.run('proof', 'legacy.md')};
  f.write('task.json', record);
  assert.equal(f.run('quality', 'task.json', 'checks.json').historicalRed, 'missing');
});

test('required guardrail stays closed without state and permits only one active task', t => {
  const f = fixture(t);
  const record = accepted(f);
  f.write('.overdrive/guardrail-policy.json', {
    required: true, test_patterns: ['tests/*'], production_patterns: ['src/*']
  });
  function checkEdit(paths) {
    return JSON.parse(execFileSync('python3', [guard, '--paths'], {
      cwd: f.cwd, input: JSON.stringify({cwd: f.cwd, paths}), encoding: 'utf8'
    }));
  }
  assert.match(checkEdit(['tests/new.test.js']).reason, /state/i);
  assert.equal(f.run('activate', 'task.json').task, 'T1');
  assert.deepEqual(checkEdit(['tests/new.test.js']), {});
  assert.match(checkEdit(['src/main.js']).reason, /failing-test/i);
  f.write('tests/new.test.js', 'fixture test');
  f.write('red.log', 'Expected test failure');
  const state = f.read('.overdrive/guardrail.json');
  state.red = {plan: 'P1', planSha256: state.approval.planSha256, termsSha256: state.approval.termsSha256,
    command: 'fixture test command', evidence: 'red.log', source: f.run('proof', 'red.log'),
    test_sha256: {'tests/new.test.js': f.run('proof', 'tests/new.test.js').sha256}};
  f.write('.overdrive/guardrail.json', state);
  assert.deepEqual(checkEdit(['src/main.js']), {});
  f.write('red.log', 'Altered log');
  assert.match(checkEdit(['src/main.js']).reason, /stale source/i);
  f.write('other.json', {...record, task: 'T2'});
  const other = f.read('other.json');
  other.plan.approval.termsSha256 = f.run('terms', 'other.json').sha256;
  f.write('other.json', other);
  assert.throws(() => f.run('activate', 'other.json'), /active|owns/i);
  assert.equal(f.run('status', 'ready', 'trusted').guardrail.task, 'T1');
  f.write('plan.md', 'Stale plan');
  assert.match(checkEdit(['tests/new.test.js']).reason, /approval|changed/i);
  assert.equal(f.run('release', 'task.json').released, 'T1');
  assert.match(checkEdit(['tests/new.test.js']).reason, /state/i);
});

test('builds and freshness-checks an architecture map before the first commit', t => {
  const f = fixture(t);
  accepted(f);
  f.write('src/main.js', 'export {};\n');
  f.write('architecture.json', {
    task: 'T1', plan: 'P1', title: 'First commit', summary: 'First review', workflow: 'task.json',
    changes: [{path: 'src/main.js', status: 'added'}],
    nodes: [{id: 'main', kind: 'component', title: 'Main', summary: 'Entry'}],
    edges: [], entryPoints: ['main'], coverage: []
  });
  f.invoke(architecture, 'architecture.json', 'architecture.html');
  f.invoke(architecture, '--check', 'architecture.html');
  f.write('src/extra.js', 'export {};\n');
  assert.throws(() => f.invoke(architecture, '--check', 'architecture.html'), /stale/i);
});

test('adopts a committed legacy change from its original baseline', t => {
  const f = fixture(t);
  const commit = message => f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', message);
  f.write('src/main.js', 'export const value = 1;\n');
  f.git('add', 'src/main.js');
  commit('original baseline');
  const base = f.git('rev-parse', 'HEAD').toString().trim();
  f.write('src/main.js', 'export const value = 2;\n');
  f.git('add', 'src/main.js');
  commit('existing legacy change');
  const record = accepted(f, true);
  record.inventory = f.run('capture', 'scope.json', base);
  record.plan.endpointKind = 'commit';
  f.write('task.json', record);
  record.plan.approval.termsSha256 = f.run('terms', 'task.json').sha256;
  f.write('task.json', record);
  const current = f.run('candidate', 'task.json', 'commit');
  assert.equal(current.base, base);
  assert.equal(current.files[0].status, 'modified');
  f.write('architecture.json', {
    task: 'T1', plan: 'P1', title: 'Legacy candidate', summary: 'Review adopted commit',
    workflow: 'task.json', candidateView: 'commit', changes: [{path: 'src/main.js', status: 'modified'}],
    nodes: [{id: 'code', kind: 'component', title: 'Code', summary: 'Review the source'}],
    edges: [], entryPoints: ['code'], coverage: []
  });
  f.invoke(architecture, 'architecture.json', 'architecture.html');
  f.invoke(architecture, '--check', 'architecture.html');
  f.write('src/main.js', 'export const value = 3;\n');
  assert.throws(() => f.invoke(architecture, '--check', 'architecture.html'), /stale/i);
});
