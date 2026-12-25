import io
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import welcome_contributor as wc


class FakeGH:
    def __init__(self, pull, files=None, comments=None):
        self.pull = pull
        self.files = list(files or [])
        self.comments = list(comments or [])
        self.posted = []

    def call(self, path, method='GET', body=None):
        if method == 'GET' and path.startswith('/pulls/') and '/files' in path:
            return self.files if 'page=1' in path else []
        if method == 'GET' and path.startswith('/pulls/'):
            return self.pull
        if method == 'GET' and '/comments' in path:
            return self.comments if 'page=1' in path else []
        if method == 'POST' and path.endswith('/comments'):
            self.posted.append(body['body'])
            self.comments.append({
                'id': 100 + len(self.posted),
                'user': {'login': 'openroot-review[bot]', 'type': 'Bot'},
                'body': body['body'],
            })
            return {'id': 100 + len(self.posted)}
        raise AssertionError(f'Unexpected call: {method} {path}')


class WelcomeContributorTests(unittest.TestCase):
    def test_posts_once_for_unclaimed_listing_author(self):
        gh = FakeGH(
            pull={'merged': True, 'user': {'login': 'newdev', 'type': 'User'}},
            files=[
                {'filename': 'data/listings/cool-mcp.json', 'status': 'added'},
                {'filename': 'data/listings/removed-old.json', 'status': 'removed'},
                {'filename': 'README.md', 'status': 'modified'},
            ],
        )
        res = wc.run(gh, 481, bot_login='openroot-review[bot]', claimed_fn=lambda _: False)
        self.assertIn('posted: welcome comment', res)
        self.assertEqual(len(gh.posted), 1)
        body = gh.posted[0]
        self.assertIn(wc.MARKER, body)
        self.assertIn('@newdev', body)
        self.assertIn('https://toolindex.org/tools/cool-mcp/', body)
        self.assertIn('https://toolindex.org/account/', body)
        self.assertNotIn('removed-old', body)

        # Second run is idempotent (already posted by bot).
        res2 = wc.run(gh, 481, bot_login='openroot-review[bot]', claimed_fn=lambda _: False)
        self.assertIn('already posted', res2)
        self.assertEqual(len(gh.posted), 1)

    def test_ignores_marker_in_human_comment(self):
        gh = FakeGH(
            pull={'merged': True, 'user': {'login': 'newdev', 'type': 'User'}},
            files=[{'filename': 'data/listings/cool-mcp.json', 'status': 'added'}],
            comments=[{'id': 1, 'user': {'login': 'newdev', 'type': 'User'}, 'body': wc.MARKER}],
        )
        res = wc.run(gh, 482, bot_login='openroot-review[bot]', claimed_fn=lambda _: False)
        self.assertIn('posted:', res)
        self.assertEqual(len(gh.posted), 1)

    def test_skips_already_claimed_and_api_errors(self):
        gh = FakeGH(
            pull={'merged': True, 'user': {'login': 'claimeddev', 'type': 'User'}},
            files=[{'filename': 'data/listings/cool-mcp.json', 'status': 'added'}],
        )
        self.assertIn('already claimed', wc.run(gh, 483, claimed_fn=lambda _: True))
        self.assertIn('could not verify', wc.run(gh, 483, claimed_fn=lambda _: None))
        self.assertEqual(gh.posted, [])

    def test_skips_unmerged_bots_maintainers_and_non_listing_prs(self):
        unmerged = FakeGH(pull={'merged': False, 'user': {'login': 'newdev', 'type': 'User'}})
        self.assertIn('not merged', wc.run(unmerged, 484, claimed_fn=lambda _: False))

        maintainer = FakeGH(
            pull={'merged': True, 'user': {'login': 'Ker102', 'type': 'User'}},
            files=[{'filename': 'data/listings/cool-mcp.json', 'status': 'added'}],
        )
        self.assertIn('excluded author', wc.run(maintainer, 485, claimed_fn=lambda _: False))

        bot = FakeGH(
            pull={'merged': True, 'user': {'login': 'dependabot[bot]', 'type': 'Bot'}},
            files=[{'filename': 'data/listings/cool-mcp.json', 'status': 'added'}],
        )
        self.assertIn('excluded author', wc.run(bot, 486, claimed_fn=lambda _: False))

        code_only = FakeGH(
            pull={'merged': True, 'user': {'login': 'newdev', 'type': 'User'}},
            files=[{'filename': 'backend/server.js', 'status': 'modified'}],
        )
        self.assertIn('no listing files', wc.run(code_only, 487, claimed_fn=lambda _: False))

    def test_check_claimed_parses_boolean_and_fails_closed(self):
        class FakeResp:
            def __init__(self, payload):
                self._buf = io.BytesIO(payload)
            def read(self, n=-1):
                return self._buf.read(n)
            def __enter__(self):
                return self
            def __exit__(self, *a):
                return False

        self.assertIs(wc.check_claimed('alice', opener=lambda req, timeout=10: FakeResp(b'{"claimed": true}')), True)
        self.assertIs(wc.check_claimed('alice', opener=lambda req, timeout=10: FakeResp(b'{"claimed": false}')), False)
        self.assertIsNone(wc.check_claimed('alice', opener=lambda req, timeout=10: (_ for _ in ()).throw(OSError('down'))))
        self.assertIsNone(wc.check_claimed('bad/login'))


if __name__ == '__main__':
    unittest.main()
