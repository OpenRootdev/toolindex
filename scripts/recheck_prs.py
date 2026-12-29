"""Safely re-trigger failed Check submission runs when PR prerequisites are satisfied or /recheck is commented."""
from __future__ import annotations

import argparse
import base64
from datetime import UTC, datetime
import json
import os
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog as c
import check_pr_prereq as cp
import prereq_comment as pc

LISTING_FILE_RE = re.compile(r'^data/listings/[a-z0-9]+(?:-[a-z0-9]+)*\.json$')
RECHECK_CMD_RE = re.compile(r'(?:^|\s)/recheck(?:\s|$)')
PRIVILEGED_ASSOC = frozenset({'OWNER', 'MEMBER', 'COLLABORATOR'})
MAX_JSON_BYTES = 100_000


def _gh_post(url: str, token: str = '', opener=urlopen):
    if not re.fullmatch(r'https://api\.github\.com/repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/actions/runs/\d+/rerun-failed-jobs', url):
        raise ValueError(f'Unsafe rerun API URL: {url}')
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'ToolIndex-pr-recheck'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    with opener(Request(url, method='POST', headers=headers), timeout=15) as res:
        return getattr(res, 'status', 201)


def latest_failed_check_run(repo: str, head_sha: str, token: str = '', opener=urlopen) -> int | None:
    url = f'https://api.github.com/repos/{repo}/actions/workflows/check.yml/runs?event=pull_request&head_sha={head_sha}&per_page=5'
    payload, _ = cp._gh_get_json(url, token=token, opener=opener)
    runs = sorted(payload.get('workflow_runs') or [], key=lambda r: r.get('created_at', ''), reverse=True)
    if not runs:
        return None
    latest = runs[0]
    if latest.get('status') == 'completed' and latest.get('conclusion') == 'failure' and latest.get('id'):
        return int(latest['id'])
    return None


def rerun_failed_jobs(repo: str, run_id: int, token: str = '', opener=urlopen):
    url = f'https://api.github.com/repos/{repo}/actions/runs/{int(run_id)}/rerun-failed-jobs'
    return _gh_post(url, token=token, opener=opener)


