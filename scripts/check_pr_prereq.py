"""Check the submission prerequisite (GitHub star or Listed in ToolIndex badge/backlink) for new PR listings."""
from __future__ import annotations

import argparse
import base64
from datetime import UTC, datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog as c

MAX_BYTES = 1_000_000
MAX_GH_BYTES = 5_000_000
MAX_JSON_BYTES = 100_000
TARGET_REPO = 'openrootdev/toolindex'
STATUS_CONTEXT = 'Submission prerequisite'
STARGAZERS_URL_RE = re.compile(
    r'https://api\.github\.com/(?:repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+|repositories/\d+)/stargazers(?:\?[A-Za-z0-9_=&%-]*)?'
)
LISTING_FILE_RE = re.compile(r'^data/listings/[a-z0-9]+(?:-[a-z0-9]+)*\.json$')
REPO_RE = re.compile(r'^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')
SHA_RE = re.compile(r'^[0-9a-f]{40}$')
ID_RE = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
MAINTAINER_LOGINS = frozenset({'ker102', 'openrootdev', 'toolindex-bot'})
GH_PAGES = re.compile(r'https://([A-Za-z0-9-]+)\.github\.io(?:/|$)', re.I)
NOREPLY_LOGIN = re.compile(r'^(?:\d+\+)?([A-Za-z0-9-]{1,39})@users\.noreply\.github\.com$', re.I)


def is_maintainer_or_bot(login: str) -> bool:
    low = (login or '').strip().lower()
    return not low or low in MAINTAINER_LOGINS or low.endswith('[bot]')


def _listing_urls(entry: dict) -> tuple[str, ...]:
    distribution = entry.get('distribution')
    dist_url = distribution.get('url', '') if isinstance(distribution, dict) else ''
    urls = (entry.get('repository'), entry.get('documentation'), dist_url)
    return tuple(url if isinstance(url, str) else '' for url in urls)


def is_valid_listing_entry(entry) -> bool:
    """Return whether a PR-supplied listing passes the catalog schema."""
    try:
        c.validate_entry(entry)
    except (AttributeError, KeyError, TypeError, ValueError):
        return False
    return True


def listing_belongs_to_maintainer(entry: dict) -> bool:
    for url in _listing_urls(entry):
        if not url:
            continue
        m = c.REPO.fullmatch(url)
        if m and m[1].lower() in MAINTAINER_LOGINS:
            return True
        gp = GH_PAGES.match(url)
        if gp and gp[1].lower() in MAINTAINER_LOGINS:
            return True
    return False


def fetch_public_page(url, opener=urlopen):
    parsed = urlsplit(url)
    if parsed.scheme != 'https' or not parsed.netloc:
        raise ValueError('Public HTTPS URL required')
    req = Request(url, headers={
        'User-Agent': 'ToolIndex-pr-prereq/1.0 (+https://toolindex.org/about/)',
        'Accept': 'text/html,text/plain,text/markdown;q=0.9',
    })
    with opener(req, timeout=20) as res:
        data = res.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError('Page larger than 1 MB')
    return data.decode('utf-8', errors='replace')


def _gh_get_json(url: str, token: str = '', opener=urlopen):
    if not url.startswith('https://api.github.com/'):
        raise ValueError('Invalid GitHub API URL')
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'ToolIndex-pr-prereq'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    with opener(Request(url, headers=headers), timeout=15) as res:
        payload = json.loads(res.read(MAX_GH_BYTES + 1).decode('utf-8'))
        link_hdr = res.headers.get('Link') or res.headers.get('link') or ''
    return payload, link_hdr


def _gh_post_json(url: str, body: dict, token: str = '', opener=urlopen):
    if not url.startswith('https://api.github.com/'):
        raise ValueError('Invalid GitHub API URL')
    headers = {
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'ToolIndex-pr-prereq',
    }
    if token:
        headers['Authorization'] = f'Bearer {token}'
    data = json.dumps(body).encode('utf-8')
    with opener(Request(url, data=data, method='POST', headers=headers), timeout=15) as res:
        raw = res.read(MAX_BYTES + 1)
    return json.loads(raw.decode('utf-8')) if raw else {}


