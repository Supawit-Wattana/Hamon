#!/usr/bin/env python3
"""Install Hamon's Overdrive package into an agent skills directory."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


DEFAULT_REPOSITORY = 'https://github.com/Supawit-Wattana/hamon.git'
PACKAGE = Path('skills/overdrive')
IGNORE = shutil.ignore_patterns('.git', '__pycache__', '*.pyc', '.DS_Store')


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    destination = parser.add_mutually_exclusive_group()
    destination.add_argument('--project', type=Path, metavar='PATH',
                             help="install into an existing project's .agents/skills directory")
    destination.add_argument('--dest', type=Path, metavar='DIR',
                             help='install into DIR (default: ~/.agents/skills)')
    parser.add_argument('--local', action='store_true',
                        help='install from the checkout containing this script without fetching')
    parser.add_argument('--repo', metavar='URL_OR_PATH',
                        help=f'fetch from this Git repository (default: {DEFAULT_REPOSITORY})')
    parser.add_argument('--ref', metavar='BRANCH_OR_TAG',
                        help='use a Git branch or tag (default when fetching: main)')
    args = parser.parse_args()
    if args.local and (args.repo is not None or args.ref is not None):
        parser.error('--local cannot be used with --repo or --ref')
    return args


def skills_directory(args):
    if args.project is not None:
        project = args.project.expanduser().resolve()
        if not project.is_dir():
            raise RuntimeError(f'Project directory does not exist: {project}')
        return project / '.agents' / 'skills'
    if args.dest is not None:
        return args.dest.expanduser().resolve()
    return Path.home() / '.agents' / 'skills'


def fingerprint(package):
    if package.is_symlink() or not package.is_dir():
        raise RuntimeError(f'Expected a skill directory: {package}')

    files = {}
    for root, directories, names in os.walk(package, onerror=raise_walk_error):
        directory = Path(root)
        ignored = IGNORE(root, directories + names)
        directories[:] = [name for name in directories if name not in ignored]
        for name in directories:
            if (directory / name).is_symlink():
                raise RuntimeError(f'Symlink inside skill package: {directory / name}')
        for name in names:
            if name in ignored:
                continue
            path = directory / name
            if path.is_symlink() or not path.is_file():
                raise RuntimeError(f'Expected a regular skill file: {path}')
            files[path.relative_to(package)] = hashlib.sha256(path.read_bytes()).digest()
    if Path('SKILL.md') not in files:
        raise RuntimeError(f'Missing SKILL.md in {package}')
    return files


def raise_walk_error(error):
    raise error


def install_package(source, directory):
    if source.parent.is_symlink():
        raise RuntimeError(f'Expected a direct skills directory: {source.parent}')
    expected = fingerprint(source)
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / PACKAGE.name
    lock = directory / '.hamon-overdrive-install'
    try:
        lock.mkdir()
    except FileExistsError:
        raise RuntimeError(f'An Overdrive installation is already in progress at {directory}') from None

    try:
        if target.exists() or target.is_symlink():
            try:
                identical = fingerprint(target) == expected
            except RuntimeError:
                identical = False
            if not identical:
                raise RuntimeError(f'A different installation exists at {target}. Choose another destination or move it aside.')
            print(f'Already installed: {target}')
            return

        with tempfile.TemporaryDirectory(prefix='stage-', dir=lock) as temporary:
            staged = Path(temporary) / PACKAGE.name
            shutil.copytree(source, staged, symlinks=True, ignore=IGNORE)
            if fingerprint(staged) != expected:
                raise RuntimeError('The source package changed during installation. Run the installer again.')
            if target.exists() or target.is_symlink():
                raise RuntimeError(f'The destination appeared during installation: {target}')
            staged.rename(target)
        print(f'Installed Overdrive: {target}')
    finally:
        lock.rmdir()


def fetch_and_install(repository, ref, directory):
    git = shutil.which('git')
    if git is None:
        raise RuntimeError('Git is required when installing from a repository')
    with tempfile.TemporaryDirectory(prefix='hamon-source-') as temporary:
        checkout = Path(temporary) / 'checkout'
        result = subprocess.run(
            [git, 'clone', '--quiet', '--depth', '1', '--single-branch', '--branch', ref,
             '--', repository, str(checkout)],
            capture_output=True,
        )
        if result.returncode:
            raise RuntimeError(f'Could not fetch Hamon at {ref!r}. Check that the ref exists and Git has access.')
        install_package(checkout / PACKAGE, directory)


def main():
    args = parse_args()
    try:
        directory = skills_directory(args)
        if args.local:
            install_package(Path(__file__).resolve().parent / PACKAGE, directory)
        else:
            fetch_and_install(args.repo or DEFAULT_REPOSITORY, args.ref or 'main', directory)
    except (OSError, RuntimeError) as error:
        print(f'Hamon: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