def pr_commits_and_entries(repo: str, pr_number: int | str, head_sha: str, token: str = '', opener=urlopen):
    files, _ = cp._gh_get_json(
        f'https://api.github.com/repos/{repo}/pulls/{pr_number}/files?per_page=100',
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
    commits, _ = cp._gh_get_json(
        f'https://api.github.com/repos/{repo}/pulls/{pr_number}/commits?per_page=100',
        token=token,
        opener=opener,
    )
    commit_logins = []
    seen = set()
    for row in commits:
        login = (row.get('author') or {}).get('login') or ''
        if login and login.lower() not in seen:
            seen.add(login.lower())
            commit_logins.append(login)
    entries = []
    for path in added:
        content_obj, _ = cp._gh_get_json(
            f'https://api.github.com/repos/{repo}/contents/{path}?ref={head_sha}',
            token=token,
            opener=opener,
        )
        if not isinstance(content_obj, dict) or content_obj.get('encoding') != 'base64':
            continue
        try:
            raw = base64.b64decode(content_obj.get('content', ''))
        except (ValueError, TypeError):
            continue
        if len(raw) > MAX_JSON_BYTES:
            continue
        try:
            entry = json.loads(raw.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            continue
        if not isinstance(entry, dict):
            continue
        entries.append(entry)
    return entries, commit_logins


def pr_passes_prereq(
    entries: list[dict],
    pr_author: str,
    commit_logins: list[str],
    *,
    now=None,
    token: str = '',
    star_fn=cp.user_starred,
    badge_fn=cp.page_has_badge,
) -> bool:
    now = now or datetime.now(UTC)
    if not entries:
        return False
    if now < c.CUTOFF_AT:
        return True
    star_cache = {}
    for entry in entries:
        logins = cp.candidate_star_logins(entry, author=pr_author, commit_logins=commit_logins)
        starred = False
        for login in logins:
            key = login.lower()
            if key not in star_cache:
                star_cache[key] = star_fn(login, token=token)
            if star_cache[key]:
                starred = True
                break
        if not (starred or badge_fn(entry)):
            return False
    return True


def handle_comment(
    repo: str,
    pr_number: int | str,
    commenter: str,
    commenter_assoc: str,
    body: str,
    *,
    now=None,
    token: str = '',
    stargazers_token: str = '',
    comment_token: str = '',
    bot_login: str = '',
    target_url: str = '',
    post_status: bool = False,
    opener=urlopen,
    star_fn=cp.user_starred,
    badge_fn=cp.page_has_badge,
):
    if not commenter or commenter.lower().endswith('[bot]'):
        return {'action': 'ignored', 'reason': 'bot commenter'}
    if not RECHECK_CMD_RE.search(body or ''):
        return {'action': 'ignored', 'reason': 'no /recheck command'}
    pr, _ = cp._gh_get_json(f'https://api.github.com/repos/{repo}/pulls/{pr_number}', token=token, opener=opener)
    if pr.get('state') != 'open':
        return {'action': 'ignored', 'reason': 'pr closed'}
    pr_author = ((pr.get('user') or {}).get('login')) or ''
    head_sha = ((pr.get('head') or {}).get('sha')) or ''
    if not head_sha:
        return {'action': 'ignored', 'reason': 'missing head_sha'}
    allowed = (
        commenter.lower() == pr_author.lower()
        or str(commenter_assoc or '').upper() in PRIVILEGED_ASSOC
    )
    if not allowed:
        commits, _ = cp._gh_get_json(
            f'https://api.github.com/repos/{repo}/pulls/{pr_number}/commits?per_page=100',
            token=token,
            opener=opener,
        )
        allowed = any((((row.get('author') or {}).get('login')) or '').lower() == commenter.lower() for row in commits)
    if not allowed:
        return {'action': 'ignored', 'reason': 'unauthorized commenter'}
    prereq_state = ''
    if post_status and cp.SHA_RE.fullmatch(head_sha):
        now = now or datetime.now(UTC)
        created_at = pr.get('created_at') or ''
        submitted_at = c.parse_time(created_at) if created_at else None
        items, commit_logins = cp.pr_entries_from_api(repo, pr_number, head_sha, token=token, opener=opener)
        if items:
            failures, msg, results = cp.check_entry_dicts(
                items,
                author=pr_author,
                now=now,
                token=token,
                stargazers_token=stargazers_token,
                star_fn=star_fn,
                badge_fn=badge_fn,
                commit_logins_fn=lambda _fname: commit_logins,
                submitted_at=submitted_at,
                opener=opener,
            )
            prereq_state = 'failure' if failures else 'success'
            cp.post_commit_status(
                repo,
                head_sha,
                prereq_state,
                cp.status_description(results, failures, msg),
                target_url=target_url,
                token=token,
                opener=opener,
            )
            if comment_token or token:
                gh = pc.GitHub(repo, comment_token or token, opener=opener)
                pc.run(gh, (int(pr_number), [(r['id'], r['ok']) for r in results]), head_sha, bot_login)
    run_id = latest_failed_check_run(repo, head_sha, token=token, opener=opener)
    if run_id:
        rerun_failed_jobs(repo, run_id, token=token, opener=opener)
        return {'action': 'rerun', 'pr': int(pr_number), 'run_id': run_id, **({'prereq': prereq_state} if prereq_state else {})}
    if prereq_state:
        return {'action': 'checked', 'pr': int(pr_number), 'prereq': prereq_state}
    return {'action': 'noop', 'reason': 'no failed check run'}


def handle_watch_or_schedule(
    repo: str,
    sender: str = '',
    *,
    now=None,
    token: str = '',
    stargazers_token: str = '',
    comment_token: str = '',
    bot_login: str = '',
    target_url: str = '',
    post_status: bool = False,
    opener=urlopen,
    star_fn=cp.user_starred,
    badge_fn=cp.page_has_badge,
):
    now = now or datetime.now(UTC)
    if now < c.CUTOFF_AT:
        return []
    prs = []
    url = f'https://api.github.com/repos/{repo}/pulls?state=open&per_page=30'
    for _ in range(5):
        if not url or not url.startswith('https://api.github.com/'):
            break
        rows, link_hdr = cp._gh_get_json(url, token=token, opener=opener)
        prs.extend(rows)
        nxt = re.search(r'<([^>]+)>;\s*rel="next"', link_hdr)
        url = nxt.group(1) if nxt else ''
    sg_tok = stargazers_token or token
    effective_star_fn = star_fn
    if star_fn is cp.user_starred:
        loaded = {'done': False, 'set': None}

        def _cached_star(login, token=''):
            if not loaded['done']:
                loaded['set'] = cp.repo_stargazers(token=sg_tok, opener=opener)
                loaded['done'] = True
            if loaded['set'] is not None:
                return login.lower() in loaded['set']
            return cp._user_starred_by_profile(login, token=token, opener=opener)

        effective_star_fn = _cached_star
    actions = []
    for pr in prs:
        pr_number = pr.get('number') if isinstance(pr, dict) else None
        try:
            pr_author = ((pr.get('user') or {}).get('login')) or ''
            head_sha = ((pr.get('head') or {}).get('sha')) or ''
            if not pr_number or not head_sha:
                continue
            prereq_status = cp.latest_prereq_status(repo, head_sha, token=token, opener=opener) if post_status else ''
            run_id = latest_failed_check_run(repo, head_sha, token=token, opener=opener)
            needs_prereq = post_status and prereq_status != 'success' and cp.SHA_RE.fullmatch(head_sha)
            if not run_id and not needs_prereq:
                continue
            created_at = pr.get('created_at') or ''
            submitted_at = c.parse_time(created_at) if created_at else None
            if submitted_at is not None and submitted_at < c.CUTOFF_AT and not run_id:
                continue
            entries, commit_logins = pr_commits_and_entries(repo, pr_number, head_sha, token=token, opener=opener)
            if not entries:
                continue
            if sender:
                matches_sender = any(
                    sender.lower() in {l.lower() for l in cp.candidate_star_logins(e, author=pr_author, commit_logins=commit_logins)}
                    for e in entries
                )
                if not matches_sender:
                    continue
            if pr_passes_prereq(entries, pr_author, commit_logins, now=now, token=token, star_fn=effective_star_fn, badge_fn=badge_fn):
                if needs_prereq:
                    cp.post_commit_status(
                        repo,
                        head_sha,
                        'success',
                        'Passed: GitHub star or ToolIndex badge verified',
                        target_url=target_url,
                        token=token,
                        opener=opener,
                    )
                    if comment_token or token:
                        gh = pc.GitHub(repo, comment_token or token, opener=opener)
                        pc.run(gh, (int(pr_number), [(e.get('id', ''), True) for e in entries if e.get('id')]), head_sha, bot_login)
                    actions.append({'action': 'status_success', 'pr': int(pr_number)})
                if run_id:
                    rerun_failed_jobs(repo, run_id, token=token, opener=opener)
                    actions.append({'action': 'rerun', 'pr': int(pr_number), 'run_id': run_id})
        except Exception as err:
            print(f'Skipping PR #{pr_number or "?"}: {type(err).__name__}: {err}', file=sys.stderr)
            continue
    return actions


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', default=os.environ.get('GITHUB_REPOSITORY', ''))
    parser.add_argument('--event-name', default=os.environ.get('GITHUB_EVENT_NAME', 'schedule'))
    parser.add_argument('--event-path', default=os.environ.get('GITHUB_EVENT_PATH', ''))
    parser.add_argument('--now', default='')
    parser.add_argument('--target-url', default=os.environ.get('RUN_URL', ''))
    parser.add_argument('--bot-login', default=os.environ.get('BOT_LOGIN', ''))
    args = parser.parse_args()
    token = os.environ.get('GITHUB_TOKEN', '')
    stargazers_token = os.environ.get('STARGAZERS_TOKEN', '')
    comment_token = os.environ.get('COMMENT_TOKEN', '') or token
    now = c.parse_time(args.now) if args.now else datetime.now(UTC)
    ev = json.loads(Path(args.event_path).read_text(encoding='utf-8')) if args.event_path and Path(args.event_path).is_file() else {}
    if args.event_name == 'issue_comment':
        issue = ev.get('issue') or {}
        comment = ev.get('comment') or {}
        if not issue.get('pull_request'):
            print(json.dumps({'action': 'ignored', 'reason': 'not a PR'}))
            return
        res = handle_comment(
            args.repo,
            issue['number'],
            ((comment.get('user') or {}).get('login')) or '',
            comment.get('author_association', ''),
            comment.get('body', ''),
            now=now,
            token=token,
            stargazers_token=stargazers_token,
            comment_token=comment_token,
            bot_login=args.bot_login,
            target_url=args.target_url,
            post_status=True,
        )
        print(json.dumps(res))
        return
    sender = ((ev.get('sender') or {}).get('login')) or '' if args.event_name == 'watch' else ''
    actions = handle_watch_or_schedule(
        args.repo,
        sender=sender,
        now=now,
        token=token,
        stargazers_token=stargazers_token,
        comment_token=comment_token,
        bot_login=args.bot_login,
        target_url=args.target_url,
        post_status=True,
    )
    print(json.dumps({'checked': args.event_name, 'reruns': actions}))


if __name__ == '__main__':
    main()
