#!/usr/bin/env python3
"""Validate a recovery bundle completely before any destination is modified."""
import gzip
import hashlib
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tarfile
from urllib.parse import unquote, urlsplit

LABELS = ('recordings', 'chat-attachments', 'class-materials', 'profile-media',
          'tutor-intro-videos', 'tutor-verification')
ARCHIVES = {'assets/' + label + '.tar.gz' for label in LABELS}
CORE = {'assets/' + label + '.tar.gz' for label in LABELS[:4]}
ALLOWED = ARCHIVES | {'mongo.archive.gz', 'MANIFEST.txt', 'SHA256SUMS'}


def database(value):
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,63}', value):
        raise ValueError('An explicit database name using letters, digits, underscores or hyphens is required.')
    if value in ('admin', 'config', 'local'):
        raise ValueError('System databases are not application recovery targets.')
    return value


def member_name(member):
    value = member.name
    if '\\' in value or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise ValueError('Archive contains an unsafe filename.')
    p = PurePosixPath(value)
    if p.is_absolute() or '..' in p.parts or len(value.encode()) > 4096 or any(len(x.encode()) > 255 for x in p.parts):
        raise ValueError('Archive contains an unsafe path.')
    if (not member.isfile() and not member.isdir()) or member.issparse() or member.size < 0:
        raise ValueError('Archive links, sparse files and special files are not supported.')
    name = str(p)
    if name == '.':
        if not member.isdir():
            raise ValueError('Archive root must be a directory.')
        return ''
    return name


def drain(stream):
    while stream.read(1024 * 1024):
        pass


def validate_artifact(stream):
    tree = {}
    with gzip.GzipFile(fileobj=stream) as unpacked:
        with tarfile.open(fileobj=unpacked, mode='r|') as archive:
            for member in archive:
                name = member_name(member)
                if not name:
                    continue
                for parent in PurePosixPath(name).parents:
                    key = str(parent)
                    if key == '.':
                        continue
                    if tree.get(key) == 'file':
                        raise ValueError('Artifact paths conflict with a file.')
                    tree[key] = 'directory'
                kind = 'directory' if member.isdir() else 'file'
                if name in tree and (kind == 'file' or tree[name] != kind):
                    raise ValueError('Artifact contains conflicting or repeated files.')
                tree[name] = kind
        drain(unpacked)  # Validate the gzip trailer as well as the tar headers.


def prepare(bundle, destination):
    actual = {}
    # Stream once into private, allowlisted staging files. No archive-controlled
    # paths or metadata are applied to the restore destinations.
    with gzip.open(bundle, 'rb') as unpacked:
        with tarfile.open(fileobj=unpacked, mode='r|') as archive:
            for member in archive:
                name = member_name(member)
                if not name or member.isdir() and name == 'assets':
                    continue
                if name not in ALLOWED or not member.isfile() or name in actual:
                    raise ValueError('Bundle contains an unexpected or repeated member.')
                if name in ('MANIFEST.txt', 'SHA256SUMS') and member.size > 65536:
                    raise ValueError('Backup metadata exceeds its size limit.')
                target = destination / name
                target.parent.mkdir(parents=True, exist_ok=True)
                digest = hashlib.sha256()
                with archive.extractfile(member) as stream, target.open('xb') as output:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                        digest.update(chunk)
                        output.write(chunk)
                actual[name] = digest.hexdigest()
        drain(unpacked)
    if not (CORE | {'mongo.archive.gz', 'MANIFEST.txt', 'SHA256SUMS'}) <= actual.keys():
        raise ValueError('Backup bundle is incomplete.')
    manifest = {}
    for line in (destination / 'MANIFEST.txt').read_text('utf-8').splitlines():
        key, separator, value = line.partition('=')
        if not separator or key in manifest:
            raise ValueError('Backup manifest is malformed.')
        manifest[key] = value
    version = manifest.get('format_version', '1')
    if version not in ('1', '2'):
        raise ValueError('Unsupported backup format version.')
    source = manifest.get('database_name') if version == '2' else os.environ.get('RESTORE_SOURCE_DATABASE')
    source = database(source or '')
    if os.environ.get('RESTORE_SOURCE_DATABASE', source) != source:
        raise ValueError('Declared source database differs from the backup manifest.')
    if version == '2' and not ARCHIVES <= actual.keys():
        raise ValueError('Version 2 backups must include all six artifact archives.')
    expected = set(actual) - {'SHA256SUMS'}
    hashes = {}
    for line in (destination / 'SHA256SUMS').read_text('utf-8').splitlines():
        match = re.fullmatch(r'([a-fA-F0-9]{64}) [ *](.+)', line)
        if not match or match[2] not in expected or match[2] in hashes:
            raise ValueError('Backup checksum list is malformed.')
        hashes[match[2]] = match[1].lower()
    required = expected if version == '2' else expected - {'MANIFEST.txt'}
    if not required <= hashes.keys():
        raise ValueError('Backup checksum list does not cover every payload.')
    for name, wanted in hashes.items():
        if actual[name] != wanted:
            raise ValueError('Backup checksum failed: ' + name)
    for name in ARCHIVES & actual.keys():
        with (destination / name).open('rb') as stream:
            validate_artifact(stream)
    return source


