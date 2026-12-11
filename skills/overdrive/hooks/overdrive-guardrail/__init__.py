"""Overdrive guardrail for the local Hermes file tools."""

import json
from pathlib import Path
import subprocess
import sys


GUARDRAIL = Path(__file__).resolve().parents[1] / 'guardrail.py'


def edit_paths(tool_name, args):
    if not isinstance(args, dict):
        return []
    mode = args.get('mode', 'replace')
    if tool_name == 'write_file' or mode == 'replace':
        return [args.get('path')]
    patch = args.get('patch')
    if mode != 'patch' or not isinstance(patch, str):
        return []

    from tools.patch_parser import parse_v4a_patch

    operations, error = parse_v4a_patch(patch)
    if error:
        return []
    paths = []
    for operation in operations:
        paths.append(operation.file_path)
        if operation.new_path is not None:
            paths.append(operation.new_path)
    return paths


def before_edit(tool_name='', args=None, task_id='', session_id='', **_):
    if tool_name not in ('write_file', 'patch'):
        return None
    try:
        from tools.file_tools_paths import _host_text, _resolve_base_dir, _terminal_env_type_for_task

        actor = {'harness': 'hermes', 'sessionId': session_id, 'agentId': task_id}
        task_id = task_id or 'default'
        if _terminal_env_type_for_task(task_id) != 'local':
            return None
        cwd = _resolve_base_dir(task_id, container_paths=False)
        raw_paths = edit_paths(tool_name, args)
        # Match Hermes' host path syntax before the policy checks lexical paths and symlinks.
        paths = [_host_text(path, False) for path in raw_paths] if all(
            isinstance(path, str) and path.strip() and '\0' not in path for path in raw_paths
        ) else []
        result = subprocess.run(
            [sys.executable, '-I', str(GUARDRAIL), '--paths'],
            input=json.dumps({'cwd': str(cwd), 'paths': paths, 'nativeActor': actor, 'proposal': {'tool': tool_name, 'input': args}}),
            capture_output=True, text=True, check=True, timeout=10,
        )
        decision = json.loads(result.stdout)
        if decision == {}:
            return None
        reason = decision.get('reason') if isinstance(decision, dict) else None
        if not isinstance(reason, str) or not reason.strip():
            raise ValueError('Invalid guardrail decision')
    except (ImportError, OSError, RuntimeError, ValueError, subprocess.SubprocessError):
        reason = 'Overdrive: unable to check the Hermes file edit with the installed guardrail'
    return {'action': 'block', 'message': reason}


def register(ctx):
    ctx.register_hook('pre_tool_call', before_edit)
