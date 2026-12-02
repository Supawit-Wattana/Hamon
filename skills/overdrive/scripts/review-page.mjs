import { embeddedSnapshot, readRepoFile } from './evidence.mjs';

export const workspaceReviewPath = '.overdrive/review/index.html';

export function readWorkspaceReview(root) {
  return embeddedSnapshot(readRepoFile(root, workspaceReviewPath), 'review-data');
}

export function requireReviewItems(root, ...items) {
  let page;
  try { page = readWorkspaceReview(root); }
  catch { /* Report the required tab and revision even if the page is missing or malformed. */ }
  for (const {tab, label, fields} of items) {
    const snapshots = page?.[tab];
    if (Array.isArray(snapshots) && snapshots.some(snapshot => snapshot &&
        Object.entries(fields).every(([field, value]) => snapshot[field] === value))) continue;
    throw new Error('Review UI is missing the current ' + label + '. Refresh ' + workspaceReviewPath +
      ' and open #' + tab + '?revision=' + encodeURIComponent(fields.id));
  }
  return page;
}

export function frozenReviewItem(tab, label, {path, sha256}, fields = {}) {
  return {tab, label, fields: {id: path, artifact: path + ' · ' + sha256, ...fields}};
}
