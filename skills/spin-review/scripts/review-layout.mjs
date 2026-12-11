import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {reviewJson, sha256} from '../../overdrive/scripts/repo-evidence.mjs';
import {directories, directFile, writeReview} from '../../overdrive/scripts/render-review.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';
import {CARD_HEIGHT, CARD_WIDTH, GRAPH_TABS, graphView, LAYOUT_OPTIONS} from '../lib/graph-model.mjs';

const cachePath = '.hamon/review/layouts';
const maxCacheBytes = 4 * 1024 * 1024;
const layoutPolicy = {version: 1, engine: 'elkjs@0.9.3', width: CARD_WIDTH, height: CARD_HEIGHT, options: LAYOUT_OPTIONS};
const maxNodes = 1000;
const maxEdges = 4000;
const maxJobs = 16;
const jobTimeout = 12000;
const maxCanvas = 1_000_000;

export const reviewArtifactDigest = artifact => sha256(reviewJson(artifact));

function layoutGraph(digest, model) {
  const nodes = model.nodes.map(node => node.id);
  const edges = model.edges.map(({id, from, to, label, kind}) => ({id, from, to, label, kind}));
  const serialized = reviewJson({digest, nodes, edges, layoutPolicy});
  if (Buffer.byteLength(serialized) > maxCacheBytes) throw new Error('Map exceeds the layout preparation size limit.');
  const key = sha256(serialized);
  return {key, digest, nodes, edges};
}

function validGraph({nodes, edges}) {
  return nodes.length <= maxNodes && edges.length <= maxEdges &&
    new Set(nodes).size === nodes.length && nodes.every(id => typeof id === 'string' && id.length > 0);
}

const positiveSize = n => Number.isFinite(n) && n > 0 && n <= maxCanvas;
const bounded = (n, max) => Number.isFinite(n) && n >= 0 && n <= max;
const number = '[-+]?(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)(?:[eE][-+]?[0-9]+)?';
const pair = `(${number}),(${number})`;
const pathStep = new RegExp(`[ML]${pair}|Q${pair} ${pair}`, 'gy');
const geometryTolerance = 0.001;

function onBoundary([x, y], box) {
  const horizontal = x >= box.x - geometryTolerance && x <= box.x + box.width + geometryTolerance;
  const vertical = y >= box.y - geometryTolerance && y <= box.y + box.height + geometryTolerance;
  const near = (a, b) => Math.abs(a - b) <= geometryTolerance;
  return horizontal && vertical &&
    (near(x, box.x) || near(x, box.x + box.width) || near(y, box.y) || near(y, box.y + box.height));
}

function validPath(path, width, height, source, target) {
  if (typeof path !== 'string' || path.length > 65536 || path[0] !== 'M') return false;
  let offset = 0;
  let steps = 0;
  let end = [];
  for (const step of path.matchAll(pathStep)) {
    if (steps > 0 && step[0][0] === 'M') return false;
    const points = step.slice(1).filter(value => value !== undefined).map(Number);
    if (!points.every((n, i) => bounded(n, (i % 2 ? height : width) + geometryTolerance))) return false;
    end = points.slice(-2);
    if (steps === 0 && !onBoundary(end, source)) return false;
    offset += step[0].length;
    steps++;
  }
  return offset === path.length && steps >= 2 && onBoundary(end, target);
}

function verifiedLayout(value, {key, digest, nodes, edges}) {
  if (!value || value.key !== key || value.digest !== digest) return undefined;
  const {width, height} = value;
  if (!positiveSize(width) || !positiveSize(height) ||
      !Array.isArray(value.nodes) || value.nodes.length !== nodes.length ||
      !Array.isArray(value.edges) || value.edges.length !== edges.length) return undefined;
  if (!value.nodes.every((box, index) => box && box.id === nodes[index] &&
      box.width === CARD_WIDTH && box.height === CARD_HEIGHT &&
      bounded(box.x, width - CARD_WIDTH) && bounded(box.y, height - CARD_HEIGHT))) return undefined;
  const boxes = new Map(value.nodes.map(box => [box.id, box]));
  if (!value.edges.every((route, index) => route &&
      Object.entries(edges[index]).every(([field, expected]) => route[field] === expected) &&
      validPath(route.path, width, height, boxes.get(route.from), boxes.get(route.to)))) return undefined;
  return {key, digest, width, height,
    nodes: value.nodes.map(({id, x, y, width, height}) => ({id, x, y, width, height})),
    edges: edges.map((edge, index) => ({...edge, path: value.edges[index].path}))};
}

