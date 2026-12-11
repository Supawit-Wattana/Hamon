import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('writer_guardrail', Path(__file__).resolve().parents[1] / 'hooks' / 'guardrail.py')
hook = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hook)


class DelegatedWriterTests(unittest.TestCase):
    def test_native_child_actor_required_for_reserved_milestone(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            directory = root / '.overdrive/runtime'
            directory.mkdir(parents=True)
            actor = dict(harness='codex', agentId='child', sessionId='parent')
            state = dict(unitKind='milestone', taskId='task', epoch=1, milestoneId='mile')
            writer = dict(schemaVersion=1, kind='hamon-delegated-writer', assignmentSha256='a'*64,
                          taskId='task', epoch=1, milestoneId='mile', attemptId='attempt',
                          token='token', state='active', nativeActor=actor)
            event = dict(hook_event_name='PreToolUse', cwd=str(root), tool_name='apply_patch',
                         tool_input=dict(command='*** Begin Patch\n*** Add File: src/x\n+x\n*** End Patch',
                                         agent_id='child'), agent_id='child', session_id='parent')
            with patch.object(hook, 'git') as git, patch.object(hook, 'state_for', return_value=state), patch.object(hook, 'workflow_check') as gate:
                git.return_value.returncode = 0
                git.return_value.stdout = str(root).encode()
                for status, agent, epoch in [('reserved', 'child', 1), ('cancel-requested', 'child', 1),
                                             ('active', 'old', 1), ('active', None, 1), ('active', 'child', 2)]:
                    (directory / 'delegated-writer.json').write_text(json.dumps(dict(writer, state=status, epoch=epoch)))
                    with self.subTest(status=status, agent=agent, epoch=epoch), self.assertRaises(hook.Blocked):
                        hook.check(dict(event, agent_id=agent), '--codex')
                gate.assert_not_called()
                (directory / 'delegated-writer.json').write_text(json.dumps(writer))
                hook.check(event, '--codex')
                gate.assert_called_once()
                (directory / 'delegated-writer.json').unlink()
                marker = root / '.overdrive/multi-agent/writer-identities' / (hashlib.sha256(b'["codex","parent","child"]').hexdigest() + '.json')
                marker.parent.mkdir(parents=True)
                marker.write_text(json.dumps({'nativeActor': actor}))
                with self.assertRaisesRegex(hook.Blocked, 'Delegated writer'):
                    hook.check(event, '--codex')