def artifact_targets(work):
    profile = os.environ.get('PROFILE_MEDIA_LOCAL_PATH', './profile-media')
    values = [os.environ.get('RECORDING_LOCAL_PATH', './recordings'),
              os.environ.get('CHAT_ATTACHMENT_LOCAL_PATH', './chat-attachments'),
              os.environ.get('CLASS_MATERIAL_LOCAL_PATH', './class-materials'), profile,
              os.environ.get('TUTOR_INTRO_VIDEO_LOCAL_PATH', profile + '/tutor-introductions'),
              os.environ.get('TUTOR_VERIFICATION_LOCAL_PATH', profile + '/tutor-verification')]
    return [(label, Path(value).absolute()) for label, value in zip(LABELS, values)
            if (work / 'assets' / (label + '.tar.gz')).exists()]


def destinations(work):
    seen = set()
    for label, target in artifact_targets(work):
        if target.is_symlink() or target.exists() and (not target.is_dir() or any(target.iterdir())):
            raise ValueError('Artifact destinations must be fresh, empty directories: ' + label)
        resolved = target.resolve()
        if resolved == Path('/') or resolved in seen:
            raise ValueError('Artifact destination paths must be distinct and cannot be the filesystem root.')
        seen.add(resolved)
        parent = target
        while not parent.exists():
            parent = parent.parent
        if not parent.is_dir() or not os.access(parent, os.W_OK | os.X_OK):
            raise ValueError('Artifact destination parent is not writable: ' + label)


def extract_artifact(bundle, destination):
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tarfile.open(bundle, 'r:gz') as archive:
        for member in archive:
            name = member_name(member)
            target = destination / name
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True, mode=0o700)
            else:
                target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                # Restore bytes only, without archive ownership, executable bits,
                # ACLs or extended attributes. Never follow a destination link.
                fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
                with os.fdopen(fd, 'wb') as output, archive.extractfile(member) as source:
                    shutil.copyfileobj(source, output, 1024 * 1024)


def main():
    if sys.argv[1] == 'database':
        uri = urlsplit(os.environ.get('RECOVERY_MONGO_URI', ''))
        if uri.scheme not in ('mongodb', 'mongodb+srv'):
            raise ValueError('A MongoDB URI with an explicit database is required.')
        print(database(unquote(uri.path.lstrip('/'))))
    elif sys.argv[1] == 'prepare':
        print(prepare(sys.argv[2], Path(sys.argv[3])))
    elif sys.argv[1] == 'destinations':
        destinations(Path(sys.argv[2]))
    elif sys.argv[1] == 'extract-all':
        work = Path(sys.argv[2])
        for label, target in artifact_targets(work):
            extract_artifact(work / 'assets' / (label + '.tar.gz'), target)
    else:
        raise ValueError('Unknown recovery preflight operation.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, EOFError, tarfile.TarError) as error:
        print('Recovery preflight failed: ' + str(error), file=sys.stderr)
        sys.exit(1)