async function readCachedLayout(filename, graph) {
  let handle;
  try {
    handle = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxCacheBytes) return undefined;
    // Limit even a file being concurrently enlarged to the size observed by fstat.
    const bytes = Buffer.alloc(info.size + 1);
    const {bytesRead} = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== info.size) return undefined;
    return verifiedLayout(JSON.parse(bytes.subarray(0, bytesRead).toString('utf8')), graph);
  } catch (error) {
    if (error instanceof SyntaxError || error.code === 'ENOENT') return undefined;
    throw error;
  } finally {
    await handle?.close();
  }
}

let worker;
let active;
let retiring;
const queue = [];
const pending = new Map();

function settle(job, error, layout) {
  clearTimeout(job.timer);
  pending.delete(job.graph.key);
  if (error) job.reject(error);
  else job.resolve(layout);
}

function retire(current, error) {
  if (current !== worker) return;
  worker = undefined;
  if (active) settle(active, error);
  active = undefined;
  retiring = current.terminate().catch(() => {}).finally(() => {
    retiring = undefined;
    dispatch();
  });
}

function createWorker() {
  const current = new Worker(new URL('./layout-worker.mjs', import.meta.url), {execArgv: []});
  current.on('message', result => {
    if (current !== worker || !active) return;
    settle(active, result.error && new Error(result.error), result.layout);
    active = undefined;
    current.unref();
    dispatch();
  });
  current.on('error', error => retire(current, error));
  current.on('exit', () => retire(current, new Error('Map layout worker exited.')));
  return current;
}

function dispatch() {
  if (active || retiring || !queue.length) return;
  active = queue.shift();
  try {
    worker ??= createWorker();
    worker.ref();
    active.timer = setTimeout(() => retire(worker, new Error('Map layout preparation timed out.')), jobTimeout);
    worker.postMessage(active.graph);
  } catch (error) {
    if (worker) retire(worker, error);
    else {
      settle(active, error);
      active = undefined;
      dispatch();
    }
  }
}

function enqueue(graph) {
  if (pending.has(graph.key)) return pending.get(graph.key);
  if (pending.size >= maxJobs) return Promise.reject(new Error('Map layout queue is full. Retry this view.'));
  const promise = new Promise((resolve, reject) => queue.push({graph, resolve, reject}));
  pending.set(graph.key, promise);
  dispatch();
  return promise;
}

export async function closeLayoutWorker() {
  const error = new Error('Map layout worker closed.');
  for (const job of queue.splice(0)) settle(job, error);
  if (worker) retire(worker, error);
  await retiring;
}

export async function prepareReviewLayouts(root, snapshot, {cachedOnly = false} = {}) {
  const digests = {};
  const layouts = {};
  const warnings = [];
  let cache;
  let writable;
  if (root) {
    try { cache = await directories(root, cachePath); }
    catch { warnings.push('Review layout cache is unavailable.'); }
  }

  for (const tab of GRAPH_TABS) {
    for (const artifact of snapshot[tab] ?? []) {
      const id = tab + ':' + artifact.id;
      try {
        const digest = reviewArtifactDigest(artifact);
        digests[id] = digest;
        const graph = layoutGraph(digest, graphView(tab, artifact));
        if (!graph.nodes.length) continue;
        if (!validGraph(graph)) throw new Error('Map exceeds the layout preparation limits or has invalid card identities.');
        // Keep a single cache file for each saved revision ID, even if its review metadata changes.
        const filename = sha256(id) + '.json';
        if (cache) {
          try {
            const layout = await readCachedLayout(join(cache, filename), graph);
            if (layout) {
              layouts[id] = layout;
              continue;
            }
          } catch { warnings.push(`${tab} · ${artifact.id} · Layout cache could not be read.`); }
        }
        if (cachedOnly) throw new Error('Prepared geometry is missing. Run Review refresh or open in live review.');
        const computed = verifiedLayout(await enqueue(graph), graph);
        if (!computed) throw new Error('Map preparation returned incomplete geometry.');
        layouts[id] = computed;
        if (root && writable !== false) {
          try {
            if (writable === undefined) {
              await requireWritableWorkspace(root);
              writable = true;
            }
            cache = await directories(root, cachePath, true);
            const path = join(cache, filename);
            const json = reviewJson(computed);
            if (Buffer.byteLength(json) > maxCacheBytes) throw new Error('Map is too large for the layout cache.');
            await directFile(path);
            await writeReview(path, json, {replace:true});
          } catch {
            writable = false;
            warnings.push(`${tab} · ${artifact.id} · Prepared geometry could not be cached.`);
          }
        }
      } catch (error) {
        warnings.push(`${tab} · ${artifact.id} · ${error.message} Showing a readable map without prepared geometry.`);
      }
    }
  }
  return {schemaVersion:1, digests, layouts, warnings};
}
