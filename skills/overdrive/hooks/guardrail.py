#!/usr/bin/env python3
"""Enforce Overdrive's test guardrails on structured file mutations."""

from fnmatch import fnmatchcase
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys


STATE_FILE = Path('.overdrive/guardrail.json')
POLICY_FILE = Path('.overdrive/guardrail-policy.json')
WORKFLOW = Path(__file__).resolve().parents[1] / 'scripts' / 'workflow.mjs'
STORAGE_MAPPING = json.loads((WORKFLOW.parent / 'workspace-paths.json').read_text(encoding='utf-8'))
FILE_HEADER = re.compile(r'^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$')
GIT_OBJECT = re.compile(r'(?:[0-9a-f]{40}|[0-9a-f]{64})')
SHA256 = re.compile(r'[0-9a-f]{64}')
CLAUDE_PATH_FIELDS = {'Edit': 'file_path', 'Write': 'file_path', 'NotebookEdit': 'notebook_path'}


class Blocked(Exception):
    """A tool call cannot proceed under the current guardrail state."""


def workspace_path(root, relative):
    """Resolve workspace metadata with the same table as Node; fail closed."""
    if (root / '.hamon-migration.json').exists() or (root / '.hamon-migration.json').is_symlink():
        raise Blocked('Workspace migration is in progress; recover before editing')
    current, legacy = root / '.hamon', root / '.overdrive'
    if current.is_symlink() or legacy.is_symlink():
        raise Blocked('Workspace roots must be direct directories')
    if legacy.exists() and not legacy.is_dir():
        raise Blocked('.overdrive must be a direct directory')
    if current.exists() and legacy.exists():
        raise Blocked('Both .hamon and .overdrive exist; reconcile the workspace conflict')
    if current.exists():
        if not current.is_dir():
            raise Blocked('.hamon must be a direct directory')
        marker = current / 'workspace.json'
        try:
            if marker.is_symlink() or json.loads(marker.read_text(encoding='utf-8')).get('schemaVersion') != 4:
                raise ValueError('invalid layout')
        except (OSError, ValueError, AttributeError) as error:
            raise Blocked('Invalid canonical workspace marker') from error
        name = relative.as_posix()
        for old, new in sorted(STORAGE_MAPPING, key=lambda pair: -len(pair[0])):
            if name == old or name.startswith(old + '/'):
                return root / (new + name[len(old):])
    return root / relative


def git(cwd, *args):
    return subprocess.run(['git', '-C', str(cwd), *args], capture_output=True, timeout=3)


def text(value):
    return isinstance(value, str) and bool(value.strip())


def matches(path, patterns):
    return any(fnmatchcase(path.casefold(), pattern.casefold()) for pattern in patterns)


def classify_paths(paths, patterns, preexisting=()):
    tests = {path for path in paths if path.casefold() in preexisting or matches(path, patterns['test_patterns'])}
    production = {path for path in paths - tests if matches(path, patterns['production_patterns'])}
    return tests, production


def required_policy(root):
    path = workspace_path(root, POLICY_FILE)
    if not path.exists() and not path.is_symlink():
        return None
    if path.resolve() != path:
        raise Blocked(f'{POLICY_FILE} must be a worktree-local file')
    policy = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(policy, dict) or not isinstance(policy.get('required'), bool):
        raise Blocked(f'{POLICY_FILE} needs a required boolean')
    for key in ('test_patterns', 'production_patterns'):
        values = policy.get(key)
        if not isinstance(values, list) or not values or not all(text(value) for value in values):
            raise Blocked(f'{POLICY_FILE} needs a nonempty {key} array')
    return policy if policy['required'] else None


