import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


PLUGIN = Path(__file__).resolve().parents[1] / 'hooks' / 'overdrive-guardrail'
RUN_TOOLS = '''
import json
import sys

from hermes_cli.plugins import discover_plugins
from model_tools import handle_function_call
from tools.terminal_tool import record_session_cwd

request = json.load(sys.stdin)
discover_plugins()
for task, cwd in request['workspaces'].items():
    record_session_cwd(task, cwd)
results = [json.loads(handle_function_call(tool, args, task_id=task))
           for task, tool, args in request['calls']]
print('OVERDRIVE_RESULTS=' + json.dumps(results))
'''


@unittest.skipUnless(importlib.util.find_spec('hermes_cli'), 'requires Hermes Agent on PYTHONPATH')
class HermesGuardrailTest(unittest.TestCase):
    def setUp(self):
        sandbox = tempfile.TemporaryDirectory(prefix='overdrive hermes ')
        self.addCleanup(sandbox.cleanup)
        self.sandbox = Path(sandbox.name).resolve()
        self.profile = self.sandbox / 'hermes-home'
        plugins = self.profile / 'plugins'
        plugins.mkdir(parents=True)
        (plugins / PLUGIN.name).symlink_to(PLUGIN, target_is_directory=True)
        (self.profile / 'config.yaml').write_text(
            'plugins:\n  enabled: [overdrive-guardrail]\nterminal:\n  backend: local\n',
            encoding='utf-8',
        )
        self.repo = self.sandbox / 'worktree'
        self.repo.mkdir()
        self.git('init', '-q')
        self.write('notes.txt', 'original note\n')
        self.write('tests/test_price.py', 'original test\n')
        self.write('src/price.py', 'original code\n')
        self.git('add', '.')
        self.git('-c', 'user.name=Overdrive', '-c', 'user.email=test@example.invalid',
                 '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture')
        self.state = {
            'baseline': self.git('rev-parse', 'HEAD').strip(),
            'roadmap': 'R1',
            'plan': 'P1',
            'approval': {'roadmap': 'R1', 'plan': 'P1', 'record': 'human review'},
            'test_patterns': ['tests/*'],
            'production_patterns': ['src/*'],
        }
        self.write('.overdrive/guardrail.json', json.dumps(self.state))

    def git(self, *args):
        return subprocess.check_output(['git', '-C', str(self.repo), *args], text=True)

    def write(self, name, content):
        path = self.repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')

    def dispatch(self, *calls, workspaces=None):
        request = {'calls': calls, 'workspaces': workspaces or {'worker': str(self.repo)}}
        env = {**os.environ, 'HERMES_HOME': str(self.profile), 'TERMINAL_ENV': 'local',
               'TERMINAL_CWD': ''}
        run = subprocess.run([sys.executable, '-B', '-c', RUN_TOOLS], cwd=self.sandbox, env=env,
                             text=True, input=json.dumps(request), capture_output=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        prefix = 'OVERDRIVE_RESULTS='
        answer, = (line[len(prefix):] for line in run.stdout.splitlines() if line.startswith(prefix))
        return json.loads(answer)

    def test_denial_prevents_native_write_and_replace(self):
        write, patch = self.dispatch(
            ('worker', 'write_file', {'path': '../src/new.py', 'content': 'new code\n'}),
            ('worker', 'patch', {'path': 'test_price.py', 'old_string': 'original', 'new_string': 'changed'}),
            workspaces={'worker': str(self.repo / 'tests')},
        )
        self.assertIn('failing-test evidence', write.get('error', ''))
        self.assertIn('approved requirement', patch.get('error', ''))
        self.assertEqual((self.repo / 'tests/test_price.py').read_text(), 'original test\n')
        self.assertFalse((self.repo / 'src/new.py').exists())

    def test_v4a_checks_both_rename_endpoints_and_delete(self):
        patches = [
            '*** Move File: tests/test_price.py -> renamed.txt',
            '***Move File: notes.txt -> tests/test_price.py',
            '*** Begin Patch\n*** Delete File: tests/test_price.py\n*** End Patch',
        ]
        answers = self.dispatch(*[('worker', 'patch', {'mode': 'patch', 'patch': patch}) for patch in patches])
        for answer in answers:
            self.assertIn('approved requirement', answer.get('error', ''))
        self.assertEqual((self.repo / 'tests/test_price.py').read_text(), 'original test\n')
        self.assertEqual((self.repo / 'notes.txt').read_text(), 'original note\n')
        self.assertFalse((self.repo / 'renamed.txt').exists())

    def test_malformed_structured_write_and_production_write_are_denied(self):
        malformed, production = self.dispatch(
            ('worker', 'patch', {'mode': 'patch', 'patch': 'malformed patch'}),
            ('worker', 'write_file', {'path': 'src/new.py', 'content': 'new code\n'}),
        )
        self.assertIn('Overdrive', malformed.get('error', ''))
        self.assertIn('failing-test evidence', production.get('error', ''))
        self.assertFalse((self.repo / 'src/new.py').exists())

    def test_worktree_policy_applies_to_its_own_worker_only(self):
        other = self.sandbox / 'isolated-worktree'
        self.git('worktree', 'add', '--quiet', '--detach', str(other))
        path = 'src/new.py'
        active, inactive = self.dispatch(
            ('protected', 'write_file', {'path': path, 'content': 'new code\n'}),
            ('isolated', 'write_file', {'path': path, 'content': 'new code\n'}),
            workspaces={'protected': str(self.repo), 'isolated': str(other)},
        )
        self.assertIn('failing-test evidence', active.get('error', ''))
        self.assertNotIn('error', inactive)
        self.assertFalse((self.repo / path).exists())
        self.assertEqual((other / path).read_text(), 'new code\n')