def _user_starred_by_profile(login, token='', opener=urlopen, max_pages=100):
    url = f'https://api.github.com/users/{login}/starred?per_page=100'
    try:
        for _ in range(max_pages):
            if not url or not url.startswith('https://api.github.com/'):
                break
            rows, link_hdr = _gh_get_json(url, token=token, opener=opener)
            if any(str(item.get('full_name', '')).lower() == TARGET_REPO for item in rows):
                return True
            nxt = re.search(r'<([^>]+)>;\s*rel="next"', link_hdr)
            url = nxt.group(1) if nxt else ''
    except Exception:
        return False
    return False


def repo_stargazers(token='', opener=urlopen, max_pages=100):
    """Return the set of lowercased logins currently starring TARGET_REPO, or None on lookup failure."""
    # A private GitHub profile can hide /users/{login}/starred while the star remains listed here.
    # Only ever send `token` (e.g. STARGAZERS_TOKEN) to the hardcoded stargazers endpoint.
    url = f'https://api.github.com/repos/{TARGET_REPO}/stargazers?per_page=100'
    logins = set()
    try:
        for _ in range(max_pages):
            if not url or not STARGAZERS_URL_RE.fullmatch(url):
                break
            rows, link_hdr = _gh_get_json(url, token=token, opener=opener)
            for item in rows:
                login = str(item.get('login', '')).strip().lower()
                if login:
                    logins.add(login)
            nxt = re.search(r'<([^>]+)>;\s*rel="next"', link_hdr)
            url = nxt.group(1) if nxt else ''
    except Exception:
        return None
    return logins


def user_starred(login, token='', opener=urlopen, max_pages=100):
    if not login or not re.fullmatch(r'[A-Za-z0-9-]{1,39}', login):
        return False
    # A private GitHub profile can hide /users/{login}/starred while the star remains listed here.
    url = f'https://api.github.com/repos/{TARGET_REPO}/stargazers?per_page=100'
    wanted = login.lower()
    try:
        for _ in range(max_pages):
            if not url or not STARGAZERS_URL_RE.fullmatch(url):
                break
            rows, link_hdr = _gh_get_json(url, token=token, opener=opener)
            if any(str(item.get('login', '')).lower() == wanted for item in rows):
                return True
            nxt = re.search(r'<([^>]+)>;\s*rel="next"', link_hdr)
            url = nxt.group(1) if nxt else ''
    except HTTPError as err:
        if err.code in (401, 403):
            return _user_starred_by_profile(login, token='', opener=opener, max_pages=max_pages)
        return False
    except Exception:
        return False
    return False


def page_has_badge(entry, fetch_readme=c.readme, fetch_page=fetch_public_page):
    """True when README or listing site/docs/distribution page has a ToolIndex badge or backlink."""
    repo_url = entry.get('repository', '')
    if c.REPO.fullmatch(repo_url):
        try:
            content, _ = fetch_readme(entry)
            if c.has_badge(content, entry['id'], allow_generic=True) or c.has_backlink(content, entry['id']):
                return True
        except Exception:
            pass
    seen = set()
    for url in _listing_urls(entry):
        if not url or url in seen or c.REPO.fullmatch(url):
            continue
        seen.add(url)
        try:
            body = fetch_page(url)
            if c.has_badge(body, entry['id'], allow_generic=True, full_page=True) or c.has_backlink(body, entry['id'], full_page=True):
                return True
        except Exception:
            continue
    return False


def added_listing_files(root, base, head, repo='', pr_number='', token='', opener=urlopen):
    if repo and pr_number:
        try:
            rows, _ = _gh_get_json(
                f'https://api.github.com/repos/{repo}/pulls/{pr_number}/files?per_page=100',
                token=token,
                opener=opener,
            )
            paths = []
            for r in rows:
                name = str(r.get('filename', ''))
                status = str(r.get('status', ''))
                if status in {'added', 'renamed', 'copied'} and name.startswith('data/listings/') and name.endswith('.json'):
                    p = root / name
                    if p.is_file():
                        paths.append(p)
            return paths
        except Exception:
            pass
    cmd = ['git', '-C', str(root), 'diff', '--name-only', '--diff-filter=AC', f'{base}...{head}', '--', 'data/listings/']
    try:
        out = subprocess.check_output(cmd, text=True).splitlines()
    except subprocess.CalledProcessError:
        out = subprocess.check_output(
            ['git', '-C', str(root), 'diff', '--name-only', '--diff-filter=A', base, head, '--', 'data/listings/'],
            text=True,
        ).splitlines()
    return [root / p for p in out if p.endswith('.json') and (root / p).is_file()]


