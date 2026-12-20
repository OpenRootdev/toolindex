"""Compare new or changed listings with their public sources.

Reads only public, read-only APIs (GitHub, PyPI, npm). Run in pull requests:

    python scripts/verify_sources.py --base origin/main
    python scripts/verify_sources.py data/listings/foo.json

Errors (exit 1): the repository is missing, private or archived; its license is
not the one the listing names; the package is not published; the listed version
was never released; an install command names another package. Warnings: a newer
version exists, or something could not be checked.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shlex
import subprocess
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
REPO = re.compile(r'https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?\Z')
SPDX_TOKEN = re.compile(r'[A-Za-z0-9][A-Za-z0-9.+-]*-\d[A-Za-z0-9.+-]*|MIT|ISC|Unlicense|0BSD|BSD-\d-Clause|MPL-2\.0|CC0-1\.0')


class NotFound(Exception):
    pass


def fetch_json(url: str) -> dict:
    headers = {'Accept': 'application/json', 'User-Agent': 'ToolIndex-source-check'}
    if urlparse(url).hostname == 'api.github.com':
        headers['Accept'] = 'application/vnd.github+json'
        if os.environ.get('GITHUB_TOKEN'):
            headers['Authorization'] = 'Bearer ' + os.environ['GITHUB_TOKEN']
    try:
        with urlopen(Request(url, headers=headers), timeout=20) as response:
            data = response.read(5_000_001)
    except HTTPError as error:
        if error.code == 404:
            raise NotFound(url) from None
        raise
    if len(data) > 5_000_000:
        raise ValueError('response too large')
    return json.loads(data)


def probe_page(url: str) -> int:
    """HTTP status of a public HTTPS page that is not on GitHub (GET, first bytes only)."""
    parsed = urlparse(url)
    if parsed.scheme != 'https' or not parsed.hostname:
        raise ValueError('not a public HTTPS URL')
    request = Request(url, headers={'User-Agent': 'ToolIndex-source-check (+https://toolindex.org/about/)',
                                    'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8'})
    try:
        with urlopen(request, timeout=20) as response:
            response.read(1024)
            return response.status
    except HTTPError as error:
        return error.code


def norm_license(value: str) -> str:
    value = value.strip().upper()
    for suffix in ('-ONLY', '-OR-LATER', '+'):
        if value.endswith(suffix):
            value = value[: -len(suffix)]
    return value


def license_tokens(text: str) -> set[str]:
    return {norm_license(t) for t in SPDX_TOKEN.findall(text or '')}


def package_ref(entry: dict) -> tuple[str, str] | None:
    """('pypi'|'npm', name) when the distribution URL is a registry page."""
    url = (entry.get('distribution') or {}).get('url', '')
    p = urlparse(url)
    parts = [x for x in p.path.split('/') if x]
    if p.hostname == 'pypi.org' and len(parts) >= 2 and parts[0] == 'project':
        return 'pypi', parts[1]
    if p.hostname in ('www.npmjs.com', 'npmjs.com') and len(parts) >= 2 and parts[0] == 'package':
        name = '/'.join(parts[1:3]) if parts[1].startswith('@') else parts[1]
        return 'npm', name
    return None


SHELL_OPERATORS = {'&&', '||', ';', '|', '&'}
# Flags whose next word is a file or path, not a package name.
VALUE_FLAGS = {'-r', '--requirement', '-c', '--constraint', '-e', '--editable', '-t', '--target',
               '--prefix', '--root', '-i', '--index-url', '--extra-index-url', '-f', '--find-links', '--from'}


def registry_name(word: str) -> bool:
    """True for a word that names a registry package, not a path, URL, archive or shell syntax."""
    if not word or word in SHELL_OPERATORS or word.startswith(('-', '.', '/', '~', '$')) or '://' in word:
        return False
    if word.startswith('git+') or re.search(r'\.(tgz|tar\.gz|zip|whl|txt|toml|cfg)$', word, re.I):
        return False
    return not ('/' in word and not word.startswith('@'))


def first_package(args: list[str]) -> list[str]:
    skip = False
    for word in args:
        if word in SHELL_OPERATORS:
            break
        if skip:
            skip = False
            continue
        if word in VALUE_FLAGS:
            skip = True
            continue
        if word.startswith('-'):
            continue
        return [word] if registry_name(word) else []
    return []


def installed_packages(command: str) -> list[tuple[str, str]]:
    """Packages named by pip/uv/npm install commands, e.g. [('pypi', 'foo')]. Local files and paths are ignored."""
    found = []
    for line in (command or '').splitlines():
        try:
            words = shlex.split(line)
        except ValueError:
            continue
        for i, word in enumerate(words[:-1]):
            nxt = words[i + 1:]
            if word in ('pip', 'pip3', 'pipx') and nxt and nxt[0] == 'install':
                found += [('pypi', w) for w in first_package(nxt[1:])]
            elif word == 'uv' and nxt[:2] == ['pip', 'install']:
                found += [('pypi', w) for w in first_package(nxt[2:])]
            elif word in ('uvx', 'pipx') and nxt and nxt[0] == '--from' and len(nxt) > 1 and registry_name(nxt[1]):
                found.append(('pypi', nxt[1]))
            elif word == 'npm' and nxt and nxt[0] in ('install', 'i'):
                found += [('npm', w) for w in first_package(nxt[1:])]
            elif word == 'npx':
                found += [('npm', w) for w in first_package(nxt)]
    clean = []
    for kind, name in found:
        name = re.split(r'[=<>!~\[ ]', name, maxsplit=1)[0] if kind == 'pypi' else re.sub(r'(?<=.)@[^/]*$', '', name)
        if name:
            clean.append((kind, name))
    return clean


def same_package(kind: str, a: str, b: str) -> bool:
    if kind == 'pypi':
        canon = lambda s: re.sub(r'[-_.]+', '-', s).lower()  # noqa: E731
        return canon(a) == canon(b)
    return a.lower() == b.lower()


def check(entry: dict, fetch=fetch_json, probe=probe_page) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    listed_license = entry.get('license', '')
    listed_tokens = license_tokens(listed_license)
    version = str(entry.get('version', '')).strip()

    # Repository
    match = REPO.fullmatch(entry.get('repository', ''))
    repo_license = None
    if not match:
        # Hosted services and sites off GitHub: only check that the page exists. Sites often refuse
        # bots, so only a clear "gone" fails; anything else unclear is a warning.
        url = entry.get('repository', '')
        if url:
            try:
                status = probe(url)
                if status in (404, 410):
                    errors.append(f'repository URL {url} returns HTTP {status} (page not found)')
                elif status >= 400:
                    warnings.append(f'repository URL {url} returned HTTP {status}; check it by hand')
            except Exception as error:  # noqa: BLE001
                warnings.append(f'repository URL {url} could not be reached: {error}')
    else:
        owner, name = match[1], match[2]
        try:
            repo = fetch(f'https://api.github.com/repos/{owner}/{name}')
            if repo.get('private'):
                errors.append(f'repository {owner}/{name} is private')
            if repo.get('archived'):
                errors.append(f'repository {owner}/{name} is archived')
            repo_license = ((repo.get('license') or {}).get('spdx_id')) or None
            if repo_license in (None, 'NOASSERTION'):
                warnings.append(f'repository {owner}/{name} has no license GitHub can identify; check `license` by hand')
            elif listed_tokens and norm_license(repo_license) not in listed_tokens:
                errors.append(
                    f'license: listing says "{listed_license}" but repository {owner}/{name} is licensed {repo_license}'
                )
        except NotFound:
            errors.append(f'repository {owner}/{name} does not exist or is not public')
        except Exception as error:  # noqa: BLE001
            warnings.append(f'repository {owner}/{name} could not be checked: {error}')

    # Package
    ref = package_ref(entry)
    if ref:
        kind, pkg = ref
        try:
            if kind == 'pypi':
                data = fetch(f'https://pypi.org/pypi/{quote(pkg)}/json')
                latest = data['info']['version']
                versions = set(data.get('releases') or {})
                pkg_license = data['info'].get('license_expression') or ''
                if not pkg_license and len(data['info'].get('license') or '') < 80:
                    pkg_license = data['info'].get('license') or ''
            else:
                data = fetch(f"https://registry.npmjs.org/{quote(pkg, safe='@')}")
                latest = (data.get('dist-tags') or {}).get('latest', '')
                versions = set(data.get('versions') or {})
                pkg_license = data.get('license') if isinstance(data.get('license'), str) else ''
            if version and version not in ('hosted', 'latest') and version not in versions:
                errors.append(f'version: {version} is not a published {kind} release of {pkg} (latest is {latest})')
            elif version and version != latest and version in versions:
                warnings.append(f'version: listing says {version}, but {pkg} {latest} is the latest {kind} release')
            pkg_tokens = license_tokens(pkg_license)
            if pkg_tokens and repo_license and repo_license != 'NOASSERTION' and norm_license(repo_license) not in pkg_tokens:
                warnings.append(f'{kind} package {pkg} declares license "{pkg_license}" but its repository is {repo_license}')
        except NotFound:
            errors.append(f'{kind} package {pkg} is not published')
        except Exception as error:  # noqa: BLE001
            warnings.append(f'{kind} package {pkg} could not be checked: {error}')

    # Without a registry package, the version should be a GitHub tag or release.
    if not ref and match and version and version not in ('hosted', 'latest'):
        try:
            tags = [t.get('name', '') for t in fetch(f'https://api.github.com/repos/{match[1]}/{match[2]}/tags?per_page=100')]
            bare = version.lstrip('vV')
            if not any(t == version or re.sub(r'^.*?[vV]?(?=\d)', '', t, count=1) == bare for t in tags):
                shown = ', '.join(tags[:5]) or 'none'
                warnings.append(f'version: no tag in {match[1]}/{match[2]} matches {version} (tags: {shown})')
        except Exception as error:  # noqa: BLE001
            warnings.append(f'version: tags of {match[1]}/{match[2]} could not be checked: {error}')

    # Install commands must name the listed package
    for step in entry.get('installation') or []:
        for kind, name in installed_packages(step.get('command', '')):
            if ref and kind == ref[0]:
                if not same_package(kind, name, ref[1]):
                    errors.append(f'installation: `{step.get("command")}` installs {name}, not the listed package {ref[1]}')
            elif not ref:
                try:
                    url = f'https://pypi.org/pypi/{quote(name)}/json' if kind == 'pypi' else f"https://registry.npmjs.org/{quote(name, safe='@')}"
                    fetch(url)
                except NotFound:
                    errors.append(f'installation: `{step.get("command")}` installs {name}, which is not published on {kind}')
                except Exception as error:  # noqa: BLE001
                    warnings.append(f'installation: {kind} package {name} could not be checked: {error}')
    return errors, warnings


def changed_listings(base: str) -> list[Path]:
    out = subprocess.run(
        ['git', 'diff', '--name-only', '--diff-filter=AM', f'{base}...HEAD', '--', 'data/listings/'],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout
    return [ROOT / line for line in out.splitlines() if line.endswith('.json')]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('files', nargs='*', type=Path)
    parser.add_argument('--base', help='git ref to diff against; checks only listings added or changed since')
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    files = args.files or (changed_listings(args.base) if args.base else sorted((ROOT / 'data/listings').glob('*.json')))
    report = ['## Listing source check', '']
    failed = False
    for path in files:
        entry = json.loads(Path(path).read_text(encoding='utf-8'))
        errors, warnings = check(entry)
        failed |= bool(errors)
        status = 'FAIL' if errors else ('WARN' if warnings else 'OK')
        report.append(f"### {status}: {entry.get('id', path)}")
        report += [f'- ❌ {e}' for e in errors] + [f'- ⚠️ {w}' for w in warnings]
        if not errors and not warnings:
            report.append('- Repository, license, package, version and install commands match their sources.')
        report.append('')
        for e in errors:
            print(f'::error file={Path(path).as_posix()}::{e}')
        for w in warnings:
            print(f'::warning file={Path(path).as_posix()}::{w}')
    if not files:
        report.append('No listings added or changed.')
    text = '\n'.join(report)
    print(text)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as handle:
            handle.write(text + '\n')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
