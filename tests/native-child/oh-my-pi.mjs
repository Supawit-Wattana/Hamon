import { runQualification } from './pi.mjs';
export const qualify = (options) => runQualification(options, 'oh-my-pi');

import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function admitRead({
  options,
  report,
  assignment,
  resources,
  event,
  content,
  result,
  request,
  rawPaths,
}) {
  const { sourceRoot, outputDir } = options;
  const api = await import(
    pathToFileURL(
      join(sourceRoot, 'skills/spin/scripts/delegation-capabilities.mjs'),
    )
  );
  const root = realpathSync(join(outputDir, 'project'));
  const put = (path, value) => {
    const bytes = Buffer.isBuffer(value)
      ? value
      : JSON.stringify(value, null, 2);
    writeFileSync(join(root, path), bytes);
    return { path, sha256: digest(bytes) };
  };
  const path = 'assigned/SKILL.md';
  if (readFileSync(join(root, path), 'utf8') !== content)
    throw Error('Child read did not return the exact assigned bytes');
  const raw = rawPaths.map((path, i) =>
    put('native-' + i + '.raw', readFileSync(join(outputDir, path))),
  );
  const { route, executor } = assignment;
  const definitions = [
    put(
      'worker-definition.md',
      readFileSync(join(outputDir, 'agent/agents/inspector.md')),
    ),
  ];
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const registration = {
    id: 'omp-qualification',
    purpose: 'native',
    worktree: root,
    route,
    executor,
    definitionPaths: definitions.map((d) => d.path),
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
  };
  const collector = await api.registerCollector(
    root,
    registration,
    api.previewCollector(root, registration).preview,
  );
  const links = {
    launchRequestId: report.runId,
    nativeHandle: event.agent.id,
    attemptId: report.runId,
    assignmentSha256: assignment.sha256,
    contextSha256: assignment.contextSha256,
  };
  const capture = {
    ...links,
    worktree: root,
    role: assignment.role,
    route,
    executor,
    event,
    definitions,
    tools: event.tools,
    actions: ['read'],
    launchReceipt: put('launch.json', {
      ...links,
      sessionId: event.sessionId,
      agentId: event.agent.id,
      raw,
    }),
    permissionsReceipt: put('permissions.json', {
      worktree: root,
      event,
      source: 'child-effective-tools',
      request,
      raw,
    }),
    instructions: resources.map(({ item, content }, i) => ({
      name: item.name,
      sha256: item.sha256,
      exposure: put('exposure-' + i + '.json', {
        event,
        content,
        source: 'provider-instructions',
        request,
        raw,
      }),
    })),
    resultReceipt: put('result.json', { ...links, result, raw }),
  };
  put('assignment.json', assignment);
  const ref = put('capture.json', capture);
  const observation = await api.recordCapabilityObservation(root, {
    status: 'observed-native',
    capture: ref,
    collector,
    signature: sign(
      null,
      readFileSync(join(root, ref.path)),
      privateKey,
    ).toString('base64'),
  });
  put('observation-reference.json', observation);
  const check = {
    attemptId: links.attemptId,
    nativeHandle: links.nativeHandle,
    launchRequestId: links.launchRequestId,
    resultSha256: digest(JSON.stringify(result)),
  };
  const admitted = {};
  for (const action of ['ready', 'result'])
    admitted[action] = await api.validateCapabilities(
      root,
      assignment,
      observation,
      { ...check, action },
    );
  put('admitted.json', admitted);
  const mismatches = [];
  for (const [field, a, checkOverride] of [
    ['actor', assignment, { nativeHandle: 'wrong' }],
    ['assignment', { ...assignment, sha256: digest('wrong') }, {}],
    ['result', assignment, { resultSha256: digest('wrong') }],
  ]) {
    try {
      await api.validateCapabilities(root, a, observation, {
        ...check,
        ...checkOverride,
        action: 'result',
      });
    } catch (error) {
      mismatches.push({ field, reason: error.message });
      continue;
    }
    throw Error('Incorrect ' + field + ' admitted');
  }
  return put('mismatches.json', mismatches);
}
