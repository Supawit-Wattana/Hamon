import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


HOOK = Path(__file__).resolve().parents[1] / 'hooks' / 'guardrail.py'


class GuardrailTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='overdrive hook ')
        self.addCleanup(temporary.cleanup)
        self.repo = Path(temporary.name).resolve()
        self.git('init', '-q')
        self.write('src/price.py', 'def half(): return 0\n')
        self.write('tests/test_price.py', 'def test_half(): assert half() == 1\n')
        self.git('add', '.')
        self.git('-c', 'user.name=Overdrive', '-c', 'user.email=test@example.invalid',
                 '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture')
        self.state = {
            'baseline': self.git('rev-parse', 'HEAD').strip(),
            'roadmap': 'R1',
            'plan': 'P1',
            'approval': {'roadmap': 'R1', 'plan': 'P1', 'record': 'human review #1'},
            'test_patterns': ['tests/*'],
            'production_patterns': ['src/*'],
        }

    def git(self, *arguments):
        return subprocess.check_output(['git', '-C', str(self.repo), *arguments], text=True)

    def write(self, name, content):
        path = self.repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
        return path

    def save_state(self):
        self.write('.overdrive/guardrail.json', json.dumps(self.state))

    def run_hook(self, *directives, cwd=None, raw=None):
        command = raw or '\n'.join(('*** Begin Patch', *directives, '*** End Patch'))
        payload = {'hook_event_name': 'PreToolUse', 'tool_name': 'apply_patch',
                   'cwd': str(cwd or self.repo), 'tool_input': {'command': command}}
        run = subprocess.run([sys.executable, str(HOOK)], input=json.dumps(payload),
                             capture_output=True, text=True, check=True)
        return json.loads(run.stdout).get('hookSpecificOutput', {})

    def assert_denied(self, answer, reason):
        self.assertEqual(answer.get('permissionDecision'), 'deny', answer)
        self.assertEqual(answer.get('hookEventName'), 'PreToolUse')
        self.assertIn(reason, answer['permissionDecisionReason'])

    def record_red(self, path):
        self.state['red'] = {
            'plan': 'P1', 'command': 'python -m unittest tests.test_half',
            'evidence': 'task P1, expected assertion failed',
            'test_sha256': {path: hashlib.sha256((self.repo / path).read_bytes()).hexdigest()},
        }
        self.save_state()

    def test_no_task_state_leaves_unrelated_work_unchanged(self):
        self.assertEqual(self.run_hook('*** Delete File: tests/test_price.py'), {})

    def test_current_approval_is_required_for_new_test_and_code(self):
        del self.state['approval']
        self.save_state()
        self.assert_denied(self.run_hook('*** Add File: tests/test_half.py', '+pass'), 'approval')
        self.assert_denied(self.run_hook('*** Update File: src/price.py'), 'approval')
        self.assertEqual(self.run_hook('*** Add File: notes.md', '+note'), {})

    def test_roadmap_revision_invalidates_prior_approval(self):
        self.state['roadmap'] = 'R2'
        self.save_state()
        self.assert_denied(self.run_hook('*** Add File: tests/test_half.py', '+pass'), 'approval')

    def test_existing_test_write_delete_and_rename_require_documented_correction(self):
        self.save_state()
        for directives in [('*** Update File: tests/test_price.py',),
                           ('*** Delete File: tests/test_price.py',),
                           ('*** Update File: tests/test_price.py', '*** Move to: notes.py'),
                           ('*** Update File: notes.py', '*** Move to: tests/test_price.py'),
                           ('*** Add File: tests/test_price.py', '+pass')]:
            with self.subTest(directives=directives):
                self.assert_denied(self.run_hook(*directives), 'approved requirement')

    def test_exact_correction_allows_current_plan_only(self):
        self.state['test_corrections'] = {'tests/test_price.py': {
            'plan': 'P1', 'requirement': 'REQ-02', 'conflict': 'The assertion uses the old default.'}}
        self.save_state()
        self.assertEqual(self.run_hook('*** Update File: tests/test_price.py'), {})
        self.state['test_corrections']['tests/test_price.py']['plan'] = 'P0'
        self.save_state()
        self.assert_denied(self.run_hook('*** Update File: tests/test_price.py'), 'approved requirement')

    def test_new_tests_can_be_edited_before_production_change(self):
        self.save_state()
        self.assertEqual(self.run_hook('*** Add File: tests/test_half.py', '+pass'), {})
        self.write('tests/test_half.py', 'pass\n')
        self.assertEqual(self.run_hook('*** Update File: tests/test_half.py'), {})
        self.assert_denied(self.run_hook('*** Update File: src/price.py'), 'failing-test evidence')

    def test_production_edit_requires_current_unchanged_test_evidence(self):
        self.write('tests/test_half.py', 'assert half() == 1\n')
        self.record_red('tests/test_half.py')
        self.assertEqual(self.run_hook('*** Update File: src/price.py'), {})
        self.assert_denied(self.run_hook('*** Update File: src/price.py',
                                        '*** Update File: tests/test_half.py'), 'separate patches')
        self.write('tests/test_half.py', 'assert half() == 0\n')
        self.assert_denied(self.run_hook('*** Update File: src/price.py'), 'failing-test evidence')

    def test_subdirectory_and_absolute_paths_resolve_to_same_protected_test(self):
        self.save_state()
        tests = self.repo / 'tests'
        self.assert_denied(self.run_hook('*** Delete File: test_price.py', cwd=tests), 'approved requirement')
        self.assert_denied(self.run_hook(f'*** Delete File: {tests / "test_price.py"}'), 'approved requirement')

    def test_preexisting_untracked_test_can_be_protected(self):
        self.write('tests/test_draft.py', 'pass\n')
        self.state['preexisting_tests'] = ['tests/test_draft.py']
        self.save_state()
        self.assert_denied(self.run_hook('*** Delete File: tests/test_draft.py'), 'approved requirement')

    def test_invalid_active_state_and_unknown_patch_are_denied(self):
        self.write('.overdrive/guardrail.json', '{invalid')
        self.assert_denied(self.run_hook('*** Update File: src/price.py'), 'guardrail.json')
        self.save_state()
        self.assert_denied(self.run_hook(raw='unrecognized patch'), 'patch')

    def test_paths_outside_the_worktree_and_symlink_aliases_are_denied(self):
        self.save_state()
        (self.repo / 'alias').symlink_to(self.repo / 'tests', target_is_directory=True)
        self.assert_denied(self.run_hook('*** Delete File: alias/test_price.py'), 'direct file path')
        self.assert_denied(self.run_hook('*** Delete File: ../test_price.py'), 'active Overdrive worktree')

    def test_registered_command_resolves_from_subdirectory(self):
        self.save_state()
        script = self.repo / '.agents' / 'skills' / 'overdrive' / 'hooks' / HOOK.name
        script.parent.mkdir(parents=True)
        shutil.copyfile(HOOK, script)
        resources = script.parent.parent / 'scripts'
        resources.mkdir()
        shutil.copyfile(HOOK.parent.parent / 'scripts' / 'workspace-paths.json',
                        resources / 'workspace-paths.json')
        config = json.loads(HOOK.with_name('hooks.json').read_text())
        group, = config['hooks']['PreToolUse']
        self.assertEqual(group['matcher'], '^apply_patch$')
        handler, = group['hooks']
        cwd = self.repo / 'tests'
        payload = {'hook_event_name': 'PreToolUse', 'tool_name': 'apply_patch', 'cwd': str(cwd),
                   'tool_input': {'command': '*** Begin Patch\n*** Delete File: test_price.py\n*** End Patch'}}
        run = subprocess.run(handler['command'], shell=True, cwd=cwd, input=json.dumps(payload),
                             capture_output=True, text=True, check=True, timeout=handler['timeout'])
        self.assert_denied(json.loads(run.stdout)['hookSpecificOutput'], 'approved requirement')


if __name__ == '__main__':
    unittest.main()
