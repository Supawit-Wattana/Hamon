#!/usr/bin/env python3
"""Install, check, upgrade, or uninstall Hamon's Overdrive package."""

import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile


DEFAULT_REPOSITORY = 'https://github.com/Supawit-Wattana/hamon.git'
PACKAGE = Path('skills/overdrive')
IGNORE = shutil.ignore_patterns('.git', '__pycache__', '*.pyc', '.DS_Store')
RECEIPT = '.hamon-install.json'
SUPPORTED_SIBLINGS = frozenset([
    'overdrive-grind', 'overdrive-groom', 'overdrive-implement', 'overdrive-migrate',
    'overdrive-plan', 'overdrive-review', 'overdrive-wizard', 'overdrive-workspace-setup',
    'hamon', 'hamon-discover', 'hamon-specify', 'hamon-review',
    'spin', 'spin-workspace-setup', 'spin-wizard', 'spin-migrate', 'spin-review',
])
PROJECT_CONFIG = {
    'codex': '.agents',
    'claude-code': '.claude',
    'pi': '.pi',
    'oh-my-pi': '.omp',
    'hermes': '.hermes',
    'oh-my-hermes': '.hermes',
}
AGENT_ALIASES = {'claude': 'claude-code', 'omp': 'oh-my-pi', 'hermes-agent': 'hermes'}


def source_ignore(package):
    if package.name != 'spin-review':
        return IGNORE
    frontend = package / 'ui'
    build_outputs = {'node_modules', 'dist', '.vite', '.vite-temp', '.cache'}

    def ignore(root, names):
        ignored = IGNORE(root, names)
        if Path(root) == frontend:
            ignored.update(build_outputs.intersection(names))
        return ignored

    return ignore


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--agent', '--harness', choices=(*PROJECT_CONFIG, *AGENT_ALIASES), default='codex',
                        help='select the harness skills directory (default: shared .agents/skills)')
    destination = parser.add_mutually_exclusive_group()
    destination.add_argument('--project', type=Path, metavar='PATH',
                             help="install in an existing project's skills directory for the selected agent")
    destination.add_argument('--dest', type=Path, metavar='DIR',
                             help='use this skills directory instead of the agent default')
    parser.add_argument('--local', action='store_true',
                        help='install from the checkout containing this script without fetching')
    parser.add_argument('--repo', metavar='URL_OR_PATH',
                        help=f'fetch from this Git repository (default: {DEFAULT_REPOSITORY})')
    parser.add_argument('--ref', metavar='BRANCH_TAG_OR_COMMIT',
                        help='use a Git branch, tag, or full commit ID (default when fetching: main)')
    operation = parser.add_mutually_exclusive_group()
    operation.add_argument('--check', action='store_true',
                           help='compare the selected installation with the source without changing it')
    operation.add_argument('--upgrade', action='store_true',
                           help='replace an unchanged Hamon installation and keep a rollback backup')
    operation.add_argument('--uninstall', action='store_true',
                           help='remove an unchanged, managed Overdrive installation')
    args = parser.parse_args()
    if args.uninstall and (args.local or args.repo is not None or args.ref is not None):
        parser.error('--uninstall cannot be used with --local, --repo, or --ref')
    if args.local and (args.repo is not None or args.ref is not None):
        parser.error('--local cannot be used with --repo or --ref')
    return args


def configured_path(variable, default):
    value = os.environ.get(variable)
    return Path(os.path.expandvars(value)).expanduser() if value else default


