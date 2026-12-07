"""Check repository secret hygiene, GPL-3.0 license, pinned native inputs, and third-party notices.

Verifies current tracked/unignored files across Android, backend, admin, website,
and docs against accidental credential, private-key, or keystore commits, verifies
the root GNU GPL v3.0 license, and validates pinned OCR runtime SHA-256 locks.
"""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DIRECTORIES = {'app', 'core', 'gradle', 'scripts', 'tools', 'third_party', '.github'}
EXTRA_SCAN_DIRECTORIES = {'backend', 'admin', 'website', 'docs'}
ROOT_FILES = {'README.md', 'NOTICE.md', 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md',
              '.gitignore', '.gitattributes', 'build.gradle.kts', 'settings.gradle.kts',
              'gradle.properties', 'gradlew', 'gradlew.bat'}
EXTRA_ROOT_FILES = {'README_EN.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md', 'AGENTS.md'}
PRIVATE_PARTS = {'build', 'node_modules', '__pycache__', '.gradle', '.kotlin', '.tools', '.git', 'output', 'dist', '.turbo'}
PRIVATE_SUFFIXES = {'.log', '.pyc', '.apk', '.aab', '.jks', '.keystore', '.db', '.sqlite',
                    '.sqlite3', '.hprof', '.pem', '.p12', '.pfx'}
PRIVATE_FILE_NAMES = {'local.properties', 'keystore.properties', 'acceptance.private.json', 'id_rsa', 'id_ed25519'}
SECRET_PATTERNS = {
    'github-token': rb'gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,}',
    'openai-token': rb'sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}',
    'google-api-key': rb'AIza[A-Za-z0-9_-]{35}',
    'aws-access-key': rb'AKIA[A-Z0-9]{16}',
    'private-key': rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----',
}


def _is_safe_repo_path(name):
    if '\\' in name:
        return None
    path = PurePosixPath(name)
    if path.is_absolute() or '..' in path.parts or not path.parts:
        return None
    if PRIVATE_PARTS.intersection(path.parts) or path.suffix.lower() in PRIVATE_SUFFIXES:
        return None
    if path.name in PRIVATE_FILE_NAMES or path.name.startswith('.env'):
        return None
    return path


def publishable(name):
    path = _is_safe_repo_path(name)
    if path is None:
        return False
    if path.parts[0] not in DIRECTORIES and name not in ROOT_FILES:
        return False
    return True


def scannable(name):
    path = _is_safe_repo_path(name)
    if path is None:
        return False
    if path.parts[0] in DIRECTORIES or path.parts[0] in EXTRA_SCAN_DIRECTORIES:
        return True
    return name in ROOT_FILES or name in EXTRA_ROOT_FILES


def secret_kinds(data):
    return [kind for kind, pattern in SECRET_PATTERNS.items() if re.search(pattern, data)]


def tracked_source_files(include_extra=False):
    if (ROOT / '.git').exists():
        raw = subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], cwd=ROOT)
        names = raw.decode('utf-8').split('\0')
    else:
        dirs = DIRECTORIES | EXTRA_SCAN_DIRECTORIES if include_extra else DIRECTORIES
        roots = ROOT_FILES | EXTRA_ROOT_FILES if include_extra else ROOT_FILES
        names = [p.relative_to(ROOT).as_posix() for directory in dirs if (ROOT / directory).is_dir()
                 for p in (ROOT / directory).rglob('*') if p.is_file()]
        names += [name for name in roots if (ROOT / name).is_file()]
    predicate = scannable if include_extra else publishable
    files = []
    for name in sorted(set(names)):
        if not predicate(name):
            continue
        path = ROOT / name
        if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
            raise RuntimeError(f'External/symlink source is disallowed: {name}')
        if path.is_file():
            files.append((name, path))
    return files


def verify_lock(path, expected, size=None):
    if not path.is_file() or (size is not None and path.stat().st_size != size):
        raise RuntimeError(f'Missing/invalid pinned input: {path.relative_to(ROOT)}')
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise RuntimeError(f'Pinned checksum mismatch: {path.relative_to(ROOT)}')


def check(files):
    names = {name for name, _ in files}
    required = ROOT_FILES | {'gradle/wrapper/gradle-wrapper.jar', 'gradle/wrapper/gradle-wrapper.properties',
                            'app/src/main/AndroidManifest.xml', 'scripts/prepare-ledger-build.py',
                            'scripts/prepare-ledger-v6-assets.py', 'scripts/prepare-paddle-sdk.py',
                            'third_party/ocr-runtime/config/upstream-lock.json',
                            'third_party/ocr-runtime/config/ledger-v6-runtime-lock.json',
                            'third_party/ocr-runtime/config/paddle-sdk.gradle.kts',
                            'third_party/ocr-runtime/README.md'}
    missing = sorted(required - names)
    if missing:
        raise RuntimeError(f'Missing build/documentation inputs: {missing}')
    license_text = (ROOT / 'LICENSE').read_text(encoding='utf-8')
    if 'GNU GENERAL PUBLIC LICENSE' not in license_text or 'Version 3, 29 June 2007' not in license_text:
        raise RuntimeError('Root LICENSE must contain the verbatim GNU GPL v3.0 license text')
    lock = json.loads((ROOT / 'third_party/ocr-runtime/config/ledger-v6-runtime-lock.json').read_text(encoding='utf-8'))
    for item in lock['files']:
        verify_lock(ROOT / 'third_party/ocr-runtime' / Path(item['path']).name, item['sha256'], item['bytes'])
    upstream = json.loads((ROOT / 'third_party/ocr-runtime/config/upstream-lock.json').read_text(encoding='utf-8'))
    notices = ROOT / 'third_party/ocr-runtime/licenses'
    for item in upstream['notices'] + json.loads((notices / 'additional-notices.json').read_text(encoding='utf-8')):
        verify_lock(notices / item['file'], item['sha256'])
    eigen = lock['files'][0]['build']['eigenSourceSha256']
    verify_lock(ROOT / 'third_party/ocr-runtime/sources/eigen-1d8b82b.tar.gz', eigen)
    findings = []
    manifest = []
    for name, path in files:
        data = path.read_bytes()
        if len(data) >= 50 * 1024 * 1024:
            raise RuntimeError(f'Source file exceeds the 50 MiB review limit: {name}')
        if b'\0' not in data:
            findings.extend({'path': name, 'kind': kind} for kind in secret_kinds(data))
        manifest.append({'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
    if findings:
        raise RuntimeError('Potential credentials in repository files: ' + json.dumps(findings, ensure_ascii=True))
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    args = parser.parse_args()
    _ = args
    files = tracked_source_files(include_extra=True)
    check(files)
    print(f'PASS: {len(files)} repository files checked; GPL-3.0 license & pinned native inputs/notices verified; no secret patterns found.')


if __name__ == '__main__':
    main()