def state_for(root):
    path = workspace_path(root, STATE_FILE)
    if not path.exists() and not path.is_symlink():
        return None
    if path.resolve() != path:
        raise Blocked(f'{STATE_FILE} must be a worktree-local file')
    try:
        state = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError) as error:
        raise Blocked(f'Cannot read {STATE_FILE}: {error}') from error
    if not isinstance(state, dict):
        raise Blocked(f'{STATE_FILE} must contain a JSON object')
    for field in ('test_patterns', 'production_patterns'):
        values = state.get(field)
        if not isinstance(values, list) or not all(text(value) for value in values):
            raise Blocked(f'{STATE_FILE} needs a {field} array of path patterns')
    preexisting = state.get('preexisting_tests', [])
    if not isinstance(preexisting, list) or not all(text(value) for value in preexisting):
        raise Blocked(f'{STATE_FILE} needs a preexisting_tests array of paths')
    return state


def repo_path(root, cwd, raw):
    path = cwd / raw
    absolute = Path(os.path.abspath(path))
    try:
        relative = absolute.relative_to(root)
    except ValueError as error:
        raise Blocked('File paths must stay within the active Overdrive worktree') from error
    if relative == Path('.') or path.resolve() != absolute:
        raise Blocked(f'Use a direct file path inside the active worktree: {relative}')
    return relative.as_posix()


def patch_paths(command):
    if not text(command):
        raise Blocked('Missing structured apply_patch input')
    lines = command.strip().splitlines()
    if lines[0] != '*** Begin Patch' or lines[-1] != '*** End Patch':
        raise Blocked('Cannot read the structured patch')
    paths = []
    for line in lines[1:-1]:
        header = FILE_HEADER.fullmatch(line)
        if header:
            paths.append(header[1])
        elif line.startswith('*** ') and line != '*** End of File':
            raise Blocked('Cannot determine the path of a patch operation')
    if not paths:
        raise Blocked('Cannot find a file path in the patch')
    return paths


def check_approval(state):
    approval = state.get('approval')
    if (not isinstance(approval, dict) or not text(approval.get('record'))
            or any(not text(state.get(key)) or approval.get(key) != state[key]
                   for key in ('roadmap', 'plan'))):
        raise Blocked('Record human approval for the current roadmap and task-plan versions before editing')


def workflow_check(root, action, argument, context):
    arguments = action if isinstance(action, list) else [action, argument]
    result = subprocess.run(['node', str(WORKFLOW), *arguments],
                            cwd=root, capture_output=True, text=True, timeout=4)
    if result.returncode:
        raise Blocked(context + ': ' + result.stderr.strip())
    return json.loads(result.stdout)


def in_scope(path, scope):
    return any(path == entry or path.startswith(entry + '/') for entry in scope)


def check_bound_approval(root, state, paths):
    check_approval(state)
    receipt = state['approval']
    approved = workflow_check(root, 'approval', receipt['record'], 'Verify the active approval')
    required = ('task', 'roadmap', 'plan', 'roadmapSha256', 'planSha256', 'termsSha256')
    if any(approved.get(key) != receipt.get(key) for key in required) or approved['task'] != state.get('task'):
        raise Blocked('Active state does not match the verified task approval')
    if approved['base'] != state.get('baseline'):
        raise Blocked('Active state does not match the approved Git baseline')
    if any(not in_scope(path, approved['scope']) for path in paths):
        raise Blocked('Edit is outside the approved task scope')
    return approved


def starting_paths(root, state):
    baseline = state.get('baseline')
    if baseline is None and 'baseline' in state:
        result = git(root, 'rev-parse', '--verify', 'HEAD^{commit}')
        if result.returncode and not git(root, 'symbolic-ref', '--quiet', 'HEAD').returncode:
            return set()
    if not isinstance(baseline, str) or not GIT_OBJECT.fullmatch(baseline):
        raise Blocked(f'{STATE_FILE} needs the full starting Git commit ID in baseline')
    result = git(root, 'ls-tree', '--full-tree', '-r', '-z', '--name-only', f'{baseline}^{{commit}}')
    if result.returncode:
        raise Blocked(f'Cannot read the starting Git commit recorded in {STATE_FILE}')
    return {path.casefold() for path in os.fsdecode(result.stdout).split('\0') if path}