def account_config(agent, home):
    if agent == 'claude-code':
        return configured_path('CLAUDE_CONFIG_DIR', home / '.claude')
    if agent == 'pi':
        return configured_path('PI_CODING_AGENT_DIR', home / '.pi' / 'agent')
    if agent == 'oh-my-pi':
        config = home / (os.environ.get('PI_CONFIG_DIR') or '.omp')
        profile = os.environ.get('OMP_PROFILE', os.environ.get('PI_PROFILE', '')).strip()
        if profile in ('', 'default'):
            return configured_path('PI_CODING_AGENT_DIR', config / 'agent')
        if (not re.fullmatch(r'[a-z0-9][a-z0-9._-]{0,63}', profile) or profile.endswith('.')
                or re.fullmatch(r'(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?', profile)):
            raise RuntimeError('Invalid oh-my-pi profile name. Check OMP_PROFILE or PI_PROFILE.')
        return config / 'profiles' / profile / 'agent'
    if agent in ('hermes', 'oh-my-hermes'):
        default = home / '.hermes'
        if sys.platform == 'win32':
            default = configured_path('LOCALAPPDATA', home / 'AppData' / 'Local') / 'hermes'
        return configured_path('HERMES_HOME', default)
    return home / '.agents'


def skills_directory(args):
    if args.dest is not None:
        return args.dest.expanduser().resolve()
    agent = AGENT_ALIASES.get(args.agent, args.agent)
    root = Path.home()
    if args.project is not None:
        root = args.project.expanduser().resolve()
        if not root.is_dir():
            raise RuntimeError(f'Project directory does not exist: {root}')
        config = root / PROJECT_CONFIG[agent]
    else:
        config = account_config(agent, root)
    directory = (config / 'skills').absolute()
    if args.uninstall:
        # A configured profile outside the account home is an explicit location.
        boundary = root if root in directory.parents else config.absolute().parent
        current = directory
        while current != boundary and current != current.parent:
            if current.is_symlink():
                raise RuntimeError(f'The skills directory uses a symlink: {current}. '
                                   'Use --dest with the resolved skills directory to remove a shared installation.')
            current = current.parent
    return directory


def fingerprint(package, *, installed=False):
    if package.is_symlink() or not package.is_dir():
        raise RuntimeError(f'Expected a skill directory: {package}')
    if not installed and path_exists(package / RECEIPT):
        raise RuntimeError(f'The source package contains the reserved installer receipt: {package / RECEIPT}')

    ignore = source_ignore(package)
    entries = {}
    for root, directories, names in os.walk(package, onerror=raise_walk_error):
        directory = Path(root)
        ignored = () if installed else ignore(root, directories + names)
        entries[directory.relative_to(package).as_posix()] = ['directory', stat.S_IMODE(directory.stat().st_mode)]
        directories[:] = [name for name in directories if name not in ignored]
        for name in directories:
            if (directory / name).is_symlink():
                raise RuntimeError(f'Symlink inside skill package: {directory / name}')
        for name in names:
            if name in ignored:
                continue
            path = directory / name
            if installed and path == package / RECEIPT:
                continue
            mode = path.lstat().st_mode
            if not stat.S_ISREG(mode):
                raise RuntimeError(f'Expected a regular skill file: {path}')
            entries[path.relative_to(package).as_posix()] = [
                'file', stat.S_IMODE(mode), hashlib.sha256(path.read_bytes()).hexdigest(),
            ]
    if entries.get('SKILL.md', [None])[0] != 'file':
        raise RuntimeError(f'Missing SKILL.md in {package}')
    serialized = json.dumps(entries, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(serialized.encode('utf-8')).hexdigest()


def raise_walk_error(error):
    raise error


def path_exists(path):
    return path.exists() or path.is_symlink()


def stage_name(name):
    return isinstance(name, str) and name in SUPPORTED_SIBLINGS


def bundle_names(source):
    manifest = source / 'bundle.json'
    if not path_exists(manifest):
        return [PACKAGE.name]
    try:
        if not stat.S_ISREG(manifest.lstat().st_mode):
            raise ValueError()
        stages = json.loads(manifest.read_text(encoding='utf-8'))
        if (not isinstance(stages, list) or not stages or not all(map(stage_name, stages))
                or len(set(stages)) != len(stages)):
            raise ValueError()
    except (OSError, ValueError, RecursionError):
        raise RuntimeError(f'Invalid Overdrive bundle manifest: {manifest}') from None
    return [PACKAGE.name, *stages]


def bundle_identity(source):
    return {name: fingerprint(source.parent / name) for name in bundle_names(source)}


def read_receipt(package):
    path = package / RECEIPT
    try:
        mode = path.lstat().st_mode
    except FileNotFoundError:
        return None
    invalid = RuntimeError(f'Invalid Hamon install receipt at {path}. Move the installation aside to preserve its files.')
    if not stat.S_ISREG(mode):
        raise invalid
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError, RecursionError):
        raise invalid from None
    if not isinstance(data, dict):
        raise invalid
    if data.get('format') == 'hamon-overdrive-v1':
        identities = {PACKAGE.name: data.get('sha256')}
    elif data.get('format') == 'hamon-overdrive-v2':
        identities = data.get('skills')
        if not isinstance(identities, dict) or PACKAGE.name not in identities:
            raise invalid
    else:
        raise invalid
    for name, identity in identities.items():
        if (name != PACKAGE.name and not stage_name(name)) or not (
                isinstance(identity, str) and re.fullmatch(r'[0-9a-f]{64}', identity)):
            raise invalid
    return identities


