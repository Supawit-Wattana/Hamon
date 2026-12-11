import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import install as installer


ROOT = Path(__file__).resolve().parents[1]
INSTALLER = ROOT / 'install.py'
PACKAGE = ROOT / 'skills' / 'overdrive'
RECEIPT = '.hamon-install.json'


class InstallerTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='hamon-test-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()

    def install(self, *args, env=None):
        return subprocess.run(
            [sys.executable, str(INSTALLER), *map(str, args)],
            cwd=self.root, env=env, capture_output=True, text=True,
        )

    def package_files(self, root):
        return {path.relative_to(root): path.read_bytes() for path in root.rglob('*')
                if path.is_file() and path.suffix != '.pyc'
                and path.name != '.DS_Store' and path != root / RECEIPT}

    def bundle_paths(self, directory):
        return [directory / name for name in ('overdrive', *json.loads((PACKAGE / 'bundle.json').read_text()))]

    def copy_source_skill(self, member, destination):
        shutil.copytree(member, destination, ignore=installer.source_ignore(member))

    def make_git_source(self, *, object_format=None):
        source = self.root / 'source'
        options = [] if object_format is None else [f'--object-format={object_format}']
        subprocess.run(['git', 'init', '-q', '-b', 'main', *options, str(source)], check=True)
        skill = source / 'skills' / 'overdrive'
        for member in self.bundle_paths(PACKAGE.parent):
            self.copy_source_skill(member, skill.parent / member.name)
        (skill / 'SKILL.md').write_text('# Overdrive from the Git fixture\n')
        self.commit_source(source)
        return source

    def commit_source(self, source):
        git = ['git', '-C', str(source)]
        subprocess.run([*git, 'add', 'skills'], check=True)
        subprocess.run([*git, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
                        '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture'], check=True)
        return subprocess.check_output([*git, 'rev-parse', 'HEAD'], text=True).strip()

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_installs_from_public_git_source_by_default_even_in_a_checkout(self):
        source = self.make_git_source()
        base = self.root / 'downloaded'
        env = dict(os.environ, GIT_TERMINAL_PROMPT='0', GIT_ALLOW_PROTOCOL='file',
                   GIT_CONFIG_COUNT='1',
                   GIT_CONFIG_KEY_0=f'url.{source.as_uri()}.insteadOf',
                   GIT_CONFIG_VALUE_0='https://github.com/Supawit-Wattana/hamon.git')
        result = self.install('--dest', base, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((base / 'overdrive' / 'SKILL.md').read_text(),
                         '# Overdrive from the Git fixture\n')

    def test_project_install_copies_full_package_and_is_idempotent(self):
        project = self.root / 'service with spaces'
        project.mkdir()
        destination = project / '.agents' / 'skills' / 'overdrive'
        first = self.install('--local', '--project', project)
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(self.package_files(destination), self.package_files(PACKAGE))
        second = self.install('--local', '--project', project)
        self.assertEqual(second.returncode, 0, second.stderr)
        self.assertIn('Already installed', second.stdout)
        self.assertCountEqual(destination.parent.iterdir(), self.bundle_paths(destination.parent))
        for source, installed in zip(self.bundle_paths(PACKAGE.parent), self.bundle_paths(destination.parent)):
            expected = self.root / 'shipped-source' / source.name
            self.copy_source_skill(source, expected)
            self.assertEqual(self.package_files(installed), self.package_files(expected))

    def test_upgrade_moves_a_managed_legacy_package_to_sibling_skills(self):
        base = self.root / 'skills'
        source = self.root / 'old' / 'overdrive'
        nested = source / 'subskills' / 'overdrive-plan'
        nested.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# Old entrypoint\n')
        (nested / 'SKILL.md').write_text('# Old Plan\n')
        installer.install_package(source, base)

        upgraded = self.install('--local', '--dest', base, '--upgrade')
        self.assertEqual(upgraded.returncode, 0, upgraded.stderr)
        self.assertTrue((base / 'overdrive-plan' / 'SKILL.md').is_file())
        self.assertFalse((base / 'overdrive' / 'subskills').exists())
        (backup,) = base.parent.glob('.hamon-overdrive-backup-*/overdrive')
        self.assertEqual((backup / 'subskills/overdrive-plan/SKILL.md').read_text(), '# Old Plan\n')

    def test_upgrade_preserves_an_unmanaged_sibling_and_the_existing_entrypoint(self):
        base = self.root / 'skills'
        source = self.root / 'old' / 'overdrive'
        source.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# Old entrypoint\n')
        installer.install_package(source, base)
        conflict = base / 'overdrive-plan' / 'SKILL.md'
        conflict.parent.mkdir()
        conflict.write_text('# Local stage skill\n')

        upgraded = self.install('--local', '--dest', base, '--upgrade')
        self.assertNotEqual(upgraded.returncode, 0)
        self.assertIn('overdrive-plan', upgraded.stderr)
        self.assertEqual(conflict.read_text(), '# Local stage skill\n')
        self.assertEqual((base / 'overdrive/SKILL.md').read_text(), '# Old entrypoint\n')

    def test_upgrade_relocates_verified_legacy_backups_out_of_skill_discovery(self):
        base = self.root / 'skills'
        source = self.root / 'old' / 'overdrive'
        source.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# Old entrypoint\n')
        installer.install_package(source, base)
        old_backup = base / '.hamon-overdrive-backup-original'
        shutil.copytree(base / 'overdrive', old_backup / 'overdrive')

        result = self.install('--local', '--dest', base, '--upgrade')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertCountEqual(base.iterdir(), self.bundle_paths(base))
        restored = base.parent / old_backup.name / 'overdrive'
        self.assertEqual((restored / 'SKILL.md').read_text(), '# Old entrypoint\n')
        self.assertTrue((restored / RECEIPT).is_file())

    def test_upgrade_rolls_back_siblings_published_before_entrypoint_failure(self):
        base = self.root / 'skills'
        source = self.root / 'old' / 'overdrive'
        source.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# Old entrypoint\n')
        installer.install_package(source, base)
        rename = Path.rename

        def deny_publish(path, destination):
            if path.parent.name.startswith('.hamon-overdrive-stage-') and destination == base / 'overdrive':
                self.assertTrue((base / 'overdrive-plan' / 'SKILL.md').is_file())
                raise OSError('simulated entrypoint publishing failure')
            return rename(path, destination)

        with patch.object(Path, 'rename', deny_publish):
            with self.assertRaisesRegex(OSError, 'publishing failure'):
                installer.install_package(PACKAGE, base, upgrade=True)
        self.assertEqual(list(base.iterdir()), [base / 'overdrive'])
        self.assertEqual((base / 'overdrive/SKILL.md').read_text(), '# Old entrypoint\n')

    def test_uninstall_preserves_edited_siblings_and_the_rest_of_the_bundle(self):
        base = self.root / 'skills'
        self.assertEqual(self.install('--local', '--dest', base).returncode, 0)
        edited = base / 'overdrive-plan' / 'SKILL.md'
        edited.write_text('# Local Plan\n')
        result = self.install('--uninstall', '--dest', base)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('local changes', result.stderr)
        self.assertEqual(edited.read_text(), '# Local Plan\n')
        self.assertCountEqual(base.iterdir(), self.bundle_paths(base))

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_check_detects_checkout_drift_and_local_edits_without_mutation(self):
        source = self.make_git_source()
        project = self.root / 'check project'
        project.mkdir()
        args = ('--project', project)
        missing = self.install('--local', '--check', *args)
        self.assertNotEqual(missing.returncode, 0)
        self.assertIn('Missing Overdrive installation', missing.stderr)
        self.assertEqual(list(project.iterdir()), [])

        installed = self.install('--repo', source, *args)
        self.assertEqual(installed.returncode, 0, installed.stderr)
        matching = self.install('--repo', source, '--check', *args)
        self.assertEqual(matching.returncode, 0, matching.stderr)
        self.assertIn('Overdrive installation is current', matching.stdout)

        package = project / '.agents/skills/overdrive'
        before = self.package_files(package)
        identity = (package / RECEIPT).read_bytes()
        stale = self.install('--local', '--check', *args)
        self.assertNotEqual(stale.returncode, 0)
        self.assertIn('Overdrive installation differs from the selected source', stale.stderr)
        self.assertIn('--upgrade', stale.stderr)
        self.assertEqual(self.package_files(package), before)
        self.assertEqual((package / RECEIPT).read_bytes(), identity)
        self.assertCountEqual(package.parent.iterdir(), self.bundle_paths(package.parent))

        (package / 'SKILL.md').write_text('# Local instructions\n')
        changed = self.install('--local', '--check', *args)
        self.assertNotEqual(changed.returncode, 0)
        self.assertIn('Local changes', changed.stderr)
        self.assertEqual((package / 'SKILL.md').read_text(), '# Local instructions\n')

    def test_check_discloses_unmanaged_copy(self):
        target = self.root / 'skills'
        shutil.copytree(PACKAGE, target / 'overdrive')
        result = self.install('--local', '--check', '--dest', target)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Unmanaged Overdrive installation', result.stderr)
        self.assertFalse((target / 'overdrive' / RECEIPT).exists())

    def harness_env(self, **overrides):
        env = dict(os.environ)
        for name in ('CLAUDE_CONFIG_DIR', 'PI_CODING_AGENT_DIR', 'PI_CONFIG_DIR', 'OMP_PROFILE',
                     'PI_PROFILE', 'HERMES_HOME', 'XDG_DATA_HOME'):
            env.pop(name, None)
        home = self.root / 'isolated home'
        home.mkdir(exist_ok=True)
        env.update(HOME=str(home), USERPROFILE=str(home), LOCALAPPDATA=str(home / 'AppData' / 'Local'))
        env.update(overrides)
        return env

    def test_agent_selects_native_account_and_project_locations(self):
        hermes = 'AppData/Local/hermes' if sys.platform == 'win32' else '.hermes'
        locations = {
            'codex': ('.agents', '.agents'),
            'claude-code': ('.claude', '.claude'),
            'pi': ('.pi/agent', '.pi'),
            'oh-my-pi': ('.omp/agent', '.omp'),
            'hermes': (hermes, '.hermes'),
            'oh-my-hermes': (hermes, '.hermes'),
        }
        env = self.harness_env()
        home = Path(env['HOME'])
        for agent, (user_config, project_config) in locations.items():
            project = self.root / agent
            project.mkdir()
            for scope, target, scope_args in (
                ('account', home / user_config, ()), ('project', project / project_config, ('--project', project))
            ):
                with self.subTest(agent=agent, scope=scope):
                    flags = ('--agent', agent, *scope_args)
                    skill = target / 'skills' / 'overdrive'
                    result = self.install('--local', *flags, env=env)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual(self.package_files(skill), self.package_files(PACKAGE))
                    self.assertTrue((skill / RECEIPT).is_file())
                    self.assertCountEqual(target.iterdir(), [skill.parent])
                    upgraded = self.install('--local', '--upgrade', *flags, env=env)
                    self.assertEqual(upgraded.returncode, 0, upgraded.stderr)
                    self.assertIn('Already installed', upgraded.stdout)
                    removed = self.install('--uninstall', *flags, env=env)
                    self.assertEqual(removed.returncode, 0, removed.stderr)
                    self.assertFalse(skill.exists())

    def test_account_install_honors_harness_config_and_profile_overrides(self):
        home = Path(self.harness_env()['HOME'])
        overrides = [
            ('claude', {'CLAUDE_CONFIG_DIR': '~/claude config'}, home / 'claude config'),
            ('pi', {'PI_CODING_AGENT_DIR': str(self.root / 'pi config')}, self.root / 'pi config'),
            ('omp', {'PI_CONFIG_DIR': '.custom-omp', 'OMP_PROFILE': 'team', 'PI_PROFILE': 'other',
                     'PI_CODING_AGENT_DIR': 'unselected'}, home / '.custom-omp' / 'profiles' / 'team' / 'agent'),
            ('omp', {'OMP_PROFILE': '', 'PI_PROFILE': 'other', 'PI_CODING_AGENT_DIR': str(self.root / 'omp config')},
             self.root / 'omp config'),
            ('oh-my-hermes', {'HERMES_HOME': '$HOME/hermes profiles/worker'}, home / 'hermes profiles' / 'worker'),
        ]
        for agent, config, directory in overrides:
            with self.subTest(agent=agent, config=config):
                result = self.install('--local', '--harness', agent, env=self.harness_env(**config))
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue((directory / 'skills' / 'overdrive' / RECEIPT).is_file())
        self.assertFalse((self.root / 'unselected').exists())
        self.assertFalse((home / '.omp').exists())

    def test_explicit_destination_and_existing_shared_install(self):
        project = self.root / 'project'
        project.mkdir()
        env = self.harness_env()
        shared = self.install('--local', '--project', project, env=env)
        self.assertEqual(shared.returncode, 0, shared.stderr)
        custom = self.root / 'explicit skills'
        result = self.install('--local', '--agent', 'claude-code', '--dest', custom, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue((custom / 'overdrive' / RECEIPT).is_file())
        self.assertTrue((project / '.agents/skills/overdrive' / RECEIPT).is_file())
        self.assertFalse((Path(env['HOME']) / '.claude').exists())

    def test_native_uninstall_preserves_shared_package_through_nested_config_symlink(self):
        env = self.harness_env()
        base = self.root / 'shared'
        result = self.install('--local', '--dest', base / 'agent' / 'skills', env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        try:
            (Path(env['HOME']) / '.pi').symlink_to(base, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest('symlinks are unavailable')
        result = self.install('--agent', 'pi', '--uninstall', env=env)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('symlink', result.stderr)
        self.assertTrue((base / 'agent/skills/overdrive' / RECEIPT).exists())

    def test_uninstall_removes_only_the_managed_project_package(self):
        project = self.root / 'service with spaces'
        project.mkdir()
        result = self.install('--local', '--project', project)
        self.assertEqual(result.returncode, 0, result.stderr)
        skills = project / '.agents' / 'skills'
        other = skills / 'another-skill'
        other.mkdir()
        backup = skills / '.hamon-overdrive-backup-fixture'
        backup.mkdir()
        evidence = project / '.overdrive' / 'evidence.json'
        evidence.parent.mkdir()
        evidence.write_text('Saved evidence\n')
        hooks = project / '.codex' / 'hooks.json'
        hooks.parent.mkdir()
        hooks.write_text('{}\n')

        removed = self.install('--uninstall', '--project', project)
        self.assertEqual(removed.returncode, 0, removed.stderr)
        self.assertIn('Uninstalled Overdrive', removed.stdout)
        self.assertCountEqual(list(skills.iterdir()), [other, backup])
        self.assertEqual(evidence.read_text(), 'Saved evidence\n')
        self.assertEqual(hooks.read_text(), '{}\n')

        repeated = self.install('--uninstall', '--project', project)
        self.assertEqual(repeated.returncode, 0, repeated.stderr)
        self.assertIn('Overdrive is not installed', repeated.stdout)

    def test_uninstall_missing_destination_is_a_noop(self):
        base = self.root / 'absent'
        result = self.install('--uninstall', '--dest', base)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(base.exists())

    def test_uninstall_preserves_copies_that_cannot_be_verified(self):
        for case in ('modified', 'unmanaged', 'invalid receipt'):
            with self.subTest(case=case):
                base = self.root / case
                removed_candidate = base / 'overdrive'
                result = self.install('--local', '--dest', base)
                self.assertEqual(result.returncode, 0, result.stderr)
                if case == 'modified':
                    (removed_candidate / 'SKILL.md').write_text('Keep this edit.\n')
                elif case == 'unmanaged':
                    (removed_candidate / RECEIPT).unlink()
                else:
                    (removed_candidate / RECEIPT).write_text('Invalid receipt.\n')
                before = self.package_files(removed_candidate)
                result = self.install('--uninstall', '--dest', base)
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertRegex(result.stderr, 'local changes|receipt')
                self.assertEqual(self.package_files(removed_candidate), before)
                self.assertCountEqual(base.iterdir(), self.bundle_paths(base))

    def test_uninstall_preserves_an_installation_reached_via_project_symlink(self):
        base = self.root / 'shared'
        result = self.install('--local', '--dest', base / 'skills')
        self.assertEqual(result.returncode, 0, result.stderr)
        project = self.root / 'worktree'
        project.mkdir()
        try:
            (project / '.agents').symlink_to(base, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest('symlinks are unavailable')

        result = self.install('--uninstall', '--project', project)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('symlink', result.stderr)
        self.assertTrue((base / 'skills' / 'overdrive' / 'SKILL.md').is_file())

    def test_uninstall_uses_the_same_lock_as_install_and_upgrade(self):
        base = self.root / 'shared'
        result = self.install('--local', '--dest', base)
        self.assertEqual(result.returncode, 0, result.stderr)
        (base / '.hamon-overdrive-install').mkdir()
        result = self.install('--uninstall', '--dest', base)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('in progress', result.stderr)
        self.assertTrue((base / 'overdrive' / 'SKILL.md').is_file())

    def test_uninstall_restores_the_package_if_it_changes_while_moving(self):
        base = self.root / 'shared'
        skill = base / 'overdrive'
        result = self.install('--local', '--dest', base)
        self.assertEqual(result.returncode, 0, result.stderr)
        rename = Path.rename

        def change_before_move(path, destination):
            if path == skill:
                (skill / 'SKILL.md').write_text('Concurrent local edit.\n')
            return rename(path, destination)

        with patch.object(Path, 'rename', change_before_move):
            with self.assertRaisesRegex(RuntimeError, 'changed during uninstall'):
                installer.uninstall_package(base)
        self.assertEqual((skill / 'SKILL.md').read_text(), 'Concurrent local edit.\n')
        self.assertCountEqual(base.iterdir(), self.bundle_paths(base))

    def test_uninstall_rejects_install_and_upgrade_arguments(self):
        for flags in (['--local'], ['--repo', 'custom'], ['--ref', 'main'], ['--upgrade']):
            with self.subTest(flags=flags):
                base = self.root / 'shared'
                result = self.install('--uninstall', '--dest', base, *flags)
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertFalse(base.exists())

    def test_refuses_to_replace_a_modified_installation(self):
        base = self.root / 'shared'
        skill = base / 'overdrive'
        skill.mkdir(parents=True)
        original = skill / 'SKILL.md'
        original.write_text('Keep this user version.\n')
        result = self.install('--local', '--dest', base)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('different installation', result.stderr)
        self.assertEqual(original.read_text(), 'Keep this user version.\n')
        self.assertEqual(list(base.iterdir()), [skill])

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_upgrade_replaces_an_unchanged_managed_install_and_keeps_a_backup(self):
        project = self.root / 'project'
        project.mkdir()
        base = project / '.claude' / 'skills'
        skill = base / 'overdrive'
        location = ('--agent', 'claude-code', '--project', project)
        fresh = self.install('--local', *location)
        self.assertEqual(fresh.returncode, 0, fresh.stderr)
        before = self.package_files(skill)
        before_receipt = (skill / RECEIPT).read_bytes()
        source = self.make_git_source()

        without_upgrade = self.install('--repo', source, *location)
        self.assertNotEqual(without_upgrade.returncode, 0)
        self.assertEqual(self.package_files(skill), before)

        upgraded = self.install('--repo', source, *location, '--upgrade')
        self.assertEqual(upgraded.returncode, 0, upgraded.stderr)
        self.assertEqual((skill / 'SKILL.md').read_text(), '# Overdrive from the Git fixture\n')
        (backup,) = base.parent.glob('.hamon-overdrive-backup-*/overdrive')
        self.assertIn(str(backup), upgraded.stdout)
        self.assertEqual(self.package_files(backup), before)
        self.assertEqual((backup / RECEIPT).read_bytes(), before_receipt)
        self.assertNotEqual((skill / RECEIPT).read_bytes(), before_receipt)

        repeated = self.install('--repo', source, *location, '--upgrade')
        self.assertEqual(repeated.returncode, 0, repeated.stderr)
        self.assertEqual(list(base.parent.glob('.hamon-overdrive-backup-*/overdrive')), [backup])
        self.assertFalse((base / '.hamon-overdrive-install').exists())

    def test_upgrade_refuses_local_changes_to_a_managed_install(self):
        def edit_skill(skill):
            (skill / 'SKILL.md').write_text('Keep this edit.\n')

        def delete_skill(skill):
            (skill / 'SKILL.md').unlink()

        def add_local_file(skill):
            (skill / '.DS_Store').write_bytes(b'Keep even otherwise ignored files.')

        def add_empty_folder(skill):
            (skill / 'local').mkdir()

        def change_mode(skill):
            path = skill / 'SKILL.md'
            path.chmod(path.stat().st_mode ^ 0o100)

        for change in (edit_skill, delete_skill, add_local_file, add_empty_folder, change_mode):
            with self.subTest(change=change.__name__):
                base = self.root / change.__name__
                skill = base / 'overdrive'
                fresh = self.install('--local', '--dest', base)
                self.assertEqual(fresh.returncode, 0, fresh.stderr)
                change(skill)
                before = {path.relative_to(skill): (path.stat().st_mode,
                          path.read_bytes() if path.is_file() else None)
                          for path in skill.rglob('*')}

                upgraded = self.install('--local', '--dest', base, '--upgrade')
                self.assertNotEqual(upgraded.returncode, 0)
                self.assertIn('local changes', upgraded.stderr)
                self.assertCountEqual(base.iterdir(), self.bundle_paths(base))
                self.assertEqual({path.relative_to(skill): (path.stat().st_mode,
                                  path.read_bytes() if path.is_file() else None)
                                  for path in skill.rglob('*')}, before)

    def test_upgrade_refuses_an_invalid_receipt_even_if_the_payload_matches(self):
        base = self.root / 'shared'
        skill = base / 'overdrive'
        fresh = self.install('--local', '--dest', base)
        self.assertEqual(fresh.returncode, 0, fresh.stderr)
        receipt = skill / RECEIPT
        receipt.write_text('Not a valid receipt.\n')

        result = self.install('--local', '--dest', base, '--upgrade')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('receipt', result.stderr)
        self.assertEqual(receipt.read_text(), 'Not a valid receipt.\n')
        self.assertCountEqual(base.iterdir(), self.bundle_paths(base))

    def test_upgrade_can_adopt_a_legacy_install_that_matches_the_selected_source(self):
        base = self.root / 'shared'
        skill = base / 'overdrive'
        for member in self.bundle_paths(PACKAGE.parent):
            self.copy_source_skill(member, base / member.name)
        before = self.package_files(skill)

        adopted = self.install('--local', '--dest', base, '--upgrade')
        self.assertEqual(adopted.returncode, 0, adopted.stderr)
        self.assertIn('Adopted', adopted.stdout)
        self.assertTrue((skill / RECEIPT).is_file())
        self.assertEqual(self.package_files(skill), before)
        self.assertCountEqual(base.iterdir(), self.bundle_paths(base))

    def test_upgrade_refuses_a_legacy_install_without_a_matching_source(self):
        base = self.root / 'shared'
        skill = base / 'overdrive'
        skill.mkdir(parents=True)
        original = skill / 'SKILL.md'
        original.write_text('Unverified legacy version.\n')

        result = self.install('--local', '--dest', base, '--upgrade')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('original source', result.stderr)
        self.assertIn('move it aside', result.stderr)
        self.assertEqual(original.read_text(), 'Unverified legacy version.\n')
        self.assertEqual(list(base.iterdir()), [skill])

    def test_upgrade_does_not_adopt_the_source_checkout_as_an_installation(self):
        base = self.root / 'source' / 'skills'
        source = base / 'overdrive'
        source.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# Source checkout\n')

        with self.assertRaisesRegex(RuntimeError, 'source checkout'):
            installer.install_package(source, base, upgrade=True)
        self.assertEqual(list(source.iterdir()), [source / 'SKILL.md'])
        self.assertEqual(list(base.iterdir()), [source])

    def test_upgrade_restores_the_previous_install_if_publishing_fails(self):
        base = self.root / 'shared'
        skill = base / 'overdrive'
        first = self.install('--local', '--dest', base)
        self.assertEqual(first.returncode, 0, first.stderr)
        before = self.package_files(skill)
        source = self.root / 'source' / 'skills' / 'overdrive'
        source.mkdir(parents=True)
        (source / 'SKILL.md').write_text('# New source\n')
        rename = Path.rename

        def deny_publish(path, destination):
            if path.parent.name.startswith('.hamon-overdrive-stage-') and destination == skill:
                self.assertFalse(skill.exists(), 'the previous installation should already be backed up')
                raise OSError('simulated publishing failure')
            return rename(path, destination)

        with patch.object(Path, 'rename', deny_publish):
            with self.assertRaisesRegex(OSError, 'simulated publishing failure'):
                installer.install_package(source, base, upgrade=True)
        self.assertEqual(self.package_files(skill), before)
        self.assertTrue((skill / RECEIPT).is_file())
        self.assertCountEqual(base.iterdir(), self.bundle_paths(base))

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_installs_a_pinned_ref_from_a_git_source(self):
        source = self.make_git_source()
        subprocess.run(['git', '-C', str(source), '-c', 'tag.gpgsign=false', 'tag', 'v1'], check=True)
        base = self.root / 'downloaded'
        result = self.install('--repo', source, '--ref', 'v1', '--dest', base)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.package_files(base / 'overdrive'),
                         self.package_files(source / 'skills' / 'overdrive'))
        failed_destination = self.root / 'invalid-ref'
        result = self.install('--repo', source, '--ref', 'missing-ref', '--dest', failed_destination)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Could not fetch Hamon', result.stderr)
        self.assertFalse(failed_destination.exists())

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_exact_older_commit_can_adopt_a_legacy_install_before_upgrading(self):
        source = self.make_git_source()
        base = self.root / 'downloaded'
        skill = base / 'overdrive'
        repository = source.name
        installed = self.install('--repo', repository, '--dest', base)
        self.assertEqual(installed.returncode, 0, installed.stderr)
        (skill / RECEIPT).unlink()
        original = subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip()
        (source / 'skills' / 'overdrive' / 'SKILL.md').write_text('# New Head\n')
        self.commit_source(source)

        adopted = self.install('--repo', repository, '--ref', original.upper(), '--upgrade', '--dest', base)
        self.assertEqual(adopted.returncode, 0, adopted.stderr)
        self.assertIn('Adopted', adopted.stdout)
        self.assertEqual((skill / 'SKILL.md').read_text(), '# Overdrive from the Git fixture\n')

        upgraded = self.install('--repo', repository, '--upgrade', '--dest', base)
        self.assertEqual(upgraded.returncode, 0, upgraded.stderr)
        self.assertEqual((skill / 'SKILL.md').read_text(), '# New Head\n')
        (backup,) = base.parent.glob('.hamon-overdrive-backup-*/overdrive')
        self.assertEqual((backup / 'SKILL.md').read_text(), '# Overdrive from the Git fixture\n')

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_full_commit_selection_rejects_a_matching_tag_name_with_a_different_commit(self):
        source = self.make_git_source()
        base = self.root / 'downloaded'
        nonexistent = 'a3' * 20
        subprocess.run(['git', '-C', str(source), '-c', 'tag.gpgsign=false', 'tag', nonexistent], check=True)

        result = self.install('--repo', source.as_uri(), '--ref', nonexistent, '--dest', base)
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn('Could not fetch Hamon', result.stderr)
        self.assertFalse(base.exists())

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_full_commit_selection_supports_a_sha256_git_source(self):
        probe = subprocess.run(['git', 'init', '-q', '--object-format=sha256', str(self.root / 'probe')],
                               capture_output=True, text=True)
        if probe.returncode:
            self.skipTest('Git SHA-256 repositories are unavailable')
        source = self.make_git_source(object_format='sha256')
        commit = subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip()
        base = self.root / 'downloaded'

        self.assertEqual(len(commit), 64)
        result = self.install('--repo', source.as_uri(), '--ref', commit, '--dest', base)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((base / 'overdrive' / 'SKILL.md').read_text(), '# Overdrive from the Git fixture\n')

    @unittest.skipUnless(shutil.which('git'), 'Git is required for remote-source installs')
    def test_full_commit_selection_does_not_peel_an_annotated_tag_object(self):
        source = self.make_git_source()
        git = ['git', '-C', str(source)]
        subprocess.run([*git, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
                        '-c', 'tag.gpgsign=false', 'tag', '-a', 'v1', '-m', 'fixture tag'], check=True)
        tag_object = subprocess.check_output([*git, 'rev-parse', 'refs/tags/v1'], text=True).strip()
        base = self.root / 'downloaded'

        result = self.install('--repo', source.as_uri(), '--ref', tag_object, '--dest', base)
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn('did not match the requested commit', result.stderr)
        self.assertFalse(base.exists())

    def test_local_rejects_git_source_arguments(self):
        for option, value in (('--repo', 'remote'), ('--ref', 'main')):
            with self.subTest(option=option):
                base = self.root / 'invalid'
                result = self.install('--local', option, value, '--dest', base)
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn('--local cannot be used with --repo or --ref', result.stderr)
                self.assertFalse(base.exists())

    def test_preserves_a_symlink_at_the_install_path(self):
        base = self.root / 'shared'
        base.mkdir()
        link = base / 'overdrive'
        try:
            link.symlink_to(PACKAGE, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest('symlinks are unavailable')
        for flags in (['--local'], ['--local', '--upgrade'], ['--uninstall']):
            with self.subTest(flags=flags):
                result = self.install('--dest', base, *flags)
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
