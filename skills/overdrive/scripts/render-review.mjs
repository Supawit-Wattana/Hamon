import { link, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { repoPath, reviewJson } from './evidence.mjs';
import {storageRelative,resolveStorageAbsolute,assertStorageWritable} from './workspace-paths.mjs';

export { reviewJson } from './evidence.mjs';

export async function directories(root, path, create = false) {
  if(create)assertStorageWritable(root);
  path=storageRelative(root,path);
  let current = root;
  for (const segment of repoPath(path).split('/')) {
    current = join(current, segment);
    if (create) { assertStorageWritable(root); await mkdir(current).catch(error => { if (error.code !== 'EEXIST') throw error; }); }
    const stat = await lstat(current).catch(error => {
      if (!create && error.code === 'ENOENT') return null;
      throw error;
    });
    if (!stat) return null;
    if (!stat.isDirectory()) throw new Error('Expected a direct workspace directory: ' + current);
  }
  return current;
}

export async function entries(path) {
  return path ? readdir(path, {withFileTypes: true}) : [];
}

export async function evidenceEntries(root, path, warnings) {
  try {
    return await entries(await directories(root, path));
  } catch (error) {
    if (!warnings) throw error;
    warnings.push('Unreadable evidence directory: ' + path);
    return [];
  }
}

export async function directFile(path) {
  path=resolveStorageAbsolute(path);
  const stat = await lstat(path).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (stat && !stat.isFile()) throw new Error('Expected a direct review file: ' + path);
  return stat;
}

export async function renderReview(template, dataMarker, data, output) {
  const [html, style, graph] = await Promise.all([
    readFile(template, 'utf8'),
    readFile(new URL('../assets/review.css', import.meta.url), 'utf8'),
    readFile(new URL('../assets/review-graph.js', import.meta.url), 'utf8'),
  ]);
  // Replacements are performed in one pass so payload text cannot introduce a template marker.
  const parts = new Map([
    ['<!-- REVIEW_STYLE -->', style],
    ['<!-- REVIEW_GRAPH -->', graph],
    [dataMarker, reviewJson(data)],
  ]);
  const seen = new Set();
  const rendered = html.replace(/<!-- [A-Z_]+ -->/g, marker => {
    if (!parts.has(marker)) return marker;
    if (seen.has(marker)) throw new Error('Duplicate review template marker: ' + marker);
    seen.add(marker);
    return parts.get(marker);
  });
  if (seen.size !== parts.size) throw new Error('Incomplete review template');
  return writeReview(output, rendered);
}

export async function writeReview(output, rendered, {replace = false, equivalent} = {}) {
  output=resolveStorageAbsolute(output);
  const parent = dirname(output);
  await mkdir(parent, {recursive: true});
  const temporary = await mkdtemp(join(parent, '.review-'));
  try {
    const file = join(temporary, 'index.html');
    await writeFile(file, rendered, 'utf8');
    if (replace) {
      resolveStorageAbsolute(output);
      await rename(file, output);
      return 'Rendered';
    }
    try {
      resolveStorageAbsolute(output);
      await link(file, output);
      return 'Rendered';
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const existing = await readFile(output, 'utf8');
      if (existing === rendered || equivalent?.(existing)) return 'Reused';
      throw new Error('A different snapshot already exists at ' + output + '. Choose a new review path.');
    }
  } finally {
    await rm(temporary, {recursive: true, force: true});
  }
}
