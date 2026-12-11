import {storageRelative, workspaceJoin} from './workspace-paths.mjs';
import { join } from 'node:path';
import { git, reviewedPlanDocument } from './evidence.mjs';
import { directories, directFile, writeReview } from './render-review.mjs';

const directory = '.hamon/review/handoff';
const line = value => String(value).replace(/[\r\n]+/g, ' ').replace(/[\\`*_[\]<>]/g, '\\$&');

export async function writeHandoffReport(root, task, record, {approved, pendingChecks = [], finalDecisionBy, handoff}) {
  const path = storageRelative(root, `${directory}/${task.id}.md`);
  try { git(root, 'check-ignore', '--quiet', '--', path); }
  catch (error) {
    if (error.status !== 1) throw error;
    throw new Error(`The local handoff report must be ignored by Git: ${path}. Check the workspace ignore rules.`);
  }
  await directories(root, directory, true);
  await directFile(workspaceJoin(root, path));
  const {roadmap, plan, quality} = record;
  const checks = quality.checks.map(id => `- ${line(id)} — ${pendingChecks.includes(id) ? 'Pending hosted check' : 'Passed'}`);
  const content = [
    `# Handoff for ${task.id}`, '',
    `- Status — ${handoff ? 'Verified' : 'Ready for handoff'}`,
    `- Roadmap — ${line(roadmap.id)} (${roadmap.source.sha256})`,
    `- Plan — ${line(plan.id)} (${plan.source.sha256})`,
    `- Approved terms — ${plan.approval.termsSha256}`,
    `- Candidate — ${task.candidate}`,
    `- Endpoint — ${line(plan.endpoint)}`,
    ...(task.commit ? [`- Commit — ${task.commit}`] : []),
    ...(handoff?.reference ? [`- Verified reference — ${line(handoff.reference)}`] : []),
    '', '## Acceptance criteria', '', ...approved.acceptance.map(item => `- ${line(item)}`),
    '', '## Verification', '', ...(checks.length ? checks : ['No named checks were required.']),
    ...(finalDecisionBy ? [`- Final Quality decision — Pending from ${line(finalDecisionBy)}`] : []),
    '', '## Approved plan', '', reviewedPlanDocument(root, task.id, plan).trim(),
    ...(task.next ? ['', '## Next action', '', line(task.next), ...(task.owner ? [`Owner — ${line(task.owner)}`] : [])] : []),
    '',
  ];
  await writeReview(workspaceJoin(root, path), content.join('\n'), {replace: true});
  return path;
}
