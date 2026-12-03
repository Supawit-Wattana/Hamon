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
PROJECT_CONFIG = {
    'codex': '.agents',
    'claude-code': '.claude',
    'pi': '.pi',
    'oh-my-pi': '.omp',
    'hermes': '.hermes',
    'oh-my-hermes': '.hermes',
}
AGENT_ALIASES = {'claude': 'claude-code', 'omp': 'oh-my-pi', 'hermes-agent': 'hermes'}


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

    entries = {}
    for root, directories, names in os.walk(package, onerror=raise_walk_error):
        directory = Path(root)
        ignored = () if installed else IGNORE(root, directories + names)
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
    if not isinstance(data, dict) or data.get('format') != 'hamon-overdrive-v1':
        raise invalid
    identity = data.get('sha256')
    if (not isinstance(identity, str) or len(identity) != 64
            or any(char not in '0123456789abcdef' for char in identity)):
        raise invalid
    return identity


def write_receipt(path, identity):
    with path.open('x', encoding='utf-8') as file:
        json.dump({'format': 'hamon-overdrive-v1', 'sha256': identity}, file)
        file.write('\n')


def matches_installation(target, identity):
    try:
        return fingerprint(target, installed=True) == identity
    except (OSError, RuntimeError):
        return False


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
    if not matches_installation(target, installed):
        raise RuntimeError(f'Local changes prevent verifying {target}. Preserve them before upgrading.')
    if installed != fingerprint(source):
        raise RuntimeError(f'Overdrive installation differs from the selected source: {target}. '
                           'Repeat with --upgrade in place of --check to update it.')
    print(f'Overdrive installation is current: {target}')


def relocate_installation(target, previous, *, replacement=None):
    operation = 'upgrade' if replacement is not None else 'uninstall'
    purpose = 'backup' if replacement is not None else 'removal'
    backup_dir = Path(tempfile.mkdtemp(prefix=f'.hamon-overdrive-{purpose}-', dir=target.parent))
    backup = backup_dir / target.name
    try:
        target.rename(backup)
        if not matches_installation(backup, previous) or read_receipt(backup) != previous:
            raise RuntimeError(f'The installation changed during {operation}: {target}')
        if replacement is not None:
            if path_exists(target):
                raise RuntimeError(f'The destination appeared during {operation}: {target}')
            replacement.rename(target)
    except BaseException:
        if path_exists(backup):
            try:
                if path_exists(target):
                    raise OSError(f'The restore destination is occupied: {target}')
                backup.rename(target)
            except OSError as error:
                raise RuntimeError(f'Automatic rollback failed. The previous installation is at {backup}. '
                                   f'{error}') from error
        backup_dir.rmdir()
        raise
    return backup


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
    expected = fingerprint(source)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / PACKAGE.name
    with package_lock(directory) as lock:
        previous = None
        if path_exists(target):
            if not upgrade or target.is_symlink() or not target.is_dir():
                if matches_installation(target, expected):
                    print(f'Already installed: {target}')
                    return
                raise RuntimeError(f'A different installation exists at {target}. Choose another destination or move it aside. '
                                   'Use --upgrade to replace an unchanged Hamon installation.')
            if target.samefile(source):
                raise RuntimeError(f'Cannot adopt the source checkout as an installation: {target}. Choose another destination.')
            previous = read_receipt(target)
            if previous is None:
                if not matches_installation(target, expected):
                    raise RuntimeError(f'Cannot verify the existing installation at {target}. '
                                       'Rerun --upgrade with its exact original source to adopt it, '
                                       'or move it aside before installing the new version.')
                # Publish a complete receipt without replacing any file that appeared meanwhile.
                receipt = lock / RECEIPT
                try:
                    write_receipt(receipt, expected)
                    os.link(receipt, target / RECEIPT)
                finally:
                    receipt.unlink(missing_ok=True)
                print(f'Adopted unchanged Overdrive installation: {target}')
                return
            if not matches_installation(target, previous):
                raise RuntimeError(f'Cannot upgrade {target}: local changes prevent verifying the installed package. '
                                   'Move it aside before installing the new version.')
            if previous == expected:
                print(f'Already installed: {target}')
                return

        with tempfile.TemporaryDirectory(prefix='stage-', dir=lock) as temporary:
            staged = Path(temporary) / PACKAGE.name
            shutil.copytree(source, staged, symlinks=True, ignore=IGNORE)
            if fingerprint(staged, installed=True) != expected:
                raise RuntimeError('The source package changed during installation. Run the installer again.')
            write_receipt(staged / RECEIPT, expected)
            if previous is not None:
                backup = relocate_installation(target, previous, replacement=staged)
                print(f'Upgraded Overdrive: {target}\nRollback backup: {backup}')
            else:
                if path_exists(target):
                    raise RuntimeError(f'The destination appeared during installation: {target}')
                staged.rename(target)
                print(f'Installed Overdrive: {target}')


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
        if not matches_installation(target, previous):
            raise RuntimeError(f'Cannot uninstall {target}: local changes prevent verifying the installed package. '
                               'Move the installation aside to preserve its files.')

        removed = relocate_installation(target, previous)
        try:
            shutil.rmtree(removed)
            removed.parent.rmdir()
        except OSError as error:
            raise RuntimeError(f'Removed Overdrive from {target}. Cleanup failed at {removed.parent}: {error}') from error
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
