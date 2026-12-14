"""Sync the top Awarded Hall of Fame callout in README.md from toolindex.org/api/awarded."""
from __future__ import annotations

import argparse
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_API = 'https://toolindex.org/api/awarded'
START_MARKER = '<!-- AWARDED_TOOLS:START -->'
END_MARKER = '<!-- AWARDED_TOOLS:END -->'
BLOCK_RE = re.compile(r'<!-- AWARDED_TOOLS:START -->.*?<!-- AWARDED_TOOLS:END -->', re.DOTALL)
SLUGS = re.compile(r'^[a-z0-9][a-z0-9-]{0,139}$')


def fetch_awarded(api_url: str = DEFAULT_API) -> dict:
    parsed = urlparse(api_url)
    if parsed.scheme != 'https' or parsed.hostname != 'toolindex.org':
        raise ValueError(f'Unsafe awarded API URL: {api_url}')
    req = Request(api_url, headers={'User-Agent': 'toolindex-readme-sync/1.0', 'Accept': 'application/json'})
    with urlopen(req, timeout=15) as resp:
        data = resp.read(500_000)
    payload = json.loads(data.decode('utf-8'))
    if not isinstance(payload, dict) or not isinstance(payload.get('awarded'), list):
        raise ValueError('Invalid /api/awarded response')
    return payload


def format_block(payload: dict) -> str:
    items = payload.get('awarded') or []
    valid = [row for row in items if isinstance(row, dict) and SLUGS.fullmatch(str(row.get('id', '')))][:5]
    if not valid:
        inner = ('<p align="center"><sub><b>Awarded Hall of Fame:</b> No qualifying listings yet — '
                 '<a href="https://toolindex.org/awarded/">criteria &amp; leaderboard</a>.</sub></p>')
    else:
        links = ' · '.join(
            f'<a href="https://toolindex.org/tools/{row["id"]}/"><b>#{int(row.get("rank", i + 1))} {escape(str(row.get("name", row["id"])))}</b></a>'
            for i, row in enumerate(valid)
        )
        inner = (f'<p align="center"><b>Awarded tools:</b> {links} · '
                 '<a href="https://toolindex.org/awarded/">Full leaderboard</a></p>')
    return f'{START_MARKER}\n{inner}\n{END_MARKER}'


def sync_readme(readme_path: Path, payload: dict) -> bool:
    text = readme_path.read_text(encoding='utf-8')
    if not BLOCK_RE.search(text):
        raise ValueError(f'Missing {START_MARKER}...{END_MARKER} block in {readme_path}')
    replacement = format_block(payload)
    updated = BLOCK_RE.sub(lambda _: replacement, text, count=1)
    if updated == text:
        return False
    readme_path.write_text(updated, encoding='utf-8')
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--api', default=DEFAULT_API)
    parser.add_argument('--file', type=Path, help='Read awarded JSON from local file (for tests/offline use)')
    parser.add_argument('--readme', type=Path, default=ROOT / 'README.md')
    args = parser.parse_args()
    payload = json.loads(args.file.read_text(encoding='utf-8')) if args.file else fetch_awarded(args.api)
    changed = sync_readme(args.readme, payload)
    print('Updated README.md Awarded block' if changed else 'README.md Awarded block already up to date')


if __name__ == '__main__':
    main()
