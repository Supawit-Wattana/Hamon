import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


HOOK = Path(__file__).resolve().parents[1] / 'hooks' / 'guardrail.py'


class StructuredGuardrailTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='overdrive harness ')
        self.addCleanup(temporary.cleanup)
        self.repo = Path(temporary.name).resolve()
        self.git('init', '-q')
        for name in ('src/price.py', 'tests/test_price.py', 'tests/pricing.ipynb'):
            path = self.repo / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('fixture\n')
        self.git('add', '.')
        self.git('-c', 'user.name=Overdrive', '-c', 'user.email=test@example.invalid',
                 '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture')
        self.state = {
            'baseline': self.git('rev-parse', 'HEAD').strip(),
            'roadmap': 'R1', 'plan': 'P1',
            'approval': {'roadmap': 'R1', 'plan': 'P1', 'record': 'human review #1'},
            'test_patterns': ['tests/*'], 'production_patterns': ['src/*'],
        }

    def git(self, *arguments):
        return subprocess.check_output(['git', '-C', str(self.repo), *arguments], text=True)

    def save_state(self):
        path = self.repo / '.overdrive' / 'guardrail.json'
        path.parent.mkdir(exist_ok=True)
        path.write_text(json.dumps(self.state))

    def run_hook(self, mode, payload, command=None):
        argv = command or [sys.executable, str(HOOK), mode]
        run = subprocess.run(argv, cwd=self.repo, input=json.dumps(payload), text=True,
                             capture_output=True, check=True, timeout=10)
        return json.loads(run.stdout)

    def claude_event(self, tool, **arguments):
        return {'hook_event_name': 'PreToolUse', 'tool_name': tool, 'cwd': str(self.repo),
                'tool_input': arguments}

    def test_claude_file_tools_share_test_protection(self):
        self.save_state()
        for tool, key, path in [('Edit', 'file_path', 'tests/test_price.py'),
                                ('Write', 'file_path', 'tests/test_price.py'),
                                ('NotebookEdit', 'notebook_path', 'tests/pricing.ipynb')]:
            with self.subTest(tool=tool):
                event = self.claude_event(tool, **{key: str(self.repo / path)})
                decision = self.run_hook('--claude', event)['hookSpecificOutput']
                self.assertEqual(decision['permissionDecision'], 'deny')
                self.assertIn('approved requirement', decision['permissionDecisionReason'])

    def test_claude_check_has_no_effect_on_unrelated_tools_or_unarmed_worktree(self):
        edit = self.claude_event('Write', file_path='tests/test_price.py')
        self.assertEqual(self.run_hook('--claude', edit), {})
        self.save_state()
        self.assertEqual(self.run_hook('--claude', self.claude_event('Read')), {})
        self.assertEqual(self.run_hook('--claude', self.claude_event('Write', file_path='notes.md')), {})

    def test_claude_preset_uses_git_worktree_input_for_policy(self):
        self.save_state()
        package = self.repo / '.agents' / 'skills' / 'overdrive' / 'hooks'
        package.mkdir(parents=True)
        shutil.copyfile(HOOK, package / HOOK.name)
        resources = package.parent / 'scripts'
        resources.mkdir()
        shutil.copyfile(HOOK.parent.parent / 'scripts' / 'workspace-paths.json',
                        resources / 'workspace-paths.json')
        config = json.loads(HOOK.with_name('claude-settings.json').read_text())
        group, = config['hooks']['PreToolUse']
        handler, = group['hooks']
        self.assertIn('NotebookEdit', group['matcher'])
        argv = [handler['command'], *[arg.replace('${CLAUDE_PROJECT_DIR}', str(self.repo))
                                      for arg in handler['args']]]
        event = self.claude_event('Edit', file_path='test_price.py')
        event['cwd'] = str(self.repo / 'tests')
        self.assertIn('hookSpecificOutput', self.run_hook('--claude', event, argv))

    def test_normalized_paths_block_mixed_or_stale_edits(self):
        proof = self.repo / 'tests' / 'test_new.py'
        proof.write_text('expected failure\n')
        self.state['red'] = {'plan': 'P1', 'command': 'test pricing', 'evidence': 'run 1',
                             'test_sha256': {'tests/test_new.py': hashlib.sha256(proof.read_bytes()).hexdigest()}}
        self.save_state()
        payload = {'cwd': str(self.repo), 'paths': ['src/price.py']}
        self.assertEqual(self.run_hook('--paths', payload), {})
        mixed = {**payload, 'paths': ['tests/test_new.py', 'src/price.py']}
        self.assertIn('separate', self.run_hook('--paths', mixed)['reason'])
        proof.write_text('changed proof\n')
        self.assertIn('failing-test evidence', self.run_hook('--paths', payload)['reason'])

    def test_empty_path_payload_blocks_only_when_active(self):
        payload = {'cwd': str(self.repo), 'paths': []}
        self.assertEqual(self.run_hook('--paths', payload), {})
        self.save_state()
        self.assertIn('file path', self.run_hook('--paths', payload)['reason'])

    def test_legacy_additions_cannot_use_unverified_originals(self):
        self.state['preexisting_tests'] = ['tests/untracked.py']
        self.save_state()
        path = self.repo / 'tests/test_price.py'
        for case in ('rewritten', 'mode', 'dirty', 'untracked'):
            with self.subTest(case=case):
                path.write_text('fixture\n')
                path.chmod(0o644)
                target = path
                if case == 'rewritten':
                    path.write_text('weakened existing assertion\n')
                elif case == 'mode':
                    path.chmod(0o755)
                elif case == 'dirty':
                    path.write_text('fixture\ninitially dirty setup\n')
                else:
                    target = self.repo / 'tests/untracked.py'
                    target.write_text('untracked starting test\n')
                event = self.claude_event('Write', file_path=str(target), content=target.read_text() + '# added case\n')
                decision = self.run_hook('--claude', event)
                self.assertEqual(decision.get('hookSpecificOutput', {}).get('permissionDecision'), 'deny')

    def test_bound_legacy_addition_preserves_approved_inventory_bytes_and_mode(self):
        spec = importlib.util.spec_from_file_location('guardrail', HOOK)
        hook = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(hook)
        path = 'tests/test_price.py'
        original = {'path': path, 'mode': '100644', 'sha256': hashlib.sha256(b'fixture\n').hexdigest()}
        approved = {'startingInventory': {'base': self.state['baseline'], 'files': [original]}}
        self.assertTrue(hook.verified_test_append(self.repo, self.state, approved, path))
        file = self.repo / path
        file.write_text('fixture\n# valid earlier append\n')
        self.assertTrue(hook.verified_test_append(self.repo, self.state, approved, path))
        file.chmod(0o755)
        self.assertFalse(hook.verified_test_append(self.repo, self.state, approved, path))
        file.chmod(0o644)
        original['sha256'] = hashlib.sha256(file.read_bytes()).hexdigest()
        self.assertFalse(hook.verified_test_append(self.repo, self.state, approved, path))

    def test_approved_new_task_requires_a_pre_edit_implementation_map(self):
        spec = importlib.util.spec_from_file_location('guardrail', HOOK)
        hook = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(hook)
        self.state['task'] = 'T1'
        self.state['approval'].update(task='T1', roadmapSha256='r', planSha256='p', termsSha256='t')
        self.save_state()
        policy = {'required': True, 'test_patterns': ['tests/*'], 'production_patterns': ['src/*']}
        (self.repo / '.overdrive' / 'guardrail-policy.json').write_text(json.dumps(policy))
        approved = {**self.state['approval'], 'base': self.state['baseline'], 'scope': ['tests', 'src'],
                    'startingFiles': [], 'schemaVersion': 3}
        with patch.object(hook, 'workflow_check', return_value=approved):
            with self.assertRaisesRegex(hook.Blocked, 'pre-edit implementation map'):
                hook.check_worktree(str(self.repo), ['tests/test_new.py'])
            approved['implementationMap'] = True
            hook.check_worktree(str(self.repo), ['tests/test_new.py'])


if __name__ == '__main__':
    unittest.main()
