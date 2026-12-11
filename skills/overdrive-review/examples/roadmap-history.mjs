import {workspaceJoin} from '../../overdrive/scripts/workspace-paths.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { proof, sha256 } from '../../overdrive/scripts/evidence.mjs';

const [parent, ...extra] = process.argv.slice(2);
if (!parent || extra.length) throw new Error('Usage: node roadmap-history.mjs <existing-scratch-directory>');
const root = mkdtempSync(join(resolve(parent), 'roadmap-review-example-'));
const build = fileURLToPath(new URL('../scripts/build-roadmap.mjs', import.meta.url));
const source = '.hamon/delivery/roadmap.md';
const scratch = '.hamon/scratch';
mkdirSync(workspaceJoin(root, scratch), {recursive: true});

const title = 'Filtered report CSV export example';
const withShortHash = (prefix, key) => `${prefix}-${sha256(key).slice(0, 12).toUpperCase()}`;
const stream = withShortHash('REPORTS', 'reports');
const taskId = withShortHash('REPORT-CSV-EXPORT', 'report-csv-export');
const scope = {in: ['Export filtered rows to CSV'], out: ['Scheduled exports']};
const git = {state: 'proposed', endpoint: 'Local commit'};
const approve = {title: 'Approve the task plan', applies: taskId,
  pass: 'The human approves the exact plan, test cases, and Git endpoint.',
  evidence: 'Versioned plan and human approval', decider: 'Human reviewer', onFail: 'Revise the plan.'};
const criteria = ['Export only rows matching the filters.', 'Include column headers.',
  'Return only headers when no rows match.', 'Quote any field containing a comma.'];

let history = '';
for (const [prefix, summary, count] of [
  ['R8', 'Export filtered rows with headers.', 2],
  ['R9', 'Define the empty-result behavior.', 3],
  ['R10', 'Add the comma-escaping scenario.', 4],
]) {
  const version = withShortHash(prefix, `reports:${prefix}`);
  const begin = `<!-- roadmap:${version}:start -->`;
  const end = `<!-- roadmap:${version}:end -->`;
  const acceptance = criteria.slice(0, count);
  const task = {id: taskId, title: 'Report CSV export', summary: scope.in[0], owner: 'Delivery team',
    priority: 'Normal', status: 'ready', dependencies: [], acceptance};
  const quality = {title: 'Verify the CSV export scenarios', applies: taskId,
    pass: `${count}/${count} approved CSV export scenarios passing`,
    evidence: 'Run the CSV export suite on the exact candidate with the approved fixtures.',
    decider: 'Delivery reviewer', onFail: 'Return defects to implementation. Keep Quality open for missing evidence.'};

  const model = {title, summary, version, scope, state: 'proposed', git,
    next: `Review ${version} and its gate rules.`, decisions: [],
    tasks: [task], gates: {approve: [approve], quality: [quality]}};

  const rules = [approve, quality].map(rule => [
    `### ${rule.title}`, `Applies to ${rule.applies}.`, `Pass condition — ${rule.pass}`,
    `Evidence — ${rule.evidence}`, `Decider — ${rule.decider}`, `If unmet — ${rule.onFail}`,
  ].join('\n\n')).join('\n\n');
  const section = [begin, `## ${version}`, `${summary} Draft for Roadmap Review.`,
    `Included scope is ${scope.in[0]}. Excluded scope is ${scope.out[0]}.`, `Proposed Git endpoint is ${git.endpoint}.`,
    `### ${task.id} · ${task.title}`, `Owner is ${task.owner}. Priority is ${task.priority}. The task is ready with no prerequisites.`,
    acceptance.map(item => `- ${item}`).join('\n'), rules,
    '```mermaid\nflowchart LR\n  Plan --> Approve{Approve}\n  Approve -- Pass --> Implement[Implement with TDD]\n' +
      '  Approve -- Revise --> Plan\n  Implement --> Quality{Quality}\n  Quality -- Pass --> Commit[Local commit]\n' +
      '  Quality -- Fix --> Implement\n```',
    '```overdrive-roadmap\n' + JSON.stringify(model, null, 2) + '\n```', end].join('\n\n');
  history = section + '\n\n' + history;
  writeFileSync(workspaceJoin(root, source), `# ${title}\n\n${history}`);

  const input = `${scratch}/${version}.json`;
  const output = `.hamon/delivery/roadmaps/${stream}/${version}/index.html`;
  writeFileSync(workspaceJoin(root, input), JSON.stringify({sourceProof: proof(root, source, begin, end)}, null, 2) + '\n');
  execFileSync(process.execPath, [build, input, output], {cwd: root});
}

console.log(`${pathToFileURL(workspaceJoin(root, '.hamon/review/index.html')).href}#roadmap`);