def write_receipt(path, identities):
    receipt = ({'format': 'hamon-overdrive-v1', 'sha256': identities[PACKAGE.name]}
               if len(identities) == 1 else {'format': 'hamon-overdrive-v2', 'skills': identities})
    with path.open('x', encoding='utf-8') as file:
        json.dump(receipt, file)
        file.write('\n')


def matches_skill(directory, name, digest):
    try:
        skill = directory / name
        if name != PACKAGE.name and path_exists(skill / RECEIPT):
            return False
        return fingerprint(skill, installed=True) == digest
    except (OSError, RuntimeError):
        return False


def matches_bundle(directory, identities):
    try:
        if set(bundle_names(directory / PACKAGE.name)) != identities.keys():
            return False
    except RuntimeError:
        return False
    return all(matches_skill(directory, name, digest) for name, digest in identities.items())


def check_package(source, directory):
    target = directory / PACKAGE.name
    if not path_exists(target):
        raise RuntimeError(f'Missing Overdrive installation: {target}')
    if target.is_symlink() or not target.is_dir():
        raise RuntimeError(f'Expected a direct Overdrive installation directory: {target}')
    installed = read_receipt(target)
    if installed is None:
        raise RuntimeError(f'Unmanaged Overdrive installation: {target}. '
                           'Use --upgrade with its exact original source to adopt it.')
    if not matches_bundle(directory, installed):
        raise RuntimeError(f'Local changes prevent verifying {target}. Preserve them before upgrading.')
    if installed != bundle_identity(source):
        raise RuntimeError(f'Overdrive installation differs from the selected source: {target}. '
                           'Repeat with --upgrade in place of --check to update it.')
    print(f'Overdrive installation is current: {target}')


def move_bundle(directory, previous, staged=None, expected=None):
    operation = 'uninstall' if staged is None else 'upgrade' if previous else 'install'
    purpose = 'removal' if staged is None else 'backup'
    backup = (Path(tempfile.mkdtemp(prefix=f'.hamon-overdrive-{purpose}-', dir=directory.parent))
              if previous else None)
    moved = []
    published = []
    try:
        if previous:
            # Take the entrypoint offline first and publish its replacement last.
            for name in sorted(previous, key=lambda name: name != PACKAGE.name):
                (directory / name).rename(backup / name)
                moved.append(name)
            if not matches_bundle(backup, previous) or read_receipt(backup / PACKAGE.name) != previous:
                raise RuntimeError(f'The installation changed during {operation}: {directory}')
        if staged is not None:
            for name in sorted(expected, key=lambda name: name == PACKAGE.name):
                target = directory / name
                if path_exists(target):
                    raise RuntimeError(f'The destination appeared during {operation}: {target}')
                (staged / name).rename(target)
                published.append(name)
    except BaseException:
        try:
            for name in reversed(published):
                target = directory / name
                if (not matches_skill(directory, name, expected[name]) or
                        name == PACKAGE.name and read_receipt(target) != expected):
                    raise OSError(f'The newly installed skill changed: {target}')
                target.rename(staged / name)
            for name in reversed(moved):
                target = directory / name
                if path_exists(target):
                    raise OSError(f'The restore destination is occupied: {target}')
                (backup / name).rename(target)
        except (OSError, RuntimeError) as error:
            raise RuntimeError(f'Automatic rollback failed in {directory}. Backup: {backup}. {error}') from error
        if backup:
            backup.rmdir()
        raise
    return backup


