export const GRAPH_TABS = Object.freeze(['roadmap', 'design', 'architecture', 'infrastructure']);
export const CARD_WIDTH = 208;
export const CARD_HEIGHT = 144;
export const LAYOUT_OPTIONS = Object.freeze({
  'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.spacing.nodeNodeBetweenLayers': '130', 'elk.spacing.nodeNode': '32',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '8', 'elk.spacing.edgeEdge': '8',
  'elk.layered.spacing.edgeNodeBetweenLayers': '24',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.thoroughness': '12', 'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '80', 'elk.padding': '[top=32,left=32,bottom=32,right=32]',
});

const designTracks = [['system', 'System Design'], ['frontend', 'Frontend'], ['backend', 'Backend']];
const testTypeLabels = {unit: 'Unit', integration: 'Integration', regression: 'Regression', e2e: 'E2E'};
const rowsText = rows => rows.filter(([, value]) => value).map(([label, value]) => label + ' · ' + value);

function testTypes(item, layer) {
  const types = item.types ?? [];
  if (types.some(type => type !== 'regression')) return types;
  const key = layer?.toLowerCase().replace(/[\s_-]+/g, '');
  const inherited = key === 'endtoend' ? 'e2e' : key;
  return Object.hasOwn(testTypeLabels, inherited) ? [...new Set([inherited, ...types])] : types;
}

function designFields(snapshot) {
  const fields = {};
  for (const [key, label] of designTracks) {
    for (const [name, value] of Object.entries(snapshot[key]?.fields ?? {})) fields[label + ' · ' + name] = value;
  }
  const flows = snapshot.system?.flows ?? [];
  if (flows.length) fields['System walkthroughs'] = flows.map(flow =>
    flow.name + ' · ' + flow.steps?.join(' → ') + '\n' + flow.connections?.join(' · ')).join('\n\n');
  if (snapshot.traceability?.length) fields['Design traceability'] = snapshot.traceability.map(row =>
    [row.criterion, row.node + ' · ' + row.check, 'Quality rule · ' + row.qualityRule,
      ...rowsText([['Planned case IDs', row.testCases?.join(', ')],
        ['Planned scenario IDs', row.testScenarios?.join(', ')]])].join('\n')).join('\n\n');
  for (const suite of snapshot.testSuites ?? []) {
    const entries = [['Scenario', suite.scenarios], ['Case', suite.cases]].flatMap(([kind, items]) =>
      (items ?? []).flatMap(item => [
        '', kind + ' · ' + item.id + ' · ' + item.name,
        ...rowsText([['Type', testTypes(item, suite.layer).map(type => testTypeLabels[type]).join(', ')],
          ['Setup', item.setup], ['Action', item.action], ['Expected result', item.expected],
          ['Linked cases', item.cases?.join(', ')]]),
      ]));
    fields['Test suite · ' + suite.id] = [suite.name,
      ...rowsText([['Layer', suite.layer], ['Shared setup', suite.setup], ['Verifier', suite.verifier]]), ...entries].join('\n');
  }
  for (const decision of snapshot.architectureDecisions ?? []) {
    fields['Architecture decision · ' + decision.id] = [decision.title,
      ...rowsText([['Owner', decision.owner], ['Choice', decision.choice], ['Context', decision.context],
        ['Rationale', decision.rationale], ['Tradeoff', decision.tradeoff], ['Components', decision.components?.join(', ')],
        ['Verification', decision.verification?.map(({node, check}) => node + ' · ' + check).join('\n')],
        ['Alternatives', decision.alternatives?.map(({choice, reason}) => choice + ' · ' + reason).join('\n')],
        ['Revisit when', decision.revisit],
        ['Supersedes', decision.supersedes && decision.supersedes.id + ' · ' + decision.supersedes.artifact?.path],
      ])].join('\n');
  }
  return fields;
}

