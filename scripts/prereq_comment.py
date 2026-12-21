"""Tell a PR author when the submission prerequisite failed, and update the note once it passes.

Runs from a workflow_run workflow with a write token, after "Check submission" finished on a pull request.
The result file comes from that run, which may have run a fork's code, so everything in it is untrusted:
only the PR number, listing ids and pass/fail flags are read, each is validated, and the PR number must
belong to the exact commit the run checked. The comment text itself is fixed here.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
from urllib.request import Request, urlopen

MARKER = '<!-- toolindex-prereq-check -->'
ID_RE = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
REPO_RE = re.compile(r'^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')
SHA_RE = re.compile(r'^[0-9a-f]{40}$')
LOGIN_RE = re.compile(r'^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$')
MAX_BYTES = 100_000
MAX_LISTINGS = 20
BADGE = '[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)'


def load_result(path):
    """Read and validate the untrusted result file. Returns (pr_number, [(id, ok)]) or None."""
    p = Path(path)
    if not p.is_file() or p.stat().st_size > MAX_BYTES:
        return None
    try:
        data = json.loads(p.read_text(encoding='utf-8'))
    except (ValueError, UnicodeDecodeError):
        return None
    if not isinstance(data, dict):
        return None
    pr = data.get('pr')
    if isinstance(pr, str) and pr.isdigit():
        pr = int(pr)
    if not isinstance(pr, int) or isinstance(pr, bool) or not 0 < pr < 10_000_000:
        return None
    rows = data.get('results')
    if not isinstance(rows, list) or len(rows) > MAX_LISTINGS:
        return None
    listings = []
    for row in rows:
        if not isinstance(row, dict):
            return None
        lid, ok = row.get('id'), row.get('ok')
        if not isinstance(lid, str) or len(lid) > 100 or not ID_RE.fullmatch(lid) or not isinstance(ok, bool):
            return None
        listings.append((lid, ok))
    return pr, listings


def failure_body(author, failed_ids):
    mention = f'@{author} ' if LOGIN_RE.fullmatch(author or '') else ''
    names = ', '.join(f'`{i}`' for i in failed_ids)
    return f"""{MARKER}
### One more step before review

{mention}thanks for submitting {names}! New listings need **one** of these before a maintainer can review them:

**Option 1: star the ToolIndex repository**
Star https://github.com/OpenRootdev/toolindex with the GitHub account that opened this pull request, or with the account that owns the listed repository.

**Option 2: add the ToolIndex badge**
Add this badge to the README of the listed repository (or to its website or docs page):

```markdown
{BADGE}
```

A visible link to https://toolindex.org/ on that page works too.

**Then:** the check runs again by itself within about 30 minutes (starring triggers it right away). You can also comment `/recheck` on this pull request to run it now. This comment will update when the check passes.
"""


def passed_body():
    return f"""{MARKER}
### Submission prerequisite met

Thanks! The star or badge check now passes. A maintainer will review your listing.
"""


class GitHub:
    def __init__(self, repo, token, opener=urlopen):
        if not REPO_RE.fullmatch(repo or ''):
            raise ValueError('Invalid repository')
        self.base = f'https://api.github.com/repos/{repo}'
        self.token, self.opener = token, opener

    def call(self, path, method='GET', body=None):
        headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'ToolIndex-prereq-comment',
                   'X-GitHub-Api-Version': '2022-11-28'}
        if self.token:
            headers['Authorization'] = f'Bearer {self.token}'
        data = None
        if body is not None:
            data = json.dumps(body).encode('utf-8')
            headers['Content-Type'] = 'application/json'
        with self.opener(Request(self.base + path, data=data, method=method, headers=headers), timeout=20) as res:
            raw = res.read(2_000_000)
        return json.loads(raw.decode('utf-8')) if raw else None


def find_comment(gh, pr, bot_login=''):
    for page in range(1, 6):
        rows = gh.call(f'/issues/{pr}/comments?per_page=100&page={page}') or []
        for row in rows:
            login = (row.get('user') or {}).get('login', '')
            if MARKER in (row.get('body') or '') and (row.get('user') or {}).get('type') == 'Bot' and (not bot_login or login == bot_login):
                return row
        if len(rows) < 100:
            break
    return None


def run(gh, result, head_sha, bot_login=''):
    """Post, update or leave the comment. Returns a short description of what happened."""
    if result is None:
        return 'skipped: no valid result file'
    if not SHA_RE.fullmatch(head_sha or ''):
        return 'skipped: invalid head sha'
    pr, listings = result
    pull = gh.call(f'/pulls/{pr}')
    if not pull or pull.get('state') != 'open' or (pull.get('head') or {}).get('sha') != head_sha:
        return 'skipped: PR does not match the checked commit'
    author = (pull.get('user') or {}).get('login', '')
    failed = [lid for lid, ok in listings if not ok]
    existing = find_comment(gh, pr, bot_login)
    if failed:
        body = failure_body(author, failed)
        if existing and existing.get('body') == body:
            return 'unchanged: failure comment already up to date'
        if existing:
            gh.call(f"/issues/comments/{existing['id']}", 'PATCH', {'body': body})
            return 'updated: failure comment'
        gh.call(f'/issues/{pr}/comments', 'POST', {'body': body})
        return 'posted: failure comment'
    if existing and MARKER in (existing.get('body') or '') and 'One more step' in existing.get('body', ''):
        gh.call(f"/issues/comments/{existing['id']}", 'PATCH', {'body': passed_body()})
        return 'updated: passed'
    return 'nothing to do: check passed'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--result', required=True)
    parser.add_argument('--head-sha', default=os.environ.get('HEAD_SHA', ''))
    parser.add_argument('--repo', default=os.environ.get('GITHUB_REPOSITORY', ''))
    parser.add_argument('--bot-login', default=os.environ.get('BOT_LOGIN', ''))
    args = parser.parse_args()
    head_sha = args.head_sha
    if not head_sha and Path(args.result).is_file():
        try:
            head_sha = str(json.loads(Path(args.result).read_text(encoding='utf-8')).get('head_sha') or '')
        except (ValueError, OSError):
            head_sha = ''
    gh = GitHub(args.repo, os.environ.get('GITHUB_TOKEN', ''))
    print(run(gh, load_result(args.result), head_sha, args.bot_login))


if __name__ == '__main__':
    main()
