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
        },
        snapshots: evidence.design || [],
        rows: {decision: 'Design decision', source: 'Design source', artifact: 'Review evidence'},
      },
      architecture: {
        title: 'Architecture review',
        mapLabel: 'Changed file relationships',
        caption: 'Select a component or file to inspect its relationships',
        detailLabel: 'Details',
        inspectorTabs: candidateInspector,
        headings: {history: 'Candidate history', workspace: 'Code map', inspector: 'Code inspector'},
        flowName: 'Candidate walkthrough',
        evidenceStep: {id: 'Verification', name: 'Candidate checks'},
        snapshots: evidence.architecture || [],
        rows: {source: 'Candidate and base', artifact: 'Frozen evidence', handoff: 'Git endpoint'},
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
        rows: {decision: 'Quality decision', source: 'Candidate and base', artifact: 'Terraform plan', handoff: 'Git endpoint'},
      },
    };
    const sourceLabels = {state: 'State file', plan: 'Plan file', ast: 'IaC AST'};

    function object(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    }
    function list(value) {
      return Array.isArray(value) ? value : [];
    }
    function address(value) {
      return typeof value === 'string' && value.trim() ? value : undefined;
    }
    function dependencies(value) {
      return Array.isArray(value) ? [...new Set(value.filter(address))] : undefined;
    }
    function declaration(id) {
      return id.replace(/ \(deposed [^)]+\)$/, '').replace(/\[(?:"(?:\\.|[^"\\])*"|\d+)\]/g, '');
    }
    function resourceObjectId(id, deposed) {
      return address(deposed) ? id + ' (deposed ' + deposed + ')' : id;
    }
    function moduleResources(rootModule) {
      const resources = [];
      const pending = [rootModule];
      while (pending.length) {
        const module = pending.pop();
        if (!object(module)) continue;
        resources.push(...list(module.resources));
        pending.push(...list(module.child_modules));
      }
      return resources.filter(resource => address(resource?.address));
    }
    function readState(document) {
      if (document?.version === 4 && Array.isArray(document.resources)) {
        const entries = new Map();
        for (const resource of document.resources) {
          if (!address(resource?.type) || !address(resource?.name) || !['managed', 'data'].includes(resource.mode)) continue;
          const prefix = address(resource.module) ? resource.module + '.' : '';
          const base = prefix + (resource.mode === 'data' ? 'data.' : '') + resource.type + '.' + resource.name;
          for (const instance of list(resource.instances)) {
            if (!object(instance)) continue;
            const key = instance.index_key;
            const indexed = typeof key === 'string' || Number.isInteger(key);
            const id = base + (indexed ? '[' + JSON.stringify(key) + ']' : '');
            entries.set(resourceObjectId(id, instance.deposed), {
              dependencies: dependencies(instance.dependencies),
            });
          }
        }
        return entries;
      }
      if (typeof document?.format_version === 'string' && object(document.values)) {
        return new Map(moduleResources(document.values.root_module).map(resource => [
          resource.address, {dependencies: dependencies(resource.depends_on)},
        ]));
      }
      throw new Error('Use a Terraform v4 state file or a Terraform state JSON export.');
    }
    function actionLabel(actions) {
      const labels = {'no-op': 'Unchanged', create: 'Create', update: 'Update in place',
        delete: 'Destroy', read: 'Read', forget: 'Remove from state'};
      if (actions.includes('create') && actions.includes('delete')) return 'Replace';
      return actions.map(action => Object.hasOwn(labels, action) ? labels[action] : 'Other action').join(' → ');
    }
    function planDeclarations(rootModule) {
      const result = new Map();
      const pending = [{module: rootModule, prefix: ''}];
      while (pending.length) {
        const {module, prefix} = pending.pop();
        if (!object(module)) continue;
        for (const resource of list(module.resources)) {
          if (!address(resource?.address)) continue;
          const id = prefix + resource.address;
          result.set(id, {prefix, explicit: dependencies(resource.depends_on), expressions: resource.expressions});
        }
        for (const [name, call] of Object.entries(module.module_calls || {})) {
          if (call?.module) pending.push({module: call.module, prefix: prefix + 'module.' + name + '.'});
        }
      }
      for (const [id, resource] of result) {
        const links = new Set(resource.explicit || []);
        const expressions = Object.values(resource.expressions || {});
        for (const expression of expressions) {
          for (const reference of list(expression?.references).filter(address)) {
            const parts = declaration(resource.prefix + reference).split('.');
            while (parts.length >= 2) {
              const dependency = parts.join('.');
              if (result.has(dependency)) {
                if (dependency !== id) links.add(dependency);
                break;
              }
              parts.pop();
            }
          }
        }
        resource.dependencies = links.size || resource.explicit ? [...links] : undefined;
      }
      return result;
    }
    function readPlanChecks(groups) {
      const statuses = {pass: 'Passed', fail: 'Failed', error: 'Error', unknown: 'Unknown'};
      return list(groups).flatMap(group => {
        const instances = list(group?.instances).filter(item => address(item?.address?.to_display));
        return (instances.length ? instances : [group]).flatMap(check => {
          const name = address(check?.address?.to_display);
          if (!name) return [];
          const status = typeof check.status === 'string' && Object.hasOwn(statuses, check.status)
            ? statuses[check.status] : 'Not recorded';
          const problems = list(check.problems).length;
          let detail = '';
          if (!instances.length) detail = 'Object-level status. No instance results were included.';
          else if (status === 'Unknown') detail = 'Terraform could not determine the result at plan time.';
          else if (problems) detail = problems + (problems === 1 ? ' reported problem' : ' reported problems');
          return [{name, status, detail}];
        });
      });
    }
    function plannedAttributes(change) {
      const attributes = new Map();
      const container = value => object(value) || Array.isArray(value);
      const parts = value => container(value) ? Object.keys(value) : [];
      const at = (value, key) => container(value) && Object.hasOwn(value, key) ? value[key] : undefined;
      function read(path, before, after, unknown, beforeSensitive, afterSensitive) {
        const field = path || '(value)';
        if (beforeSensitive === true || afterSensitive === true) {
          attributes.set(field, null);
          return;
        }
        if (unknown === true) {
          attributes.set(field, 'unknown');
          return;
        }
        const keys = new Set([...parts(before), ...parts(after), ...parts(unknown)]);
        if (keys.size) {
          const array = Array.isArray(before) || Array.isArray(after);
          for (const key of keys) {
            const child = array ? path + '[' + key + ']'
              : /^[A-Za-z_][\w-]*$/.test(key) ? (path ? path + '.' : '') + key
                : path + '[' + JSON.stringify(key) + ']';
            read(child, at(before, key), at(after, key), at(unknown, key),
              at(beforeSensitive, key), at(afterSensitive, key));
          }
        } else if (JSON.stringify(before) !== JSON.stringify(after)) {
          // Keep comparisons local and never render or persist these value signatures.
          attributes.set(field, JSON.stringify([typeof before, before, typeof after, after]));
        }
      }
      read('', change.before, change.after, change.after_unknown, change.before_sensitive, change.after_sensitive);
      return attributes;
    }
    function readPlan(document) {
      if (typeof document?.format_version !== 'string' ||
          (!Array.isArray(document.resource_changes) && !object(document.planned_values))) {
        throw new Error('Use a Terraform plan exported with terraform show -json.');
      }
      const declarations = planDeclarations(document.configuration?.root_module);
      const entries = new Map();
      const changes = list(document.resource_changes).filter(item => address(item?.address));
      const outputChanges = Object.entries(object(document.output_changes) ? document.output_changes : {})
        .map(([name, change]) => ({name, action: actionLabel(list(change?.actions)), change}))
        .filter(output => output.action && output.action !== 'Unchanged');
      const resources = [
        ...moduleResources(document.prior_state?.values?.root_module),
        ...moduleResources(document.planned_values?.root_module),
        ...changes,
      ];
      for (const resource of resources) {
        const id = resourceObjectId(resource.address, resource.deposed);
        const actions = list(resource.change?.actions).filter(action => typeof action === 'string');
        let planned = actionLabel(actions);
        if (actions.length === 1 && actions[0] === 'no-op' && resource.change.importing) planned = 'Import';
        if (actions.length === 1 && actions[0] === 'no-op' && address(resource.previous_address)) planned = 'Move';
        entries.set(id, {
          dependencies: dependencies(resource.depends_on) ?? entries.get(id)?.dependencies ?? declarations.get(declaration(resource.address))?.dependencies,
          planned: planned || undefined,
        });
      }
      const actions = changes.flatMap(item => list(item.change?.actions));
      const count = action => actions.filter(value => value === action).length;
      const summary = Array.isArray(document.resource_changes)
        ? [count('create') + ' to add', count('update') + ' to change', count('delete') + ' to destroy']
        : ['Resource actions unavailable'];
      if (count('forget')) summary.push(count('forget') + ' to remove from state');
      if (count('read')) summary.push(count('read') + ' to read');
      if (outputChanges.length) summary.push(outputChanges.length + (outputChanges.length === 1 ? ' output change' : ' output changes'));
      const planAttributes = new Map();
      for (const item of changes) {
        const id = resourceObjectId(item.address, item.deposed);
        const planned = entries.get(id)?.planned;
        if (planned && planned !== 'Unchanged') planAttributes.set(id, plannedAttributes(item.change));
      }
      for (const output of outputChanges) planAttributes.set('output.' + output.name, plannedAttributes(output.change));
      const errored = document.errored === true;
      return {
        entries,
        summary: errored ? 'Terraform plan errored. Changes may be incomplete.' : summary.join(', '),
        verification: errored ? 'Terraform marked this plan as errored.' : 'Plan loaded. Policy results were not imported.',
        testCases: readPlanChecks(document.checks),
        errored,
        outputs: outputChanges.map(({name, action}) => [name, action]),
        planAttributes,
      };
    }
    function readAst(document) {
      if (!Array.isArray(document?.resources) || document.resources.some(resource => !address(resource?.address))) {
        throw new Error('Use an IaC AST index with a resources array and a resource address in each record.');
      }
      return new Map(document.resources.map(resource => {
        const file = address(resource.file);
        const path = file && Number.isInteger(resource.line) && resource.line > 0 ? file + ':' + resource.line : file;
        return [resource.address, {path, dependencies: dependencies(resource.dependencies)}];
      }));
    }
    function resolveResources(documents) {
      const {state, plan, ast} = documents;
      const instances = new Set([...state.keys(), ...plan.keys()]);
      const deployedDeclarations = new Set([...instances].map(declaration));
      const ids = [...instances, ...[...ast.keys()].filter(id => !deployedDeclarations.has(id) && !instances.has(id))];
      return ids.map(id => {
        const records = {state: state.get(id), plan: plan.get(id), ast: ast.get(id) ?? ast.get(declaration(id))};
        const inventory = Object.keys(sourceLabels).find(source => records[source]);
        const dependencySource = Object.keys(sourceLabels).find(source => records[source]?.dependencies !== undefined);
        const pathSource = Object.keys(sourceLabels).find(source => records[source]?.path !== undefined);
        const planned = records.plan?.planned;
        return {
          id,
          name: records.plan?.name || id,
          state: planned ?? (records.state ? 'Recorded in state' : sourceLabels[inventory]),
          planned,
          kind: ['Replace', 'Destroy', 'Remove from state'].includes(planned) ? 'destructive' : 'neutral',
          checks: records.plan?.checks || [],
          path: records[pathSource]?.path,
          dependencies: records[dependencySource]?.dependencies,
          provenance: {inventory, dependencySource, pathSource},
        };
      });
    }

    function snapshotForTrack(snapshot, track = 'frontend') {
      return snapshot?.frontend ? {...snapshot, ...snapshot[track]} : snapshot;
    }

    const selections = Object.fromEntries(Object.entries(states).map(([mode, data]) => [
      mode, {id: data.snapshots[0]?.id, comparison: null, view: 'snapshot', flow: 0, step: 0, flowInspector: null,
        track: data.tracks ? 'frontend' : undefined,
        node: snapshotForTrack(data.snapshots[0])?.nodes[0]?.id,
        inspector: mode === 'roadmap' ? 'overview' : 'details'}
    ]));
    let mode = 'overview';
    function openHash() {
      const [tab, parameters] = location.hash.slice(1).split('?');
      mode = Object.hasOwn(states, tab) ? tab : 'overview';
      const revision = new URLSearchParams(parameters).get('revision');
      const snapshot = states[mode]?.snapshots.find(item => item.id === revision);
      if (snapshot) {
        const selection = selections[mode];
        Object.assign(selection, {id: snapshot.id, view: 'snapshot', flow: 0, step: 0, flowInspector: null,
          node: snapshotForTrack(snapshot, selection.track).nodes[0]?.id});
      }
    }
    let shownMode;
    let shownWorkspace;
    let shownInspector;
    const flowConnectionObserver = new ResizeObserver(drawFlowConnection);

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
      'clipboard-check': 'M8 5H5v16h14V5h-3 M8 3h8v4H8z M8 14l3 3 5-5',
      'list-checks': 'm3 6 2 2 3-4 M11 6h10 M3 12l2 2 3-4 M11 12h10 M3 18l2 2 3-4 M11 18h10',
      'circle-help': 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0z M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01',
      'shield-check': 'M12 2 3 6v5c0 5 3 8 9 11 6-3 9-6 9-11V6z M8 12l3 3 5-5',
      'flask-conical': 'M9 3h6m-5 0v6L4 19v2h16v-2L14 9V3 M7 15h10',
      'file-search': 'M14 2H5v20h8 M14 2v5h5 M14 2l5 5v4 M20 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0z M19 18l3 3',
      'file-check': 'M14 2H5v20h14V7z M14 2v5h5 M8 14l3 3 5-5',
      'file-code': 'M14 2H5v20h14V7z M14 2v5h5 M10 12l-2 2 2 2 M14 12l2 2-2 2',
      boxes: 'm12 2 5 3v6l-5 3-5-3V5z m-5 9-5 3v5l5 3 5-3v-5 m5-3 5 3v5l-5 3-5-3',
      'git-commit-horizontal': 'M3 12h5m8 0h5 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0z',
      'arrow-right': 'M4 12h16m-7-7 7 7-7 7',
    };
    function paintIcons(container) {
      const ns = 'http://www.w3.org/2000/svg';
      for (const target of container.querySelectorAll('[data-lucide]:empty')) {
        const svg = document.createElementNS(ns, 'svg');
        const path = document.createElementNS(ns, 'path');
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
        target.append(svg);
      }
    }
    function badge(label, kind = 'neutral') {
      const value = element('span', 'ov-badge', label);
      value.dataset.kind = kind;
      return value;
    }
    function baseline(data, selection) {
      const selected = data.snapshots.find(snapshot => snapshot.id === selection.id);
      if (!selected) return undefined;
      const peers = data.snapshots.filter(snapshot => (snapshot.group || snapshot.scope) === (selected.group || selected.scope));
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
      open.dataset.targetRevision = revision;
      if (node) open.dataset.targetNode = node;
      if (inspector) open.dataset.targetInspector = inspector;
      if (track) open.dataset.targetTrack = track;
      const tabIcons = {roadmap: 'clipboard-list', design: 'panels-top-left', architecture: 'file-code', infrastructure: 'file-diff'};
      open.append(icon(actionIcon || tabIcons[tab]), element('span', '', action));
      open.setAttribute('aria-label', action + ' for ' + title + ' (' + revision + ')');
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
      row.append(category, detail, overviewAction(item));
      return row;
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
    function openItemsPanel(roadmap, design, architecture, plans) {
      const decisions = [];
      const issues = [];
      if (roadmap) {
        const context = 'Roadmap ' + roadmap.version + ' · ' + roadmap.status;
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
      if (design) {
        for (const [track, profile] of Object.entries(states.design.tracks)) {
          for (const decision of design[track].designDecisions.filter(item => item.status === 'Open')) {
            decisions.push({tab: 'design', revision: design.id, title: decision.question,
              context: 'Design ' + design.id + ' · ' + decision.owner + ' · ' + profile.label, evidence: decision.rationale,
              inspector: 'decisions', track, action: 'Review decision', actionIcon: 'circle-help'});
          }
        }
      }
      if (architecture?.plan && !architecture.approval) {
        issues.push({title: 'Approve decision missing for ' + architecture.plan, context: 'Architecture ' + architecture.version,
          evidence: architecture.source, status: 'Not recorded', kind: 'attention', tab: 'architecture', revision: architecture.id,
          inspector: 'gates', action: 'View gates', actionIcon: 'shield-check'});
      }
      for (const plan of plans) {
        if (plan.planErrored) {
          issues.push({title: 'Terraform plan errored', context: 'IaC ' + plan.id + ' · ' + plan.scope,
            evidence: plan.fields.Verification, status: 'Errored', kind: 'destructive',
            tab: 'infrastructure', revision: plan.id, inspector: 'evidence', action: 'View evidence', actionIcon: 'file-search'});
        }
        const checks = (plan.testCases || []).filter(test => ['Failed', 'Error', 'Pending'].includes(test.status));
        if (!checks.length) continue;
        const failed = checks.some(test => test.status === 'Failed' || test.status === 'Error');
        const only = checks.length === 1 ? checks[0] : null;
        issues.push({title: only?.name || checks.length + ' checks need attention',
          context: 'IaC ' + plan.id + ' · ' + (plan.scope),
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
    function showOverview() {
      const roadmap = states.roadmap;
      const current = roadmap.snapshots.find(item => item.id === evidence.governingRoadmap);
      const task = current?.nodes.find(node => node.id === evidence.currentTask?.id);
      const design = states.design.snapshots.find(item => item.status === 'In review');
      const activeCandidates = states.architecture.snapshots.filter(item => item.task === task?.id);
      const architecture = activeCandidates[0] || states.architecture.snapshots[0];
      const snapshots = states.infrastructure.snapshots;
      const local = snapshots.filter(item => item.scope);
      const latestPlans = new Map();
      for (const item of local) {
        if (item.sources.plan && !latestPlans.has(item.scope)) latestPlans.set(item.scope, item);
      }
      const infrastructure = [...latestPlans.values()].filter(item => item.hasChanges || item.planErrored);

      part('title').textContent = 'Review overview';
      part('context').textContent = local.length ? 'Saved workspace evidence and local IaC snapshots' : 'Saved workspace evidence';
      const currentSection = element('section', 'ov-home-section ov-home-feature');
      const currentPanel = element('div', 'ov-panel');
      currentPanel.append(task ? overviewRow({
        type: 'Roadmap', title: task.name, context: task.id + ' · Governing roadmap ' + current.version,
        evidence: task.summary, status: task.state + ' in ' + current.version, kind: task.state === 'Blocked' ? 'destructive' : 'neutral',
        tab: 'roadmap', revision: current.id, node: task.id, action: 'Open task',
      }) : element('p', 'ov-home-empty', 'No current roadmap task recorded.'));
      currentSection.append(element('h2', '', 'Current task'), currentPanel);

      const pending = element('section', 'ov-home-section');
      const pendingPanel = element('div', 'ov-panel ov-review-queue');
      const draft = roadmap.snapshots.find(item => item.status === 'Draft');
      if (draft) pendingPanel.append(overviewRow({
        type: 'Roadmap', title: draft.label, context: draft.version, evidence: draft.note,
        status: draft.status, kind: draft.kind, tab: 'roadmap', revision: draft.id, action: 'Review roadmap',
      }));
      if (design) {
        pendingPanel.append(overviewRow({
          type: 'Design', title: design.label, context: design.id + ' · ' + design.note,
          evidence: design.note, status: 'In review', kind: 'attention',
          tab: 'design', revision: design.id, action: 'Review design',
        }));
      }
      if (architecture && !architecture.handoff) {
        pendingPanel.append(overviewRow({
          type: 'Architecture', title: architecture.label, context: architecture.version + ' · ' + architecture.task,
          evidence: architecture.fields.Verification, status: architecture.status, kind: architecture.kind,
          tab: 'architecture', revision: architecture.id, action: 'Review architecture',
        }));
      }
      for (const item of infrastructure) {
        pendingPanel.append(overviewRow({
          type: 'Infrastructure as Code', title: 'Review Terraform changes',
          context: item.id + ' · ' + item.scope,
          evidence: item.fields['Planned changes'],
          status: item.planErrored ? 'Plan errored' : 'Review status unknown',
          kind: item.planErrored ? 'destructive' : 'attention',
          tab: 'infrastructure', revision: item.id, action: 'Review plan',
        }));
      }
      if (!pendingPanel.childElementCount) pendingPanel.append(element('p', 'ov-home-empty', 'No changes awaiting review.'));
      pending.append(element('h2', '', 'Needs review'), pendingPanel);
      const home = part('home');
      const proposed = roadmap.snapshots.find(item => item.status === 'Draft');
      home.replaceChildren(currentSection, pending, openItemsPanel(proposed || current, design, architecture, [...latestPlans.values()]));
      if (evidence.warnings.length) home.append(section('Evidence that could not be loaded',
        ...evidence.warnings.map(warning => element('p', '', warning))));
      paintIcons(home);
    }
    function section(title, ...contents) {
      const group = element('section', 'ov-review-section');
      group.append(element('h3', '', title), ...contents);
      return group;
    }
    function taskLink(id) {
      const control = button('ov-task-link ov-icon-label', false);
      control.removeAttribute('aria-pressed');
      control.dataset.node = id;
      control.append(icon('corner-down-right'), element('span', '', id));
      return control;
    }
    function showRoadmapReview(pane, snapshot) {
      const review = snapshot.review;
      pane.append(element('h3', '', 'Review ' + snapshot.version), element('p', '', review.outcome));
      if (review.decisions.length) {
        for (const decision of review.decisions) {
          const callout = element('section', 'ov-review-callout');
          callout.append(element('h3', '', 'Open decision'), element('p', '', decision.question), facts([
            ['Decision owner', decision.owner],
            ['Recommendation', decision.recommendation],
            ['Impact', decision.impact],
          ]));
          const affected = element('div', 'ov-side-actions');
          affected.append(...decision.tasks.map(taskLink));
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
      return [['Applies', rule.applies], ['Passes when', rule.pass], ['Evidence', rule.evidence],
        ['Decider', rule.decider], ['If unmet', rule.onFail]];
    }
    function gateDisclosure(name, rows, open, status) {
      const disclosure = element('details', 'ov-gate');
      disclosure.open = open;
      const heading = element('summary', 'cursor-interaction');
      if (status) {
        const kind = {Passed: 'positive', Pending: 'attention', 'Changes requested': 'destructive'}[status];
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
      pane.append(element('h3', '', snapshot.version + ' gate rules'));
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
    function showSnapshotGates(pane, snapshot) {
      const roadmap = states.roadmap.snapshots.find(item => item.id === snapshot.governingRoadmap);
      const rules = roadmap?.gates || {};
      const reviewingDesign = mode === 'design';
      pane.append(element('h3', '', (snapshot.version || snapshot.id) + ' gate decisions'), element('p', 'ov-time',
        roadmap ? 'Rules from governing roadmap ' + roadmap.version : 'Governing roadmap and gate rules unavailable.'));
      if (reviewingDesign) pane.append(facts([['Design review', snapshot.decision]]));

      const approve = [['Decision', snapshot.approval || 'No Approve decision recorded']];
      if (snapshot.plan) approve.push(['Task plan', snapshot.plan]);
      approve.push(...declaredGateFacts(rules.approve));

      const quality = [['Decision', (snapshot.qualityStatus && snapshot.decision) || 'No Quality decision recorded']];
      if (!reviewingDesign && snapshot.source) quality.push(['Candidate and base', snapshot.source]);
      if (reviewingDesign) quality.push(['Implementation evidence', 'No implementation candidate linked']);
      else quality.push(['Verification evidence', snapshot.fields.Verification]);
      if (snapshot.sources) {
        quality.push(
          ['Terraform plan', snapshot.artifact || snapshot.sources.plan || 'Unavailable'],
          ['Apply record', snapshot.fields['Apply status']],
        );
      }
      if (snapshot.handoff) quality.push(['Git handoff', snapshot.handoff]);
      quality.push(...declaredGateFacts(rules.quality));
      pane.append(
        gateDisclosure('Approve', approve, reviewingDesign, snapshot.approval ? 'Passed' : 'Not recorded'),
        gateDisclosure('Quality', quality, !reviewingDesign, snapshot.qualityStatus || 'Not recorded'),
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
      if (task.dependencies.length) pane.append(section('Prerequisites', ...task.dependencies.map(taskLink)));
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
      pane.append(element('h3', '', (snapshot.version || snapshot.id) + ' test cases'));
      const cases = snapshot.testCases || [];
      if (!cases.length) {
        pane.append(element('p', '', snapshot.sources?.plan
          ? 'This plan contains no readable check results.'
          : 'No test or check results recorded for this snapshot.'));
        return;
      }
      const source = mode === 'architecture' ? 'Recorded candidate check results' : 'Plan-time checks · ' + snapshot.sources.plan;
      const counts = ['Passed', 'Failed', 'Error', 'Pending', 'Unknown', 'Not recorded']
        .map(status => [status, cases.filter(item => item.status === status).length])
        .filter(([, count]) => count)
        .map(([status, count]) => count + ' ' + status.toLowerCase());
      pane.append(element('p', 'ov-time', source), element('p', '', counts.join(' · ')));
      const rows = element('ul', 'ov-tests');
      const badgeKinds = {Passed: 'positive', Failed: 'destructive', Error: 'destructive', Pending: 'attention', Unknown: 'attention'};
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
    function showDesignScreen(pane, screen) {
      pane.append(element('code', '', screen.id), element('h3', '', screen.name), element('p', '', screen.summary));
      const preview = element('figure', 'ov-screen-preview');
      const content = element('div', 'ov-pair');
      const message = element('p', '', screen.preview.message);
      if (screen.preview.error) message.dataset.kind = 'error';
      content.append(message, element('span', 'ov-screen-action', screen.preview.action));
      preview.append(element('figcaption', '', 'Screen preview'), content);
      const criteria = element('ul');
      criteria.append(...screen.checks.map(check => element('li', '', check)));
      pane.append(preview, section('Acceptance criteria', criteria));
    }
    function showDesignContract(pane, node) {
      pane.append(element('code', '', node.id), element('h3', '', node.name), element('p', '', node.summary));
      pane.append(section('Contract', facts(Object.entries(node.contract))));
      const criteria = element('ul');
      criteria.append(...node.checks.map(check => element('li', '', check)));
      pane.append(section('Acceptance criteria', criteria));
    }
    function showDesignDecisions(pane, snapshot) {
      pane.append(element('h3', '', snapshot.version + ' design decisions'));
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
        pane.append(element('h3', '', (snapshot.version || snapshot.id) + ' evidence'));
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
        if (selected.contract) showDesignContract(pane, selected);
        else showDesignScreen(pane, selected);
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
        if (selected.path) pane.append(facts([['Source path', selected.path]]));
        if (selected.component) pane.append(section('Component', taskLink(selected.component)));
        if (selected.relationships?.length) {
          const edges = selected.relationships.map(edge => {
            const outbound = edge.from === selected.id;
            return facts([[outbound ? 'To' : 'From', outbound ? edge.to : edge.from],
              ['Relationship', edge.label + ' · ' + edge.confidence],
              ...(edge.source ? [['Source', edge.source.path + ':' + edge.source.line]] : [])]);
          });
          const links = [...new Set(selected.relationships.map(edge => edge.from === selected.id ? edge.to : edge.from))];
          pane.append(section('Relationships', ...links.map(taskLink), ...edges));
        }
      }
      const items = element('ul');
      for (const item of selected.checks) items.append(element('li', '', item));
      if (selected.checks.length) pane.append(items);
    }
    function addFlowConnection(graph) {
      const svgNS = 'http://www.w3.org/2000/svg';
      const layer = document.createElementNS(svgNS, 'svg');
      layer.setAttribute('class', 'ov-flow-connection ov-on-path');
      layer.setAttribute('aria-hidden', 'true');
      layer.setAttribute('preserveAspectRatio', 'none');
      for (const style of ['ov-flow-line', 'ov-flow-signal']) {
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('class', style);
        path.setAttribute('fill', 'none');
        path.setAttribute('pathLength', '1');
        layer.append(path);
      }
      graph.append(layer);
    }
    function drawFlowConnection() {
      const graph = part('snapshot-body').querySelector('.ov-flow-map');
      const layer = graph?.querySelector('.ov-flow-connection');
      if (!layer) return;
      const bounds = graph.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const current = graph.querySelector('[aria-current="step"]').getBoundingClientRect();
      const next = graph.querySelector('[data-flow-role="next"]').getBoundingClientRect();
      const centerX = box => (box.left + box.right) / 2 - bounds.left;
      const centerY = box => (box.top + box.bottom) / 2 - bounds.top;
      let path;
      if (current.top < next.bottom && next.top < current.bottom) {
        const forward = next.left > current.left;
        const start = (forward ? current.right : current.left) - bounds.left;
        const end = (forward ? next.left : next.right) - bounds.left;
        const middle = (start + end) / 2;
        path = `M ${start} ${centerY(current)} C ${middle} ${centerY(current)}, ${middle} ${centerY(next)}, ${end} ${centerY(next)}`;
      } else {
        const forward = next.top > current.top;
        const start = (forward ? current.bottom : current.top) - bounds.top;
        const end = (forward ? next.top : next.bottom) - bounds.top;
        const middle = (start + end) / 2;
        path = `M ${centerX(current)} ${start} C ${centerX(current)} ${middle}, ${centerX(next)} ${middle}, ${centerX(next)} ${end}`;
      }
      layer.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
      for (const stroke of layer.children) stroke.setAttribute('d', path);
    }
    function showGraph(items, activeId, flowName, resourceGrid = false) {
      const body = part('snapshot-body');
      const canvas = element('div', 'ov-canvas');
      const graph = element('div', 'ov-graph');
      graph.setAttribute('role', 'group');
      const data = states[mode];
      const profile = data.tracks?.[selections[mode].track] || data;
      graph.setAttribute('aria-label', flowName || profile.mapLabel);
      if (flowName) graph.classList.add('ov-flow-map');
      if (resourceGrid) graph.classList.add('ov-resource-grid');
      if (!items.length) graph.append(element('p', '', 'No items in this snapshot.'));
      const mapIcon = profile.mapIcon || {roadmap: 'list-checks', architecture: 'file-code', infrastructure: 'boxes'}[mode];
      const activeStep = flowName ? items.findIndex(node => node.id === activeId) : -1;
      const nextStep = activeStep >= 0 && activeStep + 1 < items.length ? activeStep + 1 : -1;
      items.forEach((node, index) => {
        if (index > 0 && flowName && !resourceGrid) {
          const arrow = element('span', 'ov-arrow', '→');
          arrow.setAttribute('aria-hidden', 'true');
          if (index === nextStep) arrow.classList.add('ov-current-edge');
          graph.append(arrow);
        }
        const choice = button('ov-node', node.id === activeId);
        if (flowName) {
          choice.dataset.step = index;
          if (node.id === activeId) choice.setAttribute('aria-current', 'step');
          if (index === nextStep) choice.dataset.flowRole = 'next';
        } else {
          choice.dataset.node = node.id;
        }
        const nodeIcon = node.gate ? 'shield-check' : node.inspector === 'evidence' ? 'file-check' : mapIcon;
        choice.append(withIcon(nodeIcon, element('code', '', node.id)));
        if (node.name !== node.id) choice.append(element('strong', '', node.name));
        if (node.state) {
          const kind = node.kind || (node.state === 'Blocked' ? 'destructive' : ['Ready','Modified','Added'].includes(node.state) ? 'positive' : 'neutral');
          choice.append(badge(node.state, kind));
        }
        if (!flowName && node.dependencies?.length) {
          const label = mode === 'architecture' ? 'Connects to ' : 'Depends on ';
          choice.append(element('span', 'ov-time', label + node.dependencies.join(', ')));
        }
        graph.append(choice);
      });
      if (nextStep >= 0) addFlowConnection(graph);
      canvas.append(graph);
      body.replaceChildren(canvas);
      if (nextStep >= 0) flowConnectionObserver.observe(graph);
    }
    function showFlow(flows, selection, resourceGrid) {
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
      part('flow-next').textContent = next ? (resourceGrid ? 'Next in review order · ' : 'Next · ') + next.name : '';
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
      showGraph(steps, step.id, name, resourceGrid);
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
      let changed = 0;
      for (const key of new Set([...Object.keys(snapshot.fields), ...Object.keys(prior.fields)])) {
        const before = prior.fields[key];
        const after = snapshot.fields[key];
        if (before === after) continue;
        const row = element('div', 'ov-diff-row');
        const values = element('div', 'ov-diff-value');
        for (const [id, text] of [[prior.version || prior.id, before], [snapshot.version || snapshot.id, after]]) {
          const cell = element('div');
          cell.append(element('span', '', id), element('p', 'ov-diff-text', text ?? '—'));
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
      flowConnectionObserver.disconnect();
      const onHome = mode === 'overview';
      const review = part('review');
      part('home').hidden = !onHome;
      part('empty').hidden = true;
      part('sources').hidden = mode !== 'infrastructure';
      review.hidden = onHome;
      const trackControls = part('design-tracks');
      trackControls.hidden = mode !== 'design';
      if (shownMode !== mode) {
        part('viewport').scrollTop = 0;
        shownMode = mode;
      }
      root.querySelectorAll('[data-mode]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.mode === mode)));
      if (onHome) {
        showOverview();
        return;
      }
      const data = states[mode];
      const selection = selections[mode];
      const profile = data.tracks?.[selection.track] || data;
      const snapshot = snapshotForTrack(data.snapshots.find(item => item.id === selection.id), selection.track);
      const prior = snapshot ? snapshotForTrack(baseline(data, selection), selection.track) : undefined;
      const comparing = selection.view === 'compare' && prior;
      const flows = snapshot ? walkthroughs(profile, snapshot) : [];
      const playing = selection.view === 'flows' && flows.length;
      part('title').textContent = data.title;
      part('context').textContent = snapshot?.scope ? 'Local files · Terraform · ' + snapshot.scope : snapshot?.label || '';
      part('source-chain').hidden = !snapshot?.sources;
      if (!snapshot) {
        review.hidden = true;
        trackControls.hidden = true;
        const empty = part('empty');
        empty.hidden = false;
        empty.textContent = {
          roadmap: 'No roadmap revisions saved yet.',
          design: 'No design review evidence saved yet.',
          architecture: 'No architecture candidates saved yet.',
          infrastructure: 'Load a state file, plan file, or parsed IaC AST to start review.',
        }[mode];
        return;
      }
      part('history-heading').textContent = data.headings.history;
      part('workspace-heading').textContent = comparing ? 'Compare' : profile.heading || data.headings.workspace;
      part('inspector-heading').textContent = data.headings.inspector;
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
          ['Quality decision', snapshot.decision || 'No review decision imported'],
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
      const history = part('history');
      history.replaceChildren();
      for (const item of data.snapshots) {
        const option = button('ov-revision', item.id === selection.id);
        option.dataset.revision = item.id;
        const meta = element('span', 'ov-pair');
        meta.append(withIcon('git-commit-horizontal', element('strong', '', item.version || item.id)), badge(item.status, item.kind));
        option.append(meta, element('span', 'ov-revision-label', item.label), element('span', 'ov-time', item.time));
        history.append(option);
      }
      const label = snapshot.version || snapshot.id;
      part('snapshot-heading').textContent = comparing ? (prior.version || prior.id) + ' → ' + label : label;
      part('snapshot-note').textContent = snapshot.note;
      root.querySelectorAll('[data-view]').forEach(control => {
        control.hidden = (control.dataset.view === 'compare' && !prior) || (control.dataset.view === 'flows' && !flows.length);
        control.setAttribute('aria-pressed', String(control.dataset.view === selection.view));
      });
      part('compare-controls').hidden = !comparing;
      part('flow-controls').hidden = !playing;
      part('caption').hidden = playing;
      const select = part('compare-base');
      select.replaceChildren();
      for (const item of data.snapshots.filter(item => item.id !== snapshot.id && (item.group || item.scope) === (snapshot.group || snapshot.scope))) {
        const option = element('option', '', (item.version || item.id) + ' · ' + item.status);
        option.value = item.id;
        option.selected = item.id === prior?.id;
        select.append(option);
      }
      let inspectorSelection = selection;
      if (comparing) {
        const {changed, redacted} = showComparison(snapshot, prior);
        part('caption').textContent = changed + (changed === 1 ? ' recorded change' : ' recorded changes')
          + ' · ' + (prior.version || prior.id) + ' → ' + label + (redacted ? ' · Sensitive values redacted' : '');
      } else if (playing) {
        const step = showFlow(flows, selection, Boolean(snapshot.scope));
        inspectorSelection = {
          node: step.node || selection.node,
          inspector: selection.flowInspector || step.inspector,
          gate: step.gate,
        };
      } else {
        showGraph(snapshot.nodes, selection.node, null, Boolean(snapshot.scope));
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
        const track = data.tracks ? control.dataset.targetTrack || 'frontend' : undefined;
        const target = snapshotForTrack(data.snapshots.find(item => item.id === control.dataset.targetRevision), track);
        Object.assign(selections[mode], {id: target.id, view: 'snapshot', step: 0, flow: 0,
          flowInspector: null, track, node: control.dataset.targetNode || target.nodes[0]?.id,
          inspector: control.dataset.targetInspector || (['roadmap', 'design'].includes(mode) ? 'details' : 'evidence')});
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
        if (selection.id === control.dataset.revision) return;
        selection.id = control.dataset.revision;
        const snapshot = snapshotForTrack(states[mode].snapshots.find(item => item.id === selection.id), selection.track);
        if (!snapshot.nodes.some(node => node.id === selection.node)) selection.node = snapshot.nodes[0]?.id;
        selection.flow = 0;
        if (selection.view === 'flows' && !walkthroughs(states[mode].tracks?.[selection.track] || states[mode], snapshot).length) selection.view = 'snapshot';
        if (!baseline(states[mode], selection) && selection.view === 'compare') selection.view = 'snapshot';
        showStep(selection, 0);
        Array.from(part('history').querySelectorAll('button')).find(option => option.dataset.revision === selection.id)?.focus();
      } else if (control.dataset.move) {
        showStep(selection, selection.step + Number(control.dataset.move));
        revealFlowStep();
      } else if (control.dataset.step !== undefined) {
        showStep(selection, Number(control.dataset.step));
        part('snapshot-body').querySelector('[aria-current="step"]')?.focus();
      } else if (control.dataset.node) {
        const id = control.dataset.node;
        if (selection.view === 'flows') {
          const snapshot = snapshotForTrack(states[mode].snapshots.find(item => item.id === selection.id), selection.track);
          selection.flow = 0;
          showStep(selection, snapshot.nodes.findIndex(node => node.id === id));
          part('snapshot-body').querySelector('[aria-current="step"]')?.focus();
        } else {
          selection.node = id;
          selection.inspector = 'details';
          render();
          const selectedNode = Array.from(part('snapshot-body').querySelectorAll('button')).find(option => option.dataset.node === id);
          (selectedNode || root.querySelector('.ov-side-actions [data-inspector="details"]')).focus();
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
      const files = Object.keys(sourceLabels).map(source => sourceForm.elements[source].files[0]);
      if (!files.some(Boolean)) {
        error.textContent = 'Choose at least one source file.';
        return;
      }
      loadButton.disabled = true;
      try {
        const [stateDoc, planDoc, astDoc] = await Promise.all(files.map((file, index) =>
          readSource(file, Object.values(sourceLabels)[index])));
        const state = files[0] ? readState(stateDoc) : new Map();
        const plan = files[1] ? readPlan(planDoc) : null;
        const ast = files[2] ? readAst(astDoc) : new Map();
        const nodes = resolveResources({state, plan: plan?.entries || new Map(), ast});
        const sources = Object.fromEntries(Object.keys(sourceLabels).map((source, index) => [source, files[index]?.name]));
        const id = 'Local ' + ++localCount;
        const applyStatus = 'No apply evidence imported';
        const changed = nodes.filter(node => node.planned && node.planned !== 'Unchanged');
        const outputs = plan?.outputs || [];
        const planErrored = plan?.errored || false;
        const snapshot = {
          id, scope, label: scope, status: planErrored ? 'Plan errored' : 'Imported',
          kind: planErrored ? 'destructive' : 'neutral', note: 'Local source snapshot',
          sources, nodes, hasChanges: changed.length > 0 || outputs.length > 0, testCases: plan?.testCases || [],
          outputs, planErrored, planAttributes: plan?.planAttributes,
          fields: {
            'State resource count': files[0] ? String(state.size) : 'State file unavailable',
            'Planned changes': plan?.summary || 'Plan file unavailable',
            'Resource actions': changed.map(node => node.id + ' · ' + node.planned).join('; ') || 'No changed resource actions recorded',
            'Output actions': outputs.map(([name, action]) => name + ' · ' + action).join('; ') || 'No changed output actions recorded',
            'Verification': plan?.verification || 'Plan and policy results unavailable.',
            'Apply status': applyStatus,
          },
        };
        states.infrastructure.snapshots.unshift(snapshot);
        Object.assign(selections.infrastructure, {id, comparison: null, view: 'snapshot', flow: 0, step: 0,
          flowInspector: null, node: nodes[0]?.id, inspector: 'details'});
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
