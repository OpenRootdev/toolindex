"""Check the submission prerequisite (GitHub star or Listed in ToolIndex badge) for new PR listings."""
from __future__ import annotations

import argparse
from datetime import UTC, datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog as c

MAX_BYTES = 1_000_000
TARGET_REPO = 'openrootdev/toolindex'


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


def user_starred(login, token='', opener=urlopen, max_pages=5):
    if not login or not re.fullmatch(r'[A-Za-z0-9-]{1,39}', login):
        return False
    url = f'https://api.github.com/users/{login}/starred?per_page=100'
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'ToolIndex-pr-prereq'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    try:
        for _ in range(max_pages):
            if not url or not url.startswith('https://api.github.com/'):
                break
            with opener(Request(url, headers=headers), timeout=15) as res:
                rows = json.loads(res.read(MAX_BYTES + 1).decode('utf-8'))
                link_hdr = res.headers.get('Link') or res.headers.get('link') or ''
            if any(str(item.get('full_name', '')).lower() == TARGET_REPO for item in rows):
                return True
            nxt = re.search(r'<([^>]+)>;\s*rel="next"', link_hdr)
            url = nxt.group(1) if nxt else ''
    except Exception:
        return False
    return False


def page_has_badge(entry, fetch_readme=c.readme, fetch_page=fetch_public_page):
    repo_url = entry.get('repository', '')
    if c.REPO.fullmatch(repo_url):
        try:
            content, _ = fetch_readme(entry)
            if c.has_badge(content, entry['id'], allow_generic=True):
                return True
        except Exception:
            pass
    for url in (repo_url, entry.get('documentation', '')):
        if not url or c.REPO.fullmatch(url):
            continue
        try:
            body = fetch_page(url)
            if c.has_badge(body, entry['id'], allow_generic=True, full_page=True):
                return True
        except Exception:
            continue
    return False


def added_listing_files(root, base, head):
    cmd = ['git', '-C', str(root), 'diff', '--name-only', '--diff-filter=A', base, head, '--', 'data/listings/']
    out = subprocess.check_output(cmd, text=True).splitlines()
    return [root / p for p in out if p.endswith('.json') and (root / p).is_file()]


def check_entries(paths, author='', now=None, token='', star_fn=user_starred, badge_fn=page_has_badge):
    now = now or datetime.now(UTC)
    if now < c.CUTOFF_AT:
        return [], f'Submission prerequisite takes effect at {c.iso(c.CUTOFF_AT)}; notice period active.'
    failures = []
    star_cache = {}
    for path in paths:
        entry = c.load(Path(path))
        logins = []
        if author:
            logins.append(author)
        match = c.REPO.fullmatch(entry.get('repository', ''))
        if match and match[1].lower() not in {x.lower() for x in logins}:
            logins.append(match[1])
        starred = False
        for login in logins:
            key = login.lower()
            if key not in star_cache:
                star_cache[key] = star_fn(login, token=token)
            if star_cache[key]:
                starred = True
                break
        if starred or badge_fn(entry):
            continue
        failures.append(
            f"{Path(path).name} ({entry['id']}): Starting 2026-12-16 UTC, new submissions require either "
            f"starring https://github.com/OpenRootdev/toolindex on GitHub (by PR author or repo owner) or adding "
            f"the Listed in ToolIndex badge (`[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)`) "
            f"to your README or website."
        )
    return failures, f'Checked {len(paths)} new listing(s).'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', default=os.environ.get('BASE_REF', 'origin/main'))
    parser.add_argument('--head', default=os.environ.get('HEAD_REF', 'HEAD'))
    parser.add_argument('--author', default=os.environ.get('PR_AUTHOR', ''))
    parser.add_argument('--now', default='')
    parser.add_argument('--files', nargs='*', default=None)
    args = parser.parse_args()
    now = c.parse_time(args.now) if args.now else datetime.now(UTC)
    paths = [Path(f) for f in args.files] if args.files is not None else added_listing_files(c.ROOT, args.base, args.head)
    failures, msg = check_entries(paths, author=args.author, now=now, token=os.environ.get('GITHUB_TOKEN', ''))
    print(msg)
    if failures:
        for line in failures:
            print('ERROR:', line)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