def proposed_additions(root, cwd, paths, proposal):
    """Recognize only complete writes, unambiguous replacements and explicit EOF appends."""
    if not isinstance(proposal, dict):
        return {}
    tool, args = proposal.get('tool'), proposal.get('input')
    if not isinstance(args, dict):
        return {}
    result = {}
    for path in paths:
        file = workspace_path(root, Path(path))
        try:
            before = file.read_bytes()
            old = before.decode('utf-8')
        except (OSError, UnicodeError):
            continue
        after = None
        if len(paths) == 1 and tool in ('Write', 'write', 'write_file') and isinstance(args.get('content'), str):
            after = args['content']
        elif len(paths) == 1 and tool in ('Edit', 'edit') and not args.get('replace_all'):
            needle = args.get('old_string', args.get('oldText'))
            replacement = args.get('new_string', args.get('newText'))
            if isinstance(needle, str) and needle and isinstance(replacement, str) and old.count(needle) == 1:
                after = old.replace(needle, replacement, 1)
        elif tool == 'apply_patch':
            patch = args.get('command', args.get('input'))
            if not isinstance(patch, str) or len(paths) != 1:
                continue
            lines = patch.strip().splitlines()
            if len(lines) < 7 or lines[0] != '*** Begin Patch' or lines[-1] != '*** End Patch' or lines[-2] != '*** End of File':
                continue
            header = FILE_HEADER.fullmatch(lines[1])
            if not header or not lines[1].startswith('*** Update File: ') or repo_path(root, cwd, header[1]) != path or not lines[2].startswith('@@'):
                continue
            context, added, adding = [], [], False
            for line in lines[3:-2]:
                if line.startswith('+'):
                    adding = True
                    added.append(line[1:])
                elif line.startswith(' ') and not adding:
                    context.append(line[1:])
                else:
                    break
            else:
                suffix = '\n'.join(context) + '\n'
                if context and added and old.endswith(suffix) and old.count(suffix) == 1:
                    after = old + '\n'.join(added) + '\n'
        if after is None:
            continue
        encoded = after.encode('utf-8')
        if len(encoded) > len(before) and (not before or before.endswith(b'\n')) and encoded.startswith(before):
            result[path] = {'beforeSha256': hashlib.sha256(before).hexdigest(), 'afterSha256': hashlib.sha256(encoded).hexdigest(), 'append': encoded[len(before):].decode('utf-8')}
    return result


def verified_test_append(root, state, approved, path):
    inventory = (approved or {}).get('startingInventory', {})
    if inventory.get('base') != state.get('baseline') or not inventory.get('base'):
        return False
    original = next((file for file in inventory.get('files', []) if file.get('path') == path), None)
    if not original or original.get('mode') not in ('100644', '100755'):
        return False
    blob = git(root, 'show', state['baseline'] + ':' + path)
    tree = git(root, 'ls-tree', '-z', state['baseline'], '--', path)
    if blob.returncode or tree.returncode or not tree.stdout:
        return False
    if tree.stdout.split(b' ', 1)[0].decode() != original['mode'] or hashlib.sha256(blob.stdout).hexdigest() != original.get('sha256'):
        return False
    file = workspace_path(root, Path(path))
    mode = '100755' if file.stat().st_mode & 0o111 else '100644'
    current = file.read_bytes()
    return mode == original['mode'] and (not blob.stdout or blob.stdout.endswith(b'\n')) and current.startswith(blob.stdout)


def check_protected_tests(root, state, touched_tests, preexisting, additions=None, approved=None):
    if not touched_tests:
        return
    protected = starting_paths(root, state) | preexisting
    corrections = state.get('test_corrections', {})
    for path in sorted(touched_tests):
        if path.casefold() not in protected:
            continue
        if path in (additions or {}) and path not in state.get('red', {}).get('test_sha256', {}) and verified_test_append(root, state, approved, path):
            continue
        entry = corrections.get(path) if isinstance(corrections, dict) else None
        if (not isinstance(entry, dict) or entry.get('plan') != state['plan']
                or not all(text(entry.get(key)) for key in ('requirement', 'conflict'))):
            raise Blocked(f'Existing test {path} requires a documented conflict with an approved requirement')


