import base64
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import catalog as c
import check_pr_prereq as cp
import recheck_prs as rp


def _b64_json(obj: dict) -> str:
    return base64.b64encode(json.dumps(obj).encode('utf-8')).decode('ascii')


class FakeResp:
    def __init__(self, body: bytes = b'{}', status: int = 200):
        self._body = body
        self.status = status
        self.headers = {}

    def read(self, n: int = -1) -> bytes:
        return self._body if n < 0 else self._body[:n]

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class RecheckStringDistributionTests(unittest.TestCase):
    def _build_opener(self, post_calls: list[str]):
        sha_bad = '1' * 40
        sha_good = '2' * 40
        bad_entry = {
            'schema_version': 1,
            'id': 'apiclaw',
            'name': 'APIClaw',
            'repository': 'https://github.com/apiclaw-dev/apiclaw',
            'distribution': 'service',
        }
        good_entry = {
            'schema_version': 1,
            'id': 'good-tool',
            'name': 'Good Tool',
            'repository': 'https://github.com/good-author/good-tool',
            'distribution': {
                'kind': 'service',
                'url': 'https://good-tool.example.org',
                'label': 'Hosted service',
                'scope': 'Hosted service',
                'repository_has_extra_material': False,
            },
        }
        bad_b64 = _b64_json(bad_entry)
        good_b64 = _b64_json(good_entry)

        def opener(req, timeout=15):
            url = req.full_url
            if req.get_method() == 'POST':
                post_calls.append(url)
                return FakeResp(b'', 201)
            if '/pulls?state=open' in url:
                return FakeResp(json.dumps([
                    {'number': 440, 'user': {'login': 'apiclaw-dev'}, 'head': {'sha': sha_bad}},
                    {'number': 441, 'user': {'login': 'good-author'}, 'head': {'sha': sha_good}},
                ]).encode('utf-8'))
            if f'head_sha={sha_bad}' in url:
                return FakeResp(json.dumps({
                    'workflow_runs': [{'id': 9440, 'status': 'completed', 'conclusion': 'failure', 'created_at': '2026-12-16T01:00:00Z'}],
                }).encode('utf-8'))
            if f'head_sha={sha_good}' in url:
                return FakeResp(json.dumps({
                    'workflow_runs': [{'id': 9441, 'status': 'completed', 'conclusion': 'failure', 'created_at': '2026-12-16T01:00:00Z'}],
                }).encode('utf-8'))
            if '/pulls/440/files' in url:
                return FakeResp(json.dumps([{'filename': 'data/listings/apiclaw.json', 'status': 'added'}]).encode('utf-8'))
            if '/pulls/441/files' in url:
                return FakeResp(json.dumps([{'filename': 'data/listings/good-tool.json', 'status': 'added'}]).encode('utf-8'))
            if '/pulls/440/commits' in url:
                return FakeResp(json.dumps([{'sha': sha_bad, 'author': {'login': 'apiclaw-dev'}}]).encode('utf-8'))
            if '/pulls/441/commits' in url:
                return FakeResp(json.dumps([{'sha': sha_good, 'author': {'login': 'good-author'}}]).encode('utf-8'))
            if '/contents/data/listings/apiclaw.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': bad_b64}).encode('utf-8'))
            if '/contents/data/listings/good-tool.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': good_b64}).encode('utf-8'))
            raise AssertionError(f'Unexpected URL {url}')

        return opener

    def test_watch_event_ignores_string_distribution_and_continues_sweep(self):
        post_calls = []
        opener = self._build_opener(post_calls)
        now = c.parse_time('2026-12-16T12:00:00Z')

        actions = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex',
            sender='good-author',
            now=now,
            opener=opener,
            star_fn=lambda login, token='': login.lower() == 'good-author',
            badge_fn=lambda entry: cp.page_has_badge(
                entry,
                fetch_readme=lambda _e: ('', ''),
                fetch_page=lambda _u: '',
            ),
        )

        self.assertEqual(actions, [{'action': 'rerun', 'pr': 441, 'run_id': 9441}])
        self.assertEqual(
            post_calls,
            ['https://api.github.com/repos/OpenRootdev/toolindex/actions/runs/9441/rerun-failed-jobs'],
        )

    def test_schedule_event_ignores_string_distribution_and_continues_sweep(self):
        post_calls = []
        opener = self._build_opener(post_calls)
        now = c.parse_time('2026-12-16T12:00:00Z')

        actions = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex',
            sender='',
            now=now,
            opener=opener,
            star_fn=lambda login, token='': login.lower() == 'good-author',
            badge_fn=lambda entry: cp.page_has_badge(
                entry,
                fetch_readme=lambda _e: ('', ''),
                fetch_page=lambda _u: '',
            ),
        )

        self.assertEqual(actions, [{'action': 'rerun', 'pr': 441, 'run_id': 9441}])
        self.assertEqual(
            post_calls,
            ['https://api.github.com/repos/OpenRootdev/toolindex/actions/runs/9441/rerun-failed-jobs'],
        )

    def test_prereq_helpers_ignore_non_dict_distribution_and_non_string_urls(self):
        for bad_dist in ('service', None, 123, ['url']):
            entry = {
                'id': 'apiclaw',
                'repository': 'https://github.com/apiclaw-dev/apiclaw',
                'documentation': None,
                'distribution': bad_dist,
            }
            self.assertFalse(cp.listing_belongs_to_maintainer(entry))
            self.assertEqual(cp.candidate_star_logins(entry, author='apiclaw-dev'), ['apiclaw-dev'])
            self.assertFalse(
                cp.page_has_badge(
                    entry,
                    fetch_readme=lambda _e: ('', ''),
                    fetch_page=lambda _u: '',
                )
            )
            self.assertTrue(
                cp.page_has_badge(
                    {**entry, 'documentation': 'https://apiclaw.example.org'},
                    fetch_readme=lambda _e: ('', ''),
                    fetch_page=lambda url: '<a href="https://toolindex.org/">ToolIndex</a>' if url == 'https://apiclaw.example.org' else '',
                )
            )

        maintainer_entry = {
            'id': 'openroot-tool',
            'repository': 'https://github.com/OpenRootdev/openroot-tool',
            'distribution': 'service',
        }
        self.assertTrue(cp.listing_belongs_to_maintainer(maintainer_entry))
        self.assertEqual(cp.candidate_star_logins(maintainer_entry, author='Ker102'), ['Ker102', 'OpenRootdev'])

    def test_pr_commits_and_entries_skips_malformed_json_and_non_dict_entries(self):
        sha = '3' * 40
        invalid_json_b64 = base64.b64encode(b'{not valid json').decode('ascii')
        list_json_b64 = base64.b64encode(b'["not", "a", "dict"]').decode('ascii')
        good_b64 = _b64_json({'id': 'good-tool', 'repository': 'https://github.com/good/tool'})

        def opener(req, timeout=15):
            url = req.full_url
            if '/pulls/10/files' in url:
                return FakeResp(json.dumps([
                    {'filename': 'data/listings/broken.json', 'status': 'added'},
                    {'filename': 'data/listings/list-only.json', 'status': 'added'},
                    {'filename': 'data/listings/good-tool.json', 'status': 'added'},
                ]).encode('utf-8'))
            if '/pulls/10/commits' in url:
                return FakeResp(json.dumps([{'sha': sha, 'author': {'login': 'good'}}]).encode('utf-8'))
            if '/contents/data/listings/broken.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': invalid_json_b64}).encode('utf-8'))
            if '/contents/data/listings/list-only.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': list_json_b64}).encode('utf-8'))
            if '/contents/data/listings/good-tool.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': good_b64}).encode('utf-8'))
            raise AssertionError(f'Unexpected URL {url}')

        entries, commit_logins = rp.pr_commits_and_entries('OpenRootdev/toolindex', 10, sha, opener=opener)
        self.assertEqual(entries, [{'id': 'good-tool', 'repository': 'https://github.com/good/tool'}])
        self.assertEqual(commit_logins, ['good'])

    def test_sweep_isolates_per_pr_errors_while_surfacing_top_level_failure(self):
        sha_err = '4' * 40
        sha_ok = '5' * 40
        good_b64 = _b64_json({
            'id': 'ok-tool',
            'repository': 'https://github.com/ok-author/ok-tool',
            'distribution': {'kind': 'focused-repository', 'url': 'https://github.com/ok-author/ok-tool', 'label': 'Repo', 'scope': 'Tool', 'repository_has_extra_material': False},
        })
        post_calls = []

        def opener(req, timeout=15):
            url = req.full_url
            if req.get_method() == 'POST':
                post_calls.append(url)
                return FakeResp(b'', 201)
            if '/pulls?state=open' in url:
                return FakeResp(json.dumps([
                    {'number': 500, 'user': {'login': 'broken'}, 'head': {'sha': sha_err}},
                    {'number': 501, 'user': {'login': 'ok-author'}, 'head': {'sha': sha_ok}},
                ]).encode('utf-8'))
            if f'head_sha={sha_err}' in url:
                raise RuntimeError('transient per-PR failure')
            if f'head_sha={sha_ok}' in url:
                return FakeResp(json.dumps({
                    'workflow_runs': [{'id': 9501, 'status': 'completed', 'conclusion': 'failure', 'created_at': '2026-12-16T01:00:00Z'}],
                }).encode('utf-8'))
            if '/pulls/501/files' in url:
                return FakeResp(json.dumps([{'filename': 'data/listings/ok-tool.json', 'status': 'added'}]).encode('utf-8'))
            if '/pulls/501/commits' in url:
                return FakeResp(json.dumps([{'sha': sha_ok, 'author': {'login': 'ok-author'}}]).encode('utf-8'))
            if '/contents/data/listings/ok-tool.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': good_b64}).encode('utf-8'))
            raise AssertionError(f'Unexpected URL {url}')

        now = c.parse_time('2026-12-16T12:00:00Z')
        actions = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex',
            sender='',
            now=now,
            opener=opener,
            star_fn=lambda login, token='': login.lower() == 'ok-author',
            badge_fn=lambda _e: False,
        )
        self.assertEqual(actions, [{'action': 'rerun', 'pr': 501, 'run_id': 9501}])
        self.assertEqual(post_calls, ['https://api.github.com/repos/OpenRootdev/toolindex/actions/runs/9501/rerun-failed-jobs'])

        def failing_top_level_opener(req, timeout=15):
            raise RuntimeError('pulls API unavailable')

        with self.assertRaisesRegex(RuntimeError, 'pulls API unavailable'):
            rp.handle_watch_or_schedule('OpenRootdev/toolindex', now=now, opener=failing_top_level_opener)


if __name__ == '__main__':
    unittest.main()