def commit_author_logins(root, base, head, rel_path, repo='', pr_number='', token='', opener=urlopen):
    logins = []
    seen = set()
    def add(login):
        if login and login.lower() not in seen:
            seen.add(login.lower())
            logins.append(login)
    pr_commits_by_sha = {}
    if repo and pr_number:
        try:
            rows, _ = _gh_get_json(
                f'https://api.github.com/repos/{repo}/pulls/{pr_number}/commits?per_page=100',
                token=token,
                opener=opener,
            )
            for row in rows:
                sha = str(row.get('sha', ''))
                gh_login = (row.get('author') or {}).get('login') or ''
                if sha and gh_login:
                    pr_commits_by_sha[sha] = gh_login
        except Exception:
            pass
    try:
        lines = subprocess.check_output(
            ['git', '-C', str(root), 'log', '--format=%H %ae', f'{base}...{head}', '--', str(rel_path)],
            text=True,
        ).splitlines()
    except Exception:
        lines = []
    for line in lines:
        parts = line.strip().split(None, 1)
        if not parts:
            continue
        sha = parts[0]
        email = parts[1] if len(parts) > 1 else ''
        if sha in pr_commits_by_sha:
            add(pr_commits_by_sha[sha])
        elif repo and re.fullmatch(r'[0-9a-f]{7,40}', sha):
            try:
                commit_info, _ = _gh_get_json(f'https://api.github.com/repos/{repo}/commits/{sha}', token=token, opener=opener)
                gh_login = (commit_info.get('author') or {}).get('login') or ''
                if gh_login:
                    add(gh_login)
            except Exception:
                pass
        m = NOREPLY_LOGIN.fullmatch(email)
        if m:
            add(m[1])
    return logins


def candidate_star_logins(entry: dict, author: str = '', commit_logins=None) -> list[str]:
    """Return non-maintainer submitter/repo-owner GitHub logins eligible to satisfy the star prerequisite.

    Companion review PRs opened by a maintainer (e.g. Ker102) on behalf of another submitter
    cannot use the maintainer's own star to bypass the prerequisite for a third-party listing.
    """
    logins = []
    seen = set()
    own_maintainer_tool = listing_belongs_to_maintainer(entry)

    def push(login: str, *, allow_maintainer: bool = False):
        if not login or login.lower() in seen:
            return
        if is_maintainer_or_bot(login) and not (allow_maintainer and login.lower() in MAINTAINER_LOGINS):
            return
        seen.add(login.lower())
        logins.append(login)

    if author:
        push(author, allow_maintainer=own_maintainer_tool)
    for clogin in (commit_logins or ()):
        push(clogin, allow_maintainer=own_maintainer_tool)
    for url in _listing_urls(entry):
        if not url:
            continue
        m = c.REPO.fullmatch(url)
        if m:
            push(m[1], allow_maintainer=own_maintainer_tool)
        gp = GH_PAGES.match(url)
        if gp:
            push(gp[1], allow_maintainer=own_maintainer_tool)
    return logins


def find_open_pr_by_head_sha(repo: str, head_sha: str, token: str = '', opener=urlopen):
    if not REPO_RE.fullmatch(repo or '') or not SHA_RE.fullmatch(head_sha or ''):
        return None
    try:
        rows, _ = _gh_get_json(
            f'https://api.github.com/repos/{repo}/commits/{head_sha}/pulls?per_page=10',
            token=token,
            opener=opener,
        )
        for pr in rows:
            if pr.get('state') == 'open' and ((pr.get('head') or {}).get('sha') or '') == head_sha:
                return pr
    except Exception:
        pass
    url = f'https://api.github.com/repos/{repo}/pulls?state=open&per_page=30'
    for _ in range(10):
        if not url or not url.startswith('https://api.github.com/'):
            break
        rows, link_hdr = _gh_get_json(url, token=token, opener=opener)
        for pr in rows:
            if ((pr.get('head') or {}).get('sha') or '') == head_sha:
                return pr
        nxt = re.search(r'<([^>]+)>;\s*rel="next"', link_hdr)
        url = nxt.group(1) if nxt else ''
    return None