def check_red(root, state, approved=None):
    red = state.get('red')
    if (not isinstance(red, dict) or red.get('plan') != state['plan']
            or not all(text(red.get(key)) for key in ('command', 'evidence'))):
        raise Blocked('Record failing-test evidence for the current approved plan before editing production code')
    if approved:
        if any(red.get(key) != approved[key] for key in ('planSha256', 'termsSha256')):
            raise Blocked('Failing-test evidence does not match the approved revision')
        result = {'red': {key: red.get(key) for key in ('command', 'source', 'test_sha256', 'test_blobs')},
                  'base': approved['base'], 'schemaVersion': approved.get('schemaVersion')}
        if (approved.get('schemaVersion') or 0) >= 3:
            result['red']['assertionId'] = red.get('assertionId')
            result['testRed'] = approved.get('testRed')
        workflow_check(root, 'verify-red', json.dumps(result), 'Verify failing-test evidence')
    snapshots = red.get('test_sha256')
    if not isinstance(snapshots, dict) or not snapshots:
        raise Blocked('Failing-test evidence needs a SHA-256 snapshot of the tests that established it')
    for path, digest in snapshots.items():
        relative = repo_path(root, root, path)
        if approved and not in_scope(relative, approved['scope']):
            raise Blocked('Failing-test evidence contains a test outside the approved scope')
        if (not matches(relative, state['test_patterns']) or not isinstance(digest, str)
                or not SHA256.fullmatch(digest)):
            raise Blocked('Failing-test evidence must reference test paths with valid SHA-256 hashes')
        try:
            actual = hashlib.sha256(workspace_path(root, Path(relative)).read_bytes()).hexdigest()
        except OSError:
            actual = None
        if actual != digest:
            raise Blocked(f'Refresh failing-test evidence because {relative} is missing or changed')


