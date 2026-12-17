import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import prereq_comment as pc

SHA = 'a' * 40


class FakeGitHub:
    def __init__(self, pull, comments=()):
        self.pull, self.comments, self.calls = pull, list(comments), []

    def call(self, path, method='GET', body=None):
        self.calls.append((method, path, body))
        if method == 'GET' and path.startswith('/pulls/'):
            return self.pull
        if method == 'GET' and '/comments' in path:
            return self.comments
        if method == 'POST':
            self.comments.append({'id': 99, 'body': body['body'], 'user': {'login': 'github-actions[bot]', 'type': 'Bot'}})
        if method == 'PATCH':
            self.comments[0]['body'] = body['body']
        return {}


def pull(sha=SHA, state='open'):
    return {'state': state, 'head': {'sha': sha}, 'user': {'login': 'alice-dev'}}


def write(data):
    f = tempfile.NamedTemporaryFile('w', suffix='.json', delete=False, encoding='utf-8')
    f.write(data if isinstance(data, str) else json.dumps(data))
    f.close()
    return f.name


class ResultFile(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(pc.load_result(write({'pr': '12', 'results': [{'id': 'my-tool', 'ok': False}]})), (12, [('my-tool', False)]))

    def test_rejects_untrusted_shapes(self):
        for bad in ['not json', {'pr': 'x', 'results': []}, {'pr': 1, 'results': [{'id': 'Bad ID', 'ok': False}]},
                    {'pr': 1, 'results': [{'id': 'a', 'ok': 'no'}]}, {'pr': True, 'results': []},
                    {'pr': 1, 'results': [{'id': 'a', 'ok': False}] * 21}, [1, 2]]:
            self.assertIsNone(pc.load_result(write(bad)), bad)


class Commenting(unittest.TestCase):
    def test_posts_failure_with_mention_and_both_options(self):
        gh = FakeGitHub(pull())
        self.assertEqual(pc.run(gh, (5, [('my-tool', False), ('other', True)]), SHA), 'posted: failure comment')
        body = gh.comments[0]['body']
        self.assertIn('@alice-dev', body); self.assertIn('`my-tool`', body); self.assertNotIn('`other`', body)
        self.assertIn('https://github.com/OpenRootdev/toolindex', body); self.assertIn('toolindex.svg', body); self.assertIn('/recheck', body)

    def test_updates_instead_of_duplicating_then_marks_passed(self):
        gh = FakeGitHub(pull())
        pc.run(gh, (5, [('my-tool', False)]), SHA)
        self.assertEqual(pc.run(gh, (5, [('my-tool', False)]), SHA), 'unchanged: failure comment already up to date')
        self.assertEqual(pc.run(gh, (5, [('my-tool', True)]), SHA), 'updated: passed')
        self.assertEqual(len(gh.comments), 1); self.assertIn('prerequisite met', gh.comments[0]['body'])

    def test_silent_when_passing_first_time(self):
        gh = FakeGitHub(pull())
        self.assertEqual(pc.run(gh, (5, [('my-tool', True)]), SHA), 'nothing to do: check passed')
        self.assertFalse([c for c in gh.calls if c[0] != 'GET'])

    def test_refuses_mismatched_or_closed_pr(self):
        for p in (pull(sha='b' * 40), pull(state='closed')):
            gh = FakeGitHub(p)
            self.assertEqual(pc.run(gh, (5, [('my-tool', False)]), SHA), 'skipped: PR does not match the checked commit')
            self.assertFalse([c for c in gh.calls if c[0] != 'GET'])

    def test_ignores_marker_from_humans(self):
        human = {'id': 1, 'body': pc.MARKER + ' fake', 'user': {'login': 'mallory', 'type': 'User'}}
        gh = FakeGitHub(pull(), [human])
        self.assertEqual(pc.run(gh, (5, [('my-tool', False)]), SHA), 'posted: failure comment')
        self.assertEqual(human['body'], pc.MARKER + ' fake')


if __name__ == '__main__':
    unittest.main()
