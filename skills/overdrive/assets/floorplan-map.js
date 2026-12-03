/* Map layout, rounded edges, and camera adapted from Floorplan 0.11.0.
 * Copyright (c) 2026 Hayden Smith. See vendor/floorplan-LICENSE.txt.
 */

function roundedMapPath(points, radius = 14) {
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

function createFloorplanMap(host, tools) {
  const make = (tag, className) => Object.assign(document.createElement(tag), {className});
  function svg(tag, attributes, parent) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    parent?.append(node);
    return node;
  }
  const controls = Object.fromEntries([...tools.querySelectorAll('[data-map-control]')]
    .map(control => [control.dataset.mapControl, control]));
  const readout = tools.querySelector('[data-map-zoom]');
  let current;
  let elk;

  function clear() {
    if (current) {
      current.dispose();
      host.replaceChildren();
    }
    current = undefined;
    host.classList.remove('ov-map-body');
    tools.hidden = true;
  }

  function show({key, label, cards, edges, flow, active}) {
    if (current?.key === key) {
      current.select(active, flow);
      return;
    }
    clear();
    if (!cards.length) {
      const note = make('p', 'ov-map-message');
      note.textContent = 'No items in this snapshot.';
      host.replaceChildren(note);
      return;
    }
    const viewport = make('div', 'ov-map-viewport');
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'group');
    viewport.setAttribute('aria-label', label);
    const graph = make('div', 'ov-graph');
    const message = make('p', 'ov-map-message');
    message.setAttribute('role', 'status');
    message.textContent = 'Arranging map…';
    const layer = svg('svg', {class: 'ov-map-edges', 'aria-hidden': 'true'}, graph);
    const arrow = svg('marker', {id: 'ov-map-arrow', viewBox: '0 0 8 8', refX: 8, refY: 4,
      markerWidth: 6, markerHeight: 6, orient: 'auto'}, svg('defs', {}, layer));
    svg('path', {d: 'M0 0L8 4L0 8z', fill: 'context-stroke'}, arrow);
    const buttons = new Map(cards.map(({id, create}) => [id, create()]));
    graph.append(...buttons.values());
    viewport.append(graph, message);
    host.replaceChildren(viewport);
    host.classList.add('ov-map-body');
    tools.hidden = false;
    for (const control of Object.values(controls)) control.disabled = true;
    readout.value = '';

    let camera = {x: 0, y: 0, k: 1};
    let positions, width, height;
    let fitting = false;
    let selected, overlay, signal;
    const traces = [];

    function fitScale() {
      return Math.min(viewport.clientWidth / width, viewport.clientHeight / height, 1.1);
    }
    function setCamera(x, y, k, fit = false) {
      if (!positions) return;
      camera = {x, y, k};
      fitting = fit;
      graph.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
      readout.value = Math.round(k * 100) + '%';
      controls.out.disabled = k <= Math.min(0.08, fitScale());
      controls.in.disabled = k >= 2.5;
    }
    function fit() {
      const k = fitScale();
      setCamera((viewport.clientWidth - width * k) / 2, (viewport.clientHeight - height * k) / 2, k, true);
    }
    function zoom(factor, cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2, origin = camera) {
      const k = Math.max(Math.min(0.08, fitScale()), Math.min(2.5, origin.k * factor));
      setCamera(cx - (cx - origin.x) * k / origin.k, cy - (cy - origin.y) * k / origin.k, k);
    }
    function reveal(id, {readable = false, next} = {}) {
      const box = positions?.get(id);
      if (!box) return;
      const {clientWidth, clientHeight} = viewport;
      if (clientWidth <= 16 || clientHeight <= 16) return;
      const k = readable ? Math.min(Math.max(1, camera.k), (clientWidth - 16) / box.width,
        (clientHeight - 16) / box.height) : camera.k;
      let left = box.x, right = box.x + box.width, top = box.y, bottom = box.y + box.height;
      const following = positions.get(next);
      if (following) {
        const pairLeft = Math.min(left, following.x), pairRight = Math.max(right, following.x + following.width);
        const pairTop = Math.min(top, following.y), pairBottom = Math.max(bottom, following.y + following.height);
        if ((pairRight - pairLeft) * k <= clientWidth - 16 && (pairBottom - pairTop) * k <= clientHeight - 16) {
          [left, right, top, bottom] = [pairLeft, pairRight, pairTop, pairBottom];
        }
      }
      if (k === camera.k && left * k + camera.x >= 8 && top * k + camera.y >= 8 &&
          right * k + camera.x <= clientWidth - 8 && bottom * k + camera.y <= clientHeight - 8) return;
      setCamera(clientWidth / 2 - (left + right) / 2 * k, clientHeight / 2 - (top + bottom) / 2 * k, k);
    }
    function revealSelection(id = selected) {
      const onStep = overlay && id === overlay.nodes[overlay.index];
      reveal(id, onStep ? {readable: true, next: overlay.nodes[overlay.index + 1]} : {});
    }
    function select(id, flow) {
      const changed = id !== selected || overlay?.name !== flow?.name || overlay?.index !== flow?.index;
      selected = id;
      overlay = flow;
      const currentStep = flow?.nodes[flow.index];
      const nextStep = flow?.nodes[flow.index + 1];
      const route = new Set(flow?.nodes);
      const earlier = new Set(flow?.nodes.slice(0, flow.index));
      graph.classList.toggle('ov-flow-map', Boolean(flow));
      for (const [key, button] of buttons) {
        button.setAttribute('aria-pressed', String(key === id));
        if (key === currentStep) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
        if (flow) button.dataset.flowRole = key === currentStep ? 'current' : key === nextStep ? 'next' :
          earlier.has(key) ? 'earlier' : route.has(key) ? 'route' : 'context';
        else delete button.dataset.flowRole;
      }
      const routeEdges = new Set(flow?.transitions);
      const earlierEdges = new Set(flow?.transitions.slice(0, flow.index));
      const nextEdge = flow?.transitions[flow.index];
      let nextTrace;
      for (const {group, trace, from, to, index} of traces) {
        group.classList.toggle('is-related', from === id || to === id);
        group.classList.toggle('is-flow-route', routeEdges.has(index));
        group.classList.toggle('is-visited', earlierEdges.has(index));
        group.classList.toggle('is-next', index === nextEdge);
        trace.classList.toggle('ov-flow-line', index === nextEdge);
        if (index === nextEdge) nextTrace = {group, trace};
      }
      if (signal?.parentNode !== nextTrace?.group) {
        signal?.remove();
        signal = nextTrace && svg('path', {class: 'ov-flow-signal', d: nextTrace.trace.getAttribute('d'), pathLength: 1}, nextTrace.group);
      }
      if (changed) revealSelection();
    }

    let drag, pinch;
    const fingers = new Map();
    const point = event => {
      const rect = viewport.getBoundingClientRect();
      return {x: event.clientX - rect.left, y: event.clientY - rect.top};
    };
    const fingerPair = () => {
      const [a, b] = fingers.values();
      return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
        distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))};
    };
    viewport.addEventListener('pointerdown', event => {
      if (!positions || event.button !== 0 || event.target.closest('button') || fingers.size >= 2) return;
      viewport.setPointerCapture(event.pointerId);
      const start = point(event);
      if (event.pointerType === 'touch') fingers.set(event.pointerId, start);
      if (fingers.size === 2) {
        pinch = {...fingerPair(), camera};
        drag = undefined;
      } else {
        drag = {id: event.pointerId, start, camera};
      }
      viewport.classList.add('is-panning');
    });
    viewport.addEventListener('pointermove', event => {
      const position = point(event);
      if (fingers.has(event.pointerId)) fingers.set(event.pointerId, position);
      if (pinch) {
        const next = fingerPair();
        const origin = {...pinch.camera,
          x: pinch.camera.x + next.x - pinch.x, y: pinch.camera.y + next.y - pinch.y};
        zoom(next.distance / pinch.distance, next.x, next.y, origin);
      } else if (drag?.id === event.pointerId) {
        const {start, camera: origin} = drag;
        setCamera(origin.x + position.x - start.x, origin.y + position.y - start.y, origin.k);
      }
    });
    viewport.addEventListener('lostpointercapture', event => {
      fingers.delete(event.pointerId);
      if (pinch) {
        pinch = undefined;
        const [remaining] = fingers;
        if (remaining) drag = {id: remaining[0], start: remaining[1], camera};
      } else if (drag?.id === event.pointerId) drag = undefined;
      if (!drag) viewport.classList.remove('is-panning');
    });
    viewport.addEventListener('wheel', event => {
      if (!positions) return;
      event.preventDefault();
      const {x, y} = point(event);
      // Floorplan treats two-finger trackpad scrolling as a pan and wheel or pinch as a zoom.
      const pan = !event.ctrlKey && event.deltaMode === 0 && (Math.abs(event.deltaX) > 0 || Math.abs(event.deltaY) < 40);
      if (pan) setCamera(camera.x - event.deltaX, camera.y - event.deltaY, camera.k);
      else zoom(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018)), x, y);
    }, {passive: false});
    viewport.addEventListener('keydown', event => {
      if (event.target !== viewport || !positions) return;
      const pan = {ArrowLeft: [64, 0], ArrowRight: [-64, 0], ArrowUp: [0, 64], ArrowDown: [0, -64]}[event.key];
      if (pan) setCamera(camera.x + pan[0], camera.y + pan[1], camera.k);
      else if (event.key === '+' || event.key === '=') zoom(1.25);
      else if (event.key === '-') zoom(0.8);
      else if (event.key === 'Home') fit();
      else return;
      event.preventDefault();
    });
    viewport.addEventListener('focusin', event => {
      const id = event.target.dataset.mapCard;
      if (id !== undefined) reveal(id);
    });
    controls.fit.onclick = fit;
    controls.in.onclick = () => zoom(1.25);
    controls.out.onclick = () => zoom(0.8);
    const resize = new ResizeObserver(() => {
      if (!positions || !viewport.clientWidth || !viewport.clientHeight) return;
      if (fitting) fit();
      else reveal(selected);
    });
    resize.observe(viewport);

    const view = {key, select, dispose: () => resize.disconnect()};
    current = view;
    select(active, flow);
    void arrange();

    async function arrange() {
      const children = [...buttons].map(([id, button]) => {
        button.dataset.mapCard = id;
        return {id, width: button.offsetWidth, height: button.offsetHeight};
      });
      const links = edges.map((edge, index) => ({...edge, id: 'edge-' + index, index}));
      try {
        elk ??= new window.ELK();
        const layout = await elk.layout({
          id: 'overdrive-map', children,
          edges: links.map(({id, from, to}) => ({id, sources: [from], targets: [to]})),
          layoutOptions: {
            'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
            'elk.layered.spacing.nodeNodeBetweenLayers': '130', 'elk.spacing.nodeNode': '32',
            'elk.layered.spacing.edgeEdgeBetweenLayers': '8', 'elk.spacing.edgeEdge': '8',
            'elk.layered.spacing.edgeNodeBetweenLayers': '24',
            'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
            'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
            'elk.layered.thoroughness': '12', 'elk.separateConnectedComponents': 'true',
            'elk.spacing.componentComponent': '80', 'elk.padding': '[top=32,left=32,bottom=32,right=32]',
          },
        });
        if (current !== view) return;
        width = layout.width;
        height = layout.height;
        positions = new Map(layout.children.map(child => [child.id, child]));
        graph.style.width = width + 'px';
        graph.style.height = height + 'px';
        for (const [id, box] of positions) {
          const button = buttons.get(id);
          button.style.left = box.x + 'px';
          button.style.top = box.y + 'px';
        }
        const byId = new Map(links.map(edge => [edge.id, edge]));
        for (const edge of layout.edges ?? []) {
          const {from, to, label: description, kind, change, index} = byId.get(edge.id);
          const section = edge.sections?.[0];
          if (!section) continue;
          const path = roundedMapPath([section.startPoint, ...(section.bendPoints ?? []), section.endPoint]);
          const group = svg('g', {class: 'ov-map-edge', 'data-kind': kind}, layer);
          if (change) group.setAttribute('data-change', change);
          svg('title', {}, group).textContent = change ? change[0].toUpperCase() + change.slice(1) + ' · ' + description : description;
          const trace = svg('path', {class: 'ov-map-trace', d: path, 'marker-end': 'url(#ov-map-arrow)'}, group);
          traces.push({group, trace, from, to, index});
        }
        message.hidden = true;
        graph.classList.add('is-ready');
        select(selected, overlay);
        controls.fit.disabled = false;
        if (fitScale() >= 0.9) fit();
        else {
          setCamera(0, 0, 1);
          revealSelection(selected ?? cards[0].id);
        }
      } catch {
        if (current !== view) return;
        message.textContent = 'Graph layout is unavailable. Select a card to inspect it.';
        graph.classList.add('ov-map-fallback', 'is-ready');
      }
    }
  }
  return {show, clear};
}
