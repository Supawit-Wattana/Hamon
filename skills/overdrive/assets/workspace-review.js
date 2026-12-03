  (() => {
    const root = document.getElementById('overdrive-review');
    const part = name => root.querySelector('[data-part="' + name + '"]');
    const evidence = JSON.parse(document.getElementById('review-data').textContent);
    const gitEndpoint = document.querySelector('meta[name="overdrive-live-changes"]')?.content;
    const diffEndpoint = document.querySelector('meta[name="overdrive-live-file-diff"]')?.content;
    let gitStatus = gitEndpoint ? 'Connecting to Git…' : 'Git worktree · Captured when this review was generated';
    let fetchingGit = false;
    let shownChanges;
    const overviewPages = new Map();
    const candidateInspector = ['details', 'gates', 'tests', 'evidence'];
    const designDetails = {
      frontend: {label: 'Frontend', item: 'screen', icon: 'panels-top-left'},
      backend: {label: 'Backend', item: 'service step', icon: 'server'},
    };
    const testTypeLabels = {unit: 'Unit', integration: 'Integration', regression: 'Regression', e2e: 'E2E'};
    const states = {
      roadmap: {
        title: 'Roadmap review',
        mapLabel: 'Task dependencies',
        caption: 'Task dependencies at review time',
        detailLabel: 'Task',
        inspectorTabs: ['overview', 'details', 'gates', 'evidence'],
        headings: {history: 'Roadmap revisions', workspace: 'Task map', inspector: 'Roadmap inspector'},
        snapshots: evidence.roadmap || [],
        rows: {decision: 'Roadmap decision', source: 'Roadmap source', artifact: 'Frozen evidence'},
      },
      plan: {
        title: 'Plan review',
        detailLabel: 'Scope',
        inspectorTabs: candidateInspector,
        headings: {history: 'Plan revisions', workspace: 'Plan text', inspector: 'Plan inspector'},
        snapshots: evidence.plan || [],
        rows: {source: 'Plan source', artifact: 'Workflow record', planSha256: 'Plan digest', termsSha256: 'Terms digest'},
      },
      design: {
        title: 'System Design',
        mapLabel: 'System boundaries and data flows',
        caption: 'Select a component to inspect its boundaries, connections, and acceptance criteria',
        detailLabel: 'Component',
        flowName: 'Component review order',
        mapIcon: 'boxes',
        inspectorTabs: ['details', 'supporting', 'traceability', 'suites', 'decisions', 'gates', 'evidence'],
        headings: {history: 'Design history', workspace: 'System map', inspector: 'Design inspector'},
        snapshots: (evidence.design || []).map(systemDesignView),
        rows: {decision: 'Design decision', source: 'Design source', artifact: 'Review evidence'},
      },
      architecture: {
        title: 'Architecture review',
        mapLabel: 'Component and file relationships',
        caption: 'Select a component or file to inspect its relationships',
        detailLabel: 'Details',
        inspectorTabs: ['details', 'traceability', 'gates', 'tests', 'evidence'],
        headings: {history: 'Architecture history', workspace: 'Code map', inspector: 'Code inspector'},
        flowName: 'Architecture walkthrough',
        evidenceStep: {id: 'Verification', name: 'Candidate checks'},
        snapshots: evidence.architecture || [],
        rows: {source: 'Snapshot and base', artifact: 'Frozen evidence', handoff: 'Git endpoint'},
      },
      infrastructure: {
        title: 'Infrastructure review',
        mapLabel: 'Terraform resource dependencies',
        caption: 'Select a resource to inspect its sources',
        detailLabel: 'Resource',
        inspectorTabs: candidateInspector,
        headings: {history: 'Plan history', workspace: 'Resource map', inspector: 'Resource inspector'},
        flowName: 'Resource dependencies and plan evidence',
        evidenceStep: {id: 'Plan evidence', name: 'Plan and policy results'},
        snapshots: evidence.infrastructure || [],
        rows: {decision: 'Quality decision', source: 'Candidate and base', artifact: 'Saved evidence', handoff: 'Git endpoint'},
      },
    };
    const {sourceLabels, readSources, makeSnapshot} = infrastructureReview;

    function systemDesignView(snapshot) {
      const {system, ...revision} = snapshot;
      const hasSystemMap = Boolean(system.nodes.length);
      const nodes = hasSystemMap ? system.nodes : [];
      const edges = hasSystemMap ? system.edges : [];
      const fields = {};
      const decisions = [];
      for (const [key, label] of [['system', 'System Design'], ...Object.entries(designDetails).map(([key, {label}]) => [key, label])]) {
        const track = snapshot[key];
        for (const [name, value] of Object.entries(track.fields)) fields[label + ' · ' + name] = value;
        decisions.push(...track.designDecisions.map(decision => ({...decision, discipline: label})));
        if (!hasSystemMap && key !== 'system') {
          const id = value => key + ':' + value;
          nodes.push(...track.nodes.map(node => ({...node, id: id(node.id), discipline: key})));
          edges.push(...track.edges.map(edge => ({...edge, from: id(edge.from), to: id(edge.to)})));
        }
      }
      if (system.flows.length) fields['System walkthroughs'] = system.flows.map(flow =>
        flow.name + ' · ' + flow.steps.join(' → ') + '\n' + flow.connections.join(' · ')).join('\n\n');
      if (snapshot.traceability.length) fields['Design traceability'] = snapshot.traceability.map(row =>
        [row.criterion, row.node + ' · ' + row.check,
          ...designTraceTargets(row).map(([label, value]) => label + ' · ' + value)].join('\n')).join('\n\n');
      for (const suite of snapshot.testSuites ?? []) {
        const lines = rows => rows.map(([label, value]) => label + ' · ' + value);
        const entries = [['Scenario', suite.scenarios], ['Case', suite.cases]].flatMap(([kind, items]) =>
          items.flatMap(item => {
            const types = testTypesFor(item, suite.layer).map(type => testTypeLabels[type]);
            return ['', kind + ' · ' + item.id + ' · ' + item.name,
              ...(types.length ? ['Type · ' + types.join(', ')] : []), ...lines(testDesignFacts(item))];
          }));
        fields['Test suite · ' + suite.id] = [suite.name, ...lines(testSuiteFacts(suite)), ...entries].join('\n');
      }
      return {...revision, nodes, edges, fields, designDecisions: decisions, hasSystemMap, designFlows: system.flows};
    }

    const selections = Object.fromEntries(Object.entries(states).map(([mode, data]) => {
      const first = data.snapshots[0];
      return [mode, {id: (mode === 'plan' && evidence.currentTask?.plan) || first?.id,
        comparison: null, view: 'snapshot', flow: 0, step: 0, flowInspector: null,
        node: first?.nodes[0]?.id,
        inspector: mode === 'roadmap' ? 'overview' : 'details'}];
    }));
    let mode = 'overview';
    let traceSelection = {};
    function openHash() {
      const [tab, parameters] = location.hash.slice(1).split('?');
      mode = ['changes', 'traceability'].includes(tab) || Object.hasOwn(states, tab) ? tab : 'overview';
      const query = new URLSearchParams(parameters);
      if (mode === 'traceability') {
        traceSelection = Object.fromEntries(['roadmap', 'task', 'plan'].filter(key => query.has(key))
          .map(key => [key, query.get(key)]));
        return;
      }
      const data = states[mode];
      const snapshot = data?.snapshots.find(item => item.id === query.get('revision'));
      if (snapshot) {
        const selection = selections[mode];
        const node = snapshot.nodes.find(item => item.id === query.get('node')) || snapshot.nodes[0];
        Object.assign(selection, {id: snapshot.id, view: 'snapshot', flow: 0, step: 0, flowInspector: null, flowNode: null,
          node: node?.id});
        const trace = query.get('inspector') === 'traceability';
        if (mode === 'design') {
          const track = query.get('track');
          selection.detailGroup = Object.hasOwn(designDetails, track) && snapshot[track].nodes.length ? track : undefined;
          selection.inspector = trace ? 'traceability' : query.get('inspector') === 'suites' ? 'suites' :
            selection.detailGroup ? 'supporting' : 'details';
        }
        if (mode === 'architecture') selection.inspector = trace ? 'traceability' : 'details';
        if (mode !== 'design' && mode !== 'architecture' && data.inspectorTabs.includes(query.get('inspector'))) {
          selection.inspector = query.get('inspector');
        }
      }
    }
    let shownMode;
    let shownWorkspace;
    let shownInspector;
    const map = createFloorplanMap(part('snapshot-body'), part('map-tools'));

    function walkthroughs(data, snapshot) {
      const steps = snapshot.nodes.map(node => ({
        ...node, node: node.id, inspector: 'details',
        note: node.blocker || node.summary
          || (node.checks.length ? node.checks.join('. ') + '.' : node.state + ' · ' + sourceLabels[node.provenance?.inventory]),
      }));
      if (snapshot.designFlows?.length) {
        const byId = new Map(steps.map(step => [step.id, step]));
        return snapshot.designFlows.map(({name, steps, connections}) => ({
          name, steps: steps.map(id => byId.get(id)), connections,
        }));
      }
      const flows = [];
      if (snapshot.entryPoints?.length) {
        const byId = new Map(steps.map(step => [step.id, step]));
        for (const id of new Set(snapshot.entryPoints)) {
          const path = new Set([id]);
          const pending = [id];
          for (const current of pending) {
            for (const edge of byId.get(current).relationships) {
              if (edge.from !== current || edge.confidence !== 'confirmed' || path.has(edge.to)) continue;
              path.add(edge.to);
              pending.push(edge.to);
            }
          }
          flows.push({name: 'From ' + byId.get(id).name, steps: pending.map(key => byId.get(key))});
        }
      }
      if (data.evidenceStep) {
        steps.push({...data.evidenceStep, inspector: 'evidence', note: snapshot.fields.Verification});
      }
      if (steps.length) flows.unshift({name: data.flowName || data.mapLabel, steps});
      if (snapshot.review) {
        flows.push({name: 'Gate rules', steps: Object.entries(snapshot.gates).map(([key, rules]) => ({
          id: key, name: key === 'approve' ? 'Approve Gate' : 'Quality Gate',
          inspector: 'gates', gate: key, note: rules.map(rule => rule.title).join(' · '),
        }))});
      }
      return flows.filter(flow => flow.steps.length);
    }

    function element(tag, classes = '', value = '') {
      const node = document.createElement(tag);
      if (classes) node.className = classes;
      if (value) node.textContent = value;
      return node;
    }
    function button(classes, pressed) {
      const control = element('button', classes + ' cursor-interaction');
      control.type = 'button';
      control.setAttribute('aria-pressed', String(pressed));
      return control;
    }
    function icon(name) {
      const glyph = element('i', 'ov-icon');
      glyph.dataset.lucide = name;
      glyph.setAttribute('aria-hidden', 'true');
      return glyph;
    }
    function withIcon(name, label) {
      const pair = element('span', 'ov-icon-label');
      pair.append(icon(name), label);
      return pair;
    }
    const glyphs = {
      monitor: 'M3 4h18v12H3z M12 16v4 M8 20h8',
      sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5 19 19 M19 5l-1.5 1.5 M6.5 17.5 5 19',
      moon: 'M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35z',
      'chevron-down': 'm6 9 6 6 6-6',
      'layout-dashboard': 'M3 3h7v9H3z M14 3h7v5h-7z M14 12h7v9h-7z M3 16h7v5H3z',
      'panels-top-left': 'M3 3h18v18H3z M3 9h18 M9 9v12',
      server: 'M3 4h18v7H3z M3 13h18v7H3z M6 7h1 M6 16h1',
      'app-window': 'M3 3h18v18H3z M3 9h18 M6 6h1 M10 6h1',
      route: 'M5 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4z M19 17a2 2 0 1 0 0 4 2 2 0 1 0 0-4z M7 5h8a4 4 0 0 1 0 8H9a3 3 0 0 0 0 6h8',
      'git-compare': 'M7 3v14 M17 7v14 M4 14l3 3 3-3 M14 10l3-3 3 3',
      upload: 'M12 16V3m-5 5 5-5 5 5 M4 15v6h16v-6',
      'chevron-left': 'm15 5-7 7 7 7',
      'chevron-right': 'm9 5 7 7-7 7',
      check: 'm5 12 4 4L19 6',
      'clipboard-check': 'M8 5H5v16h14V5h-3 M8 3h8v4H8z M8 14l3 3 5-5',
      'clipboard-list': 'M8 5H5v16h14V5h-3 M8 3h8v4H8z M8 12h.01 M11 12h5 M8 16h.01 M11 16h5',
      'list-checks': 'm3 6 2 2 3-4 M11 6h10 M3 12l2 2 3-4 M11 12h10 M3 18l2 2 3-4 M11 18h10',
      'circle-help': 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0z M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01',
      'shield-check': 'M12 2 3 6v5c0 5 3 8 9 11 6-3 9-6 9-11V6z M8 12l3 3 5-5',
      'flask-conical': 'M9 3h6m-5 0v6L4 19v2h16v-2L14 9V3 M7 15h10',
      'file-search': 'M14 2H5v20h8 M14 2v5h5 M14 2l5 5v4 M20 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0z M19 18l3 3',
      'file-check': 'M14 2H5v20h14V7z M14 2v5h5 M8 14l3 3 5-5',
      'file-code': 'M14 2H5v20h14V7z M14 2v5h5 M10 12l-2 2 2 2 M14 12l2 2-2 2',
      'file-diff': 'M14 2H5v20h14V7z M14 2v5h5 M9 13h6 M12 10v6 M9 19h6',
      folder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
      boxes: 'm12 2 5 3v6l-5 3-5-3V5z m-5 9-5 3v5l5 3 5-3v-5 m5-3 5 3v5l-5 3-5-3',
      'git-commit-horizontal': 'M3 12h5m8 0h5 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0z',
      'arrow-right': 'M4 12h16m-7-7 7 7-7 7',
      'refresh-cw': 'M20 7v5h-5 M4 17v-5h5 M6 8a7 7 0 0 1 12-2l2 4 M18 16a7 7 0 0 1-12 2l-2-4',
      'corner-down-right': 'M5 4v8a3 3 0 0 0 3 3h12m-5-5 5 5-5 5',
      maximize: 'M8 3H3v5 M16 3h5v5 M21 16v5h-5 M3 16v5h5',
      'zoom-out': 'M15 15l6 6 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M6 10h8',
      'zoom-in': 'M15 15l6 6 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M6 10h8 M10 6v8',
    };
    function paintIcons(container) {
      const ns = 'http://www.w3.org/2000/svg';
      for (const target of container.querySelectorAll('[data-lucide]:empty')) {
        const svg = document.createElementNS(ns, 'svg');
        const path = document.createElementNS(ns, 'path');
        svg.setAttribute('class', 'ov-icon');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.7');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('focusable', 'false');
        path.setAttribute('d', glyphs[target.dataset.lucide] || glyphs['arrow-right']);
        svg.append(path);
        target.replaceWith(svg);
      }
    }
    function badge(label, kind = 'neutral') {
      const value = element('span', 'ov-badge', label);
      value.dataset.kind = kind;
      return value;
    }
    const mapChangeLabels = {added: 'Added', edited: 'Edited', deleted: 'Deleted'};
    function mapChangeBadge(change, label = mapChangeLabels[change]) {
      const pill = badge(label);
      pill.dataset.change = change;
      return pill;
    }
    const revisionGroup = snapshot => snapshot.group || snapshot.scope || snapshot.id;
    function baseline(data, selection) {
      const selected = data.snapshots.find(snapshot => snapshot.id === selection.id);
      if (!selected) return undefined;
      const peers = data.snapshots.filter(snapshot => revisionGroup(snapshot) === revisionGroup(selected));
      const stored = peers.find(snapshot => snapshot.id === selection.comparison && snapshot.id !== selection.id);
      const position = peers.indexOf(selected);
      return stored || peers[position + 1] || peers[position - 1];
    }
    function facts(entries) {
      const list = element('dl');
      for (const [label, value] of entries) {
        const row = element('div');
        row.append(element('dt', '', label), element('dd', '', value));
        list.append(row);
      }
      return list;
    }
    function overviewAction({tab, revision, node, inspector, action, title, actionIcon}) {
      const open = button('ov-button ov-icon-label', false);
      open.removeAttribute('aria-pressed');
      open.dataset.openReview = tab;
      if (revision) open.dataset.targetRevision = revision;
      if (node) open.dataset.targetNode = node;
      if (inspector) open.dataset.targetInspector = inspector;
      const tabIcons = {roadmap: 'clipboard-list', plan: 'file-check', design: 'panels-top-left',
        architecture: 'file-code', infrastructure: 'file-diff', changes: 'file-diff'};
      open.append(icon(actionIcon || tabIcons[tab]), element('span', '', action));
      const target = states[tab]?.snapshots.find(item => item.id === revision);
      if (target) open.setAttribute('aria-label', action + ' for ' + title + ' (' + snapshotLabel(target) + ')');
      return open;
    }
    function overviewRow(item) {
      const {type, title, context, evidence, status, kind} = item;
      const row = element('article', 'ov-home-row');
      const category = element('div', 'ov-home-category');
      category.append(element('p', 'ov-home-type', type), badge(status, kind));
      const detail = element('div');
      detail.append(element('h3', '', title), element('p', 'ov-time', context),
        element('p', 'ov-home-evidence', evidence));
      if (item.facts?.length) detail.append(facts(item.facts));
      if (item.file) {
        const link = element('a', 'ov-task-link ov-icon-label', 'Read task record');
        link.href = '../tasks/' + encodeURIComponent(item.file.split('/').at(-1));
        detail.append(link);
      }
      row.append(category, detail);
      if (item.tab) row.append(overviewAction(item));
      return row;
    }
    function qualityKind(status) {
      if (['Passed', 'Approved', 'Checks verified'].includes(status)) return 'positive';
      if (['Failed', 'Changes requested'].includes(status)) return 'destructive';
      if (['Pending', 'Unverified', 'Stale evidence'].includes(status)) return 'attention';
      return 'neutral';
    }
    function approvalBadge(snapshot) {
      const state = snapshot.approvalState;
      if (!state) return undefined;
      if (state === 'paper-only') return badge('Paper-only review', 'attention');
      if (state === 'conflict') return badge('Needs reconciliation', 'attention');
      const labels = mode === 'roadmap' ? ['Current acceptance', 'Previously accepted'] :
        mode === 'architecture' || mode === 'infrastructure' ? ['Current Quality', 'Previously verified'] :
          ['Current approval', 'Previously approved'];
      return state === 'current' ? badge(labels[0], 'positive') : badge(labels[1], 'neutral');
    }
    function showApproval(container, pill) {
      container.hidden = !pill;
      container.replaceChildren(...(pill ? [pill] : []));
    }
    function mapProgression(snapshot) {
      if (snapshot.paperOnly) return badge('Paper-only', 'attention');
      if (mode === 'plan' && snapshot.readiness) {
        const kind = {'Ready to implement': 'positive', 'In delivery': 'positive', Paused: 'attention',
          Blocked: 'destructive', Unverified: 'attention'}[snapshot.readiness] || 'neutral';
        return badge(snapshot.readiness, kind);
      }
      if (snapshot.planReadiness) return badge(snapshot.planReadiness, snapshot.kind);
      if (snapshot.handoff) return badge('Handed off', 'positive');
      if (snapshot.status === 'Passed') return badge(snapshot.status, snapshot.kind);
      if (snapshot.qualityStatus) {
        const status = snapshot.qualityStatus;
        const label = status === 'Approved' && snapshot.finalQualityVerified === false ? 'Pre-commit verified' :
          ({Pending: 'Quality pending', Approved: 'Quality approved'}[status] ?? status);
        return badge(label, qualityKind(status));
      }
      return badge(snapshot.status, snapshot.kind);
    }
    function openItemGroup(title, items, empty, decisionGroup = false) {
      const name = title.toLowerCase();
      const group = element('section', 'ov-open-group');
      const heading = element('h3', '', title);
      heading.id = 'ov-open-' + name;
      group.setAttribute('aria-labelledby', heading.id);
      group.append(heading);
      if (!items.length) {
        const state = element('div', 'ov-open-empty');
        state.append(icon('check'), element('p', '', empty));
        group.append(state);
        return group;
      }
      const rows = element('div', 'ov-open-items');
      group.append(rows);
      const pageSize = 3;
      const lastPage = Math.max(0, Math.ceil(items.length / pageSize) - 1);
      let page = Math.min(overviewPages.get(title) ?? 0, lastPage);
      const range = element('span', 'ov-time');
      range.setAttribute('role', 'status');

      const pageButton = (label, glyph, delta) => {
        const control = button('ov-button ov-icon-label', false);
        control.removeAttribute('aria-pressed');
        control.append(icon(glyph), element('span', '', label));
        control.setAttribute('aria-label', label + ' ' + name + ' page');
        control.addEventListener('click', () => {
          const next = page + delta;
          if (next < 0 || next > lastPage) return;
          page = next;
          overviewPages.set(title, page);
          renderPage();
        });
        return control;
      };
      const previous = pageButton('Previous', 'chevron-left', -1);
      const next = pageButton('Next', 'chevron-right', 1);
      const footer = element('footer', 'ov-open-page ov-pair');
      const controls = element('div', 'ov-page-controls');
      controls.append(previous, next);
      footer.append(range, controls);
      group.append(footer);
      if (lastPage === 0) {
        previous.tabIndex = -1;
        next.tabIndex = -1;
      }
      function openItemRow(item) {
        const row = element('article', decisionGroup ? 'ov-open-row ov-open-decision' : 'ov-open-row');
        const detail = element('div');
        const context = element('div', 'ov-pair');
        context.append(element('span', 'ov-time', item.context));
        if (item.status) context.append(badge(item.status, item.kind));
        detail.append(context, element('h4', '', item.title));
        if (item.evidence) detail.append(element('p', 'ov-home-evidence', item.evidence));
        row.append(detail, overviewAction(item));
        return row;
      }
      function renderPage() {
        const start = page * pageSize;
        const end = Math.min(start + pageSize, items.length);
        rows.replaceChildren(...items.slice(start, end).map(openItemRow));
        const first = start + 1;
        const shown = first === end ? end : first + '–' + end;
        range.textContent = shown + ' of ' + items.length;
        previous.setAttribute('aria-disabled', String(page === 0));
        next.setAttribute('aria-disabled', String(page === lastPage));
        paintIcons(rows);
      }
      renderPage();
      return group;
    }
    function openItemsPanel(roadmaps, designs, architecture, plans) {
      const decisions = [];
      const issues = [];
      for (const roadmap of roadmaps) {
        const context = 'Roadmap ' + snapshotLabel(roadmap) + ' · ' + roadmap.status +
          (roadmaps.length > 1 ? ' · ' + roadmap.label : '');
        const target = {tab: 'roadmap', revision: roadmap.id};
        for (const decision of roadmap.review.decisions) {
          decisions.push({...target, title: decision.question, context: context + ' · ' + decision.owner,
            evidence: decision.impact, inspector: 'overview', action: 'Review decision', actionIcon: 'circle-help'});
        }
        for (const task of roadmap.nodes.filter(node => node.blocker)) {
          issues.push({...target, title: task.name, context, evidence: task.blocker, status: 'Blocked', kind: 'destructive',
            node: task.id, inspector: 'details', action: 'Open task'});
        }
      }
      for (const design of designs) {
        for (const decision of design.designDecisions.filter(item => item.status === 'Open')) {
          decisions.push({tab: 'design', revision: design.id, title: decision.question,
            context: design.task + ' · Design ' + snapshotLabel(design) + ' · ' + decision.owner + ' · ' + decision.discipline,
            evidence: decision.rationale, inspector: 'decisions', action: 'Review decision', actionIcon: 'circle-help'});
        }
      }
      if (architecture?.phase !== 'implementation' && architecture?.plan && !architecture.approval) {
        issues.push({title: 'Approve decision missing for ' + architecture.plan, context: 'Architecture ' + snapshotLabel(architecture),
          evidence: architecture.source, status: 'Not recorded', kind: 'attention', tab: 'architecture', revision: architecture.id,
          inspector: 'gates', action: 'View gates', actionIcon: 'shield-check'});
      }
      if (architecture?.phase !== 'implementation' && architecture?.approval &&
          !['Approved', 'Checks verified'].includes(architecture.qualityStatus)) {
        issues.push({title: 'Quality needs attention', context: architecture.task + ' · ' + snapshotLabel(architecture),
          evidence: architecture.fields.Verification || architecture.readiness, status: architecture.qualityStatus,
          kind: qualityKind(architecture.qualityStatus), tab: 'architecture', revision: architecture.id,
          inspector: 'gates', action: 'View gates', actionIcon: 'shield-check'});
      }
      for (const plan of plans) {
        if (plan.planReadiness) {
          issues.push({title: plan.planReadiness, context: 'IaC ' + snapshotLabel(plan) + ' · ' + plan.scope,
            evidence: [plan.fields['Plan completeness'], plan.fields['Plan applyability']].filter(Boolean).join(' · ') ||
              plan.fields.Verification, status: plan.planReadiness, kind: plan.kind,
            tab: 'infrastructure', revision: plan.id, inspector: 'evidence', action: 'View evidence', actionIcon: 'file-search'});
        }
        const checks = [...(plan.testCases || []), ...(plan.workflowChecks || [])]
          .filter(test => ['Failed', 'Error', 'Pending', 'Unknown', 'Stale', 'Unverified'].includes(test.status));
        if (!checks.length) continue;
        const failed = checks.some(test => test.status === 'Failed' || test.status === 'Error');
        const only = checks.length === 1 ? checks[0] : null;
        issues.push({title: only?.name || checks.length + ' checks need attention',
          context: 'IaC ' + snapshotLabel(plan) + ' · ' + plan.scope,
          evidence: only?.detail, status: only?.status || (failed ? 'Check failures' : 'Pending'),
          kind: failed ? 'destructive' : 'attention', tab: 'infrastructure', revision: plan.id,
          inspector: 'tests', action: 'View test cases', actionIcon: 'flask-conical'});
      }
      const panel = element('section', 'ov-home-section ov-open-panel');
      panel.dataset.part = 'open-items';
      const columns = element('div', 'ov-panel ov-open-columns');
      columns.append(
        openItemGroup('Decisions', decisions, 'No open decisions in the current snapshots.', true),
        openItemGroup('Issues', issues, 'No open issues in the current snapshots.'),
      );
      panel.append(element('h2', '', 'Open decisions & issues'), columns);
      return panel;
    }
    function currentTaskRow(checkpoint, roadmap, architecture, plan) {
      if (!checkpoint) return element('p', 'ov-home-empty', 'No current workspace task recorded.');
      const task = roadmap?.nodes.find(node => node.id === checkpoint.id);
      const statuses = {pending: 'Pending', 'in-progress': 'In progress', blocked: 'Blocked', paused: 'Paused', done: 'Done (recorded)'};
      const stages = {groom: 'Groom', grind: 'Grind', plan: 'Plan', implementation: 'Implementation', review: 'Review',
        quality: 'Quality', handoff: 'Handoff', done: 'Done'};
      const status = statuses[checkpoint.status] || (task ? task.state + ' in ' + roadmap.version : 'Status not recorded');
      const action = checkpoint.stage === 'plan' && plan ? {tab: 'plan', revision: plan.id,
        inspector: 'details', action: 'Review plan'} : architecture ? {tab: 'architecture', revision: architecture.id,
        inspector: architecture.phase === 'implementation' ? 'details' : 'gates',
        action: architecture.phase === 'implementation' ? 'View blueprint' : 'View candidate gates'} :
        task ? {tab: 'roadmap', revision: roadmap.id, node: task.id, action: 'Open task'} : {};
      const details = [
        ['Stage', stages[checkpoint.stage]], ['Owner', checkpoint.owner || task?.owner], ['Blocker', checkpoint.blocker],
        ['Recovery stage', stages[checkpoint.recovery?.stage]], ['Recovery rule', checkpoint.recovery?.rule],
        ['Unblock condition', checkpoint.recovery?.condition],
        ['Next action', checkpoint.next], ['Quality', architecture?.qualityStatus],
        ['Git handoff', checkpoint.handoff || (!checkpoint.path && (architecture?.handoff || architecture?.handoffStatus))],
        ['Architecture', checkpoint.candidate && !architecture ? 'No saved brief matches this checkpoint candidate.' : undefined],
      ].filter(([, value]) => value);
      return overviewRow({type: checkpoint.path ? 'Task checkpoint' : checkpoint.guarded ? 'Active task' : 'Roadmap',
        title: task?.name || checkpoint.id, context: [checkpoint.id, task && 'Governing roadmap ' + roadmap.version].filter(Boolean).join(' · '),
        evidence: task?.summary, status, kind: status.startsWith('Blocked') ? 'destructive' : status === 'Paused' ? 'attention' : 'neutral',
        facts: details, file: checkpoint.path, ...action});
    }
    function snapshotLabel(snapshot) {
      const version = snapshot.version || snapshot.id;
      return snapshot.round ? version + ' · Round ' + snapshot.round : version;
    }
    const revisionDate = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeZone: 'UTC'});
    const revisionDateTime = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
    function revisionTimestamp(value) {
      const date = new Date(value);
      const formatter = value.length === 10 ? revisionDate : revisionDateTime;
      const time = element('time', 'ov-time', Number.isFinite(date.getTime()) ? formatter.format(date) : value);
      time.dateTime = value;
      time.title = value;
      return time;
    }
    function showHistory(snapshots, selected, working) {
      const history = part('history');
      const sameMode = history.dataset.historyMode === mode;
      const revealSelection = !sameMode || history.dataset.selectedRevision !== selected.id;
      const scrollTop = sameMode ? history.scrollTop : 0;
      const expanded = sameMode ? new Set(Array.from(history.querySelectorAll('details[open]'),
        group => group.dataset.group)) : new Set();
      history.dataset.historyMode = mode;
      history.dataset.selectedRevision = selected.id;
      const isWorking = item => working.has(item.id);
      const ordered = Array.from(Map.groupBy(snapshots, revisionGroup), ([id, items]) => ({
        id, items, inProgress: items.some(isWorking),
      })).sort((a, b) => Number(b.inProgress) - Number(a.inProgress));
      const groups = [];
      for (const {id, items, inProgress} of ordered) {
        const group = element('details', 'ov-history-group');
        group.dataset.group = id;
        const activeGroup = id === revisionGroup(selected);
        group.open = activeGroup || expanded.has(id) || (!sameMode && inProgress);
        group.toggleAttribute('data-selected', activeGroup);
        const heading = element('summary', 'cursor-interaction');
        const title = element('span', 'ov-history-identity');
        const label = items[0].scope || id;
        const commonTitle = items.every(item => item.label === items[0].label) ? items[0].label : undefined;
        title.append(element('strong', '', mode === 'infrastructure' && !items[0].artifact ? label + ' (local imports)' : label));
        if (commonTitle && commonTitle !== label) title.append(element('span', 'ov-time', commonTitle));
        const meta = element('span', 'ov-history-meta');
        meta.append(element('span', 'ov-time', items.length + (items.length === 1 ? ' revision' : ' revisions')));
        if (items[0].time) meta.append(revisionTimestamp(items[0].time));
        if (inProgress) meta.append(workInProgressBadge());
        heading.append(icon('chevron-right'), title, meta);
        const revisions = element('div', 'ov-history-revisions');
        for (const item of items.toSorted((a, b) => Number(isWorking(b)) - Number(isWorking(a)))) {
          const activeRevision = item.id === selected.id;
          const option = button('ov-revision', activeRevision);
          option.dataset.revision = item.id;
          const revisionMeta = element('span', 'ov-pair ov-revision-meta');
          const statuses = element('span', 'ov-revision-status');
          const approval = approvalBadge(item);
          statuses.append(approval ?? badge(item.status, item.kind));
          if (approval && item.handoff) statuses.append(badge('Handed off', 'neutral'));
          else if (approval && item.status === 'Passed') statuses.append(badge(item.status, item.kind));
          if (isWorking(item)) statuses.append(workInProgressBadge());
          revisionMeta.append(withIcon(activeRevision ? 'check' : 'git-commit-horizontal',
            element('strong', '', snapshotLabel(item))), statuses);
          option.append(revisionMeta);
          if (!commonTitle) option.append(element('span', 'ov-revision-label', item.label));
          if (item.time) option.append(revisionTimestamp(item.time));
          revisions.append(option);
        }
        group.append(heading, revisions);
        groups.push(group);
      }
      history.replaceChildren(...groups);
      paintIcons(history);
      history.scrollTop = scrollTop;
      if (revealSelection) {
        const viewport = history.getBoundingClientRect();
        const active = history.querySelector('.ov-revision[aria-pressed="true"]').getBoundingClientRect();
        if (active.bottom > viewport.bottom) history.scrollTop += active.bottom - viewport.bottom + 6;
        else if (active.top < viewport.top) history.scrollTop += active.top - viewport.top - 6;
      }
    }
    function workInProgressBadge() {
      const pill = badge('WIP', 'wip');
      pill.title = 'Work in progress';
      return pill;
    }
    function changedFileCount(files) {
      return files.length + (files.length === 1 ? ' changed file' : ' changed files');
    }
    const pathOrder = new Intl.Collator(undefined, {numeric: true});
    function changeTree(label, entries, {collapsed = new Set(), fileDetails} = {}) {
      const tree = {folders: new Map(), files: []};
      for (const file of entries) {
        const parts = file.path.split('/');
        const name = parts.pop();
        let branch = tree;
        for (const part of parts) {
          if (!branch.folders.has(part)) branch.folders.set(part, {folders: new Map(), files: []});
          branch = branch.folders.get(part);
        }
        branch.files.push({...file, name});
      }

      function appendBranch(list, branch, prefix, depth) {
        const level = Math.min(depth, 6);
        let count = branch.files.length;
        for (const [name, folder] of [...branch.folders].sort(([a], [b]) => pathOrder.compare(a, b))) {
          const item = element('li');
          const directory = element('details');
          const path = prefix + name;
          directory.dataset.changeDirectory = path;
          directory.open = !collapsed.has(path);
          const heading = element('summary', 'ov-change-folder cursor-interaction');
          heading.style.setProperty('--ov-change-depth', level);
          const title = withIcon('folder', element('span', '', name));
          title.title = path;
          const children = element('ul');
          const size = appendBranch(children, folder, path + '/', depth + 1);
          heading.append(icon('chevron-right'), title, element('span', 'ov-time', size + (size === 1 ? ' file' : ' files')));
          directory.append(heading, children);
          item.append(directory);
          list.append(item);
          count += size;
        }
        for (const {name, path, previous, node, badges} of branch.files.sort((a, b) => pathOrder.compare(a.name, b.name))) {
          const row = element('li');
          row.dataset.changePath = path;
          row.style.setProperty('--ov-change-depth', level);
          const file = element('span', 'ov-change-path');
          const title = node ? taskLink(node, name, 'file-code') : withIcon('file-code', element('code', '', name));
          if (node) title.setAttribute('aria-label', path);
          title.title = path;
          file.append(title);
          if (previous) file.append(element('span', 'ov-time ov-change-origin', 'From ' + previous));
          const statuses = element('span', 'ov-change-status');
          statuses.append(...badges);
          if (fileDetails) {
            const summary = element('summary', 'ov-change-file ov-pair ov-file-summary cursor-interaction');
            summary.append(icon('chevron-right'), file, statuses);
            row.append(fileDetails(path, summary));
          } else {
            row.className = 'ov-change-file ov-pair';
            row.append(file, statuses);
          }
          list.append(row);
        }
        return count;
      }
      const list = element('ul', 'ov-change-tree');
      list.setAttribute('aria-label', label);
      appendBranch(list, tree, '', 0);
      return list;
    }
    function diffSection({kind, patch, notice}) {
      const labels = {staged: ['Staged', 'HEAD → index'], unstaged: ['Unstaged', 'Index → worktree'],
        untracked: ['Untracked', 'New file'], conflict: ['Conflict', 'Combined diff']};
      const [title, basis] = labels[kind];
      const section = element('section', 'ov-file-patch');
      const header = element('div', 'ov-pair');
      header.append(element('h3', '', title), element('span', 'ov-time', basis));
      section.append(header);
      if (patch) {
        const pre = element('pre', 'ov-patch-lines');
        pre.tabIndex = 0;
        pre.setAttribute('aria-label', title + ' diff');
        const code = element('code');
        let columns = 0;
        for (const line of patch.split('\n')) {
          if (line.startsWith('diff --')) columns = 0;
          const hunk = line.match(/^(@@+) /);
          if (hunk) columns = hunk[1].length - 1;
          const prefix = columns && !hunk && !line.startsWith('\\') ? line.slice(0, columns) : '';
          const style = !prefix ? 'ov-patch-meta' : prefix.includes('+') ? 'ov-patch-add' :
            prefix.includes('-') ? 'ov-patch-remove' : '';
          code.append(element('span', style, line + '\n'));
        }
        pre.append(code);
        section.append(pre);
      }
      if (notice) section.append(element('p', 'ov-time', notice));
      return section;
    }
    function fileDiffDetails(path, summary, expanded) {
      const details = element('details', 'ov-file-details');
      details.open = expanded;
      const panel = element('div', 'ov-file-diff');
      const header = element('div', 'ov-pair');
      const refresh = button('ov-button ov-icon-label', false);
      refresh.removeAttribute('aria-pressed');
      refresh.dataset.diffRefresh = '';
      refresh.setAttribute('aria-label', 'Refresh diff for ' + path);
      refresh.append(icon('refresh-cw'), element('span', '', 'Refresh diff'));
      header.append(element('code', 'ov-change-path', path), refresh);
      const status = element('p', 'ov-time');
      status.setAttribute('role', 'status');
      const content = element('div', 'ov-file-patches');
      panel.append(header, status, content);
      details.append(summary, panel);

      let loading = false;
      async function load() {
        if (loading || !details.isConnected) return;
        loading = true;
        refresh.setAttribute('aria-disabled', 'true');
        status.hidden = false;
        status.textContent = 'Loading diff…';
        try {
          const url = new URL(diffEndpoint, location.href);
          url.searchParams.set('path', path);
          const response = await fetch(url, {mode: 'same-origin', cache: 'no-store', redirect: 'error',
            signal: AbortSignal.timeout(15000)});
          if (response.status === 404) {
            content.replaceChildren();
            status.textContent = 'This file is no longer in the current change list.';
            return;
          }
          if (!response.ok) throw new Error('Diff unavailable');
          const detail = await response.json();
          if (detail.path !== path || !Array.isArray(detail.sections) || !detail.sections.length) throw new Error('Diff unavailable');
          content.replaceChildren(...detail.sections.map(diffSection));
          status.hidden = true;
        } catch {
          content.replaceChildren();
          status.textContent = 'Diff unavailable. Refresh to try again.';
        } finally {
          loading = false;
          refresh.removeAttribute('aria-disabled');
        }
      }
      details.addEventListener('toggle', () => { if (details.open) void load(); });
      refresh.addEventListener('click', () => void load());
      return details;
    }
    function candidateChangeKind(status) {
      return status === 'Deleted' ? 'destructive' : 'positive';
    }
    function showCandidateChanges(snapshot) {
      const panel = part('candidate-changes');
      panel.hidden = !snapshot;
      if (!snapshot || panel.dataset.revision === snapshot.id) return;
      panel.dataset.revision = snapshot.id;
      panel.open = false;
      const nodes = new Map(snapshot.nodes.filter(node => node.path).map(node => [node.path, node.id]));
      const counts = Map.groupBy(snapshot.changes, file => file.status);
      const badges = ['Added', 'Modified', 'Deleted'].filter(status => counts.has(status))
        .map(status => badge(counts.get(status).length + ' ' + status.toLowerCase(), candidateChangeKind(status)));
      part('candidate-change-counts').replaceChildren(...(badges.length ? badges : [badge('0 changed files')]));
      const body = snapshot.changes.length ? changeTree('Candidate changed files', snapshot.changes.map(file => ({
        path: file.path, node: nodes.get(file.path), badges: [badge(file.status, candidateChangeKind(file.status))],
      }))) : element('p', 'ov-home-empty', 'No changed files recorded for this candidate.');
      part('candidate-change-files').replaceChildren(body);
    }
    function showChanges() {
      const snapshot = evidence.changes;
      part('title').textContent = 'Current code changes';
      part('context').textContent = snapshot || gitEndpoint ? gitStatus : '';
      const changes = part('changes');
      if (changes.firstElementChild && shownChanges === snapshot) return;
      shownChanges = snapshot;
      const collapsed = new Set(Array.from(changes.querySelectorAll('details[data-change-directory]:not([open])'),
        folder => folder.dataset.changeDirectory));
      const expandedFiles = new Set(Array.from(changes.querySelectorAll('.ov-file-details[open]'),
        details => details.closest('[data-change-path]').dataset.changePath));
      const focus = changes.contains(document.activeElement) ? document.activeElement : undefined;
      const focusedFolder = focus?.closest('details[data-change-directory]')?.dataset.changeDirectory;
      const focusedFile = focus?.closest('[data-change-path]')?.dataset.changePath;
      const panel = element('section', 'ov-panel');
      if (snapshot?.files?.length) {
        const header = element('header', 'ov-section');
        header.append(element('h2', '', changedFileCount(snapshot.files)));
        if (!diffEndpoint) header.append(element('p', 'ov-time', 'Open the live preview to see file diffs.'));
        const files = snapshot.files.map(file => {
          const badges = [];
          if (file.conflict) badges.push(badge('Conflict', 'destructive'));
          if (file.untracked) badges.push(badge('Untracked'));
          if (file.staged) badges.push(badge('Staged · ' + file.staged, 'positive'));
          if (file.unstaged) badges.push(badge('Unstaged · ' + file.unstaged, 'attention'));
          return {...file, badges};
        });
        panel.append(header, changeTree('Changed files', files, {collapsed,
          fileDetails: diffEndpoint && ((path, summary) => fileDiffDetails(path, summary, expandedFiles.has(path))),
        }));
      } else {
        const message = !snapshot ? 'No Git worktree is available for this workspace.' : snapshot.error || 'No code changes in this worktree.';
        panel.append(element('p', 'ov-home-empty', message));
      }
      changes.replaceChildren(panel);
      paintIcons(changes);
      if (focusedFile) {
        const file = Array.from(changes.querySelectorAll('[data-change-path]')).find(item => item.dataset.changePath === focusedFile);
        const control = focus.hasAttribute('data-diff-refresh') ? '[data-diff-refresh]' : 'summary';
        file?.querySelector(control)?.focus({preventScroll: true});
      } else if (focusedFolder) {
        const folder = Array.from(changes.querySelectorAll('details'))
          .find(item => item.dataset.changeDirectory === focusedFolder);
        folder?.querySelector('summary').focus({preventScroll: true});
      }
    }
    function showOverviewChanges() {
      const changes = part('home-changes');
      const files = evidence.changes?.files;
      changes.hidden = !gitEndpoint && !files?.length;
      if (!changes.hidden) changes.querySelector('p').textContent = files ? changedFileCount(files) : 'Changes unavailable';
      if (gitEndpoint) part('home-git-status').textContent = gitStatus;
    }
    async function syncGitChanges() {
      if (!gitEndpoint || fetchingGit || document.hidden || (mode !== 'overview' && mode !== 'changes')) return;
      fetchingGit = true;
      try {
        const response = await fetch(gitEndpoint, {mode: 'same-origin', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(5000)});
        if (!response.ok) throw new Error('Git status is unavailable');
        const snapshot = await response.json();
        if (!Array.isArray(snapshot?.files)) throw new Error('Git status must contain a file list');
        if (JSON.stringify(snapshot) !== JSON.stringify(evidence.changes)) evidence.changes = snapshot;
        gitStatus = 'Git worktree · Live sync';
      } catch {
        gitStatus = 'Git sync interrupted · Showing last known changes';
      } finally {
        fetchingGit = false;
        if (mode === 'changes') showChanges();
        if (mode === 'overview') showOverviewChanges();
      }
    }
    function latestBy(snapshots, key) {
      return Array.from(Map.groupBy(snapshots, item => item[key]).values(), ([first]) => first);
    }
    function mapReviewQueue() {
      const closed = new Set(evidence.closedTasks);
      const roadmap = latestBy(states.roadmap.snapshots.filter(item => item.status === 'Draft'), 'group');
      const plan = latestBy(states.plan.snapshots, 'task').filter(item => item.status === 'Draft' && !closed.has(item.task));
      const design = latestBy(states.design.snapshots, 'group')
        .filter(item => !closed.has(item.task) &&
          ['In review', 'Changes requested', 'Reviewer mismatch', 'Source unverified', 'Trace unverified'].includes(item.status));
      const latestPlans = latestBy(states.infrastructure.snapshots.filter(item => item.scope && item.sources.plan), 'scope');
      const infrastructure = latestPlans.filter(item => item.planReadiness ||
        (item.hasChanges && item.qualityStatus !== 'Approved' && !item.handoff));
      const checkpoint = evidence.currentTask;
      const activeCandidate = states.architecture.snapshots.find(item => item.id === checkpoint?.architecture);
      const architecture = activeCandidate && !activeCandidate.handoff && checkpoint.stage !== 'done' && checkpoint.status !== 'done'
        ? [activeCandidate] : [];
      return {roadmap, plan, design, architecture, infrastructure, activeCandidate, latestPlans};
    }
    function showOverview() {
      const roadmap = states.roadmap;
      const current = roadmap.snapshots.find(item => item.id === evidence.governingRoadmap);
      const checkpoint = evidence.currentTask;
      const currentPlan = states.plan.snapshots.find(item => item.id === checkpoint?.plan);
      const taskRoadmap = roadmap.snapshots.find(item => item.id === checkpoint?.revision) ?? current;
      const {roadmap: drafts, plan: draftPlans, design: designs, infrastructure, activeCandidate, latestPlans} = mapReviewQueue();
      const architecture = activeCandidate || states.architecture.snapshots.find(item => item.phase !== 'implementation' &&
        !item.handoff && !evidence.closedTasks?.includes(item.task));
      const local = states.infrastructure.snapshots.some(item => item.scope);

      part('title').textContent = 'Review overview';
      part('context').textContent = local ? 'Saved workspace evidence and local IaC snapshots' : 'Saved workspace evidence';
      const currentSection = element('section', 'ov-home-section ov-home-feature');
      const currentPanel = element('div', 'ov-panel');
      currentPanel.append(currentTaskRow(checkpoint, taskRoadmap, activeCandidate, currentPlan));
      currentSection.append(element('h2', '', 'Current task'), currentPanel);

      const pending = element('section', 'ov-home-section');
      const pendingPanel = element('div', 'ov-panel ov-review-queue');
      for (const draft of drafts.filter(item => !item.paperOnly && item.reviewReady !== false)) pendingPanel.append(overviewRow({
        type: 'Roadmap', title: draft.label, context: snapshotLabel(draft), evidence: draft.note,
        status: draft.status, kind: draft.kind, tab: 'roadmap', revision: draft.id, action: 'Review roadmap',
      }));
      for (const plan of draftPlans) {
        pendingPanel.append(overviewRow({
          type: 'Plan', title: plan.label, context: snapshotLabel(plan), evidence: plan.note, status: plan.status,
          kind: plan.kind, tab: 'plan', revision: plan.id, inspector: 'details', action: 'Review plan',
        }));
      }
      for (const design of designs) {
        pendingPanel.append(overviewRow({
          type: 'Design', title: design.label, context: snapshotLabel(design) + ' · ' + design.task,
          evidence: design.note, status: design.status, kind: qualityKind(design.status),
          tab: 'design', revision: design.id, action: 'Review design',
        }));
      }
      if (architecture && architecture.phase !== 'implementation' && !architecture.handoff) {
        pendingPanel.append(overviewRow({
          type: 'Architecture', title: architecture.label, context: snapshotLabel(architecture) + ' · ' + architecture.task,
          evidence: architecture.fields.Verification,
          status: architecture.status === 'Passed' ? architecture.status : architecture.qualityStatus || architecture.status,
          kind: qualityKind(architecture.qualityStatus),
          tab: 'architecture', revision: architecture.id, action: 'Review architecture',
        }));
      }
      for (const item of infrastructure) {
        pendingPanel.append(overviewRow({
          type: 'Infrastructure', title: 'Review Terraform changes',
          context: snapshotLabel(item) + ' · ' + item.scope,
          evidence: item.fields['Planned changes'],
          status: item.planReadiness || item.qualityStatus || 'Review status unknown',
          kind: item.planReadiness ? item.kind : qualityKind(item.qualityStatus),
          tab: 'infrastructure', revision: item.id, action: 'Review plan',
        }));
      }
      const reviewCount = pendingPanel.childElementCount;
      const pendingTitle = element('h2', '', 'Needs review');
      pendingTitle.id = 'ov-needs-review';
      const pendingHeader = element('div', 'ov-pair');
      pendingHeader.append(pendingTitle);
      pendingPanel.setAttribute('role', 'region');
      pendingPanel.setAttribute('aria-labelledby', pendingTitle.id);
      if (reviewCount) {
        pendingPanel.tabIndex = 0;
        pendingHeader.append(badge(reviewCount + (reviewCount === 1 ? ' item' : ' items')));
      } else {
        pendingPanel.append(element('p', 'ov-home-empty', 'No changes awaiting review.'));
      }
      pending.append(pendingHeader, pendingPanel);
      const home = part('home');
      home.replaceChildren(currentSection);
      const changes = element('section', 'ov-home-section');
      changes.dataset.part = 'home-changes';
      const summary = element('div', 'ov-panel ov-change-row ov-pair');
      const counts = element('div');
      counts.append(element('p'));
      if (gitEndpoint) {
        const status = element('p', 'ov-time');
        status.dataset.part = 'home-git-status';
        counts.append(status);
      }
      summary.append(counts, overviewAction({tab: 'changes', action: 'View changes'}));
      changes.append(element('h2', '', 'Current code changes'), summary);
      home.append(changes);
      showOverviewChanges();
      const openRoadmaps = latestBy([...drafts, ...(current ? [current] : []),
        ...roadmap.snapshots.filter(item => item.status === 'Accepted')], 'group');
      home.append(pending, openItemsPanel(openRoadmaps, designs, architecture, latestPlans));
      if (evidence.warnings.length) home.append(section('Evidence that could not be loaded',
        ...evidence.warnings.map(warning => element('p', '', warning))));
      paintIcons(home);
    }
    function section(title, ...contents) {
      const group = element('section', 'ov-review-section');
      group.append(element('h3', '', title), ...contents);
      return group;
    }
    function traceContext(tab, snapshot, node) {
      const current = evidence.currentTask;
      if (tab === 'overview') {
        return current?.revision && {roadmap: current.revision, task: current.id, plan: current.plan};
      }
      if (tab === 'roadmap') {
        return snapshot?.nodes.some(item => item.id === node) ? {roadmap: snapshot.id, task: node} : undefined;
      }
      if (!snapshot?.governingRoadmap || !snapshot.task) return;
      const designPlans = tab === 'design' ? states.plan.snapshots.filter(plan =>
        plan.designArtifact?.path === snapshot.id &&
        snapshot.artifact.endsWith(' · ' + plan.designArtifact.sha256)) : [];
      const plan = tab === 'plan' ? snapshot.id : snapshot.governingPlan ||
        (designPlans.find(plan => plan.id === current?.plan) ?? designPlans[0])?.id;
      if (plan) return {roadmap: snapshot.governingRoadmap, task: snapshot.task, plan};
    }
    function traceSelect(label, field, value, options, placeholder) {
      const control = element('select', 'cursor-interaction');
      control.dataset.traceField = field;
      if (!value) {
        const empty = element('option', '', placeholder);
        empty.value = '';
        empty.disabled = true;
        control.append(empty);
      }
      for (const [id, name] of options) {
        const option = element('option', '', name);
        option.value = id;
        control.append(option);
      }
      control.value = value || '';
      control.disabled = !options.length;
      const fieldLabel = element('label', '', label);
      fieldLabel.append(control);
      return fieldLabel;
    }
    function traceLocation(replace = false) {
      const query = new URLSearchParams(Object.entries(traceSelection).filter(([, value]) => value));
      const hash = '#traceability' + (query.size ? '?' + query : '');
      if (location.hash !== hash) history[replace ? 'replaceState' : 'pushState'](null, '', hash);
    }
    function traceStage(label, glyph, ...contents) {
      const entry = element('li', 'ov-trace-stage');
      const heading = element('h2', 'ov-icon-label');
      heading.append(icon(glyph), element('span', '', label));
      const body = element('div', 'ov-trace-content ov-panel');
      body.append(...contents);
      entry.append(heading, body);
      return entry;
    }
    function traceRevision(snapshot, label = snapshotLabel(snapshot), status = snapshot.status) {
      const line = element('div', 'ov-pair ov-trace-revision');
      line.append(element('strong', '', label), badge(status, qualityKind(status)));
      return line;
    }
    function traceCheckRows(roadTask, design) {
      return roadTask.checks.map(criterion => {
        const rows = design.traceability.filter(row => row.criterion === criterion);
        return section(criterion, ...(rows.length ? rows.map(row => {
          const component = design.nodes.find(node => node.id === row.node);
          return facts([['Component', component?.name || row.node], ['Design check', row.check], ...designTraceTargets(row)]);
        }) : [element('p', 'ov-time', 'No saved Design trace for this criterion.')]));
      });
    }
    function traceEndpoints(roadmap, task, plan, design) {
      const isBound = snapshot => plan?.status === 'Approved' && snapshot.governingPlan === plan.id &&
        snapshot.governingRoadmap === roadmap.id && snapshot.task === task.id;
      const code = states.architecture.snapshots.filter(isBound);
      const infrastructure = states.infrastructure.snapshots.filter(isBound);
      const link = (tab, snapshot, action, options = {}) => overviewAction({
        tab, revision: snapshot.id, action, title: snapshot.label || snapshot.scope, ...options,
      });
      const maps = code.map(snapshot => {
        const mapped = design && snapshot.governingDesign === design.id
          ? snapshot.nodes.filter(node => node.designNodes?.length) : [];
        const entry = section(snapshot.label, traceRevision(snapshot), link('architecture', snapshot, 'Open code map', {
          inspector: 'details',
        }));
        if (snapshot.qualityCandidate) entry.append(facts([['Candidate', snapshot.qualityCandidate]]));
        if (mapped.length) {
          const references = element('div', 'ov-trace-links');
          for (const node of mapped) {
            const open = link('architecture', snapshot, 'Open code card', {node: node.id, inspector: 'traceability',
              title: node.name});
            open.querySelector('span').textContent = node.name;
            references.append(open);
          }
          entry.append(references);
        } else {
          entry.append(element('p', 'ov-time', 'No saved Design component mapping for this map.'));
        }
        return entry;
      });
      const stacks = infrastructure.map(snapshot => {
        const sameCandidate = code.some(map => map.qualityCandidate === snapshot.qualityCandidate);
        const linkDescription = sameCandidate ? 'Matches a saved code candidate.' :
          code.some(map => map.qualityCandidate) ? 'Separate candidate under this plan.' : 'Linked to this plan’s Terraform candidate.';
        return section(snapshot.scope, traceRevision(snapshot, snapshotLabel(snapshot),
          snapshot.planReadiness || snapshot.qualityStatus || snapshot.status),
          facts([['Candidate', snapshot.qualityCandidate]]), element('p', 'ov-time', linkDescription),
          link('infrastructure', snapshot, 'Open infrastructure revision'));
      });
      const endpoints = element('div', 'ov-trace-endpoints');
      endpoints.append(section('Codebase', ...(maps.length ? maps :
        [element('p', 'ov-time', 'No code map bound to this plan.')])),
      section('Infrastructure', ...(stacks.length ? stacks :
        [element('p', 'ov-time', 'No infrastructure revision bound to this plan.')])));
      return endpoints;
    }
    function showDeliveryTrace() {
      const pane = part('delivery-trace');
      const roads = states.roadmap.snapshots;
      const current = evidence.currentTask;
      const roadmapId = traceSelection.roadmap ?? current?.revision ?? evidence.governingRoadmap ?? roads[0]?.id;
      const roadmap = roads.find(item => item.id === roadmapId);
      const tasks = roadmap?.nodes ?? [];
      const task = traceSelection.task === undefined
        ? tasks.find(item => item.id === current?.id) ?? tasks[0] : tasks.find(item => item.id === traceSelection.task);
      const plans = states.plan.snapshots.filter(item => roadmap && item.task === task?.id && item.governingRoadmap === roadmap.id);
      const plan = traceSelection.plan === undefined
        ? plans.find(item => item.id === current?.plan) ?? plans[0] : plans.find(item => item.id === traceSelection.plan);
      part('title').textContent = 'Delivery trace';
      part('context').textContent = task ? task.name + ' · ' + task.id : '';
      const controls = element('div', 'ov-trace-controls ov-panel');
      controls.append(traceSelect('Roadmap revision', 'roadmap', roadmap?.id, roads.map(item =>
        [item.id, item.label + ' · ' + snapshotLabel(item) + ' · ' + item.status]), 'Select a roadmap revision'),
      traceSelect('Task', 'task', task?.id, tasks.map(item => [item.id, item.name + ' · ' + item.id]), 'Select a task'),
      traceSelect('Plan revision', 'plan', plan?.id, plans.map(item => [item.id, snapshotLabel(item) + ' · ' + item.status]),
        plans.length ? 'Select a plan revision' : 'No plan bound'));
      pane.replaceChildren(controls);
      if (!task) {
        pane.append(element('p', 'ov-home-empty', !roads.length ? 'No saved roadmap revisions.' :
          !roadmap ? 'Select an available roadmap revision.' : 'Select a task in this roadmap revision to start a trace.'));
        return;
      }
      const persisted = {roadmap: roadmap.id, task: task.id, plan: plan?.id};
      if (!traceSelection.plan || plan) traceSelection = persisted;
      traceLocation(true);
      const design = states.design.snapshots.find(item => plan?.designArtifact?.path === item.id &&
        item.artifact.endsWith(' · ' + plan.designArtifact.sha256) && item.governingRoadmap === roadmap.id && item.task === task.id);
      const criteria = element('ul', 'ov-trace-criteria');
      criteria.append(...task.checks.map(value => element('li', '', value)));
      const roadAction = (action, inspector) =>
        overviewAction({tab: 'roadmap', revision: roadmap.id, node: task.id, title: task.name, action, inspector});
      const flow = element('ol', 'ov-trace-steps');
      flow.append(traceStage('Requirements & scopes', 'list-checks',
        section('Acceptance criteria', task.checks.length ? criteria : element('p', 'ov-time', 'No criteria saved for this task.')),
        facts([['In scope', roadmap.fields.Scope || 'No entries recorded'],
          ['Out of scope', roadmap.fields.Excluded || 'No entries recorded']]),
        roadAction('Open requirements evidence', 'evidence')),
      traceStage('Roadmap', 'clipboard-list', traceRevision(roadmap), element('p', '', roadmap.note),
        facts([['Task', task.name], ['Owner', task.owner], ['Task status', task.state]]),
        roadAction('Open roadmap task', 'details')),
      traceStage('Plan', 'file-check', ...(plan ? [traceRevision(plan),
        ...(plan.issue ? [element('p', 'ov-time', plan.issue)] : []),
        facts([['Paths', plan.fields.Scope || 'No paths recorded'],
          ...['Git endpoint', 'Expected test targets'].filter(label => plan.fields[label])
            .map(label => [label, plan.fields[label]])]),
        overviewAction({tab: 'plan', revision: plan.id, inspector: 'details', action: 'Open plan scope', title: plan.label})] :
        [element('p', 'ov-time', plans.length ? 'Select a plan revision for this task.' : 'No plan bound to this roadmap task.')])),
      traceStage('Design', 'boxes', ...(design ? [traceRevision(design), element('p', '', design.note),
        overviewAction({tab: 'design', revision: design.id, action: 'Open Design traceability', title: design.label,
          inspector: 'traceability'}), ...traceCheckRows(task, design)] : [element('p', 'ov-time',
        plan?.hasDesignProof ? 'Design link could not be verified against the selected plan.' :
          'No Design revision is bound to this plan.')])),
      traceStage('Codebase & infrastructure', 'file-code', traceEndpoints(roadmap, task, plan, design)));
      pane.append(flow);
      paintIcons(pane);
    }
    function taskLink(id, label = id, glyph = 'corner-down-right') {
      const control = button('ov-task-link ov-icon-label', false);
      control.removeAttribute('aria-pressed');
      control.dataset.node = id;
      control.append(icon(glyph), element('span', '', label));
      return control;
    }
    function showRoadmapReview(pane, snapshot) {
      const review = snapshot.review;
      pane.append(element('h3', '', 'Review ' + snapshotLabel(snapshot)), element('p', '', review.outcome));
      if (review.decisions.length) {
        for (const decision of review.decisions) {
          const callout = element('section', 'ov-review-callout');
          callout.append(element('h3', '', 'Open decision'), element('p', '', decision.question), facts([
            ['Decision owner', decision.owner],
            ['Recommendation', decision.recommendation],
            ['Impact', decision.impact],
          ]));
          const affected = element('div', 'ov-side-actions');
          affected.append(...decision.tasks.map(id => taskLink(id)));
          callout.append(affected);
          pane.append(callout);
        }
      }
      pane.append(section('Scope', facts([
        ['Included', snapshot.fields.Scope],
        ['Excluded', review.out],
        ['Git endpoint', review.endpoint],
      ])));
      pane.append(section('Review outcome', facts([
        ['Decision', snapshot.decision],
        ['Next at this review', review.next || 'See the task record'],
      ])));
    }
    function ruleFacts(rule) {
      const timing = {'test-first': 'During test-first work', 'implementation-exit': 'Before candidate review',
        'quality-gate': 'At the final Quality Gate'}[rule.enforceAt];
      const schedule = timing ? [['Enforced', timing], ['Tasks', rule.tasks?.join(', ') || 'All tasks']] : [];
      const metric = rule.metric ? [['Metric target', rule.metric.operator + ' ' + rule.metric.target + ' ' + rule.metric.unit]] : [];
      return [['Applies', rule.applies], ...schedule, ['Passes when', rule.pass], ...metric, ['Evidence', rule.evidence],
        ['Decider', rule.decider], ['If unmet', rule.onFail]];
    }
    function gateDisclosure(name, rows, open, status) {
      const disclosure = element('details', 'ov-gate');
      disclosure.open = open;
      const heading = element('summary', 'cursor-interaction');
      if (status) {
        const kind = qualityKind(status);
        const title = element('span', 'ov-gate-title');
        title.append(element('span', '', name), badge(status, kind));
        heading.append(title);
      } else {
        heading.textContent = name;
      }
      disclosure.append(heading, facts(rows));
      return disclosure;
    }
    function showRoadmapGates(pane, snapshot, activeGate = 'approve') {
      pane.append(element('h3', '', snapshotLabel(snapshot) + ' gate rules'));
      for (const [key, rules] of Object.entries(snapshot.gates)) {
        for (const rule of rules) {
          const name = key === 'approve' ? 'Approve' : 'Quality';
          pane.append(gateDisclosure(name + ' · ' + rule.title, ruleFacts(rule), key === activeGate));
        }
      }
    }
    function declaredGateFacts(rules) {
      return (rules || []).flatMap(rule => [['Declared rule', rule.title], ...ruleFacts(rule)]);
    }
    function qualityDecisionLabel(snapshot) {
      const decision = snapshot.qualityDecision;
      if (decision) return (decision.outcome === 'approved' ? 'Approved' : 'Changes requested') +
        ' · ' + decision.by + ' · ' + decision.reference + (snapshot.qualityStatus === 'Stale evidence' ? ' · Historical candidate' : '');
      return snapshot.qualityDecisionIssue || 'No human Quality decision verified';
    }
    function showSnapshotGates(pane, snapshot) {
      const roadmap = states.roadmap.snapshots.find(item => item.id === snapshot.governingRoadmap);
      const rules = roadmap?.gates || {};
      const reviewingDesign = mode === 'design';
      const reviewingPlan = mode === 'plan';
      const implementation = snapshot.phase === 'implementation';
      pane.append(element('h3', '', snapshotLabel(snapshot) + ' gate decisions'), element('p', 'ov-time',
        roadmap ? 'Rules from governing roadmap ' + roadmap.version : 'Governing roadmap and gate rules unavailable.'));
      if (reviewingDesign) {
        const review = [['Design review', snapshot.status]];
        if (snapshot.decision) review.push(['Recorded decision', snapshot.decision]);
        if (snapshot.decisionIssue) review.push(['Verification', snapshot.decisionIssue]);
        pane.append(facts(review));
      }

      const approve = [['Decision', snapshot.approval || (reviewingPlan ? snapshot.status : 'No Approve decision recorded')]];
      if (reviewingPlan && snapshot.readiness) approve.push(['Delivery readiness', snapshot.readiness]);
      if (reviewingPlan && snapshot.readinessReason) approve.push(['Reason', snapshot.readinessReason]);
      if (snapshot.plan) approve.push(['Task plan', snapshot.plan]);
      approve.push(...declaredGateFacts(reviewingPlan || reviewingDesign ? rules.approve?.filter(rule =>
        !rule.tasks?.length || rule.tasks.includes(snapshot.task)) : rules.approve));

      const quality = [['Decision', implementation || reviewingPlan ? 'Evaluate on the delivery candidate' :
        qualityDecisionLabel(snapshot)]];
      if (!reviewingDesign && !reviewingPlan && !implementation && snapshot.source) quality.push(['Candidate and base', snapshot.source]);
      if (snapshot.qualityCandidate) quality.push(['Workflow candidate', snapshot.qualityCandidate]);
      if (reviewingDesign) quality.push(['Implementation evidence', 'No implementation candidate linked']);
      else if (!reviewingPlan) quality.push(['Check results', snapshot.fields['Workflow verification'] || snapshot.fields.Verification]);
      if (!reviewingPlan && snapshot.readiness) quality.push(['Gate verification', snapshot.readiness]);
      if (snapshot.sources) {
        quality.push(
          ['Terraform plan', snapshot.sources.plan || 'Unavailable'],
          ['Plan completeness', snapshot.fields['Plan completeness']],
          ['Plan applyability', snapshot.fields['Plan applyability']],
          ['Apply record', snapshot.fields['Apply status']],
        );
        if (snapshot.artifact) quality.push(['Saved evidence', snapshot.artifact]);
      }
      if (snapshot.handoff || snapshot.handoffStatus) {
        quality.push(['Git handoff', snapshot.handoff ? 'Verified · ' + snapshot.handoff : snapshot.handoffStatus]);
      }
      quality.push(...declaredGateFacts(rules.quality?.filter(rule =>
        !snapshot.task || !rule.enforceAt || !rule.tasks?.length || rule.tasks.includes(snapshot.task))));
      pane.append(
        gateDisclosure('Approve', approve, reviewingDesign || reviewingPlan,
          snapshot.approval ? 'Passed' : reviewingPlan ? snapshot.status : 'Not recorded'),
        gateDisclosure('Quality', quality, !reviewingDesign && !reviewingPlan, snapshot.qualityStatus || 'Not recorded'),
      );
    }
    function inspectorEntity(id, name, summary) {
      const identity = element('div', 'ov-inspector-entity');
      if (name && name !== id) identity.append(element('h3', '', name));
      identity.append(element('code', '', id));
      if (summary) identity.append(element('p', '', summary));
      return identity;
    }
    function showRoadmapTask(pane, snapshot, task, historical) {
      pane.append(inspectorEntity(task.id, task.name, task.summary));
      const metadata = facts([['Status at review', task.state], ['Owner', task.owner], ['Priority', task.priority],
        ...(task.coarseCard ? [['Coarse card', task.coarseCard]] : []),
        ...(task.estimateMinutes ? [['Estimate', task.estimateMinutes + ' min']] : [])]);
      metadata.classList.add('ov-task-facts');
      pane.append(metadata);
      if (task.blocker) {
        const blocker = element('section', 'ov-review-callout');
        blocker.append(element('h3', '', 'What is blocking it'), element('p', '', task.blocker));
        pane.append(blocker);
      }
      const criteria = task.checks.length ? element('ul') : element('p', '', 'No acceptance criteria saved.');
      if (task.checks.length) criteria.append(...task.checks.map(check => element('li', '', check)));
      pane.append(section('Acceptance criteria', criteria));
      if (task.dependencies.length) pane.append(section('Prerequisites', ...task.dependencies.map(id => taskLink(id))));
      const downstream = snapshot.nodes.filter(node => node.dependencies.includes(task.id));
      if (downstream.length) pane.append(section('Unlocks', ...downstream.map(node => taskLink(node.id))));
      const decisions = snapshot.review.decisions.filter(decision => decision.tasks.includes(task.id));
      if (decisions.length) {
        const question = element('p', '', decisions[0].question);
        if (historical) {
          pane.append(section('Open decision', question));
          return;
        }
        const action = button('ov-task-link ov-icon-label', false);
        action.removeAttribute('aria-pressed');
        action.dataset.inspector = 'overview';
        action.append(icon('circle-help'), element('span', '', 'See the decision in Review'));
        pane.append(section('Open decision', question, action));
      }
    }
    function showTestCases(pane, snapshot) {
      pane.append(element('h3', '', snapshotLabel(snapshot) + ' test cases'));
      const cases = snapshot.testCases || [];
      if (!cases.length) {
        pane.append(element('p', '', mode === 'plan' ? 'No planned checks are available.' : snapshot.sources?.plan
          ? 'This plan contains no readable check results.'
          : 'No test or check results recorded for this snapshot.'));
      } else {
        const source = mode === 'plan' ? 'Planned checks and verifiers' :
          mode === 'architecture' ? 'Recorded candidate check results' : 'Plan-time checks · ' + snapshot.sources.plan;
        showCheckResults(pane, source, cases);
      }
      if (mode === 'plan' && snapshot.fields['Expected RED']) {
        pane.append(section('Expected RED', element('p', 'ov-test-detail', snapshot.fields['Expected RED'])));
      }
      if (snapshot.workflowChecks?.length) showCheckResults(pane, 'Approved workflow checks', snapshot.workflowChecks);
    }
    function showCheckResults(pane, source, cases) {
      const counts = ['Passed', 'Failed', 'Error', 'Planned', 'Pending', 'Stale', 'Unverified', 'Unknown', 'Not recorded']
        .map(status => [status, cases.filter(item => item.status === status).length])
        .filter(([, count]) => count)
        .map(([status, count]) => count + ' ' + status.toLowerCase());
      pane.append(element('p', 'ov-time', source), element('p', '', counts.join(' · ')));
      const rows = element('ul', 'ov-tests');
      const badgeKinds = {Passed: 'positive', Failed: 'destructive', Error: 'destructive', Pending: 'attention',
        Stale: 'attention', Unverified: 'attention', Unknown: 'attention'};
      for (const test of cases) {
        const row = element('li', 'ov-test-row');
        const head = element('div', 'ov-test-row-head');
        head.append(element('strong', '', test.name), badge(test.status, badgeKinds[test.status]));
        row.append(head);
        if (test.detail) row.append(element('p', 'ov-test-detail', test.detail));
        rows.append(row);
      }
      pane.append(rows);
    }
    function showDesignNode(pane, node, {showName = true} = {}) {
      pane.append(inspectorEntity(node.id, showName ? node.name : '', node.summary));
      if (node.preview) {
        const preview = element('figure', 'ov-screen-preview');
        const content = element('div', 'ov-pair');
        const message = element('p', '', node.preview.message);
        if (node.preview.error) message.dataset.kind = 'error';
        content.append(message, element('span', 'ov-screen-action', node.preview.action));
        preview.append(element('figcaption', '', 'Screen preview'), content);
        pane.append(preview);
      } else {
        const fields = Object.entries(node.contract ?? node.details);
        if (node.contract || fields.length) pane.append(section(node.contract ? 'Contract' : 'System details', facts(fields)));
      }
      const criteria = element('ul');
      criteria.append(...node.checks.map(check => element('li', '', check)));
      pane.append(section('Acceptance criteria', criteria));
    }
    function showDesignDecisions(pane, snapshot) {
      pane.append(element('h3', '', snapshotLabel(snapshot) + ' design decisions'));
      if (!snapshot.designDecisions.length) pane.append(element('p', '', 'No open decisions saved for this revision.'));
      for (const decision of snapshot.designDecisions) {
        const card = element('section', 'ov-review-callout');
        const state = element('div', 'ov-pair');
        state.append(element('span', 'ov-time', decision.discipline + ' · ' + decision.owner),
          badge(decision.status, decision.status === 'Open' ? 'attention' : 'positive'));
        card.append(state, element('h3', '', decision.question), element('p', '', decision.rationale));
        pane.append(card);
      }
    }
    function showSupportingDesign(pane, snapshot, openGroup) {
      pane.append(element('h3', '', snapshotLabel(snapshot) + ' design details'));
      for (const [key, {label, item, icon: glyph}] of Object.entries(designDetails)) {
        const {nodes, edges} = snapshot[key];
        if (!nodes.length) continue;
        const group = element('details', 'ov-gate');
        group.open = key === openGroup;
        const heading = element('summary', 'cursor-interaction');
        heading.append(withIcon(glyph, element('span', '', label + ' · ' + nodes.length + ' ' + item +
          (nodes.length === 1 ? '' : 's'))));
        group.append(heading);
        const names = new Map(nodes.map(node => [node.id, node.name]));
        const outgoing = Map.groupBy(edges, edge => edge.from);
        for (const node of nodes) {
          const detail = element('details', 'ov-gate');
          const content = element('div', 'ov-previous-details');
          showDesignNode(content, node, {showName: false});
          const connections = outgoing.get(node.id);
          if (connections?.length) {
            content.append(section('Connections', ...connections.map(edge =>
              element('p', '', edge.label + ' → ' + names.get(edge.to)))));
          }
          detail.append(element('summary', 'cursor-interaction', node.name), content);
          group.append(detail);
        }
        pane.append(group);
      }
    }
    function designTraceTargets({qualityRule, testCases, testScenarios}) {
      return [
        ['Quality rule', qualityRule],
        ...(testCases ? [['Planned case IDs', testCases.join(', ')]] : []),
        ...(testScenarios ? [['Planned scenario IDs', testScenarios.join(', ')]] : []),
      ];
    }
    function showDesignTraces(pane, snapshot) {
      pane.append(element('h3', '', 'Requirements and planned checks'));
      const roadmap = roadmapTaskAction(snapshot);
      if (roadmap) pane.append(roadmap);
      if (snapshot.traceIssue) pane.append(element('p', 'ov-diff-note', snapshot.traceIssue));
      for (const row of snapshot.traceability) {
        const name = snapshot.nodes.find(node => node.id === row.node)?.name;
        pane.append(section(row.criterion, taskLink(row.node, name), facts([
          ['Design check', row.check], ...designTraceTargets(row),
        ])));
      }
      if (snapshot.untracedCriteria.length) {
        const items = element('ul');
        items.append(...snapshot.untracedCriteria.map(criterion => element('li', '', criterion)));
        pane.append(section('Criteria without a saved trace', items));
      }
    }
    function roadmapTaskAction(snapshot) {
      const roadmap = states.roadmap.snapshots.find(item => item.id === snapshot.governingRoadmap);
      const task = roadmap?.nodes.find(node => node.id === snapshot.task);
      if (task) return overviewAction({tab: 'roadmap', revision: roadmap.id, node: task.id,
        action: 'Open roadmap task', title: task.name});
    }
    function showArchitectureTrace(pane, snapshot, node) {
      pane.append(element('h3', '', node.name));
      if (node.path) pane.append(element('code', '', node.path));
      if (node.designNodesInherited) {
        const component = snapshot.nodes.find(item => item.id === node.component);
        pane.append(element('p', 'ov-time', 'Design links from ' + component.name));
      }

      const design = states.design.snapshots.find(item => item.id === snapshot.governingDesign);
      if (design) {
        const links = (node.designNodes ?? []).map(id => design.nodes.find(item => item.id === id)).filter(Boolean);
        const designSection = section('Design ' + snapshotLabel(design));
        if (!links.length) {
          designSection.append(element('p', '', 'No component mapping saved for this card.'),
            overviewAction({tab: 'design', revision: design.id, action: 'Open design revision', title: design.label}));
        }
        for (const component of links) {
          const open = overviewAction({tab: 'design', revision: design.id, node: component.id,
            action: 'Open design component', title: component.name});
          const rows = design.traceability.filter(row => row.node === component.id);
          designSection.append(section(component.name, open, ...(rows.length ? rows.map(row => facts([
            ['Roadmap criterion', row.criterion], ['Design check', row.check], ...designTraceTargets(row),
          ])) : [element('p', '', 'No roadmap criterion linked to this component.')])));
        }
        pane.append(designSection);
      } else {
        pane.append(section('Design', element('p', '', snapshot.designIssue || 'No verified Design revision is linked to this map.')));
      }

      const roadmap = states.roadmap.snapshots.find(item => item.id === snapshot.governingRoadmap);
      const task = roadmap?.nodes.find(item => item.id === snapshot.task);
      if (task) {
        const scope = [['In scope', roadmap.fields.Scope], ['Out of scope', roadmap.fields.Excluded]].filter(([, value]) => value);
        const roadSection = section('Roadmap ' + snapshotLabel(roadmap));
        if (scope.length) roadSection.append(facts(scope));
        roadSection.append(roadmapTaskAction(snapshot));
        pane.append(roadSection);
      }
      if (snapshot.planScope) {
        const plan = section('Approved plan scope', facts([
          ['Plan', snapshot.plan], ['Paths', snapshot.planScope.join('\n')],
        ]));
        if (states.plan.snapshots.some(item => item.id === snapshot.governingPlan)) {
          plan.append(overviewAction({tab: 'plan', revision: snapshot.governingPlan, inspector: 'details',
            action: 'Open plan scope', title: task?.name || snapshot.task}));
        }
        pane.append(plan);
      }
    }
    function testSuiteFacts({layer, setup, verifier}) {
      return [['Layer', layer], ['Shared setup', setup], ['Verifier', verifier]].filter(([, value]) => value);
    }
    function testTypesFor(item, layer) {
      const types = item.types ?? [];
      if (types.some(type => type !== 'regression')) return types;
      const key = layer.toLowerCase().replace(/[\s_-]+/g, '');
      const inherited = key === 'endtoend' ? 'e2e' : key;
      return Object.hasOwn(testTypeLabels, inherited) ? [...new Set([inherited, ...types])] : types;
    }
    function testTypeBadges(types) {
      return types.map(type => {
        const mark = badge(testTypeLabels[type]);
        mark.dataset.testType = type;
        return mark;
      });
    }
    function testDesignFacts({setup, action, expected, cases}) {
      return [['Setup', setup], ['Action', action], ['Expected result', expected], ['Linked cases', cases?.join(', ')]]
        .filter(([, value]) => value);
    }
    function showTestSuiteDesign(pane, {testSuites = [], traceability}) {
      pane.append(element('h3', '', 'Test suite design'));
      if (!testSuites.length) {
        pane.append(element('p', '', 'No test suite design saved for this revision.'));
        if (traceability.length) pane.append(element('p', 'ov-time', 'Open Traceability for the saved planned test IDs.'));
        return;
      }
      const count = (number, label) => number + ' ' + label + (number === 1 ? '' : 's');
      const counts = suites => [
        count(suites.reduce((sum, suite) => sum + suite.scenarios.length, 0), 'scenario'),
        count(suites.reduce((sum, suite) => sum + suite.cases.length, 0), 'case'),
      ].join(' · ');
      pane.append(element('p', 'ov-time', count(testSuites.length, 'suite') + ' · ' + counts(testSuites)));
      for (const [index, suite] of testSuites.entries()) {
        const group = element('details', 'ov-gate ov-test-suite');
        group.open = index === 0;
        const heading = element('summary', 'cursor-interaction');
        const title = element('span', 'ov-gate-title');
        const types = new Set([...suite.scenarios, ...suite.cases].flatMap(item => testTypesFor(item, suite.layer)));
        title.append(withIcon('flask-conical', element('span', '', suite.name)), badge(counts([suite])), ...testTypeBadges([...types]));
        heading.append(title);
        const body = element('div', 'ov-previous-details');
        body.append(facts([['Suite ID', suite.id], ...testSuiteFacts(suite)]));
        for (const [label, items, refs] of [['Scenarios', suite.scenarios, 'testScenarios'], ['Cases', suite.cases, 'testCases']]) {
          if (!items.length) continue;
          body.append(section(label, ...items.map(item => {
            const detail = element('details', 'ov-gate');
            const types = testTypesFor(item, suite.layer);
            const rows = testDesignFacts(item);
            const traced = traceability.filter(row => row[refs]?.includes(item.id));
            if (traced.length) rows.push(
              ['Roadmap criteria', [...new Set(traced.map(row => row.criterion))].join('\n')],
              ['Quality rules', [...new Set(traced.map(row => row.qualityRule))].join(', ')],
            );
            const summary = element('summary', 'cursor-interaction');
            const title = element('span', 'ov-gate-title');
            title.append(element('span', '', item.name), element('code', 'ov-time', item.id), ...testTypeBadges(types));
            summary.append(title);
            detail.append(summary, facts(rows));
            return detail;
          })));
        }
        group.append(heading, body);
        pane.append(group);
      }
    }
    function changedFields(before, after) {
      return [...new Set([...Object.keys(after), ...Object.keys(before)])]
        .filter(key => before[key] !== after[key]).map(key => [key, before[key], after[key]]);
    }
    function mapCardFields(node) {
      const lines = values => values?.length ? values.join('\n') : undefined;
      const record = values => lines(Object.entries(values ?? {}).sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => key + ' · ' + value));
      return {
        Name: node.name, Summary: node.summary, Status: node.state, Owner: node.owner, Priority: node.priority,
        'Coarse card': node.coarseCard, Estimate: node.estimateMinutes && node.estimateMinutes + ' min',
        Blocker: node.blocker, 'Acceptance criteria': node.provenance ? undefined : lines(node.checks),
        Dependencies: lines(node.dependencies?.slice().sort()), Path: node.path, Component: node.component,
        'Design links': lines(node.designNodes), 'Design links inherited': node.designNodesInherited === undefined
          ? undefined : node.designNodesInherited ? 'Yes' : 'No',
        'Design details': record(node.details), Contract: record(node.contract), 'Screen preview': record(node.preview),
        'Planned action': node.planned, 'Resource source': sourceLabels[node.provenance?.inventory],
        'Dependency source': sourceLabels[node.provenance?.dependencySource], 'Path source': sourceLabels[node.provenance?.pathSource],
      };
    }
    function compareFieldValues(before, after, labels, richPlanText = false) {
      const values = element('div', 'ov-diff-value');
      for (const [index, text] of [before, after].entries()) {
        const cell = element('div');
        const content = richPlanText && text ? planDocument(text, {outline: false}) : element('p', 'ov-diff-text', text ?? '—');
        cell.append(element('span', 'ov-diff-version', labels[index]), content);
        values.append(cell);
      }
      return values;
    }
    function showCardChanges(pane, selected, origin, comparison, change, connections) {
      const card = element('div', 'ov-compare-card');
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', 'Card changes');
      const label = element('span', 'ov-time', snapshotLabel(origin));
      if (change) card.append(withChange(change, label));
      else card.append(badge('Unchanged'));
      if (change === 'added') card.append(element('p', '', 'Only in the selected revision.'));
      if (change === 'deleted') card.append(element('p', '', 'Only in the baseline revision.'));
      if (change === 'edited') {
        const fields = changedFields(mapCardFields(comparison.before.get(selected.id)), mapCardFields(selected));
        if (fields.length) {
          const details = element('details', 'ov-card-diff');
          const summary = element('summary', 'cursor-interaction', 'Changed fields (' + fields.length + ')');
          const labels = ['Baseline · ' + snapshotLabel(comparison.prior), 'Selected · ' + snapshotLabel(origin)];
          details.append(summary, ...fields.map(([key, before, after]) => {
            const row = element('div', 'ov-card-diff-row');
            row.append(element('h4', '', key), compareFieldValues(before, after, labels));
            return row;
          }));
          card.append(details);
        }
        const changed = connections.filter(edge => edge.change).length;
        if (changed) card.append(element('p', '', changed + (changed === 1 ? ' changed connection' : ' changed connections')));
        const proofChanged = comparison.proofChanges.has(selected.id);
        if (proofChanged) card.append(element('p', '', 'Saved file content or mode changed.'));
        const paths = comparison.attributePaths.get(selected.id);
        if (paths) card.append(section('Planned attribute changes', element('p', '', paths)));
        if (!fields.length && !changed && !proofChanged && !paths) {
          card.append(element('p', '', 'Saved card metadata changed.'));
        }
      }
      pane.append(card);
    }
    function showPlanCompare(pane, fields) {
      const card = element('section', 'ov-compare-card');
      card.append(element('h3', '', 'Plan changes'));
      if (!fields.length) card.append(element('p', '', 'No recorded plan changes.'));
      else {
        const links = element('div', 'ov-compare-links');
        for (const [name] of fields) {
          const link = button('ov-button ov-icon-label', false);
          link.removeAttribute('aria-pressed');
          link.dataset.planCompareField = name;
          link.append(icon('arrow-right'), element('span', '', name));
          links.append(link);
        }
        card.append(links);
      }
      pane.append(card);
    }
    function showInspector(data, snapshot, selection, comparison, planFields) {
      const pane = part('inspector');
      pane.replaceChildren();
      pane.classList.toggle('ov-trace-inspector', mode === 'architecture' && selection.inspector === 'traceability');
      if (planFields) showPlanCompare(pane, planFields);
      if (selection.inspector === 'decisions') {
        showDesignDecisions(pane, snapshot);
        return;
      }
      if (selection.inspector === 'supporting') {
        showSupportingDesign(pane, snapshot, selection.detailGroup);
        return;
      }
      if (mode === 'design' && selection.inspector === 'traceability') {
        showDesignTraces(pane, snapshot);
        return;
      }
      if (selection.inspector === 'suites') {
        showTestSuiteDesign(pane, snapshot);
        return;
      }
      if (selection.inspector === 'tests') {
        showTestCases(pane, snapshot);
        return;
      }
      if (selection.inspector === 'evidence') {
        pane.append(element('h3', '', snapshotLabel(snapshot) + ' evidence'));
        const rows = Object.entries(data.rows).filter(([key]) => snapshot[key]).map(([key, label]) => [label, snapshot[key]]);
        if (mode === 'architecture') {
          rows.unshift(['Verification', snapshot.fields.Verification]);
          if (snapshot.fields.Coverage) rows.push(['Coverage', snapshot.fields.Coverage]);
        }
        if (mode === 'infrastructure') {
          rows.unshift(...Object.entries(sourceLabels).map(([source, label]) => [label, snapshot.sources[source] || 'Unavailable']),
            ...['Planned changes', 'Verification', 'Apply status'].map(label => [label, snapshot.fields[label]]));
        }
        pane.append(facts(rows));
        if (comparison) {
          const details = element('details', 'ov-gate');
          details.append(element('summary', 'cursor-interaction', 'Revision field changes'),
            comparisonDetails(snapshot, comparison.prior, comparison.attributes).diff);
          pane.append(details);
        }
        return;
      }
      if (selection.inspector === 'overview') {
        showRoadmapReview(pane, snapshot);
        return;
      }
      if (selection.inspector === 'gates') {
        if (mode === 'roadmap') showRoadmapGates(pane, snapshot, selection.gate);
        else showSnapshotGates(pane, snapshot);
        return;
      }
      if (mode === 'plan') {
        const roadmap = states.roadmap.snapshots.find(item => item.id === snapshot.governingRoadmap);
        const task = roadmap?.nodes.find(item => item.id === snapshot.task);
        pane.append(element('h3', '', 'Plan scope'), facts([
          ['Task', snapshot.task],
          ['Roadmap', snapshot.roadmapVersion],
          ...(task?.checks.length ? [['Acceptance criteria', task.checks.join('\n')]] : []),
          ...['Scope', 'Git endpoint', 'Test paths', 'Production paths', 'Non-code paths', 'Prerequisites'].map(label =>
            [label, snapshot.fields[label]]).filter(([, value]) => value),
        ]));
        if (roadmap) pane.append(overviewAction({tab: 'roadmap', revision: roadmap.id, node: snapshot.task,
          action: 'Review roadmap task', title: snapshot.label}));
        return;
      }
      const nodes = comparison?.nodes || snapshot.nodes;
      const selected = nodes.find(node => node.id === selection.node) || nodes[0];
      if (!selected) {
        pane.append(element('p', '', 'No items in this snapshot.'));
        return;
      }
      const change = comparison?.changes.get(selected.id);
      const origin = change === 'deleted' ? comparison.prior : snapshot;
      const connections = comparison?.edges.filter(edge => edge.from === selected.id || edge.to === selected.id);
      if (comparison) showCardChanges(pane, selected, origin, comparison, change, connections);
      if (mode === 'architecture' && selection.inspector === 'traceability') {
        showArchitectureTrace(pane, origin, selected);
        return;
      }
      showMapNode(pane, origin, selected, {historical: origin !== snapshot,
        connections, nodes: comparison?.nodes});
      if (mode !== 'design' && connections?.some(edge => edge.change)) {
        pane.append(section('Connection changes', ...connections.filter(edge => edge.change).map(edge => {
          const peer = edge.from === selected.id ? edge.to : edge.from;
          const text = edge.from === selected.id ? edge.label + ' → ' : '← ' + edge.label + ' · ';
          const label = element('span', '', text);
          label.append(taskLink(peer));
          return withChange(edge.change, label);
        })));
      }
      if (change === 'edited') {
        const details = element('details', 'ov-gate');
        const previous = element('div', 'ov-previous-details');
        showMapNode(previous, comparison.prior, comparison.before.get(selected.id), {historical: true});
        details.append(element('summary', 'cursor-interaction', 'Previous details'),
          element('p', 'ov-time', snapshotLabel(comparison.prior)), previous);
        pane.append(details);
      }
    }
    function withChange(change, label) {
      const row = element('div', 'ov-map-change-line');
      row.append(mapChangeBadge(change), label);
      return row;
    }
    function showMapNode(pane, snapshot, selected, {historical = false,
      connections = (snapshot.edges || []).filter(edge => edge.from === selected.id || edge.to === selected.id),
      nodes = snapshot.nodes} = {}) {
      if (mode === 'roadmap') {
        showRoadmapTask(pane, snapshot, selected, historical);
        return;
      }
      if (mode === 'design') {
        if (selected.discipline) pane.append(element('p', 'ov-time', designDetails[selected.discipline].label));
        showDesignNode(pane, selected);
        if (connections.length) {
          pane.append(section('Connections', ...connections.map(edge => {
            const outbound = edge.from === selected.id;
            const direction = outbound ? 'Outgoing · ' : 'Incoming · ';
            const row = element('p', '', direction + edge.label + ' · ');
            const peer = outbound ? edge.to : edge.from;
            row.append(taskLink(peer, nodes.find(node => node.id === peer)?.name));
            const label = edge.change ? withChange(edge.change, row) : row;
            if (!edge.contract) return label;
            const connection = element('div', 'ov-review-callout');
            const disclosure = element('details', 'ov-data-contract');
            const heading = element('summary', 'cursor-interaction', 'Data contract');
            heading.setAttribute('aria-label', 'Data contract for ' + edge.label);
            disclosure.append(heading, facts(Object.entries(edge.contract)));
            connection.append(label, disclosure);
            return connection;
          })));
        }
        if (snapshot.traceability.some(row => row.node === selected.id)) {
          const roadmap = roadmapTaskAction(snapshot);
          if (roadmap) pane.append(roadmap);
        }
        return;
      }
      pane.append(inspectorEntity(selected.id, selected.name, selected.provenance ? '' : selected.summary));
      if (selected.provenance) {
        const {inventory, dependencySource, pathSource} = selected.provenance;
        const observed = inventory === 'state' ? 'Recorded in state' : snapshot.sources.state ? 'No match in supplied state' : 'State file unavailable';
        pane.append(facts([
          ['Resource source', sourceLabels[inventory]],
          ['Observed state', observed],
          ['Planned action', selected.planned ? selected.planned + ' · Plan file' : 'No action recorded'],
          ['Terraform file', selected.path ? selected.path + ' · ' + sourceLabels[pathSource] : 'Source location unavailable'],
          ['Dependencies', dependencySource
            ? (selected.dependencies.join(', ') || 'None recorded') + ' · ' + sourceLabels[dependencySource]
            : 'Dependency information unavailable'],
        ]));
      } else {
        if (selected.path) {
          const pathFacts = [[selected.state === 'Planned' ? 'Planned path' : 'Source path', selected.path]];
          if (mode === 'architecture' && selected.state && selected.state !== 'Planned') {
            pathFacts.push(['Candidate change', selected.state]);
          }
          pane.append(facts(pathFacts));
        }
        if (selected.component) pane.append(section('Component', taskLink(selected.component)));
        if (selected.relationships?.length) {
          const edges = selected.relationships.map(edge => {
            const outbound = edge.from === selected.id;
            return facts([[outbound ? 'To' : 'From', outbound ? edge.to : edge.from],
              ['Relationship', edge.label + ' · ' + edge.confidence],
              ...(edge.source ? [['Source', edge.source.path + ':' + edge.source.line]] : [])]);
          });
          const links = [...new Set(selected.relationships.map(edge => edge.from === selected.id ? edge.to : edge.from))];
          pane.append(section('Relationships', ...links.map(id => taskLink(id)), ...edges));
        }
      }
      const items = element('ul');
      for (const item of selected.checks) items.append(element('li', '', item));
      if (selected.checks.length) pane.append(items);
    }
    function mapEdges(snapshot) {
      if (snapshot.edges) return snapshot.edges.map(edge => ({...edge, kind: 'relationship'}));
      if (mode === 'architecture') {
        const edges = new Map();
        const connected = new Set();
        for (const node of snapshot.nodes) {
          for (const {from, to, label, confidence} of node.relationships) {
            edges.set(JSON.stringify([from, to, label, confidence]), {from, to, label, kind: confidence});
            connected.add(JSON.stringify([from, to]));
          }
        }
        for (const {id, component} of snapshot.nodes) {
          if (component && !connected.has(JSON.stringify([component, id]))) {
            edges.set(JSON.stringify([component, id, 'contains']), {from: component, to: id,
              label: 'Contains', kind: 'contains'});
          }
        }
        return [...edges.values()];
      }
      const visible = new Set(snapshot.nodes.map(node => node.id));
      const label = mode === 'roadmap' ? 'Prerequisite for' : 'Required by';
      return snapshot.nodes.flatMap(node => (node.dependencies || []).filter(id => visible.has(id))
        .map(from => ({from, to: node.id, label, kind: 'dependency'})));
    }

    function showGraph(items, activeId, {edges, flow, comparison}) {
      const data = states[mode];
      const selection = selections[mode];
      const mapIcon = data.mapIcon || {roadmap: 'list-checks', architecture: 'file-code', infrastructure: 'boxes'}[mode];
      const key = JSON.stringify([mode, selection.id, comparison?.prior.id]);
      map.show({
        key, label: data.mapLabel, edges, flow, active: activeId,
        cards: items.map(node => ({
          id: node.id,
          create() {
            const choice = button('ov-node', false);
            choice.dataset.node = node.id;
            const nodeIcon = designDetails[node.discipline]?.icon || mapIcon;
            choice.append(withIcon(nodeIcon, element('strong', '', node.name)));
            const source = node.path || (node.id !== node.name ? node.id : '');
            if (source) choice.append(element('code', '', source));
            const summary = node.summary || node.note;
            if (summary) choice.append(element('span', 'ov-node-summary', summary));
            const change = comparison?.changes.get(node.id);
            if (change) {
              choice.dataset.change = change;
              choice.append(mapChangeBadge(change));
            }
            if (node.state && node.state !== mapChangeLabels[change]) {
              const kind = node.kind || (['Blocked', 'Deleted'].includes(node.state) ? 'destructive' :
                ['Ready', 'Modified', 'Added'].includes(node.state) ? 'positive' : 'neutral');
              choice.append(badge(node.state, kind));
            }
            return choice;
          },
        })),
      });
    }
    function showFlow(flows, selection, snapshot) {
      const {name, steps, connections} = flows[selection.flow];
      const step = steps[selection.step];
      const next = steps[selection.step + 1];
      const edges = mapEdges(snapshot);
      const byDirection = Map.groupBy(edges.map((edge, index) => ({...edge, index})),
        edge => JSON.stringify([edge.from, edge.to]));
      const transitions = steps.slice(1).map((target, index) => {
        const candidates = byDirection.get(JSON.stringify([steps[index].node, target.node])) ?? [];
        const matches = candidates.filter(edge => connections ? edge.label === connections[index] :
          (edge.kind === 'dependency' || edge.kind === 'relationship' || edge.kind === 'confirmed'));
        return matches.length === 1 ? matches[0].index : undefined;
      });
      part('flow-choice').hidden = flows.length < 2;
      part('flow-label').hidden = flows.length > 1;
      part('flow-label').textContent = name;
      const picker = part('flow-select');
      picker.replaceChildren();
      flows.forEach((flow, index) => {
        const option = element('option', '', flow.name);
        option.value = index;
        option.selected = index === selection.flow;
        picker.append(option);
      });
      part('flow-progress').textContent = 'Step ' + (selection.step + 1) + ' of ' + steps.length;
      part('flow-title').textContent = step.name;
      part('flow-note').textContent = step.note;
      part('flow-next').hidden = !next;
      const nextEdge = edges[transitions[selection.step]];
      part('flow-next').textContent = next ? (nextEdge ? 'Next · ' + nextEdge.label + ' → ' : 'Next in review order · ') + next.name : '';
      part('flow-jump').hidden = steps.length < 2;
      const jump = part('flow-step-select');
      jump.replaceChildren(...steps.map((item, index) => {
        const option = element('option', '', (index + 1) + '. ' + item.name);
        option.value = index;
        option.selected = index === selection.step;
        return option;
      }));
      root.querySelector('[data-move="-1"]').setAttribute('aria-disabled', String(selection.step === 0));
      root.querySelector('[data-move="1"]').setAttribute('aria-disabled', String(selection.step === steps.length - 1));
      const active = selection.flowNode ?? step.node;
      part('flow-key').hidden = !step.node && !next?.node;
      part('flow-key-current').hidden = !step.node;
      part('flow-key-next').hidden = !next?.node || next.node === step.node;
      showGraph(snapshot.nodes, active, {edges, flow: {name, index: selection.step, nodes: steps.map(item => item.node), transitions}});
      return step;
    }
    function comparePlanAttributes(snapshot, prior) {
      const rows = [];
      let redacted = false;
      if (!prior.planAttributes || !snapshot.planAttributes) return {rows, redacted};
      for (const id of new Set([...prior.planAttributes.keys(), ...snapshot.planAttributes.keys()])) {
        const before = prior.planAttributes.get(id) || new Map();
        const after = snapshot.planAttributes.get(id) || new Map();
        const paths = [];
        for (const path of new Set([...before.keys(), ...after.keys()])) {
          const previous = before.get(path);
          const current = after.get(path);
          if (previous === null || current === null) redacted = true;
          else if (previous !== current) paths.push(path);
        }
        if (paths.length) rows.push([id, paths.sort().join(', ')]);
      }
      return {rows, redacted};
    }
    function contentKey(value) {
      return JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
    }
    function compareEdges(after, before) {
      const identity = edge => JSON.stringify([edge.from, edge.to, edge.label]);
      const groups = Map.groupBy(before, identity);
      const compared = [];
      for (const [id, current] of Map.groupBy(after, identity)) {
        const previous = groups.get(id) || [];
        const changed = [];
        for (const edge of current) {
          const key = contentKey(edge);
          const match = previous.findIndex(item => contentKey(item) === key);
          if (match === -1) changed.push(edge);
          else {
            compared.push(edge);
            previous.splice(match, 1);
          }
        }
        compared.push(...changed.map((edge, index) => ({...edge, change: index < previous.length ? 'edited' : 'added'})));
        previous.splice(0, changed.length);
      }
      for (const previous of groups.values()) {
        compared.push(...previous.map(edge => ({...edge, change: 'deleted'})));
      }
      return compared;
    }
    function compareMaps(snapshot, prior) {
      // A candidate may keep a deleted file as a review card even though its path is absent.
      const present = node => mode !== 'architecture' || node.state !== 'Deleted';
      const before = new Map(prior.nodes.filter(present).map(node => [node.id, node]));
      const after = new Map(snapshot.nodes.filter(present).map(node => [node.id, node]));
      const edgesIn = (revision, nodes) => mapEdges(revision).filter(edge => nodes.has(edge.from) && nodes.has(edge.to));
      const edges = compareEdges(edgesIn(snapshot, after), edgesIn(prior, before));
      const changedEndpoints = new Set(edges.filter(edge => edge.change).flatMap(edge => [edge.from, edge.to]));
      const attributes = comparePlanAttributes(snapshot, prior);
      const attributePaths = new Map(attributes.rows);
      const changes = new Map();
      const proofChanges = new Set();
      const content = ({fileProof, relationships, dependencies, ...node}) => contentKey({
        ...node, dependencies: dependencies?.slice().sort(),
        relationships: relationships?.map(contentKey).sort(),
      });
      for (const [id, node] of after) {
        const previous = before.get(id);
        if (!previous) changes.set(id, 'added');
        else {
          if (node.fileProof && previous.fileProof && contentKey(node.fileProof) !== contentKey(previous.fileProof)) {
            proofChanges.add(id);
          }
          if (changedEndpoints.has(id) || attributePaths.has(id) || proofChanges.has(id) || content(node) !== content(previous)) {
            changes.set(id, 'edited');
          }
        }
      }
      const nodes = [...after.values()];
      for (const [id, node] of before) {
        if (after.has(id)) continue;
        nodes.push(node);
        changes.set(id, 'deleted');
      }
      return {nodes, edges, changes, prior, before, attributes, attributePaths, proofChanges};
    }
    function comparisonDetails(snapshot, prior, attributes = {rows: [], redacted: false}) {
      const diff = element('div', 'ov-diff');
      if (mode === 'architecture' && (snapshot.base !== prior.base || snapshot.plan !== prior.plan)) {
        diff.append(element('p', 'ov-diff-note', 'Different plan or Git base. Comparing saved review details.'));
      }
      if (mode === 'infrastructure' && snapshot.artifact) {
        diff.append(element('p', 'ov-diff-note', 'Comparing saved metadata. Redacted instance numbers are assigned independently in each revision.'));
      }
      const fields = changedFields(prior.fields, snapshot.fields);
      const labels = [snapshotLabel(prior), snapshotLabel(snapshot)];
      for (const [key, before, after] of fields) {
        const row = element('div', 'ov-diff-row');
        if (mode === 'plan') {
          row.dataset.comparisonField = key;
          row.tabIndex = -1;
          row.setAttribute('role', 'group');
          row.setAttribute('aria-label', key);
        }
        row.append(element('h3', '', key), compareFieldValues(before, after, labels, mode === 'plan' && key === 'Plan text'));
        diff.append(row);
      }
      if (attributes.rows.length) {
        const row = element('div', 'ov-diff-row');
        row.append(element('h3', '', 'Planned attribute changes'), facts(attributes.rows));
        diff.append(row);
      }
      if (attributes.redacted) diff.append(element('p', 'ov-diff-note', 'Sensitive values are redacted in this comparison.'));
      const changed = fields.length + Number(attributes.rows.length > 0);
      if (!changed && !attributes.redacted) diff.append(element('p', 'ov-diff-row', 'No recorded changes in these fields.'));
      return {diff, changed, fields};
    }
    function render() {
      const onHome = mode === 'overview';
      const onChanges = mode === 'changes';
      const onTrace = mode === 'traceability';
      const review = part('review');
      const selected = selections[mode];
      const snapshot = states[mode]?.snapshots.find(item => item.id === selected.id);
      part('home').hidden = !onHome;
      part('changes').hidden = !onChanges;
      part('delivery-trace').hidden = !onTrace;
      part('open-trace').hidden = !traceContext(mode, snapshot, selected?.node);
      part('empty').hidden = true;
      part('sources').hidden = mode !== 'infrastructure';
      review.hidden = onHome || onChanges || onTrace;
      if (shownMode !== mode) {
        part('viewport').scrollTop = 0;
        shownMode = mode;
      }
      root.querySelectorAll('[data-mode]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.mode === mode)));
      if (onHome || onChanges || onTrace) {
        map.clear();
        if (onTrace) {
          showDeliveryTrace();
          return;
        }
        if (onChanges) showChanges();
        else showOverview();
        void syncGitChanges();
        return;
      }
      const data = states[mode];
      const selection = selected;
      const prior = baseline(data, selection);
      const comparing = selection.view === 'compare' && prior;
      const flows = snapshot ? walkthroughs(data, snapshot) : [];
      if (selection.view === 'flows' && !flows.length) selection.view = 'snapshot';
      const playing = selection.view === 'flows';
      part('title').textContent = data.title;
      part('context').textContent = snapshot?.scope ?
        (snapshot.artifact ? 'Workspace evidence' : 'Local files') + ' · Terraform · ' + snapshot.scope : snapshot?.label || '';
      part('source-chain').hidden = !snapshot?.sources;
      if (!snapshot) {
        map.clear();
        review.hidden = true;
        const empty = part('empty');
        empty.hidden = false;
        empty.textContent = {
          roadmap: 'No roadmap revisions saved yet.',
          plan: 'No task plans saved yet.',
          design: 'No design review evidence saved yet.',
          architecture: 'No architecture snapshots saved yet.',
          infrastructure: 'Load a state file, plan file, or parsed IaC AST to start review.',
        }[mode];
        return;
      }
      const hasDesignDetails = mode === 'design' && (snapshot.frontend.nodes.length || snapshot.backend.nodes.length);
      const hasTrace = mode === 'architecture' ||
        (mode === 'design' && (snapshot.governingRoadmap || snapshot.traceability.length || snapshot.traceIssue));
      const availableInspector = name => data.inspectorTabs.includes(name) &&
        (name !== 'supporting' || hasDesignDetails) && (name !== 'traceability' || hasTrace);
      if (!availableInspector(selection.inspector)) selection.inspector = 'details';
      part('history-heading').textContent = data.headings.history;
      part('workspace-heading').textContent = comparing ? 'Compare' : data.headings.workspace;
      part('inspector-heading').textContent = data.headings.inspector;
      showCandidateChanges(mode === 'architecture' && !snapshot.phase && !comparing && !playing ? snapshot : null);
      part('plan-summary').hidden = mode !== 'infrastructure';
      if (mode === 'infrastructure') {
        const body = part('plan-body');
        body.replaceChildren(facts([
          ['Planned changes', snapshot.fields['Planned changes']],
          ['Plan completeness', snapshot.fields['Plan completeness']],
          ['Plan applyability', snapshot.fields['Plan applyability']],
          ['Quality decision', qualityDecisionLabel(snapshot)],
          ['Apply record', snapshot.fields['Apply status']],
        ]));
        if (snapshot.fields['Resource impact']) {
          body.append(element('p', 'ov-plan-impact', snapshot.fields['Resource impact']));
        }
        if (snapshot.outputs?.length) {
          body.append(section('Output actions', facts(snapshot.outputs)));
        }
      }
      if (snapshot.sources) {
        const chain = part('source-chain');
        chain.replaceChildren();
        Object.entries(sourceLabels).forEach(([source, label], index) => {
          if (index) chain.append(element('span', '', '→'));
          chain.append(badge(label + (snapshot.sources[source] ? '' : ' unavailable'), snapshot.sources[source] ? 'neutral' : 'attention'));
        });
      }
      const working = new Set((mapReviewQueue()[mode] || []).map(item => item.id));
      showHistory(data.snapshots, snapshot, working);
      const label = snapshotLabel(snapshot);
      part('snapshot-heading').textContent = comparing ? snapshotLabel(prior) + ' → ' + label : label;
      const status = part('map-status');
      const approval = approvalBadge(snapshot);
      const boundReadiness = mode === 'plan' && snapshot.readiness && !['Paper-only', 'Historical'].includes(snapshot.readiness);
      status.hidden = Boolean(comparing) || Boolean(approval && !boundReadiness && !snapshot.handoff && snapshot.status !== 'Passed');
      showApproval(part('map-approval'), comparing ? undefined : approval);
      part('map-wip').hidden = Boolean(comparing) || !working.has(snapshot.id);
      if (!status.hidden) {
        const pill = mapProgression(snapshot);
        if (status.textContent !== pill.textContent || status.firstElementChild?.dataset.kind !== pill.dataset.kind) {
          status.replaceChildren(pill);
        }
      }
      part('snapshot-note').textContent = snapshot.note;
      part('snapshot-button-label').textContent = mode === 'plan' ? 'Document' : 'Snapshot';
      root.querySelectorAll('[data-view]').forEach(control => {
        control.hidden = (control.dataset.view === 'compare' && !prior) || (control.dataset.view === 'flows' && !flows.length) ||
          (control.dataset.view === 'source' && mode !== 'plan');
        control.setAttribute('aria-pressed', String(control.dataset.view === selection.view));
      });
      part('compare-controls').hidden = !comparing;
      const legend = part('map-comparison-legend');
      legend.hidden = !comparing || mode === 'plan';
      part('flow-controls').hidden = !playing;
      part('flow-key').hidden = true;
      part('caption').hidden = playing;
      const select = part('compare-base');
      select.replaceChildren();
      for (const item of data.snapshots.filter(item => item.id !== snapshot.id && revisionGroup(item) === revisionGroup(snapshot))) {
        const option = element('option', '', snapshotLabel(item) + ' · ' + item.status);
        option.value = item.id;
        option.selected = item.id === prior?.id;
        select.append(option);
      }
      let inspectorSelection = selection;
      let comparison;
      let planFields;
      if (comparing && mode !== 'plan') {
        comparison = compareMaps(snapshot, prior);
        const {nodes, edges, changes, attributes} = comparison;
        const active = nodes.find(node => node.id === selection.node)?.id || changes.keys().next().value || nodes[0]?.id;
        inspectorSelection = {...selection, node: active};
        showGraph(nodes, active, {edges, comparison});
        const counts = Map.groupBy(changes.values(), change => change);
        legend.replaceChildren(...Object.entries(mapChangeLabels).map(([change, label]) =>
          mapChangeBadge(change, label + ' ' + (counts.get(change)?.length || 0))));
        part('caption').textContent = (changes.size ? 'Select a card to inspect its revision details.' : 'No recorded map changes.')
          + (attributes.redacted ? ' Sensitive values are redacted.' : '');
      } else if (comparing) {
        map.clear();
        const {diff, changed, fields} = comparisonDetails(snapshot, prior);
        planFields = fields;
        part('snapshot-body').replaceChildren(diff);
        part('caption').textContent = changed + (changed === 1 ? ' recorded change' : ' recorded changes')
          + ' · ' + snapshotLabel(prior) + ' → ' + label;
      } else if (playing) {
        const step = showFlow(flows, selection, snapshot);
        inspectorSelection = {
          detailGroup: selection.detailGroup,
          node: selection.flowNode ?? step.node ?? selection.node,
          inspector: selection.flowInspector || (selection.flowNode ? 'details' : step.inspector),
          gate: selection.flowNode ? undefined : step.gate,
        };
      } else if (mode === 'plan') {
        map.clear();
        const body = part('snapshot-body');
        const content = !snapshot.body ? element('p', 'ov-home-empty', 'The plan text could not be verified.') :
          selection.view === 'source' ? element('pre', 'ov-plan-text', snapshot.body) : planDocument(snapshot.body);
        body.replaceChildren(content);
        const note = snapshot.readinessReason || snapshot.issue;
        part('caption').textContent = note || '';
        part('caption').hidden = !note;
      } else {
        const active = snapshot.nodes.find(node => node.id === selection.node)?.id || snapshot.nodes[0]?.id;
        inspectorSelection = {...selection, node: active};
        showGraph(snapshot.nodes, active, {edges: mapEdges(snapshot)});
        part('caption').textContent = mode === 'design' && !snapshot.hasSystemMap
          ? 'Showing saved screens and service steps. This revision has no recorded system map.' : data.caption;
      }
      part('detail-button-label').textContent = data.detailLabel;
      part('inspector-revision').hidden = Boolean(comparing);
      part('inspector-range').hidden = !comparing;
      if (comparing) {
        part('inspector-baseline').textContent = snapshotLabel(prior);
        part('inspector-selected').textContent = label;
        showApproval(part('inspector-baseline-approval'), approvalBadge(prior));
        showApproval(part('inspector-selected-approval'), approvalBadge(snapshot));
      } else {
        part('inspector-revision').textContent = label;
      }
      root.querySelectorAll('.ov-inspector > header [data-inspector]').forEach(control => {
        control.hidden = !availableInspector(control.dataset.inspector);
        control.setAttribute('aria-pressed', String(control.dataset.inspector === inspectorSelection.inspector));
      });
      showInspector(data, snapshot, inspectorSelection, comparison, planFields);
      paintIcons(review);
      const workspaceKey = [mode, snapshot.id, selection.view].join(':');
      if (shownWorkspace !== workspaceKey) {
        part('workspace').scrollTop = 0;
        shownWorkspace = workspaceKey;
      }
      const inspectorKey = JSON.stringify([mode, snapshot.id, comparing ? prior.id : null, inspectorSelection.detailGroup, inspectorSelection.inspector,
        inspectorSelection.node, inspectorSelection.gate]);
      if (shownInspector !== inspectorKey) {
        part('inspector').scrollTop = 0;
        shownInspector = inspectorKey;
      }
    }
    function showStep(selection, index) {
      selection.step = index;
      selection.flowInspector = null;
      selection.flowNode = null;
      render();
    }
    function revealFlowStep() {
      const active = part('snapshot-body').querySelector('[aria-current="step"]');
      if (!active) return;
      const workspace = part('workspace');
      const scrollsOnItsOwn = getComputedStyle(workspace).overflowY === 'auto';
      const scrollArea = scrollsOnItsOwn ? workspace : part('viewport');
      const frame = scrollArea.getBoundingClientRect();
      const inset = scrollsOnItsOwn ? workspace.firstElementChild.getBoundingClientRect().height : 0;
      const bounds = active.getBoundingClientRect();
      const next = part('snapshot-body').querySelector('[data-flow-role="next"]')?.getBoundingClientRect();
      const end = next && next.bottom - bounds.top < frame.height - inset - 16
        ? Math.max(bounds.bottom, next.bottom) : bounds.bottom;
      const top = frame.top + inset + 8;
      if (bounds.top < top) scrollArea.scrollTop += bounds.top - top;
      else if (end > frame.bottom - 8) scrollArea.scrollTop += end - frame.bottom + 8;
    }
    root.addEventListener('click', event => {
      const control = event.target.closest('button');
      if (!control || !root.contains(control) || control.getAttribute('aria-disabled') === 'true') return;
      const selection = selections[mode];
      if (control.dataset.mode) {
        mode = control.dataset.mode;
        if (mode === 'traceability') traceLocation();
        else if (location.hash.split('?', 1)[0] !== '#' + mode) history.pushState(null, '', '#' + mode);
        render();
      } else if (control === part('open-trace')) {
        const snapshot = states[mode]?.snapshots.find(item => item.id === selection.id);
        const context = traceContext(mode, snapshot, selection?.node);
        if (!context) return;
        traceSelection = context;
        mode = 'traceability';
        traceLocation();
        render();
        root.querySelector('[data-mode="traceability"]').focus();
      } else if (control.dataset.openReview) {
        const fromTrace = mode === 'traceability';
        mode = control.dataset.openReview;
        const data = states[mode];
        if (data) {
          const target = data.snapshots.find(item => item.id === control.dataset.targetRevision);
          Object.assign(selections[mode], {id: target.id, view: 'snapshot', step: 0, flow: 0,
            flowInspector: null, flowNode: null, detailGroup: undefined, node: control.dataset.targetNode || target.nodes[0]?.id,
            inspector: control.dataset.targetInspector || (['roadmap', 'design'].includes(mode) ? 'details' : 'evidence')});
          if (fromTrace) {
            const {id, node, inspector} = selections[mode];
            const params = new URLSearchParams({revision: id, inspector});
            if (node) params.set('node', node);
            history.pushState(null, '', '#' + mode + '?' + params);
          }
        }
        render();
        root.querySelector('[data-mode="' + mode + '"]').focus();
      } else if (control.dataset.view) {
        if (selection.view !== control.dataset.view) selection.flowNode = null;
        selection.view = control.dataset.view;
        render();
      } else if (control.dataset.planCompareField) {
        const target = [...part('snapshot-body').querySelectorAll('[data-comparison-field]')]
          .find(row => row.dataset.comparisonField === control.dataset.planCompareField);
        if (target) {
          target.focus({preventScroll: true});
          target.scrollIntoView({block: 'start'});
        }
      } else if (control.dataset.revision) {
        const data = states[mode];
        const snapshot = data.snapshots.find(item => item.id === control.dataset.revision);
        if (selection.id === snapshot.id && selection.view === 'snapshot') return;
        Object.assign(selection, {id: snapshot.id, detailGroup: undefined, view: 'snapshot', flow: 0, flowInspector: null});
        if (!snapshot.nodes.some(node => node.id === selection.node)) selection.node = snapshot.nodes[0]?.id;
        showStep(selection, 0);
        Array.from(part('history').querySelectorAll('button')).find(option => option.dataset.revision === selection.id)?.focus();
      } else if (control.dataset.move) {
        showStep(selection, selection.step + Number(control.dataset.move));
        revealFlowStep();
      } else if (control.dataset.node) {
        const id = control.dataset.node;
        if (selection.view === 'flows') {
          const data = states[mode];
          const snapshot = data.snapshots.find(item => item.id === selection.id);
          const steps = walkthroughs(data, snapshot)[selection.flow].steps;
          const later = steps.findIndex((step, index) => step.node === id && index > selection.step);
          const index = later === -1 ? steps.findIndex(step => step.node === id) : later;
          if (index !== -1) showStep(selection, index);
          else {
            selection.flowNode = id;
            selection.flowInspector = null;
            render();
          }
          return;
        }
        selection.node = id;
        if (mode !== 'architecture' || selection.inspector !== 'traceability') selection.inspector = 'details';
        render();
        const selectedNode = Array.from(part('snapshot-body').querySelectorAll('button')).find(option => option.dataset.node === id);
        (selectedNode || root.querySelector('.ov-side-actions [data-inspector="details"]')).focus({preventScroll: true});
      } else if (control.dataset.inspector) {
        const inspector = control.dataset.inspector;
        if (selection.view === 'flows') selection.flowInspector = inspector;
        else selection.inspector = inspector;
        render();
        if (!control.isConnected) root.querySelector('.ov-side-actions [data-inspector="' + inspector + '"]').focus();
      } else {
        return;
      }
    });
    part('delivery-trace').addEventListener('change', event => {
      const {traceField: field} = event.target.dataset;
      if (!field) return;
      if (field === 'roadmap') traceSelection = {};
      if (field === 'task') delete traceSelection.plan;
      traceSelection[field] = event.target.value;
      traceLocation(true);
      showDeliveryTrace();
      part('delivery-trace').querySelector('[data-trace-field="' + field + '"]').focus({preventScroll: true});
    });
    part('compare-base').addEventListener('change', event => {
      selections[mode].comparison = event.target.value;
      render();
    });
    part('flow-select').addEventListener('change', event => {
      const selection = selections[mode];
      selection.flow = Number(event.target.value);
      showStep(selection, 0);
    });
    part('flow-step-select').addEventListener('change', event => {
      showStep(selections[mode], Number(event.target.value));
      revealFlowStep();
    });
    part('snapshot-body').addEventListener('keydown', event => {
      const selection = selections[mode];
      if (selection?.view !== 'flows' || !event.target.closest('[data-node]')) return;
      const direction = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1}[event.key];
      if (!direction) return;
      event.preventDefault();
      const next = selection.step + direction;
      if (next < 0 || next >= part('flow-step-select').options.length) return;
      showStep(selection, next);
      part('snapshot-body').querySelector('[aria-current="step"]')?.focus();
    });

    let localCount = 0;
    const sourceForm = part('source-form');
    const loadButton = part('load-snapshot');
    async function readSource(file, label) {
      if (!file) return null;
      try {
        return JSON.parse(await file.text());
      } catch {
        throw new Error(label + ' could not be read as JSON.');
      }
    }
    async function loadSnapshot() {
      if (loadButton.disabled || !sourceForm.reportValidity()) return;
      const scope = sourceForm.elements.scope.value.trim();
      const error = part('source-error');
      error.textContent = '';
      if (!scope) {
        error.textContent = 'Enter the stack and environment for these files.';
        return;
      }
      const files = Object.keys(sourceLabels).map(source => [source, sourceForm.elements[source].files[0]])
        .filter(([, file]) => file);
      if (!files.length) {
        error.textContent = 'Choose at least one source file.';
        return;
      }
      loadButton.disabled = true;
      try {
        const sources = Object.fromEntries(files.map(([source, file]) => [source, file.name]));
        const documents = Object.fromEntries(await Promise.all(files.map(async ([source, file]) =>
          [source, await readSource(file, sourceLabels[source])])));
        const projection = readSources(sources, documents, {transientAttributes: true});
        const id = 'LOCAL-' + ++localCount;
        const snapshot = makeSnapshot(projection, {id, scope, time: new Date().toISOString()});
        states.infrastructure.snapshots.unshift(snapshot);
        Object.assign(selections.infrastructure, {id, comparison: null, view: 'snapshot', flow: 0, step: 0,
          flowInspector: null, flowNode: null, node: snapshot.nodes[0]?.id, inspector: 'details'});
        sourceForm.reset();
        sourceForm.elements.scope.value = scope;
        part('source-loader').open = false;
        render();
        if (mode === 'infrastructure') part('history').querySelector('[aria-pressed="true"]').focus();
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        loadButton.disabled = false;
      }
    }
    loadButton.addEventListener('click', loadSnapshot);
    sourceForm.addEventListener('submit', event => {
      event.preventDefault();
      loadSnapshot();
    });
    window.addEventListener('hashchange', () => {
      openHash();
      render();
    });
    openHash();
    paintIcons(root);
    render();
    if (gitEndpoint) {
      document.addEventListener('visibilitychange', syncGitChanges);
      window.setInterval(syncGitChanges, 1500);
    }
  })();
