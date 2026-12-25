"""Welcome a GitHub listing PR author once their PR is merged and remind them to claim their ToolIndex profile.

Runs from a trusted workflow on main (never checks out or runs fork code).
- Only fires when the PR is merged and adds/updates at least one data/listings/<slug>.json file.
- Skips bots, maintainers, and contributors who have already linked their GitHub account on ToolIndex.
- Idempotent: checks for an existing bot comment carrying MARKER before posting.
"""
from __future__ import annotations

import argparse
import json
import os
import re
from urllib.parse import quote
from urllib.request import Request, urlopen

MARKER = '<!-- toolindex-claim-welcome -->'
LISTING_PATH_RE = re.compile(r'^data/listings/([a-z0-9]+(?:-[a-z0-9]+)*)\.json$')
REPO_RE = re.compile(r'^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')
LOGIN_RE = re.compile(r'^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$')
SKIP_AUTHORS = frozenset({'ker102', 'openrootdev', 'dependabot', 'github-actions'})
SITE = 'https://toolindex.org'


def listing_ids_from_files(files):
    """Extract sorted unique listing slugs from GitHub PR file records (added/modified only)."""
    ids = []
    seen = set()
    for row in files or []:
        if not isinstance(row, dict):
            continue
        if row.get('status') == 'removed':
            continue
        filename = str(row.get('filename') or '')
        m = LISTING_PATH_RE.fullmatch(filename)
        if m and m.group(1) not in seen:
            seen.add(m.group(1))
            ids.append(m.group(1))
    return ids


def welcome_body(author, listing_ids):
    mention = f'@{author} ' if LOGIN_RE.fullmatch(author or '') else ''
    if len(listing_ids) == 1:
        lid = listing_ids[0]
        live_line = f'Your listing **`{lid}`** is merged and going live at {SITE}/tools/{lid}/.'
    else:
        links = ', '.join(f'[`{lid}`]({SITE}/tools/{lid}/)' for lid in listing_ids[:10])
        live_line = f'Your listings ({links}) are merged and going live on ToolIndex.'
    return f"""{MARKER}
### Welcome to ToolIndex!

{mention}{live_line}

You currently have a placeholder creator card on ToolIndex — **claim your profile with GitHub** at {SITE}/account/ to make it yours:

- **Profile & Contributor badge**: automatically links your GitHub listings, unlocks the **Contributor** badge, and lets you customize your avatar, bio, website, X / LinkedIn links, and Builder rank.
- **Changelogs & Maker replies**: post release updates straight from your listing page (synced to the [Feed]({SITE}/feed/)) and reply to users under your tool with a **Maker** badge.
- **Emeralds & Weekly Workshop**: earn emeralds from daily visits, starring the repo, or carrying the [ToolIndex badge]({SITE}/submit/) (**+30 emeralds** once verified) to boost your listing, unlock profile cosmetics, or enter the [Weekly Workshop]({SITE}/workshop/).
"""


class GitHub:
    def __init__(self, repo, token, opener=urlopen):
        if not REPO_RE.fullmatch(repo or ''):
            raise ValueError('Invalid repository')
        self.base = f'https://api.github.com/repos/{repo}'
        self.token, self.opener = token, opener

    def call(self, path, method='GET', body=None):
        headers = {
            'Accept': 'application/vnd.github+json',
            'User-Agent': 'ToolIndex-welcome-contributor',
            'X-GitHub-Api-Version': '2022-11-28',
        }
        if self.token:
            headers['Authorization'] = f'Bearer {self.token}'
        data = None
        if body is not None:
            data = json.dumps(body).encode('utf-8')
            headers['Content-Type'] = 'application/json'
        with self.opener(Request(self.base + path, data=data, method=method, headers=headers), timeout=20) as res:
            raw = res.read(2_000_000)
        return json.loads(raw.decode('utf-8')) if raw else None


def check_claimed(login, site=SITE, opener=urlopen):
    """Return True if login is linked on ToolIndex, False if not, or None if the check failed."""
    if not LOGIN_RE.fullmatch(login or ''):
        return None
    url = f"{site.rstrip('/')}/api/public/github-claimed/{quote(login, safe='')}"
    headers = {'Accept': 'application/json', 'User-Agent': 'ToolIndex-welcome-contributor'}
    try:
        with opener(Request(url, headers=headers), timeout=10) as res:
            raw = res.read(65_536)
        payload = json.loads(raw.decode('utf-8'))
        if isinstance(payload, dict) and isinstance(payload.get('claimed'), bool):
            return payload['claimed']
    except Exception:
        return None
    return None


def find_welcome_comment(gh, pr, bot_login=''):
    for page in range(1, 6):
        rows = gh.call(f'/issues/{pr}/comments?per_page=100&page={page}') or []
        for row in rows:
            user = row.get('user') or {}
            login = user.get('login', '')
            if MARKER in (row.get('body') or '') and user.get('type') == 'Bot' and (not bot_login or login == bot_login):
                return row
        if len(rows) < 100:
            break
    return None


def list_pr_files(gh, pr):
    out = []
    for page in range(1, 6):
        rows = gh.call(f'/pulls/{pr}/files?per_page=100&page={page}') or []
        out.extend(rows)
        if len(rows) < 100:
            break
    return out


def run(gh, pr_number, bot_login='', claimed_fn=check_claimed, skip_authors=SKIP_AUTHORS):
    """Inspect a merged PR and post a single welcome/claim reminder if appropriate."""
    if not isinstance(pr_number, int) or isinstance(pr_number, bool) or not 0 < pr_number < 10_000_000:
        return 'skipped: invalid PR number'
    pull = gh.call(f'/pulls/{pr_number}')
    if not pull or not pull.get('merged'):
        return 'skipped: PR not merged'
    user = pull.get('user') or {}
    author = str(user.get('login') or '')
    if user.get('type') == 'Bot' or author.endswith('[bot]') or author.lower() in skip_authors:
        return f'skipped: excluded author ({author})'
    if not LOGIN_RE.fullmatch(author):
        return 'skipped: invalid author login'
    listing_ids = listing_ids_from_files(list_pr_files(gh, pr_number))
    if not listing_ids:
        return 'skipped: no listing files in PR'
    if find_welcome_comment(gh, pr_number, bot_login):
        return 'skipped: welcome comment already posted'
    claimed = claimed_fn(author)
    if claimed is True:
        return f'skipped: {author} already claimed ToolIndex account'
    if claimed is None:
        return f'skipped: could not verify claim status for {author}'
    gh.call(f'/issues/{pr_number}/comments', 'POST', {'body': welcome_body(author, listing_ids)})
    return f'posted: welcome comment for {author} ({", ".join(listing_ids)})'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--pr', type=int, default=int(os.environ['PR_NUMBER']) if os.environ.get('PR_NUMBER', '').isdigit() else 0)
    parser.add_argument('--repo', default=os.environ.get('GITHUB_REPOSITORY', ''))
    parser.add_argument('--bot-login', default=os.environ.get('BOT_LOGIN', ''))
    parser.add_argument('--site', default=os.environ.get('TOOLINDEX_SITE', SITE))
    args = parser.parse_args()
    gh = GitHub(args.repo, os.environ.get('GITHUB_TOKEN', ''))
    print(run(gh, args.pr, args.bot_login, claimed_fn=lambda login: check_claimed(login, site=args.site)))


if __name__ == '__main__':
    main()