def relocate_legacy_backups(directory):
    moved = 0
    for backup in directory.glob('.hamon-overdrive-backup-*'):
        if backup.is_symlink() or not backup.is_dir():
            continue
        target = directory.parent / backup.name
        try:
            previous = read_receipt(backup / PACKAGE.name)
            if (not previous or set(previous) != {item.name for item in backup.iterdir()}
                    or not matches_bundle(backup, previous) or path_exists(target)):
                raise RuntimeError('Preserve this backup before relocating it outside the skills directory.')
            backup.rename(target)
            moved += 1
        except (OSError, RuntimeError) as error:
            print(f'Hamon: Legacy backup retained at {backup}: {error}', file=sys.stderr)
    if moved:
        print(f'Moved {moved} verified rollback backups out of the skills directory to {directory.parent}.')


@contextmanager
def package_lock(directory):
    lock = directory / '.hamon-overdrive-install'
    try:
        lock.mkdir()
    except FileExistsError:
        raise RuntimeError(f'An Overdrive package operation is already in progress at {directory}') from None
    try:
        yield lock
    finally:
        lock.rmdir()


def install_package(source, directory, *, upgrade=False):
    if source.parent.is_symlink():
        raise RuntimeError(f'Expected a direct skills directory: {source.parent}')
    expected = bundle_identity(source)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / PACKAGE.name
    with package_lock(directory) as lock:
        previous = {}
        if path_exists(target):
            if not upgrade or target.is_symlink() or not target.is_dir():
                if matches_bundle(directory, expected):
                    print(f'Already installed: {target}')
                    return
                raise RuntimeError(f'A different installation exists at {target}. Choose another destination or move it aside. '
                                   'Use --upgrade to replace an unchanged Hamon installation.')
            if target.samefile(source):
                raise RuntimeError(f'Cannot adopt the source checkout as an installation: {target}. Choose another destination.')
            previous = read_receipt(target)
            if previous is None:
                if not matches_bundle(directory, expected):
                    raise RuntimeError(f'Cannot verify the existing installation at {target}. '
                                       'Rerun --upgrade with its exact original source to adopt it, '
                                       'or move it aside before installing the new version.')
                receipt = lock / RECEIPT
                write_receipt(receipt, expected)
                try:
                    os.link(receipt, target / RECEIPT)
                finally:
                    receipt.unlink(missing_ok=True)
                print(f'Adopted unchanged Overdrive installation: {target}')
                return
            if not matches_bundle(directory, previous):
                raise RuntimeError(f'Cannot upgrade {target}: local changes prevent verifying the installed package. '
                                   'Move it aside before installing the new version.')
            if previous == expected:
                print(f'Already installed: {target}')
                return

        for name in expected.keys() - previous.keys():
            if path_exists(directory / name):
                raise RuntimeError(f'A different installation exists at {directory / name}. Preserve it before installing Overdrive.')

        with tempfile.TemporaryDirectory(prefix='.hamon-overdrive-stage-', dir=directory.parent) as temporary:
            staged = Path(temporary)
            for name in expected:
                skill = source.parent / name
                shutil.copytree(skill, staged / name, symlinks=True, ignore=source_ignore(skill))
            if not matches_bundle(staged, expected):
                raise RuntimeError('The source package changed during installation. Run the installer again.')
            write_receipt(staged / PACKAGE.name / RECEIPT, expected)
            backup = move_bundle(directory, previous, staged, expected)
            if backup:
                print(f'Upgraded Overdrive: {target}\nRollback backup: {backup / PACKAGE.name}')
            else:
                print(f'Installed Overdrive: {target}')
            if len(expected) > 1:
                relocate_legacy_backups(directory)