export function designView(snapshot) {
  const {system, ...revision} = snapshot;
  const hasSystemMap = Boolean(system?.nodes?.length);
  const decisionsByNode = new Map();
  for (const decision of snapshot.architectureDecisions ?? []) {
    for (const id of decision.components ?? []) {
      if (!decisionsByNode.has(id)) decisionsByNode.set(id, []);
      decisionsByNode.get(id).push(decision);
    }
  }
  const nodes = hasSystemMap ? system.nodes.map(node => decisionsByNode.has(node.id) ?
    {...node, architectureDecisions: decisionsByNode.get(node.id)} : node) : [];
  const edges = hasSystemMap ? [...(system.edges ?? [])] : [];
  const designDecisions = [];
  for (const [key, label] of designTracks) {
    const track = snapshot[key];
    designDecisions.push(...(track?.designDecisions ?? []).map(decision => ({...decision, discipline: label})));
    if (!hasSystemMap && key !== 'system') {
      const id = value => key + ':' + value;
      nodes.push(...(track?.nodes ?? []).map(node => ({...node, id: id(node.id), discipline: key})));
      edges.push(...(track?.edges ?? []).map(edge => ({...edge, from: id(edge.from), to: id(edge.to)})));
    }
  }
  return {...revision, nodes, edges, fields: designFields(snapshot), designDecisions, hasSystemMap, designFlows: system?.flows ?? []};
}

function architectureEdges(nodes) {
  const edges = new Map();
  const connected = new Set();
  for (const node of nodes) {
    for (const {from, to, label, confidence} of node.relationships ?? []) {
      edges.set(JSON.stringify([from, to, label, confidence]), {from, to, label, kind: confidence});
      connected.add(JSON.stringify([from, to]));
    }
  }
  for (const {id, component} of nodes) {
    if (component && !connected.has(JSON.stringify([component, id]))) {
      edges.set(JSON.stringify([component, id, 'contains']), {from: component, to: id, label: 'Contains', kind: 'contains'});
    }
  }
  return [...edges.values()];
}

export function graphView(tab, artifact) {
  const view = tab === 'design' && !Object.hasOwn(artifact, 'hasSystemMap') ? designView(artifact) : artifact;
  const nodes = view.nodes ?? [];
  const visible = new Set(nodes.map(node => node.id));
  const sourceEdges = view.edges ? view.edges.map(edge => ({...edge, kind: 'relationship'})) :
    tab === 'architecture' ? architectureEdges(nodes) :
      nodes.flatMap(node => (node.dependencies ?? []).map(from => ({
        from, to: node.id, label: tab === 'roadmap' ? 'Prerequisite for' : 'Required by', kind: 'dependency',
      })));
  const occurrences = new Map();
  const edges = sourceEdges.filter(({from, to}) => visible.has(from) && visible.has(to)).map(edge => {
    const label = edge.label ?? '';
    const kind = edge.kind ?? 'relationship';
    const identity = JSON.stringify([edge.from, edge.to, label, kind]);
    const ordinal = occurrences.get(identity) ?? 0;
    occurrences.set(identity, ordinal + 1);
    return {...edge, label, kind, id: identity + ':' + ordinal};
  });
  return {nodes, edges};
}

// The grid is deterministic for snapshots without prepared geometry and local imports.
export function fallbackLayout(nodes, edges) {
  const columns = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(nodes.length))));
  const gap = 52;
  const pad = 32;
  const width = columns * (CARD_WIDTH + gap) - gap + 2 * pad;
  const height = Math.max(1, Math.ceil(nodes.length / columns)) * (CARD_HEIGHT + gap) - gap + 2 * pad;
  const boxes = nodes.map(({id}, index) => ({
    id, x: pad + index % columns * (CARD_WIDTH + gap),
    y: pad + Math.floor(index / columns) * (CARD_HEIGHT + gap), width: CARD_WIDTH, height: CARD_HEIGHT,
  }));
  const byId = new Map(boxes.map(box => [box.id, box]));
  const routes = edges.flatMap(edge => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) return [];
    const x = from.x + from.width;
    const y = from.y + from.height / 2;
    const targetY = to.y + to.height / 2;
    let path;
    if (from === to) {
      path = `M${x},${y}H${x + 16}V${from.y - 16}H${from.x + from.width / 2}V${from.y}`;
    } else if (from.x === to.x) {
      const sourceY = from.y < to.y ? from.y + from.height : from.y;
      const targetY = from.y < to.y ? to.y : to.y + to.height;
      path = `M${from.x + from.width / 2},${sourceY}V${targetY}`;
    } else {
      const ahead = from.x < to.x;
      const startX = ahead ? x : from.x;
      const targetX = ahead ? to.x : to.x + to.width;
      const middleX = (startX + targetX) / 2;
      path = `M${startX},${y}H${middleX}V${targetY}H${targetX}`;
    }
    return [{...edge, path}];
  });
  return {width, height, nodes: boxes, edges: routes};
}
