  (() => {
    const root = document.getElementById('overdrive-review');
    const part = name => root.querySelector('[data-part="' + name + '"]');
    const evidence = JSON.parse(document.getElementById('review-data').textContent);
    const candidateInspector = ['details', 'gates', 'tests', 'evidence'];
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
        title: 'Design review',
        inspectorTabs: ['details', 'decisions', 'gates', 'evidence'],
        headings: {history: 'Design history', inspector: 'Design inspector'},
        tracks: {
          frontend: {label: 'Frontend', heading: 'Interaction map', mapLabel: 'Frontend interaction',
            caption: 'Select a screen state to inspect its behavior and acceptance criteria',
            detailLabel: 'Screen', flowName: 'Frontend interaction', mapIcon: 'panels-top-left'},
          backend: {label: 'Backend', heading: 'Service flow', mapLabel: 'Backend service flow',
            caption: 'Select a step to inspect its contract and acceptance criteria',
            detailLabel: 'Contract', flowName: 'Backend service flow', mapIcon: 'server'},
          system: {label: 'System Design', heading: 'System map', mapLabel: 'System boundaries and data flows',
            caption: 'Select a component to inspect its boundaries, connections, and acceptance criteria',
            detailLabel: 'Component', flowName: 'System walkthrough', mapIcon: 'boxes'},
        },
        snapshots: evidence.design || [],
        rows: {decision: 'Design decision', source: 'Design source', artifact: 'Review evidence'},
      },
      architecture: {
        title: 'Architecture review',
        mapLabel: 'Component and file relationships',
        caption: 'Select a component or file to inspect its relationships',
        detailLabel: 'Details',
        inspectorTabs: candidateInspector,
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

    function snapshotForTrack(snapshot, track) {
      return snapshot && track ? {...snapshot, ...snapshot[track]} : snapshot;
    }

    function designTrack(snapshot, preferred) {
      const tracks = states.design.tracks;
      if (Object.hasOwn(tracks, preferred)) return preferred;
      return Object.keys(tracks).find(track => snapshot?.[track]?.nodes.length) || 'frontend';
    }

    const selections = Object.fromEntries(Object.entries(states).map(([mode, data]) => {
      const first = data.snapshots[0];
      const track = data.tracks ? designTrack(first) : undefined;
      return [mode, {id: (mode === 'plan' && evidence.currentTask?.plan) || first?.id,
        comparison: null, view: 'snapshot', flow: 0, step: 0, flowInspector: null,
        track, node: snapshotForTrack(first, track)?.nodes[0]?.id,
        inspector: mode === 'roadmap' ? 'overview' : 'details'}];
    }));
    let mode = 'overview';
    function openHash() {
      const [tab, parameters] = location.hash.slice(1).split('?');
      mode = tab === 'changes' || Object.hasOwn(states, tab) ? tab : 'overview';
      const query = new URLSearchParams(parameters);
      const data = states[mode];
      const snapshot = data?.snapshots.find(item => item.id === query.get('revision'));
      if (snapshot) {
        const selection = selections[mode];
        const track = data.tracks ? designTrack(snapshot, query.get('track')) : undefined;
        Object.assign(selection, {id: snapshot.id, view: 'snapshot', flow: 0, step: 0, flowInspector: null, track,
          node: snapshotForTrack(snapshot, track).nodes[0]?.id});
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
      boxes: 'm12 2 5 3v6l-5 3-5-3V5z m-5 9-5 3v5l5 3 5-3v-5 m5-3 5 3v5l-5 3-5-3',
      'git-commit-horizontal': 'M3 12h5m8 0h5 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0z',
      'arrow-right': 'M4 12h16m-7-7 7 7-7 7',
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
    function overviewAction({tab, revision, node, inspector, track, action, title, actionIcon}) {
      const open = button('ov-button ov-icon-label', false);
      open.removeAttribute('aria-pressed');
      open.dataset.openReview = tab;
      if (revision) open.dataset.targetRevision = revision;
      if (node) open.dataset.targetNode = node;
      if (inspector) open.dataset.targetInspector = inspector;
      if (track) open.dataset.targetTrack = track;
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
    function mapProgression(snapshot) {
      if (snapshot.planReadiness) return badge(snapshot.planReadiness, snapshot.kind);
      if (snapshot.handoff) return badge('Handed off', 'positive');
      if (snapshot.status === 'Passed') return badge(snapshot.status, snapshot.kind);
      if (snapshot.qualityStatus) {
        const status = snapshot.qualityStatus;
        const label = {Pending: 'Quality pending', Approved: 'Quality approved'}[status] ?? status;
        return badge(label, qualityKind(status));
      }
      return badge(snapshot.status, snapshot.kind);
    }
    function openItemGroup(title, items, empty, decisionGroup = false) {
      const group = element('div', 'ov-open-group');
      group.append(element('h3', '', title));
      if (!items.length) group.append(element('p', 'ov-home-empty', empty));
      for (const item of items) {
        const row = element('article', decisionGroup ? 'ov-open-row ov-open-decision' : 'ov-open-row');
        const detail = element('div');
        const context = element('div', 'ov-pair');
        context.append(element('span', 'ov-time', item.context));
        if (item.status) context.append(badge(item.status, item.kind));
        detail.append(context, element('h4', '', item.title));
        if (item.evidence) detail.append(element('p', 'ov-home-evidence', item.evidence));
        row.append(detail, overviewAction(item));
        group.append(row);
      }
      return group;
    }
    function openItemsPanel(roadmap, designs, architecture, plans) {
      const decisions = [];
      const issues = [];
      if (roadmap) {
        const context = 'Roadmap ' + snapshotLabel(roadmap) + ' · ' + roadmap.status;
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
        for (const [track, profile] of Object.entries(states.design.tracks)) {
          for (const decision of design[track].designDecisions.filter(item => item.status === 'Open')) {
            decisions.push({tab: 'design', revision: design.id, title: decision.question,
              context: design.task + ' · Design ' + snapshotLabel(design) + ' · ' + decision.owner + ' · ' + profile.label,
              evidence: decision.rationale,
              inspector: 'decisions', track, action: 'Review decision', actionIcon: 'circle-help'});
          }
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
      const stages = {groom: 'Groom', plan: 'Plan', implementation: 'Implementation', review: 'Review',
        quality: 'Quality', handoff: 'Handoff', done: 'Done'};
      const status = statuses[checkpoint.status] || (task ? task.state + ' in ' + roadmap.version : 'Status not recorded');
      const action = checkpoint.stage === 'plan' && plan ? {tab: 'plan', revision: plan.id,
        inspector: 'details', action: 'Review plan'} : architecture ? {tab: 'architecture', revision: architecture.id,
        inspector: architecture.phase === 'implementation' ? 'details' : 'gates',
        action: architecture.phase === 'implementation' ? 'View blueprint' : 'View candidate gates'} :
        task ? {tab: 'roadmap', revision: roadmap.id, node: task.id, action: 'Open task'} : {};
      const details = [
        ['Stage', stages[checkpoint.stage]], ['Owner', checkpoint.owner || task?.owner], ['Blocker', checkpoint.blocker],
        ['Next action', checkpoint.next], ['Quality', architecture?.qualityStatus],
        ['Git handoff', architecture?.handoff || architecture?.handoffStatus],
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
      const groups = [];
      for (const [id, items] of Map.groupBy(snapshots, revisionGroup)) {
        const group = element('details', 'ov-history-group');
        group.dataset.group = id;
        const activeGroup = id === revisionGroup(selected);
        group.open = activeGroup || expanded.has(id);
        group.toggleAttribute('data-selected', activeGroup);
        const heading = element('summary', 'cursor-interaction');
        const title = element('span', 'ov-history-identity');
        const label = items[0].scope || id;
        const commonTitle = items.every(item => item.label === items[0].label) ? items[0].label : undefined;
        title.append(element('strong', '', mode === 'infrastructure' && !items[0].artifact ? label + ' (local imports)' : label));
        if (commonTitle && commonTitle !== label) title.append(element('span', 'ov-time', commonTitle));
        const meta = element('span', 'ov-history-meta');
        meta.append(element('span', 'ov-time', items.length + (items.length === 1 ? ' revision' : ' revisions')));
        if (items.some(item => working.has(item.id))) meta.append(workInProgressBadge());
        heading.append(icon('chevron-right'), title, meta);
        const revisions = element('div', 'ov-history-revisions');
        for (const item of items) {
          const activeRevision = item.id === selected.id;
          const option = button('ov-revision', activeRevision);
          option.dataset.revision = item.id;
          const revisionMeta = element('span', 'ov-pair ov-revision-meta');
          const statuses = element('span', 'ov-revision-status');
          statuses.append(badge(item.status, item.kind));
          if (working.has(item.id)) statuses.append(workInProgressBadge());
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
    function changeList(label, entries) {
      const list = element('ul', 'ov-change-list');
      list.setAttribute('aria-label', label);
      for (const {path, previous, node, badges} of entries) {
        const row = element('li', 'ov-change-row ov-pair');
        const file = element('div', 'ov-change-path');
        file.append(node ? taskLink(node, path) : element('code', '', path));
        if (previous) file.append(element('p', 'ov-time', 'From ' + previous));
        const statuses = element('div', 'ov-change-status');
        statuses.append(...badges);
        row.append(file, statuses);
        list.append(row);
      }
      return list;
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
      const body = snapshot.changes.length ? changeList('Candidate changed files', snapshot.changes.map(file => ({
        path: file.path, node: nodes.get(file.path), badges: [badge(file.status, candidateChangeKind(file.status))],
      }))) : element('p', 'ov-home-empty', 'No changed files recorded for this candidate.');
      part('candidate-change-files').replaceChildren(body);
    }
    function showChanges() {
      const snapshot = evidence.changes;
      const panel = element('section', 'ov-panel');
      part('title').textContent = 'Current code changes';
      part('context').textContent = snapshot ? 'Git worktree · Captured when this review was generated' : '';
      if (snapshot?.files?.length) {
        const header = element('header', 'ov-section');
        header.append(element('h2', '', changedFileCount(snapshot.files)));
        const files = snapshot.files.map(file => {
          const badges = [];
          if (file.conflict) badges.push(badge('Conflict', 'destructive'));
          if (file.untracked) badges.push(badge('Untracked'));
          if (file.staged) badges.push(badge('Staged · ' + file.staged, 'positive'));
          if (file.unstaged) badges.push(badge('Unstaged · ' + file.unstaged, 'attention'));
          return {...file, badges};
        });
        panel.append(header, changeList('Changed files', files));
      } else {
        const message = !snapshot ? 'No Git worktree is available for this workspace.' : snapshot.error || 'No code changes in this worktree.';
        panel.append(element('p', 'ov-home-empty', message));
      }
      part('changes').replaceChildren(panel);
    }
    function latestBy(snapshots, key) {
      return Array.from(Map.groupBy(snapshots, item => item[key]).values(), ([first]) => first);
    }
    function mapReviewQueue() {
      const roadmap = latestBy(states.roadmap.snapshots.filter(item => item.status === 'Draft'), 'group');
      const design = latestBy(states.design.snapshots, 'group')
        .filter(item => ['In review', 'Changes requested'].includes(item.status));
      const latestPlans = latestBy(states.infrastructure.snapshots.filter(item => item.scope && item.sources.plan), 'scope');
      const infrastructure = latestPlans.filter(item => item.planReadiness ||
        (item.hasChanges && item.qualityStatus !== 'Approved' && !item.handoff));
      const checkpoint = evidence.currentTask;
      const activeCandidate = states.architecture.snapshots.find(item => item.id === checkpoint?.architecture);
      const architecture = activeCandidate && !activeCandidate.handoff && checkpoint.stage !== 'done' && checkpoint.status !== 'done'
        ? [activeCandidate] : [];
      return {roadmap, design, architecture, infrastructure, activeCandidate, latestPlans};
    }
    function showOverview() {
      const roadmap = states.roadmap;
      const current = roadmap.snapshots.find(item => item.id === evidence.governingRoadmap);
      const checkpoint = evidence.currentTask;
      const latestTaskPlans = latestBy(states.plan.snapshots, 'task');
      const currentPlan = states.plan.snapshots.find(item => item.id === checkpoint?.plan);
      const {roadmap: drafts, design: designs, infrastructure, activeCandidate, latestPlans} = mapReviewQueue();
      const architecture = activeCandidate || states.architecture.snapshots.find(item => item.phase !== 'implementation' && !item.handoff);
      const local = states.infrastructure.snapshots.some(item => item.scope);

      part('title').textContent = 'Review overview';
      part('context').textContent = local ? 'Saved workspace evidence and local IaC snapshots' : 'Saved workspace evidence';
      const currentSection = element('section', 'ov-home-section ov-home-feature');
      const currentPanel = element('div', 'ov-panel');
      currentPanel.append(currentTaskRow(checkpoint, current, activeCandidate, currentPlan));
      currentSection.append(element('h2', '', 'Current task'), currentPanel);

      const pending = element('section', 'ov-home-section');
      const pendingPanel = element('div', 'ov-panel ov-review-queue');
      const [draft] = drafts;
      if (draft) pendingPanel.append(overviewRow({
        type: 'Roadmap', title: draft.label, context: snapshotLabel(draft), evidence: draft.note,
        status: draft.status, kind: draft.kind, tab: 'roadmap', revision: draft.id, action: 'Review roadmap',
      }));
      for (const plan of latestTaskPlans) {
        if (plan.status !== 'Draft') continue;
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
          type: 'Infrastructure as Code', title: 'Review Terraform changes',
          context: snapshotLabel(item) + ' · ' + item.scope,
          evidence: item.fields['Planned changes'],
          status: item.planReadiness || item.qualityStatus || 'Review status unknown',
          kind: item.planReadiness ? item.kind : qualityKind(item.qualityStatus),
          tab: 'infrastructure', revision: item.id, action: 'Review plan',
        }));
      }
      if (!pendingPanel.childElementCount) pendingPanel.append(element('p', 'ov-home-empty', 'No changes awaiting review.'));
      pending.append(element('h2', '', 'Needs review'), pendingPanel);
      const home = part('home');
      home.replaceChildren(currentSection);
      if (evidence.changes?.files?.length) {
        const changes = element('section', 'ov-home-section');
        const summary = element('div', 'ov-panel ov-change-row ov-pair');
        summary.append(element('p', '', changedFileCount(evidence.changes.files)),
          overviewAction({tab: 'changes', action: 'View changes'}));
        changes.append(element('h2', '', 'Current code changes'), summary);
        home.append(changes);
      }
      home.append(pending, openItemsPanel(draft || current, designs, architecture, latestPlans));
      if (evidence.warnings.length) home.append(section('Evidence that could not be loaded',
        ...evidence.warnings.map(warning => element('p', '', warning))));
      paintIcons(home);
    }
    function section(title, ...contents) {
      const group = element('section', 'ov-review-section');
      group.append(element('h3', '', title), ...contents);
      return group;
    }
    function taskLink(id, label = id) {
      const control = button('ov-task-link ov-icon-label', false);
      control.removeAttribute('aria-pressed');
      control.dataset.node = id;
      control.append(icon('corner-down-right'), element('span', '', label));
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
      if (reviewingDesign) pane.append(facts([['Design review', snapshot.decision || 'No design review decision verified']]));

      const approve = [['Decision', snapshot.approval || (reviewingPlan ? snapshot.status : 'No Approve decision recorded')]];
      if (snapshot.plan) approve.push(['Task plan', snapshot.plan]);
      approve.push(...declaredGateFacts(reviewingPlan ? rules.approve?.filter(rule =>
        !rule.tasks?.length || rule.tasks.includes(snapshot.task)) : rules.approve));

      const quality = [['Decision', implementation || reviewingPlan ? 'Evaluate on the delivery candidate' :
        qualityDecisionLabel(snapshot)]];
      if (!reviewingDesign && !reviewingPlan && !implementation && snapshot.source) quality.push(['Candidate and base', snapshot.source]);
      if (snapshot.qualityCandidate) quality.push(['Workflow candidate', snapshot.qualityCandidate]);
      if (reviewingDesign) quality.push(['Implementation evidence', 'No implementation candidate linked']);
      else if (!reviewingPlan) quality.push(['Check results', snapshot.fields['Workflow verification'] || snapshot.fields.Verification]);
      if (snapshot.readiness) quality.push(['Gate verification', snapshot.readiness]);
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
    function showRoadmapTask(pane, snapshot, task) {
      pane.append(element('code', '', task.id), element('h3', '', task.name), element('p', '', task.summary));
      pane.append(facts([['Status at review', task.state], ['Owner', task.owner], ['Priority', task.priority]]));
      if (task.blocker) {
        const blocker = element('section', 'ov-review-callout');
        blocker.append(element('h3', '', 'What is blocking it'), element('p', '', task.blocker));
        pane.append(blocker);
      }
      const criteria = element('ul');
      criteria.append(...task.checks.map(check => element('li', '', check)));
      pane.append(section('Acceptance criteria', criteria));
      if (task.dependencies.length) pane.append(section('Prerequisites', ...task.dependencies.map(id => taskLink(id))));
      const downstream = snapshot.nodes.filter(node => node.dependencies.includes(task.id));
      if (downstream.length) pane.append(section('Unlocks', ...downstream.map(node => taskLink(node.id))));
      const decisions = snapshot.review.decisions.filter(decision => decision.tasks.includes(task.id));
      if (decisions.length) {
        const action = button('ov-task-link ov-icon-label', false);
        action.removeAttribute('aria-pressed');
        action.dataset.inspector = 'overview';
        action.append(icon('circle-help'), element('span', '', 'See the decision in Review'));
        pane.append(section('Open decision', element('p', '', decisions[0].question), action));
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
    function showDesignNode(pane, node) {
      pane.append(element('code', '', node.id), element('h3', '', node.name), element('p', '', node.summary));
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
      if (!snapshot.designDecisions.length) pane.append(element('p', '', 'No open decisions saved for this discipline.'));
      for (const decision of snapshot.designDecisions) {
        const card = element('section', 'ov-review-callout');
        const state = element('div', 'ov-pair');
        state.append(element('span', 'ov-time', decision.owner),
          badge(decision.status, decision.status === 'Open' ? 'attention' : 'positive'));
        card.append(state, element('h3', '', decision.question), element('p', '', decision.rationale));
        pane.append(card);
      }
    }
    function showInspector(data, snapshot, selection) {
      const pane = part('inspector');
      pane.replaceChildren();
      if (selection.inspector === 'decisions') {
        showDesignDecisions(pane, snapshot);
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
      const selected = snapshot.nodes.find(node => node.id === selection.node) || snapshot.nodes[0];
      if (!selected) {
        pane.append(element('p', '', 'No items in this snapshot.'));
        return;
      }
      if (mode === 'roadmap') {
        showRoadmapTask(pane, snapshot, selected);
        return;
      }
      if (mode === 'design') {
        showDesignNode(pane, selected);
        const connections = (snapshot.edges || []).filter(edge => edge.from === selected.id || edge.to === selected.id);
        if (connections.length) {
          pane.append(section('Connections', ...connections.map(edge => {
            const outbound = edge.from === selected.id;
            const system = selection.track === 'system';
            const direction = system ? (outbound ? 'Outgoing · ' : 'Incoming · ') : '';
            const row = element('p', '', direction + edge.label + ' · ');
            const peer = outbound ? edge.to : edge.from;
            row.append(taskLink(peer, system ? snapshot.nodes.find(node => node.id === peer)?.name : undefined));
            if (!edge.contract) return row;
            const connection = element('div', 'ov-review-callout');
            const disclosure = element('details', 'ov-data-contract');
            const heading = element('summary', 'cursor-interaction', 'Data contract');
            heading.setAttribute('aria-label', 'Data contract for ' + edge.label);
            disclosure.append(heading, facts(Object.entries(edge.contract)));
            connection.append(row, disclosure);
            return connection;
          })));
        }
        return;
      }
      pane.append(element('code', '', selected.id));
      if (selected.name !== selected.id) pane.append(element('h3', '', selected.name));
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
        if (selected.summary) pane.append(element('p', '', selected.summary));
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

    function showGraph(items, activeId, {name, edges, flow = false}) {
      const data = states[mode];
      const selection = selections[mode];
      const profile = data.tracks?.[selection.track] || data;
      const mapIcon = profile.mapIcon || {roadmap: 'list-checks', architecture: 'file-code', infrastructure: 'boxes'}[mode];
      const key = JSON.stringify([mode, selection.id, selection.track, selection.view, flow ? selection.flow : null]);
      const order = flow ? items.slice(1).map((_, index) => ({from: String(index), to: String(index + 1),
        label: 'Next review step', kind: 'walkthrough'})) : edges;
      map.show({
        key, label: name || profile.mapLabel, edges: order, flow, active: activeId,
        cards: items.map((node, index) => ({
          id: flow ? String(index) : node.id,
          create() {
            const choice = button('ov-node', false);
            if (flow) choice.dataset.step = index;
            else choice.dataset.node = node.id;
            const nodeIcon = node.gate ? 'shield-check' : node.inspector === 'evidence' ? 'file-check' : mapIcon;
            choice.append(withIcon(nodeIcon, element('strong', '', node.name)));
            const source = node.path || (!node.gate && node.inspector !== 'evidence' && node.id !== node.name ? node.id : '');
            if (source) choice.append(element('code', '', source));
            const summary = node.summary || node.note;
            if (summary) choice.append(element('span', 'ov-node-summary', summary));
            if (node.state) {
              const kind = node.kind || (['Blocked', 'Deleted'].includes(node.state) ? 'destructive' :
                ['Ready', 'Modified', 'Added'].includes(node.state) ? 'positive' : 'neutral');
              choice.append(badge(node.state, kind));
            }
            return choice;
          },
        })),
      });
    }
    function showFlow(flows, selection, infrastructure) {
      const {name, steps} = flows[selection.flow];
      const step = steps[selection.step];
      const next = steps[selection.step + 1];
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
      part('flow-next').textContent = next ? (infrastructure ? 'Next in review order · ' : 'Next · ') + next.name : '';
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
      showGraph(steps, String(selection.step), {name, flow: true});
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
    function showComparison(snapshot, prior) {
      const body = part('snapshot-body');
      const diff = element('div', 'ov-diff');
      if (mode === 'architecture' && (snapshot.base !== prior.base || snapshot.plan !== prior.plan)) {
        diff.append(element('p', 'ov-diff-note', 'Different plan or Git base. Comparing saved review details.'));
      }
      if (mode === 'infrastructure' && snapshot.artifact) {
        diff.append(element('p', 'ov-diff-note', 'Comparing saved metadata. Redacted instance numbers are assigned independently in each revision.'));
      }
      let changed = 0;
      for (const key of new Set([...Object.keys(snapshot.fields), ...Object.keys(prior.fields)])) {
        const before = prior.fields[key];
        const after = snapshot.fields[key];
        if (before === after) continue;
        const row = element('div', 'ov-diff-row');
        const values = element('div', 'ov-diff-value');
        for (const [id, text] of [[snapshotLabel(prior), before], [snapshotLabel(snapshot), after]]) {
          const cell = element('div');
          const content = mode === 'plan' && key === 'Plan text' && text
            ? planDocument(text, {outline: false}) : element('p', 'ov-diff-text', text ?? '—');
          cell.append(element('span', 'ov-diff-version', id), content);
          values.append(cell);
        }
        row.append(element('h3', '', key), values);
        diff.append(row);
        changed += 1;
      }
      const attributes = comparePlanAttributes(snapshot, prior);
      if (attributes.rows.length) {
        const row = element('div', 'ov-diff-row');
        row.append(element('h3', '', 'Planned attribute changes'), facts(attributes.rows));
        diff.append(row);
        changed += 1;
      }
      if (attributes.redacted) diff.append(element('p', 'ov-diff-note', 'Sensitive values are redacted in this comparison.'));
      if (!changed && !attributes.redacted) diff.append(element('p', 'ov-diff-row', 'No recorded changes in these fields.'));
      body.replaceChildren(diff);
      return {changed, redacted: attributes.redacted};
    }
    function render() {
      const onHome = mode === 'overview';
      const onChanges = mode === 'changes';
      const review = part('review');
      part('home').hidden = !onHome;
      part('changes').hidden = !onChanges;
      part('empty').hidden = true;
      part('sources').hidden = mode !== 'infrastructure';
      review.hidden = onHome || onChanges;
      const trackControls = part('design-tracks');
      trackControls.hidden = mode !== 'design';
      if (shownMode !== mode) {
        part('viewport').scrollTop = 0;
        shownMode = mode;
      }
      root.querySelectorAll('[data-mode]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.mode === mode)));
      if (onHome || onChanges) {
        map.clear();
        if (onChanges) showChanges();
        else showOverview();
        return;
      }
      const data = states[mode];
      const selection = selections[mode];
      const profile = data.tracks?.[selection.track] || data;
      const snapshot = snapshotForTrack(data.snapshots.find(item => item.id === selection.id), selection.track);
      const prior = snapshot ? snapshotForTrack(baseline(data, selection), selection.track) : undefined;
      const comparing = selection.view === 'compare' && prior;
      const flows = snapshot ? walkthroughs(profile, snapshot) : [];
      if (selection.view === 'flows' && !flows.length) selection.view = 'snapshot';
      const playing = selection.view === 'flows';
      part('title').textContent = data.title;
      part('context').textContent = snapshot?.scope ?
        (snapshot.artifact ? 'Workspace evidence' : 'Local files') + ' · Terraform · ' + snapshot.scope : snapshot?.label || '';
      part('source-chain').hidden = !snapshot?.sources;
      if (!snapshot) {
        map.clear();
        review.hidden = true;
        trackControls.hidden = true;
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
      part('history-heading').textContent = data.headings.history;
      part('workspace-heading').textContent = comparing ? 'Compare' : profile.heading || data.headings.workspace;
      part('inspector-heading').textContent = data.headings.inspector;
      showCandidateChanges(mode === 'architecture' && !snapshot.phase && !comparing && !playing ? snapshot : null);
      if (data.tracks) {
        trackControls.querySelectorAll('[data-track]').forEach(control =>
          control.setAttribute('aria-pressed', String(control.dataset.track === selection.track)));
        paintIcons(trackControls);
      }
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
      status.hidden = mode === 'plan' || Boolean(comparing);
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
      part('flow-controls').hidden = !playing;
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
      if (comparing) {
        map.clear();
        const {changed, redacted} = showComparison(snapshot, prior);
        part('caption').textContent = changed + (changed === 1 ? ' recorded change' : ' recorded changes')
          + ' · ' + snapshotLabel(prior) + ' → ' + label + (redacted ? ' · Sensitive values redacted' : '');
      } else if (playing) {
        const step = showFlow(flows, selection, Boolean(snapshot.scope));
        inspectorSelection = {
          track: selection.track,
          node: step.node || selection.node,
          inspector: selection.flowInspector || step.inspector,
          gate: step.gate,
        };
      } else if (mode === 'plan') {
        map.clear();
        const body = part('snapshot-body');
        const content = !snapshot.body ? element('p', 'ov-home-empty', 'The plan text could not be verified.') :
          selection.view === 'source' ? element('pre', 'ov-plan-text', snapshot.body) : planDocument(snapshot.body);
        body.replaceChildren(content);
        part('caption').textContent = snapshot.issue || '';
        part('caption').hidden = !snapshot.issue;
      } else if (selection.track === 'system' && !snapshot.nodes.length) {
        map.clear();
        part('snapshot-body').replaceChildren(element('p', 'ov-home-empty', 'No system design saved for this revision.'));
        part('caption').hidden = true;
      } else {
        showGraph(snapshot.nodes, selection.node, {edges: mapEdges(snapshot)});
        part('caption').textContent = profile.caption;
      }
      part('detail-button-label').textContent = profile.detailLabel;
      root.querySelectorAll('.ov-inspector > header [data-inspector]').forEach(control => {
        control.hidden = !data.inspectorTabs.includes(control.dataset.inspector);
        control.setAttribute('aria-pressed', String(control.dataset.inspector === inspectorSelection.inspector));
      });
      showInspector(data, snapshot, inspectorSelection);
      paintIcons(review);
      const workspaceKey = [mode, snapshot.id, selection.view, selection.track].join(':');
      if (shownWorkspace !== workspaceKey) {
        part('workspace').scrollTop = 0;
        shownWorkspace = workspaceKey;
      }
      const inspectorKey = JSON.stringify([mode, snapshot.id, selection.track, inspectorSelection.inspector,
        inspectorSelection.node, inspectorSelection.gate]);
      if (shownInspector !== inspectorKey) {
        part('inspector-panel').scrollTop = 0;
        shownInspector = inspectorKey;
      }
    }
    function showStep(selection, index) {
      selection.step = index;
      selection.flowInspector = null;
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
        render();
      } else if (control.dataset.openReview) {
        mode = control.dataset.openReview;
        const data = states[mode];
        if (data) {
          const revision = data.snapshots.find(item => item.id === control.dataset.targetRevision);
          const track = data.tracks ? designTrack(revision, control.dataset.targetTrack) : undefined;
          const target = snapshotForTrack(revision, track);
          Object.assign(selections[mode], {id: target.id, view: 'snapshot', step: 0, flow: 0,
            flowInspector: null, track, node: control.dataset.targetNode || target.nodes[0]?.id,
            inspector: control.dataset.targetInspector || (['roadmap', 'design'].includes(mode) ? 'details' : 'evidence')});
        }
        render();
        root.querySelector('[data-mode="' + mode + '"]').focus();
      } else if (control.dataset.track) {
        if (selection.track === control.dataset.track) return;
        selection.track = control.dataset.track;
        const snapshot = snapshotForTrack(states.design.snapshots.find(item => item.id === selection.id), selection.track);
        selection.node = snapshot.nodes[0]?.id;
        selection.flow = 0;
        showStep(selection, 0);
      } else if (control.dataset.view) {
        selection.view = control.dataset.view;
        render();
      } else if (control.dataset.revision) {
        const data = states[mode];
        const revision = data.snapshots.find(item => item.id === control.dataset.revision);
        const track = data.tracks && !revision[selection.track]?.nodes.length ? designTrack(revision) : selection.track;
        if (selection.id === revision.id && selection.view === 'snapshot' && selection.track === track) return;
        Object.assign(selection, {id: revision.id, track, view: 'snapshot', flow: 0, flowInspector: null});
        const snapshot = snapshotForTrack(revision, track);
        if (!snapshot.nodes.some(node => node.id === selection.node)) selection.node = snapshot.nodes[0]?.id;
        showStep(selection, 0);
        Array.from(part('history').querySelectorAll('button')).find(option => option.dataset.revision === selection.id)?.focus();
      } else if (control.dataset.move) {
        showStep(selection, selection.step + Number(control.dataset.move));
        revealFlowStep();
      } else if (control.dataset.step !== undefined) {
        showStep(selection, Number(control.dataset.step));
        part('snapshot-body').querySelector('[aria-current="step"]')?.focus({preventScroll: true});
      } else if (control.dataset.node) {
        const id = control.dataset.node;
        if (selection.view === 'flows') {
          const snapshot = snapshotForTrack(states[mode].snapshots.find(item => item.id === selection.id), selection.track);
          selection.flow = 0;
          showStep(selection, snapshot.nodes.findIndex(node => node.id === id));
          part('snapshot-body').querySelector('[aria-current="step"]')?.focus({preventScroll: true});
        } else {
          selection.node = id;
          selection.inspector = 'details';
          render();
          const selectedNode = Array.from(part('snapshot-body').querySelectorAll('button')).find(option => option.dataset.node === id);
          (selectedNode || root.querySelector('.ov-side-actions [data-inspector="details"]')).focus({preventScroll: true});
        }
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
      if (!event.target.closest('[data-step]')) return;
      const direction = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1}[event.key];
      if (!direction) return;
      event.preventDefault();
      const selection = selections[mode];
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
        const snapshot = makeSnapshot(projection, {id, scope});
        states.infrastructure.snapshots.unshift(snapshot);
        Object.assign(selections.infrastructure, {id, comparison: null, view: 'snapshot', flow: 0, step: 0,
          flowInspector: null, node: snapshot.nodes[0]?.id, inspector: 'details'});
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
  })();