def uninstall_package(directory):
    target = directory / PACKAGE.name
    if not directory.exists():
        print(f'Overdrive is not installed: {target}')
        return
    with package_lock(directory):
        if not path_exists(target):
            print(f'Overdrive is not installed: {target}')
            return
        if target.is_symlink() or not target.is_dir():
            raise RuntimeError(f'Expected a direct Overdrive installation directory: {target}')
        previous = read_receipt(target)
        if previous is None:
            raise RuntimeError(f'No Hamon install receipt at {target}. Move the installation aside to preserve its files.')
        if not matches_bundle(directory, previous):
            raise RuntimeError(f'Cannot uninstall {target}: local changes prevent verifying the installed package. '
                               'Move the installation aside to preserve its files.')

        removed = move_bundle(directory, previous)
        try:
            shutil.rmtree(removed)
        except OSError as error:
            raise RuntimeError(f'Removed Overdrive from {target}. Cleanup failed at {removed}: {error}') from error
        print(f'Uninstalled Overdrive: {target}')


@contextmanager
def fetched_package(repository, ref):
    git = shutil.which('git')
    if git is None:
        raise RuntimeError('Git is required when installing from a repository')
    local_repository = Path(repository).expanduser()
    if local_repository.exists():
        repository = local_repository.resolve().as_uri()
    fetch_error = f'Could not fetch Hamon at {ref!r}. Check that the ref exists and Git has access.'
    with tempfile.TemporaryDirectory(prefix='hamon-source-') as temporary:
        checkout = Path(temporary) / 'checkout'

        def run_git(*args):
            result = subprocess.run([git, *args], capture_output=True)
            if result.returncode:
                raise RuntimeError(fetch_error)
            return result.stdout

        if re.fullmatch(r'[0-9a-fA-F]{40}|[0-9a-fA-F]{64}', ref):
            commit = ref.lower()
            object_format = 'sha256' if len(commit) == 64 else 'sha1'
            run_git('init', '--quiet', f'--object-format={object_format}', checkout)
            run_git('--git-dir', checkout / '.git', 'fetch', '--quiet', '--depth', '1', '--no-tags',
                    '--', repository, commit)
            resolved = run_git('-C', checkout, 'rev-parse', '--verify', 'FETCH_HEAD^{commit}').strip()
            if resolved != commit.encode('ascii'):
                raise RuntimeError(f'{fetch_error} The fetched object did not match the requested commit.')
            run_git('-C', checkout, 'checkout', '--quiet', '--detach', commit, '--')
        else:
            run_git('clone', '--quiet', '--depth', '1', '--single-branch', '--branch', ref,
                    '--', repository, checkout)
        yield checkout / PACKAGE


def apply_operation(source, directory, args):
    if args.check:
        check_package(source, directory)
    else:
        install_package(source, directory, upgrade=args.upgrade)


def main():
    args = parse_args()
    try:
        directory = skills_directory(args)
        if args.uninstall:
            uninstall_package(directory)
        elif args.local:
            apply_operation(Path(__file__).resolve().parent / PACKAGE, directory, args)
        else:
            with fetched_package(args.repo or DEFAULT_REPOSITORY, args.ref or 'main') as source:
                apply_operation(source, directory, args)
    except (OSError, RuntimeError) as error:
        print(f'Hamon: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
