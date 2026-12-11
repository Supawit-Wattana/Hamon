import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const probe = `
import json, sys
if sys.argv[1:] != ['--paths']:
    sys.exit(42)
payload = json.load(sys.stdin)
if payload['paths'] != ['allow']:
    print(json.dumps({'reason': json.dumps(payload, ensure_ascii=False)}))
else:
    print('{}')
`;

async function hook(t, harness, core = probe) {
  const dir = mkdtempSync(join(tmpdir(), 'overdrive-pi-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  for (const file of [`${harness}-guardrail.js`, 'pi-family-guardrail.mjs']) {
    copyFileSync(new URL(`../hooks/${file}`, import.meta.url), join(dir, file));
  }
  writeFileSync(join(dir, 'guardrail.py'), core);
  const { default: install } = await import(pathToFileURL(join(dir, `${harness}-guardrail.js`)));
  const handlers = {};
  install({ on(name, handler) { handlers[name] = handler; } });
  assert.equal(typeof handlers.tool_call, 'function');
  const cwd = join(dir, 'project from hook context');
  return {
    cwd,
    run: (toolName, input) => handlers.tool_call({ type: 'tool_call', toolName, toolCallId: 'tool-1', input },
      { cwd, hasUI: false }),
  };
}

async function paths(hook, tool, input, expected) {
  const result = await hook.run(tool, input);
  assert.equal(result.block, true);
  assert.deepEqual(JSON.parse(result.reason), { cwd: hook.cwd, paths: expected,
    proposal: {tool, ...(input === undefined ? {} : {input})} });
}

test('Pi structured writes use the context cwd and destination, not file contents', async t => {
  const h = await hook(t, 'pi');
  await paths(h, 'write', { path: 'src/file with spaces.ts', content: 'tests/test.ts' }, ['src/file with spaces.ts']);
  await paths(h, 'edit', { path: '@tests/a\u00a0test.ts', edits: [{ oldText: 'a', newText: 'b' }] }, ['tests/a test.ts']);
  await paths(h, 'edit', { path: 'file:///tmp/a%20test.ts', edits: [{ oldText: 'a', newText: 'b' }] }, ['/tmp/a test.ts']);
});

test('Pi gate does not intercept read, shell or unknown tools and allows a policy pass', async t => {
  const h = await hook(t, 'pi');
  assert.equal(await h.run('read', { path: 'tests/file.ts' }), undefined);
  assert.equal(await h.run('bash', { command: 'write src/file.ts' }), undefined);
  assert.equal(await h.run('other_write', { path: 'tests/file.ts' }), undefined);
  assert.equal(await h.run('write', { path: 'allow', content: 'a' }), undefined);
});

test('A known write with unrecognizable input cannot skip the policy', async t => {
  for (const harness of ['pi', 'omp']) {
    const h = await hook(t, harness);
    await paths(h, 'write', { path: 123 }, []);
    await paths(h, 'edit', undefined, []);
  }
});

test('OMP direct patch mode gives the policy each rename destination and the source', async t => {
  const h = await hook(t, 'omp');
  await paths(h, 'edit', { path: 'src/old.ts', edits: [{ op: 'update', rename: 'tests/new.ts', diff: '' }] },
    ['src/old.ts', 'tests/new.ts']);
  await paths(h, 'write', { path: '[tests/current.ts#AB12]', content: 'new' }, ['tests/current.ts']);
  await paths(h, 'edit', { _path: 'src/compat.ts', old_string: 'a', new_string: 'b' }, ['src/compat.ts']);
  await paths(h, 'edit', { path: 'src/old.ts', edits: [{ rename: 12 }] }, []);
});

test('OMP apply-patch validates add, delete and both sides of moves as one call', async t => {
  const h = await hook(t, 'omp');
  const input = ['*** Begin Patch', '*** Add File: tests/new.ts', '+text',
    '*** Update File: src/old.ts', '*** Move to: src/new.ts',
    '*** Delete File: tests/obsolete.ts', '*** End Patch'].join('\n');
  for (const toolName of ['edit', 'apply_patch']) {
    await paths(h, toolName, { input, path: 'fake', paths: ['fake'] },
      ['tests/new.ts', 'src/old.ts', 'src/new.ts', 'tests/obsolete.ts']);
  }
  await paths(h, 'apply_patch', { input: 'not a patch', path: 'fake' }, []);
});

test('OMP hashline reads real sections and quoted move destinations, never caller paths', async t => {
  const h = await hook(t, 'omp');
  const input = ['*** Begin Patch', '[src/old.ts#AB12]', 'PUT 1.=1:', '+updated',
    'MV "tests/new file.ts"', '[tests/deleted.ts#1234]', 'REM', '*** End Patch'].join('\n');
  await paths(h, 'edit', { input, paths: ['unclassified'], _path: 'unclassified' },
    ['src/old.ts', 'tests/new file.ts', 'tests/deleted.ts']);
});

test('OMP sloppy and magic report their authored files, not bodies', async t => {
  const h = await hook(t, 'omp');
  const sloppy = '*** Edit File: src/first.ts\n*** Find: x\n*** Replace:\ny\n*** Edit File: tests/other.ts all\n*** Find: a\n*** Replace:\nb';
  await paths(h, 'edit', { input: sloppy }, ['src/first.ts', 'tests/other.ts']);
  const magic = '# src/first.ts\nReplace x\n```\n# example heading\n```\n# tests/other.ts\nEdit too';
  await paths(h, 'edit', { _input: magic, _path: 'unclassified' }, ['src/first.ts', 'tests/other.ts']);
});

test('OMP known writes with opaque target syntax cannot be mistaken for literal paths', async t => {
  const h = await hook(t, 'omp');
  for (const opaque of ['vault://src/target.ts', 'conflict://*', 'fixtures/file.zip:inner/path', 'data/app.sqlite:users:42']) {
    await paths(h, 'write', { path: opaque, content: 'x' }, []);
  }
});

test('Python failure or invalid response blocks a structured mutation explicitly', async t => {
  for (const script of ['raise SystemExit(12)', 'print("not JSON")', 'print("{\\"reason\\":8}")']) {
    const h = await hook(t, 'pi', script);
    const result = await h.run('write', { path: 'allow' });
    assert.equal(result.block, true);
    assert.match(result.reason, /Overdrive: .*guardrail/i);
  }
});

test('OMP sloppy permits JSON-quoted and recovered file headers without losing a destination', async t => {
  const h = await hook(t, 'omp');
  const body = '\n*** Find\nx\n*** Replace\ny';
  await paths(h, 'edit', { input: '*** Edit File: allow' + body
    + '\n*** edit File: "tests/new file.ts" ALL' + body }, ['allow', 'tests/new file.ts']);
  await paths(h, 'edit', { input: '*** Update File: "allow"' + body
    + '\n*** Edit File: "tests/another file.ts"' + body }, ['allow', 'tests/another file.ts']);
});

test('OMP does not silently ignore a malformed file or move target', async t => {
  const h = await hook(t, 'omp');
  await paths(h, 'edit', { input: '*** Begin Patch\n*** Update File: allow\n*** Move to:\n@@\n-a\n+b\n*** End Patch' }, []);
  await paths(h, 'edit', { input: '*** Edit File: allow\n*** Find\nx\n*** Replace\ny\n*** Edit File: ' }, []);
});
