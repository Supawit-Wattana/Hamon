import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Point this at the directory containing Pi's package.json (the published
// @earendil-works/pi-coding-agent package, including its installed dependencies).
const piPackage = process.env.OVERDRIVE_PI_PACKAGE;
test('Pi 0.84.4 loads the extension and enforces the policy before built-in mutations', {
  skip: !piPackage && 'set OVERDRIVE_PI_PACKAGE to run the offline native Pi test',
}, async t => {
  const sdk = await import(pathToFileURL(join(piPackage, 'dist/index.js')));
  const { createFauxCore, fauxAssistantMessage, fauxToolCall } = await import(pathToFileURL(
    join(piPackage, 'node_modules/@earendil-works/pi-ai/dist/index.js')));
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-pi-native-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, 'repo');
  const agentDir = join(dir, 'agent');
  mkdirSync(cwd);
  mkdirSync(agentDir);
  execFileSync('git', ['-C', cwd, 'init', '--quiet', '--template=']);
  mkdirSync(join(cwd, '.overdrive'));
  mkdirSync(join(cwd, 'src'));
  writeFileSync(join(cwd, '.overdrive', 'guardrail.json'), JSON.stringify({
    test_patterns: ['tests/*'], production_patterns: ['src/*'], roadmap: 'r1', plan: 'p1',
  }));
  writeFileSync(join(cwd, 'src/existing.txt'), 'unchanged');

  const settingsManager = sdk.SettingsManager.inMemory();
  const loader = new sdk.DefaultResourceLoader({
    cwd, agentDir, settingsManager,
    additionalExtensionPaths: [fileURLToPath(new URL('../hooks/pi-guardrail.js', import.meta.url))],
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
  });
  await loader.reload();
  const faux = createFauxCore({});
  faux.setResponses([
    fauxAssistantMessage([
      fauxToolCall('write', { path: 'src/blocked.txt', content: 'not written' }, { id: 'blocked-write' }),
      fauxToolCall('edit', { path: '@src/existing.txt', edits: [{ oldText: 'unchanged', newText: 'mutated' }] },
        { id: 'blocked-edit' }),
      fauxToolCall('write', { path: 'allowed.txt', content: 'written' }, { id: 'allowed-write' }),
    ]),
    fauxAssistantMessage('done'),
  ]);
  const { session, extensionsResult } = await sdk.createAgentSession({
    cwd, agentDir, resourceLoader: loader, settingsManager,
    sessionManager: sdk.SessionManager.inMemory(cwd), model: faux.getModel(), tools: ['write', 'edit'],
  });
  t.after(() => session.dispose());
  assert.deepEqual(extensionsResult.errors, []);
  assert.equal(extensionsResult.extensions.length, 1);
  await session.bindExtensions({});
  session.agent.streamFunction = faux.streamSimple;
  await session.agent.prompt('Test deterministic built-in mutations.');
  assert.equal(faux.state.callCount, 2);
  const results = Object.fromEntries(session.agent.state.messages.filter(message => message.role === 'toolResult')
    .map(message => [message.toolCallId, message]));
  for (const id of ['blocked-write', 'blocked-edit']) {
    assert.equal(results[id]?.isError, true);
    assert.match(results[id].content[0].text, /Overdrive: .*approval/);
  }
  assert.equal(results['allowed-write']?.isError, false);
  assert.equal(existsSync(join(cwd, 'src/blocked.txt')), false);
  assert.equal(readFileSync(join(cwd, 'src/existing.txt'), 'utf8'), 'unchanged');
  assert.equal(readFileSync(join(cwd, 'allowed.txt'), 'utf8'), 'written');
});
