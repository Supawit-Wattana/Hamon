import { readFile } from 'node:fs/promises';
import { embeddedSnapshot, readRepoFile, reviewJson } from '../../overdrive/scripts/evidence.mjs';

export const workspaceReviewPath = '.hamon/review/index.html';

const markers = [
  ['review-data', '__SPIN_REVIEW_DATA__'],
  ['review-presentation', '__SPIN_REVIEW_PRESENTATION__'],
];
const encodeJson = data => reviewJson(data).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');

function checkTemplate(html) {
  const invalid = () => new Error('Incompatible spin-review/assets/review-app.html. Rebuild the installed review template.');
  if (!/<html\s[^>]*\bdata-renderer="svelte"/.test(html) ||
      html.split('</head>').length !== 2 || html.split('</body>').length !== 2) throw invalid();
  for (const [id, marker] of markers) {
    const scripts = [...html.matchAll(/<script\b([^>]*)>([^<]*)<\/script>/g)]
      .filter(([, attributes]) => new RegExp(`(?:^|\\s)id="${id}"(?:\\s|$)`).test(attributes));
    if (scripts.length !== 1 || scripts[0][2].trim() !== marker || html.split(marker).length !== 2 ||
        !/(?:^|\s)type="application\/json"(?:\s|$)/.test(scripts[0][1])) throw invalid();
    // Keep the exact opening tag used by installed embeddedSnapshot readers.
    html = html.replace(scripts[0][0], `<script type="application/json" id="${id}">${marker}</script>`);
  }
  return html;
}

function practiceBoot({markup, script}) {
  const maintainedScript = script.replace(/<(?=\/script)/gi, '\\x3c');
  return `
<template id="spin-review-practice">${markup}</template>
<script>
document.addEventListener('DOMContentLoaded', () => {
  const practice = document.getElementById('spin-review-practice');
  const review = document.getElementById('overdrive-review') || document.getElementById('app');
  (review.querySelector('[data-part="practice"]') || review).append(practice.content.cloneNode(true));
  const jump = document.createElement('button');
  jump.id = 'ov-practice-jump';
  jump.type = 'button';
  jump.className = 'ov-practice-badge ov-icon-label';
  jump.textContent = 'Practice';
  const badge = review.querySelector('[data-part="practice-badge"]');
  if (badge) badge.append(jump);
  else document.getElementById('quality-practice').before(jump);
  ${maintainedScript}
}, {once:true});
</script>`;
}

export async function loadReviewPage({practice, live} = {}) {
  const asset = name => readFile(new URL('../assets/' + name, import.meta.url), 'utf8');
  const [html, floorplanLicense, elkLicense] = await Promise.all([
    asset('review-app.html').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      throw new Error('Missing compiled spin-review/assets/review-app.html. Reinstall or rebuild the review bundle.');
    }),
    asset('vendor/floorplan-LICENSE.txt'), asset('vendor/elkjs-LICENSE.md'),
  ]);
  const template = checkTemplate(html);
  const notices = [
    'Floorplan 0.11.0 viewer source: https://github.com/haydenschmitty/floorplan/blob/94f81b463b7617e06d873ac71323ce71644c8399/skills/floorplan/assets/viewer.html',
    floorplanLicense, 'Unmodified elkjs 0.9.3 source: https://github.com/kieler/elkjs/tree/v0.9.3', elkLicense,
  ].join('\n').replaceAll('-->', '-- >');
  const session = practice ? undefined : live;
  const token = session?.token;
  const liveHead = typeof token === 'string' && /^[0-9a-f]{64}$/.test(token) ?
    '<meta name="spin-review-token" content="'+token+'"><meta name="spin-review-state" content="state.json">' +
    '<meta name="overdrive-live-changes" content="changes.json"><meta name="overdrive-live-file-diff" content="file-diff.json">' : '';
  const practiceHead = practice ? '<style>' + practice.style.replace(/<(?=\/style)/gi, '\\3c ') + '</style>' : '';
  const practiceBody = practice ? practiceBoot(practice) : '';

  const render = (data, presentation) => {
    const {digests = {}, layouts = {}, warnings = [], generatedAt = new Date().toISOString()} = presentation ?? {};
    const metadata = {schemaVersion:1, digests, layouts, warnings, generatedAt, ...(session ? {live:session} : {})};
    const content = {
      __SPIN_REVIEW_DATA__: encodeJson(data),
      __SPIN_REVIEW_PRESENTATION__: encodeJson(metadata),
      '<title>Hamon Review</title>': practice ? '<title>Hamon Overdrive · Quality practice</title>' : '<title>Hamon Review</title>',
      '</head>': `<!--\n${notices}\n-->\n${liveHead}${practiceHead}</head>`,
      '</body>': practiceBody + '</body>',
    };
    return template.replace(/__SPIN_REVIEW_(?:DATA|PRESENTATION)__|<title>Hamon Review<\/title>|<\/head>|<\/body>/g,
      marker => content[marker]);
  };
  render.assets = new Map();
  return render;
}

export function readWorkspaceReview(root) {
  return embeddedSnapshot(readRepoFile(root, workspaceReviewPath), 'review-data');
}

export function inspectReviewItems(root, ...items) {
  let page;
  try { page = readWorkspaceReview(root); }
  catch { /* A projection can be absent while the cited sources remain valid. */ }
  const auditWarnings = [];
  for (const {tab, label, fields} of items) {
    const snapshots = page?.[tab];
    if (Array.isArray(snapshots) && snapshots.some(snapshot => snapshot &&
        Object.entries(fields).every(([field, value]) => snapshot[field] === value))) continue;
    auditWarnings.push('Review UI is missing the current ' + label + '. Refresh ' + workspaceReviewPath +
      ' and open #' + tab + '?revision=' + encodeURIComponent(fields.id));
  }
  return {page, auditWarnings};
}

// Use only when producing or inspecting the viewer is the requested action.
export function requireReviewItems(root, ...items) {
  const {page, auditWarnings} = inspectReviewItems(root, ...items);
  if (auditWarnings.length) throw new Error(auditWarnings.join('; '));
  return page;
}

export async function auditOperation(label, operation) {
  try { return {value: await operation()}; }
  catch (error) { return {auditWarnings: [label + ': ' + error.message]}; }
}

export function frozenReviewItem(tab, label, {path, sha256}, fields = {}) {
  return {tab, label, fields: {id: path, artifact: path + ' · ' + sha256, ...fields}};
}