def check_delegated_writer(root, state, actor):
    path = workspace_path(root, Path('.overdrive/runtime/delegated-writer.json'))
    if path.resolve() != path:
        raise Blocked('Delegated writer ownership must be a direct worktree file')
    if not path.exists():
        histories = workspace_path(root, Path('.overdrive/evidence/delegation'))
        if histories.exists() or histories.is_symlink():
            workflow_check(root, ['milestone', 'verify-writer', json.dumps({'active': state, 'edit': {'nativeActor': actor}})],
                           None, 'Verify delegated writer ownership')
        if isinstance(actor, dict) and all(text(actor.get(key)) for key in ('harness', 'sessionId', 'agentId')):
            key = [actor['harness'], actor['sessionId'], actor['agentId']]
            digest = hashlib.sha256(json.dumps(key, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()
            identity = workspace_path(root, Path('.overdrive/multi-agent/writer-identities', digest + '.json'))
            if identity.resolve() != identity or identity.exists():
                raise Blocked('Delegated writer requires an active lease for its registered child identity')
        return
    owner = json.loads(path.read_text(encoding='utf-8'))
    if (owner.get('schemaVersion') != 1 or owner.get('kind') != 'hamon-delegated-writer'
            or owner.get('state') != 'active' or not text(owner.get('token'))
            or not text(owner.get('attemptId')) or not SHA256.fullmatch(owner.get('assignmentSha256', ''))):
        raise Blocked('Delegated writer ownership is inactive or incomplete')
    if (not state or state.get('unitKind') != 'milestone'
            or any(owner.get(key) is None or owner[key] != state.get(key)
                   for key in ('milestoneId', 'taskId', 'epoch'))):
        raise Blocked('Delegated writer task or epoch differs from the active milestone')
    if (not isinstance(actor, dict) or not all(text(actor.get(key)) for key in ('harness', 'agentId', 'sessionId'))
            or owner.get('nativeActor') != actor):
        raise Blocked('Delegated writer requires the active native child identity')
    return owner['token']


def check_worktree(cwd, raw_paths, *, patch=False, proposal=None, actor=None):
    if not text(cwd) or not Path(cwd).is_absolute():
        raise Blocked('A structured edit needs its absolute working directory')
    cwd = Path(cwd).resolve()
    result = git(cwd, 'rev-parse', '--show-toplevel')
    if result.returncode:
        return
    root = Path(os.fsdecode(result.stdout).rstrip('\n')).resolve()
    policy = required_policy(root)
    state = state_for(root)
    writer_token = check_delegated_writer(root, state, actor)
    if state is None and policy is None:
        return
    if patch:
        proposal = {'tool': 'apply_patch', 'input': {'command': raw_paths}}
        raw_paths = patch_paths(raw_paths)
    if not isinstance(raw_paths, list) or not raw_paths or not all(text(path) for path in raw_paths):
        raise Blocked('Cannot determine the file path of a structured edit')
    paths = {repo_path(root, cwd, path) for path in raw_paths}
    additions = proposed_additions(root, cwd, paths, proposal)
    if state and state.get('unitKind') == 'milestone':
        workflow_check(root, ['milestone', 'verify-edit', json.dumps({'active': state, 'edit': {'paths': sorted(paths), 'testAdditions': additions, 'expectedWriterToken': writer_token, 'nativeActor': actor}})],
                       None, 'Verify active milestone task')
        return
    preexisting = {repo_path(root, root, path).casefold()
                   for path in (state or {}).get('preexisting_tests', [])}
    patterns = policy or state
    tests, production = classify_paths(paths, patterns, preexisting)
    if not tests and not production:
        return
    if state is None:
        raise Blocked('Required guardrail state is missing. Activate the approved task before editing')
    approved = None
    if policy:
        approved = check_bound_approval(root, state, paths)
        if (approved.get('schemaVersion') or 0) >= 3 and approved.get('implementationMap') is not True:
            raise Blocked('Build and record the approved pre-edit implementation map before editing')
        preexisting.update(path.casefold() for path in approved['startingFiles'])
    else:
        check_approval(state)
    check_protected_tests(root, state, tests, preexisting, additions, approved)
    if production:
        if tests:
            raise Blocked('Use separate patches or edit calls for tests and production code so the failing tests can run first')
        check_red(root, {**state, 'test_patterns': patterns['test_patterns']}, approved)


def check(event, mode):
    if mode == '--classify':
        preexisting = {path.casefold() for path in event.get('preexisting', [])}
        tests, production = classify_paths(set(event['paths']), event['policy'], preexisting)
        return {'tests': sorted(tests), 'production': sorted(production)}
    if mode == '--paths':
        check_worktree(event.get('cwd'), event.get('paths'), proposal=event.get('proposal'), actor=event.get('nativeActor'))
        return
    if event.get('hook_event_name') != 'PreToolUse':
        return
    tool = event.get('tool_name')
    arguments = event.get('tool_input')
    if not isinstance(arguments, dict):
        arguments = {}
    actor = {'harness': 'claude-code' if mode == '--claude' else 'codex',
             'agentId': event.get('agent_id'), 'sessionId': event.get('session_id')}
    if mode == '--claude' and tool in CLAUDE_PATH_FIELDS:
        check_worktree(event.get('cwd'), [arguments.get(CLAUDE_PATH_FIELDS[tool])], proposal={'tool': tool, 'input': arguments}, actor=actor)
    elif mode == '--codex' and tool == 'apply_patch':
        check_worktree(event.get('cwd'), arguments.get('command'), patch=True, actor=actor)


def main():
    args = sys.argv[1:]
    if args not in ([], ['--codex'], ['--claude'], ['--paths'], ['--classify']):
        sys.exit('Usage: guardrail.py [--codex | --claude | --paths | --classify]')
    mode = args[0] if args else '--codex'
    try:
        result = check(json.load(sys.stdin), mode)
    except (Blocked, AttributeError, KeyError, OSError, RuntimeError, TypeError, ValueError,
            subprocess.TimeoutExpired) as error:
        reason = f'Overdrive: {error}'
        decision = {'reason': reason} if mode in ('--paths', '--classify') else {'hookSpecificOutput': {
            'hookEventName': 'PreToolUse', 'permissionDecision': 'deny',
            'permissionDecisionReason': reason,
        }}
        print(json.dumps(decision))
    else:
        print(json.dumps(result or {}))


if __name__ == '__main__':
    main()