def pr_entries_from_api(repo: str, pr_number: int | str, head_sha: str, token: str = '', opener=urlopen):
    """Fetch added listing JSON files and commit author logins strictly as passive data via GitHub API."""
    if not REPO_RE.fullmatch(repo or '') or not SHA_RE.fullmatch(head_sha or ''):
        return [], []
    files, _ = _gh_get_json(
        f'https://api.github.com/repos/{repo}/pulls/{int(pr_number)}/files?per_page=100',
        token=token,
        opener=opener,
    )
    added = [
        str(r.get('filename', ''))
        for r in files
        if r.get('status') in {'added', 'renamed', 'copied'} and LISTING_FILE_RE.fullmatch(str(r.get('filename', '')))
    ]
    if not added:
        return [], []
    commits, _ = _gh_get_json(
        f'https://api.github.com/repos/{repo}/pulls/{int(pr_number)}/commits?per_page=100',
        token=token,
        opener=opener,
    )
    commit_logins = []
    seen = set()
    for row in commits:
        login = (row.get('author') or {}).get('login') or ''
        if not login:
            email = ((row.get('commit') or {}).get('author') or {}).get('email') or ''
            m = NOREPLY_LOGIN.fullmatch(email)
            if m:
                login = m[1]
        if login and login.lower() not in seen:
            seen.add(login.lower())
            commit_logins.append(login)
    items = []
    for path in added:
        content_obj, _ = _gh_get_json(
            f'https://api.github.com/repos/{repo}/contents/{path}?ref={head_sha}',
            token=token,
            opener=opener,
        )
        if content_obj.get('encoding') != 'base64':
            continue
        raw = base64.b64decode(content_obj.get('content', ''))
        if len(raw) > MAX_JSON_BYTES:
            continue
        try:
            entry = json.loads(raw.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            continue
        if not isinstance(entry, dict):
            continue
        fname = Path(path).name
        if not isinstance(entry.get('id'), str) or not ID_RE.fullmatch(entry['id']):
            entry = dict(entry, id=Path(path).stem)
        if not is_valid_listing_entry(entry):
            continue
        items.append((fname, entry))
    return items, commit_logins


def post_commit_status(repo: str, head_sha: str, state: str, description: str, target_url: str = '', token: str = '', opener=urlopen):
    if not REPO_RE.fullmatch(repo or '') or not SHA_RE.fullmatch(head_sha or ''):
        raise ValueError('Invalid repo or head SHA')
    if state not in {'success', 'failure', 'pending', 'error'}:
        raise ValueError('Invalid commit status state')
    payload = {
        'state': state,
        'context': STATUS_CONTEXT,
        'description': (description or '')[:140],
    }
    if target_url and target_url.startswith('https://github.com/'):
        payload['target_url'] = target_url
    return _gh_post_json(
        f'https://api.github.com/repos/{repo}/statuses/{head_sha}',
        payload,
        token=token,
        opener=opener,
    )


def latest_prereq_status(repo: str, head_sha: str, token: str = '', opener=urlopen) -> str:
    """Return latest commit status state for STATUS_CONTEXT on head_sha, or '' if none."""
    if not REPO_RE.fullmatch(repo or '') or not SHA_RE.fullmatch(head_sha or ''):
        return ''
    try:
        payload, _ = _gh_get_json(
            f'https://api.github.com/repos/{repo}/commits/{head_sha}/status',
            token=token,
            opener=opener,
        )
    except Exception:
        return ''
    for st in payload.get('statuses') or []:
        if st.get('context') == STATUS_CONTEXT:
            return str(st.get('state') or '')
    return ''


def check_entry_dicts(
    items,
    author='',
    now=None,
    token='',
    stargazers_token='',
    star_fn=user_starred,
    badge_fn=page_has_badge,
    commit_logins_fn=None,
    *,
    submitted_at=None,
    opener=urlopen,
):
    now = now or datetime.now(UTC)
    if now < c.CUTOFF_AT:
        return [], f'Submission prerequisite takes effect at {c.iso(c.CUTOFF_AT)}; notice period active.', []
    if submitted_at is not None and submitted_at < c.CUTOFF_AT:
        return [], f'Pull request opened before {c.iso(c.CUTOFF_AT)}; submission prerequisite does not apply.', []
    failures = []
    results = []
    star_cache = {}
    stargazers_loaded = False
    stargazers_set = None
    sg_tok = stargazers_token or token
    for fname, entry in items:
        c_logins = commit_logins_fn(fname) if commit_logins_fn else []
        logins = candidate_star_logins(entry, author=author, commit_logins=c_logins)
        starred = False
        starred_by = ''
        for login in logins:
            key = login.lower()
            if key not in star_cache:
                if star_fn is user_starred:
                    if not stargazers_loaded:
                        stargazers_set = repo_stargazers(token=sg_tok, opener=opener)
                        stargazers_loaded = True
                    if stargazers_set is not None:
                        star_cache[key] = key in stargazers_set
                    else:
                        star_cache[key] = _user_starred_by_profile(login, token=token, opener=opener)
                else:
                    star_cache[key] = star_fn(login, token=sg_tok)
            if star_cache[key]:
                starred = True
                starred_by = login
                break
        badge_ok = False if starred else badge_fn(entry)
        ok = starred or badge_ok
        results.append({
            'file': fname,
            'id': entry['id'],
            'ok': ok,
            'method': f'GitHub star ({starred_by})' if starred else ('Badge or backlink' if badge_ok else 'Missing'),
            'logins': logins,
        })
        if not ok:
            failures.append((
                fname,
                f"{fname} ({entry['id']}): Starting 2026-12-16 UTC, new submissions require either "
                f"starring https://github.com/OpenRootdev/toolindex on GitHub (checked: {', '.join(logins) or 'none found'}) "
                f"or adding the Listed in ToolIndex badge (`[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)`) "
                f"or a visible backlink to https://toolindex.org/ on your README or site. "
                f"Once complete, comment `/recheck` on this PR (or push a commit) to re-run CI — starring the repo also retriggers automatically."
            ))
    return failures, f'Checked {len(items)} new listing(s).', results


def check_entries(
    paths,
    author='',
    now=None,
    token='',
    stargazers_token='',
    star_fn=user_starred,
    badge_fn=page_has_badge,
    commit_logins_fn=None,
    *,
    submitted_at=None,
):
    items = []
    path_by_name = {}
    for path in paths:
        p = Path(path)
        items.append((p.name, c.load(p)))
        path_by_name[p.name] = p
    return check_entry_dicts(
        items,
        author=author,
        now=now,
        token=token,
        stargazers_token=stargazers_token,
        star_fn=star_fn,
        badge_fn=badge_fn,
        commit_logins_fn=(lambda fname: commit_logins_fn(path_by_name[fname])) if commit_logins_fn else None,
        submitted_at=submitted_at,
    )


def _write_step_summary(results, msg, now):
    summary_path = os.environ.get('GITHUB_STEP_SUMMARY')
    if not summary_path:
        return
    lines = [
        '### ToolIndex Submission Prerequisite Check',
        '',
        f'- **Status:** {msg} (`{c.iso(now)}`)',
    ]
    if results:
        lines += [
            '',
            '| Listing | Logins checked | Result |',
            '|---|---|---|',
        ]
        for r in results:
            icon = 'PASS' if r['ok'] else 'FAIL'
            logins = ', '.join(f'`{l}`' for l in r['logins']) or '_none_'
            lines.append(f"| `{r['id']}` | {logins} | **{icon}**: {r['method']} |")
    Path(summary_path).open('a', encoding='utf-8').write('\n'.join(lines) + '\n')


def status_description(results, failures, msg):
    if failures:
        failed_ids = ', '.join(r['id'] for r in results if not r['ok'])
        return f'Missing GitHub star or ToolIndex badge ({failed_ids})'[:140]
    if results:
        methods = ', '.join(dict.fromkeys(r['method'] for r in results))
        return f'Passed: {methods}'[:140]
    return (msg or 'No new listings to check.')[:140]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', default=os.environ.get('BASE_REF', 'origin/main'))
    parser.add_argument('--head', default=os.environ.get('HEAD_REF', 'HEAD'))
    parser.add_argument('--author', default=os.environ.get('PR_AUTHOR', ''))
    parser.add_argument('--repo', default=os.environ.get('GITHUB_REPOSITORY', ''))
    parser.add_argument('--pr', default=os.environ.get('PR_NUMBER', ''))
    parser.add_argument('--head-sha', default=os.environ.get('HEAD_SHA', ''))
    parser.add_argument('--now', default='')
    parser.add_argument('--files', nargs='*', default=None)
    parser.add_argument('--from-api', action='store_true')
    parser.add_argument('--post-status', action='store_true')
    parser.add_argument('--target-url', default=os.environ.get('RUN_URL', ''))
    parser.add_argument('--result-file', default=os.environ.get('PREREQ_RESULT_FILE', ''))
    args = parser.parse_args()
    now = c.parse_time(args.now) if args.now else datetime.now(UTC)
    token = os.environ.get('GITHUB_TOKEN', '')
    stargazers_token = os.environ.get('STARGAZERS_TOKEN', '')

    if args.from_api:
        pr_obj = None
        if args.pr and str(args.pr).isdigit():
            pr_obj, _ = _gh_get_json(f'https://api.github.com/repos/{args.repo}/pulls/{int(args.pr)}', token=token)
        elif args.head_sha:
            pr_obj = find_open_pr_by_head_sha(args.repo, args.head_sha, token=token)
        if not pr_obj or pr_obj.get('state') != 'open':
            print('No matching open pull request found; skipping prerequisite check.')
            return
        pr_number = str(pr_obj['number'])
        head_sha = ((pr_obj.get('head') or {}).get('sha')) or ''
        author = ((pr_obj.get('user') or {}).get('login')) or ''
        created_at = pr_obj.get('created_at') or ''
        submitted_at = c.parse_time(created_at) if created_at else None
        items, commit_logins = pr_entries_from_api(args.repo, pr_number, head_sha, token=token)
        if not items:
            failures, msg, results = [], 'No new listings in pull request.', []
        else:
            failures, msg, results = check_entry_dicts(
                items,
                author=author,
                now=now,
                token=token,
                stargazers_token=stargazers_token,
                commit_logins_fn=lambda _fname: commit_logins,
                submitted_at=submitted_at,
            )
        _write_step_summary(results, msg, now)
        if args.post_status and head_sha:
            state = 'failure' if failures else 'success'
            post_commit_status(
                args.repo,
                head_sha,
                state,
                status_description(results, failures, msg),
                target_url=args.target_url,
                token=token,
            )
        if args.result_file:
            Path(args.result_file).write_text(
                json.dumps({'pr': pr_number, 'head_sha': head_sha, 'results': [{'id': r['id'], 'ok': r['ok']} for r in results]}),
                encoding='utf-8',
            )
        print(msg)
        for fname, line in failures:
            print(f'::warning file=data/listings/{fname}::{line}')
        return

    created_at = os.environ.get('PR_CREATED_AT')
    submitted_at = c.parse_time(created_at) if created_at else None
    paths = (
        [Path(f) for f in args.files]
        if args.files is not None
        else added_listing_files(c.ROOT, args.base, args.head, repo=args.repo, pr_number=args.pr, token=token)
    )
    def lookup_commits(p):
        try:
            rel = p.resolve().relative_to(c.ROOT.resolve()).as_posix()
        except Exception:
            rel = str(p)
        return commit_author_logins(c.ROOT, args.base, args.head, rel, repo=args.repo, pr_number=args.pr, token=token)
    failures, msg, results = check_entries(
        paths,
        author=args.author,
        now=now,
        token=token,
        stargazers_token=stargazers_token,
        commit_logins_fn=None if args.files is not None else lookup_commits,
        submitted_at=submitted_at,
    )
    _write_step_summary(results, msg, now)
    if args.result_file:
        # Read by the comment workflow to tell the PR author what to do.
        Path(args.result_file).write_text(json.dumps({'pr': args.pr, 'results': [{'id': r['id'], 'ok': r['ok']} for r in results]}), encoding='utf-8')
    print(msg)
    if failures:
        for fname, line in failures:
            print(f'::error file=data/listings/{fname}::{line}')
            print('ERROR:', line)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
