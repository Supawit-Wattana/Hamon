export function createInfrastructureReview() {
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
  function readPlan(document, transientAttributes) {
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
    const counts = Array.isArray(document.resource_changes) ? Object.fromEntries(
      ['create', 'update', 'delete', 'forget', 'read'].map(action => [action, actions.filter(value => value === action).length])
    ) : null;
    let planAttributes;
    if (transientAttributes) {
      planAttributes = new Map();
      for (const item of changes) {
        const id = resourceObjectId(item.address, item.deposed);
        const planned = entries.get(id)?.planned;
        if (planned && planned !== 'Unchanged') planAttributes.set(id, plannedAttributes(item.change));
      }
      for (const output of outputChanges) planAttributes.set('output.' + output.name, plannedAttributes(output.change));
    }
    return {
      entries,
      plan: {counts, tests: readPlanChecks(document.checks), errored: document.errored === true,
        applyable: typeof document.applyable === 'boolean' ? document.applyable : undefined,
        complete: typeof document.complete === 'boolean' ? document.complete : undefined,
        outputs: outputChanges.map(({name, action}) => [name, action])},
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

  function readSources(sources, documents, {transientAttributes = false} = {}) {
    const state = sources.state ? readState(documents.state) : new Map();
    const plan = sources.plan ? readPlan(documents.plan, transientAttributes) : null;
    const ast = sources.ast ? readAst(documents.ast) : new Map();
    return {
      sources,
      stateCount: sources.state ? state.size : null,
      resources: resolveResources({state, plan: plan?.entries || new Map(), ast}),
      plan: plan?.plan || null,
      planAttributes: plan?.planAttributes,
    };
  }

  function plannedChanges(plan) {
    if (!plan) return 'Plan file unavailable';
    if (plan.errored) return 'Terraform plan errored. Changes may be incomplete.';
    const {counts, outputs} = plan;
    const summary = counts ? [counts.create + ' to add', counts.update + ' to change', counts.delete + ' to destroy']
      : ['Resource actions unavailable'];
    if (counts?.forget) summary.push(counts.forget + ' to remove from state');
    if (counts?.read) summary.push(counts.read + ' to read');
    if (outputs.length) summary.push(outputs.length + (outputs.length === 1 ? ' output change' : ' output changes'));
    return summary.join(', ');
  }

  function makeSnapshot({sources, stateCount, resources: nodes, plan, planAttributes}, identity) {
    const changed = nodes.filter(node => node.planned && node.planned !== 'Unchanged');
    const outputs = plan?.outputs || [];
    const testCases = plan?.tests || [];
    const planErrored = plan?.errored || false;
    const hasChanges = changed.length > 0 || outputs.length > 0;
    const planReadiness = planErrored ? 'Plan errored' : plan?.complete === false ? 'Plan incomplete' :
      hasChanges && plan?.applyable === false ? 'Plan not applyable' : undefined;
    const saved = Boolean(identity.artifact);
    const verification = !plan ? 'Plan and policy results unavailable.' : planErrored ? 'Terraform marked this plan as errored.'
      : testCases.length ? 'Terraform plan includes ' + testCases.length + ' check result' + (testCases.length === 1 ? '.' : 's.')
      : 'Plan contains no Terraform check results.';
    const sortedLines = lines => lines.sort().join('\n');
    return {
      ...identity,
      label: identity.scope,
      status: planReadiness || (saved ? 'Saved' : 'Imported'),
      kind: planErrored ? 'destructive' : planReadiness ? 'attention' : 'neutral',
      note: saved ? 'Saved infrastructure evidence' : 'Local source snapshot',
      sources, nodes, hasChanges, testCases, outputs, planErrored, planReadiness,
      planComplete: plan?.complete, planApplyable: plan?.applyable, planAttributes,
      fields: {
        'State resource count': stateCount === null ? 'State file unavailable' : String(stateCount),
        'Planned changes': plannedChanges(plan),
        'Resource actions': sortedLines(changed.map(node => node.id + ' · ' + node.planned)) || 'No changed resource actions recorded',
        'Output actions': sortedLines(outputs.map(([name, action]) => name + ' · ' + action)) || 'No changed output actions recorded',
        'Verification': verification,
        'Plan completeness': plan?.complete === false ? 'Incomplete' : plan?.complete ? 'Complete' : undefined,
        'Plan applyability': plan?.applyable === false ? 'Not applyable' : plan?.applyable ? 'Applyable' : undefined,
        'Apply status': 'No apply evidence imported',
        ...(saved ? {
          'Sources': Object.entries(sourceLabels).map(([key, label]) => label + ' · ' + (sources[key] || 'Unavailable')).join('\n'),
          'Resource inventory': sortedLines(nodes.map(node => [node.id, node.state, node.path,
            ...Object.entries(node.provenance).map(([field, source]) => field + ' · ' + sourceLabels[source]),
            node.dependencies?.slice().sort().join(', ')].filter(Boolean).join(' · '))),
          'Terraform checks': sortedLines(testCases.map(item => [item.name, item.status, item.detail].filter(Boolean).join(' · '))),
        } : {}),
      },
    };
  }

  return {sourceLabels, readSources, makeSnapshot};
}
