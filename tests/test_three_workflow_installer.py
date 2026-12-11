import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import install as installer
ROOT = Path(__file__).resolve().parents[1]
class ThreeWorkflowInstallerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='hamon-three-')
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.dest = self.root / 'skills'
    def source(self):
        source = self.root / 'old' / 'overdrive'
        source.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# Old Overdrive\n')
        names = ['overdrive-grind', 'overdrive-groom', 'overdrive-implement', 'overdrive-migrate', 'overdrive-plan', 'overdrive-review', 'overdrive-wizard', 'overdrive-workspace-setup']
        self.assertEqual(len(names), 8)
        (source / 'bundle.json').write_text(json.dumps(names))
        for name in names:
            (source.parent / name).mkdir()
            (source.parent / name / 'SKILL.md').write_text('# Old ' + name + '\n')
        return source
    def run_install(self, *args):
        return subprocess.run([sys.executable, str(ROOT/'install.py'), *([] if '--uninstall' in args else ['--local']), '--dest', str(self.dest), *args], capture_output=True, text=True)
    def test_fresh_bundle_contains_all_fifteen_skills(self):
        result = self.run_install()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(list(self.dest.iterdir())), 15)
        for name in ('hamon', 'overdrive', 'spin'):
            self.assertTrue((self.dest/name/'SKILL.md').is_file())

    def test_review_frontend_build_artifacts_stay_out_of_the_installed_bundle(self):
        source = self.root / 'source' / 'skills' / 'overdrive'
        source.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# Overdrive\n')
        (source / 'bundle.json').write_text(json.dumps(['spin-review']))
        review = source.parent / 'spin-review'
        files = {
            'SKILL.md': '# Spin Review\n',
            'assets/review-app.html': '<html data-renderer="svelte"></html>',
            'ui/src/main.ts': 'export const app = true;\n',
            'ui/src/dist/maintained.ts': 'export const maintained = true;\n',
            'ui/dist/index.html': 'Unshipped build output',
            'ui/.vite/cache.json': 'Unshipped build cache',
            'ui/.cache/cache.json': 'Unshipped build cache',
        }
        for path, contents in files.items():
            target = review / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(contents)
        toolchain = self.root / 'toolchain'
        toolchain.mkdir()
        (toolchain / 'package.json').write_text('{}')
        (review / 'ui' / 'node_modules').symlink_to(toolchain, target_is_directory=True)

        installer.install_package(source, self.dest)
        installed = self.dest / 'spin-review'
        for path in ('assets/review-app.html', 'ui/src/main.ts', 'ui/src/dist/maintained.ts'):
            self.assertEqual((installed / path).read_text(), files[path])
        for path in ('node_modules', 'dist', '.vite', '.cache'):
            self.assertFalse((installed / 'ui' / path).exists())
        receipt = installer.read_receipt(self.dest / 'overdrive')
        self.assertTrue(installer.matches_bundle(self.dest, receipt))
        (review / 'ui' / 'dist' / 'index.html').write_text('Rebuilt output')
        self.assertEqual(installer.bundle_identity(source), receipt)
        (installed / 'ui' / 'dist').mkdir()
        self.assertFalse(installer.matches_bundle(self.dest, receipt))

    def test_old_nine_skill_receipt_upgrades_and_uninstalls_without_removing_unrelated_files(self):
        installer.install_package(self.source(), self.dest)
        (self.dest/'unrelated').mkdir()
        before = (self.dest/'overdrive/SKILL.md').read_bytes()
        result = self.run_install('--upgrade')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(installer.read_receipt(self.dest/'overdrive')), 15)
        backups = list(self.root.glob('.hamon-overdrive-backup-*/overdrive/SKILL.md'))
        self.assertEqual(len(backups), 1)
        self.assertEqual(backups[0].read_bytes(), before)
        result = self.run_install('--uninstall')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([p.name for p in self.dest.iterdir()], ['unrelated'])
    def test_unmanaged_hamon_and_spin_are_preserved_on_upgrade(self):
        for name in ('hamon', 'spin'):
            with self.subTest(name=name):
                self.dest = self.root / name / 'skills'
                # Core-only v1 receipts must remain supported too.
                source = self.root / name / 'old' / 'overdrive'
                source.mkdir(parents=True)
                (source/'SKILL.md').write_text('# Core only\n')
                installer.install_package(source, self.dest)
                (self.dest/name).mkdir()
                (self.dest/name/'SKILL.md').write_text('# User-owned\n')
                result = self.run_install('--upgrade')
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual((self.dest/name/'SKILL.md').read_text(), '# User-owned\n')
                self.assertEqual((self.dest/'overdrive/SKILL.md').read_text(), '# Core only\n')
    def test_interrupted_expanded_upgrade_restores_prior_bundle(self):
        installer.install_package(self.source(), self.dest)
        before = installer.read_receipt(self.dest/'overdrive')
        original = Path.rename
        def fail_spin(path, target):
            if path.name == 'spin' and '.hamon-overdrive-stage-' in str(path):
                raise OSError('simulated interruption')
            return original(path, target)
        with patch.object(Path, 'rename', fail_spin):
            with self.assertRaises(OSError):
                installer.install_package(ROOT/'skills/overdrive', self.dest, upgrade=True)
        self.assertEqual(installer.read_receipt(self.dest/'overdrive'), before)
        self.assertTrue(installer.matches_bundle(self.dest, before))
        self.assertFalse((self.dest/'hamon').exists())
        self.assertFalse((self.dest/'spin').exists())
    def test_manifest_rejects_unsupported_members_and_unsafe_names(self):
        source = self.root/'invalid'/'overdrive'
        source.mkdir(parents=True)
        for names in [['overdrive-not-supported'], ['../hamon'], ['/tmp/hamon'], ['hamon', 'hamon']]:
            with self.subTest(names=names):
                (source/'bundle.json').write_text(json.dumps(names))
                with self.assertRaises(RuntimeError):
                    installer.bundle_names(source)


    def test_old_eleven_skill_bundle_moves_shared_services_and_keeps_exact_backup(self):
        source = self.source()
        names = json.loads((source/'bundle.json').read_text()) + ['hamon', 'spin']
        (source/'bundle.json').write_text(json.dumps(names))
        for name in ('hamon', 'spin'):
            (source.parent/name).mkdir()
            (source.parent/name/'SKILL.md').write_text('# Old '+name+'\n')
        installer.install_package(source, self.dest)
        before = installer.read_receipt(self.dest/'overdrive')
        (self.dest/'unrelated').mkdir()
        result = self.run_install('--upgrade')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(installer.read_receipt(self.dest/'overdrive')), 15)
        for old in ('overdrive-migrate', 'overdrive-wizard', 'overdrive-workspace-setup'):
            self.assertFalse((self.dest/old).exists())
        backup = next(self.root.glob('.hamon-overdrive-backup-*'))
        self.assertTrue(installer.matches_bundle(backup, before))
        self.assertTrue((self.dest/'unrelated').is_dir())

    def test_prior_fourteen_skill_bundle_upgrades_with_exact_rollback(self):
        source = self.root/'prior14'/'overdrive'
        source.mkdir(parents=True)
        (source/'SKILL.md').write_text('# Prior Overdrive\n')
        names = ['hamon','hamon-discover','hamon-specify','hamon-review','overdrive-groom','overdrive-grind','overdrive-plan','overdrive-implement','overdrive-review','spin','spin-workspace-setup','spin-wizard','spin-migrate']
        (source/'bundle.json').write_text(json.dumps(names))
        for name in names:
            (source.parent/name).mkdir()
            (source.parent/name/'SKILL.md').write_text('# Prior '+name+'\n')
        installer.install_package(source, self.dest)
        prior = installer.read_receipt(self.dest/'overdrive')
        result = self.run_install('--upgrade')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(installer.read_receipt(self.dest/'overdrive')), 15)
        self.assertTrue((self.dest/'spin-review/SKILL.md').is_file())
        backup = next(self.root.glob('.hamon-overdrive-backup-*'))
        self.assertEqual(installer.read_receipt(backup/'overdrive'), prior)
        self.assertTrue(installer.matches_bundle(backup, prior))
