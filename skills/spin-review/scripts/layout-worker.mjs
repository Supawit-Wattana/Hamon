import {parentPort} from 'node:worker_threads';
import ELK from '../assets/vendor/elk.bundled.js';
import {CARD_HEIGHT, CARD_WIDTH, LAYOUT_OPTIONS} from '../lib/graph-model.mjs';

// Copyright (c) 2026 Hayden Smith. Rounded paths adapted from Floorplan 0.11.0.
function roundedPath(points, radius = 14) {
  let path = `M${points[0].x},${points[0].y}`;
  for (let index = 1; index < points.length - 1; index++) {
    const [before, middle, after] = points.slice(index - 1, index + 2);
    const first = Math.hypot(middle.x - before.x, middle.y - before.y);
    const second = Math.hypot(after.x - middle.x, after.y - middle.y);
    const corner = Math.min(radius, first / 2, second / 2);
    if (!corner) {
      path += `L${middle.x},${middle.y}`;
      continue;
    }
    const x1 = middle.x + (before.x - middle.x) * corner / first;
    const y1 = middle.y + (before.y - middle.y) * corner / first;
    const x2 = middle.x + (after.x - middle.x) * corner / second;
    const y2 = middle.y + (after.y - middle.y) * corner / second;
    path += `L${x1},${y1}Q${middle.x},${middle.y} ${x2},${y2}`;
  }
  const end = points.at(-1);
  return path + `L${end.x},${end.y}`;
}

const elk = new ELK();

async function prepare({key, digest, nodes, edges}) {
  // Keep ELK identifiers local. Workspace IDs can contain delimiters or match ELK's root ID.
  const children = nodes.map((_, i) => ({id: 'node-' + i, width: CARD_WIDTH, height: CARD_HEIGHT}));
  const nodeIds = new Map(nodes.map((id, i) => [id, children[i].id]));
  const links = edges.map(({from, to}, i) => ({
    id: 'edge-' + i, sources: [nodeIds.get(from)], targets: [nodeIds.get(to)],
  }));
  const result = await elk.layout({id: 'review-layout', children, edges: links, layoutOptions: LAYOUT_OPTIONS});
  const boxes = new Map(result.children.map(box => [box.id, box]));
  const routes = new Map((result.edges ?? []).map(edge => [edge.id, edge]));
  return {
    key, digest, width: result.width, height: result.height,
    nodes: nodes.map((id, i) => {
      const {x, y, width, height} = boxes.get(children[i].id);
      return {id, x, y, width, height};
    }),
    edges: edges.map((edge, i) => {
      const section = routes.get(links[i].id)?.sections?.[0];
      if (!section) throw new Error('A visible connection received no route.');
      return {...edge, path: roundedPath([section.startPoint, ...(section.bendPoints ?? []), section.endPoint])};
    }),
  };
}

parentPort.on('message', async graph => {
  try { parentPort.postMessage({layout: await prepare(graph)}); }
  catch (error) { parentPort.postMessage({error: error.message}); }
});
