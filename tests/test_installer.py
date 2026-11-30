from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
INSTALLER = ROOT / 'install.py'
PACKAGE = ROOT / 'skills' / 'overdrive'


class InstallerTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='hamon-test-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()

    def install(self, *args):
        return subprocess.run(
            [sys.executable, str(INSTALLER), *map(str, args)],
            cwd=self.root, capture_output=True, text=True,
        )

    def package_files(self, root):
        return {path.relative_to(root): path.read_bytes() for path in root.rglob('*')
                if path.is_file() and path.suffix != '.pyc' and path.name != '.DS_Store'}

    def test_project_install_copies_full_package_and_is_idempotent(self):
        project = self.root / 'service with spaces'
        project.mkdir()
        destination = project / '.agents' / 'skills' / 'overdrive'
        first = self.install('--project', project)
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(self.package_files(destination), self.package_files(PACKAGE))
        second = self.install('--project', project)
        self.assertEqual(second.returncode, 0, second.stderr)
        self.assertIn('Already installed', second.stdout)
        self.assertEqual(list(destination.parent.iterdir()), [destination])

    def test_refuses_to_replace_a_modified_installation(self):
        base = self.root / 'shared'
        skill = base / 'overdrive'
        skill.mkdir(parents=True)
        original = skill / 'SKILL.md'
        original.write_text('Keep this user version.\n')
        result = self.install('--dest', base)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('different installation', result.stderr)
        self.assertEqual(original.read_text(), 'Keep this user version.\n')
        self.assertEqual(list(base.iterdir()), [skill])

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_installs_a_pinned_ref_from_a_git_source(self):
        source = self.root / 'source'
        source.mkdir()
        subprocess.run(['git', 'init', '-q', str(source)], check=True)
        skill = source / 'skills' / 'overdrive'
        shutil.copytree(PACKAGE, skill)
        git = ['git', '-C', str(source)]
        subprocess.run([*git, 'add', 'skills'], check=True)
        subprocess.run([*git, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
                        '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture'], check=True)
        subprocess.run([*git, '-c', 'tag.gpgsign=false', 'tag', 'v1'], check=True)
        base = self.root / 'downloaded'
        result = self.install('--repo', source, '--ref', 'v1', '--dest', base)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.package_files(base / 'overdrive'), self.package_files(PACKAGE))
        failed_destination = self.root / 'invalid-ref'
        result = self.install('--repo', source, '--ref', 'missing-ref', '--dest', failed_destination)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Could not fetch Hamon', result.stderr)
        self.assertFalse(failed_destination.exists())

    def test_preserves_a_symlink_at_the_install_path(self):
        base = self.root / 'shared'
        base.mkdir()
        link = base / 'overdrive'
        try:
            link.symlink_to(PACKAGE, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest('symlinks are unavailable')
        result = self.install('--dest', base)
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue(link.is_symlink())
        self.assertEqual(link.resolve(), PACKAGE.resolve())

    def test_missing_project_path_stops_before_creating_it(self):
        project = self.root / 'absent project'
        result = self.install('--project', project)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Project directory does not exist', result.stderr)
        self.assertFalse(project.exists())


if __name__ == '__main__':
    unittest.main()
