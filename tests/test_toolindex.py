import copy
import sys
import tempfile
import shutil
import unittest
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import catalog as c
import check_pr_prereq as prereq
import recheck_prs as rp
import publishing as p
from site_config import FORM
from stage_cloudrun import stage


class ToolIndexTests(unittest.TestCase):
    def test_deployment_context_excludes_private_and_stale_output(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ('site', 'data', 'deploy', 'backend'):
                shutil.copytree(c.ROOT / name, root / name, ignore=shutil.ignore_patterns('node_modules'))
            (root / 'docs/internal').mkdir(parents=True)
            (root / 'docs/internal/private.json').write_text('private')
            (root / 'dist').mkdir()
            (root / 'dist/stale-secret.txt').write_text('private')
            target = stage(root)
            self.assertTrue((target / 'public/index.html').is_file())
            self.assertTrue((target / 'public/badges/toolindex.svg').is_file())
            self.assertTrue((target / 'public/badges/toolindex-light.svg').is_file())
            self.assertFalse((target / 'public/stale-secret.txt').exists())
            self.assertFalse((target / 'docs').exists())
            self.assertEqual({p.name for p in target.iterdir()}, {'public', 'Dockerfile', 'layout.html', 'backend'})
            self.assertFalse((target / 'backend/test').exists())
            self.assertFalse((target / 'backend/node_modules').exists())

    def test_hosted_submission_composes_a_tool_issue_without_unpublished_template(self):
        url = urlsplit(FORM)
        self.assertEqual(url.netloc, 'github.com')
        self.assertEqual(url.path, '/OpenRootdev/toolindex/issues/new')
        query = parse_qs(url.query)
        self.assertNotIn('template', query)
        self.assertIn('Logo or custom image (optional)', query['body'][0])
        self.assertIn('Do not include secrets.', query['body'][0])

    def test_api_with_non_github_source_and_no_image_is_valid(self):
        entry = copy.deepcopy(c.entries()[0])
        entry['type'] = 'API'
        entry['repository'] = 'https://example.org/docs'
        entry['distribution'] = dict(kind='api', url='https://example.org/api',
                                     label='API documentation', scope='Hosted API, account required',
                                     repository_has_extra_material=False)
        entry['license'] = 'Commercial service terms'
        entry['version'] = 'Rolling service'
        entry.pop('image', None)
        c.validate_entry(entry)
        entry.update(review=dict(built_with_harneloop=False), boost=None)
        html = p.listing(entry)
        self.assertIn('data-type="API"', html)
        self.assertNotIn('class="thumb', html)
        self.assertNotIn('tool-initials', html)
        self.assertNotIn('<img', html)
        self.assertIn('https://example.org/docs', html)

    def test_unsafe_optional_image_or_unknown_type_is_rejected(self):
        for url in ['javascript:alert(1)', 'data:image/svg+xml,x', 'assets/logos/../../x.svg',
                    'https://user:secret@example.org/logo.png']:
            entry = copy.deepcopy(c.entries()[0])
            entry['image'] = dict(url=url, alt='Logo', source='https://example.org/logo')
            with self.assertRaises(ValueError):
                c.validate_entry(entry)
        entry = copy.deepcopy(c.entries()[0]);entry['type'] = '<script>'
        with self.assertRaises(ValueError):
            c.validate_entry(entry)

    def test_toolindex_badge_and_all_previous_hosts_are_accepted(self):
        slug = c.entries()[0]['id']
        for site in [c.SITE, *c.LEGACY_SITES]:
            for name in ['Listed in ToolIndex', 'Listed in Harness Library']:
                for route in ['tools/', 'harnesses/']:
                    badge = f'[![{name}]({site}badges/{slug}.svg)]({site}{route}{slug}/)'
                    self.assertTrue(c.has_badge(badge, slug))

    def test_legacy_route_redirects_to_new_canonical_without_entering_sitemap(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory)
            catalog = c.checked_catalog()
            p.publish(c.ROOT, destination, catalog)
            for entry in catalog['listings']:
                html = (destination/'harnesses'/entry['id']/'index.html').read_text(encoding='utf-8')
                self.assertIn('https://toolindex.org/tools/'+entry['id']+'/', html)
                self.assertIn('noindex,follow', html)
            self.assertNotIn('/harnesses/', (destination/'sitemap.xml').read_text(encoding='utf-8'))
            home = (destination/'index.html').read_text(encoding='utf-8')
            self.assertIn('id="tool-type"', home)
            self.assertNotIn('@@', home)
            self.assertIn('https://github.com/OpenRootdev/toolindex/blob/main/docs/badge-program.md', home)

    def test_prerequisite_uses_public_repository_stargazers(self):
        from unittest.mock import patch

        first = 'https://api.github.com/repos/openrootdev/toolindex/stargazers?per_page=100'
        second = first + '&page=2'
        pages = [([{'login': 'someone-else'}], f'<{second}>; rel="next"'),
                 ([{'login': 'Private-Contributor'}], '')]
        with patch.object(prereq, '_gh_get_json', side_effect=pages) as fetch:
            self.assertTrue(prereq.user_starred('private-contributor'))
            self.assertEqual([call.args[0] for call in fetch.call_args_list], [first, second])
        with patch.object(prereq, '_gh_get_json', return_value=([], '')):
            self.assertFalse(prereq.user_starred('private-contributor'))

        # Unauthenticated 401 on /repos/.../stargazers falls back to /users/{login}/starred.
        from urllib.error import HTTPError
        user_url = 'https://api.github.com/users/public-contributor/starred?per_page=100'
        def fake_unauth(url, token='', opener=None):
            if '/stargazers' in url:
                raise HTTPError(url, 401, 'Unauthorized', {}, None)
            if url == user_url:
                return ([{'full_name': 'OpenRootdev/ToolIndex'}], '')
            return ([], '')
        with patch.object(prereq, '_gh_get_json', side_effect=fake_unauth):
            self.assertTrue(prereq.user_starred('public-contributor'))

        # check_entries fetches the stargazer list once across multiple candidate logins.
        entry = copy.deepcopy(c.entries()[0])
        entry['repository'] = 'https://github.com/other-owner/demo'
        with tempfile.TemporaryDirectory() as td:
            listing_path = Path(td) / f"{entry['id']}.json"
            listing_path.write_text(__import__('json').dumps(entry), encoding='utf-8')
            with patch.object(prereq, '_gh_get_json', side_effect=pages) as fetch:
                failures, _, results = prereq.check_entries(
                    [listing_path],
                    author='private-contributor',
                    now=c.parse_time('2026-12-16T12:00:00Z'),
                    badge_fn=lambda e: False,
                )
                self.assertEqual(failures, [])
                self.assertEqual(results[0]['method'], 'GitHub star (private-contributor)')
                self.assertEqual([call.args[0] for call in fetch.call_args_list], [first, second])

    def test_pr_prerequisite_and_cutoff_stop_new_static_14d_grants(self):
        entry = copy.deepcopy(c.entries()[0])
        slug = entry['id']
        generic_badge = '[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)'
        self.assertFalse(c.has_badge(generic_badge, slug))
        self.assertTrue(c.has_badge(generic_badge, slug, allow_generic=True))
        html_with_footer_badge = ('\n' * 40) + f'<footer><a href="https://toolindex.org/"><img src="https://toolindex.org/badges/toolindex-light.svg" alt="Listed in ToolIndex"></a></footer>'
        self.assertTrue(c.has_badge(html_with_footer_badge, slug, allow_generic=True, full_page=True))

        # Before cutoff: new badge still grants a 14-day static receipt; on/after cutoff it does not, while keeping grandfathered ones.
        pre_now = c.parse_time('2026-12-14T12:00:00Z')
        post_now = c.parse_time('2026-12-16T12:00:00Z')
        receipt = {'grants': {}}
        slug_badge = f'[![Listed in ToolIndex](https://toolindex.org/badges/{slug}.svg)](https://toolindex.org/tools/{slug}/)'
        out = c.refresh([entry], receipt, post_now, fetch=lambda e: (slug_badge, 'https://github.com/x/y'))
        self.assertEqual(out['grants'], {})

        receipt2 = {'grants': {}}
        c.refresh([entry], receipt2, pre_now, fetch=lambda e: (slug_badge, 'https://github.com/x/y'))
        self.assertIn(slug, receipt2['grants'])
        c.refresh([entry], receipt2, post_now, fetch=lambda e: (slug_badge, 'https://github.com/x/y'))
        self.assertTrue(c.active(receipt2['grants'][slug], post_now))

        with tempfile.TemporaryDirectory() as td:
            listing_path = Path(td) / f'{slug}.json'
            listing_path.write_text(__import__('json').dumps(entry), encoding='utf-8')
            failures_pre, _, _ = prereq.check_entries([listing_path], author='someone', now=pre_now, star_fn=lambda l, token='': False, badge_fn=lambda e: False)
            self.assertEqual(failures_pre, [])
            failures_none, _, _ = prereq.check_entries([listing_path], author='someone', now=post_now, star_fn=lambda l, token='': False, badge_fn=lambda e: False)
            self.assertEqual(len(failures_none), 1)
            opened_before = c.parse_time('2026-12-15T23:59:59Z')
            opened_at_cutoff = c.parse_time('2026-12-16T00:00:00Z')
            legacy, message, _ = prereq.check_entries(
                [listing_path], author='someone', now=post_now, submitted_at=opened_before,
                star_fn=lambda l, token='': False, badge_fn=lambda e: False,
            )
            self.assertEqual(legacy, [])
            self.assertIn('opened before', message)
            cutoff, _, _ = prereq.check_entries(
                [listing_path], author='someone', now=post_now, submitted_at=opened_at_cutoff,
                star_fn=lambda l, token='': False, badge_fn=lambda e: False,
            )
            self.assertEqual(len(cutoff), 1)
            failures_star, _, _ = prereq.check_entries([listing_path], author='someone', now=post_now, star_fn=lambda l, token='': l == 'someone', badge_fn=lambda e: False)
            self.assertEqual(failures_star, [])
            failures_badge, _, _ = prereq.check_entries([listing_path], author='someone', now=post_now, star_fn=lambda l, token='': False, badge_fn=lambda e: True)
            self.assertEqual(failures_badge, [])

            # Companion review PR opened by maintainer Ker102 cannot use Ker102's star to bypass third-party listings.
            third_party = copy.deepcopy(entry)
            third_party['repository'] = 'https://github.com/chcbz/kit'
            third_path = Path(td) / f'{slug}-third.json'
            third_path.write_text(__import__('json').dumps(third_party), encoding='utf-8')
            failures_bypass, _, _ = prereq.check_entries(
                [third_path],
                author='Ker102',
                now=post_now,
                star_fn=lambda l, token='': l.lower() == 'ker102',
                badge_fn=lambda e: False,
                commit_logins_fn=lambda p: ['chcbz', 'Ker102'],
            )
            self.assertEqual(len(failures_bypass), 1)

            # Preserved contributor commit login ('chcbz') or GitHub Pages owner ('faasss') DOES qualify.
            ok_contrib, _, _ = prereq.check_entries(
                [third_path],
                author='Ker102',
                now=post_now,
                star_fn=lambda l, token='': l.lower() == 'chcbz',
                badge_fn=lambda e: False,
                commit_logins_fn=lambda p: ['chcbz', 'Ker102'],
            )
            self.assertEqual(ok_contrib, [])

            gh_pages = copy.deepcopy(entry)
            gh_pages['repository'] = 'https://faasss.github.io/faasss/tools/'
            gh_pages_path = Path(td) / f'{slug}-pages.json'
            gh_pages_path.write_text(__import__('json').dumps(gh_pages), encoding='utf-8')
            ok_pages, _, res_pages = prereq.check_entries(
                [gh_pages_path],
                author='Ker102',
                now=post_now,
                star_fn=lambda l, token='': l.lower() == 'faasss',
                badge_fn=lambda e: False,
            )
            self.assertEqual(ok_pages, [])
            self.assertEqual(res_pages[0]['logins'], ['faasss'])

            # Own OpenRootdev / Ker102 tool can still use Ker102's star.
            own_entry = copy.deepcopy(entry)
            own_entry['repository'] = 'https://github.com/OpenRootdev/demo'
            own_path = Path(td) / f'{slug}-own.json'
            own_path.write_text(__import__('json').dumps(own_entry), encoding='utf-8')
            ok_own, _, _ = prereq.check_entries(
                [own_path],
                author='Ker102',
                now=post_now,
                star_fn=lambda l, token='': l.lower() == 'ker102',
                badge_fn=lambda e: False,
            )
            self.assertEqual(ok_own, [])

            # distribution.url + generic badge to tool page + clean visible backlink all count for PR prerequisite, ignoring code/comments.
            web_entry = copy.deepcopy(entry)
            web_entry['repository'] = 'https://example.org/app'
            web_entry['distribution']['url'] = 'https://app.example.org/download'
            self.assertTrue(prereq.page_has_badge(web_entry, fetch_page=lambda u: '<a href="https://toolindex.org/tools/demo/">Listed on ToolIndex</a>' if u == 'https://app.example.org/download' else ''))
            self.assertFalse(prereq.page_has_badge(web_entry, fetch_page=lambda u: '<!-- <a href="https://toolindex.org/">ToolIndex</a> -->'))
            self.assertTrue(c.has_badge(f'[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/tools/{slug}/)', slug, allow_generic=True))

    def test_pr_recheck_comment_watch_and_schedule_retrigger(self):
        import base64, json
        entry = copy.deepcopy(c.entries()[0])
        entry['id'] = 'recheck-demo'
        entry['repository'] = 'https://github.com/contrib/recheck-demo'
        b64 = base64.b64encode(json.dumps(entry).encode('utf-8')).decode('ascii')
        post_calls = []

        class FakeResp:
            def __init__(self, body=b'{}', status=200):
                self._b = body
                self.status = status
                self.headers = {}
            def read(self, n=-1):
                return self._b if n < 0 else self._b[:n]
            def __enter__(self): return self
            def __exit__(self, *a): return False

        def opener(req, timeout=15):
            url = req.full_url
            if req.get_method() == 'POST':
                post_calls.append(url)
                return FakeResp(b'', 201)
            if url.endswith('/pulls/42'):
                return FakeResp(json.dumps({'state': 'open', 'user': {'login': 'contrib'}, 'head': {'sha': 'abc123'}}).encode())
            if '/pulls?state=open' in url:
                return FakeResp(json.dumps([{'number': 42, 'user': {'login': 'contrib'}, 'head': {'sha': 'abc123'}}]).encode())
            if '/actions/workflows/check.yml/runs' in url:
                return FakeResp(json.dumps({'workflow_runs': [{'id': 9001, 'status': 'completed', 'conclusion': 'failure', 'created_at': '2026-12-16T01:00:00Z'}]}).encode())
            if '/pulls/42/files' in url:
                return FakeResp(json.dumps([{'filename': 'data/listings/recheck-demo.json', 'status': 'added'}]).encode())
            if '/pulls/42/commits' in url:
                return FakeResp(json.dumps([{'sha': 'abc123', 'author': {'login': 'contrib'}}]).encode())
            if '/contents/data/listings/recheck-demo.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': b64}).encode())
            raise AssertionError(f'Unexpected URL {url}')

        post_now = c.parse_time('2026-12-16T12:00:00Z')
        # 1. /recheck comment by unrelated stranger -> ignored; by author -> reruns failed job 9001.
        res_bad = rp.handle_comment('OpenRootdev/toolindex', 42, 'stranger', 'NONE', '/recheck', opener=opener)
        self.assertEqual(res_bad['action'], 'ignored')
        self.assertEqual(post_calls, [])
        res_ok = rp.handle_comment('OpenRootdev/toolindex', 42, 'contrib', 'NONE', 'fixed! /recheck', opener=opener)
        self.assertEqual(res_ok, {'action': 'rerun', 'pr': 42, 'run_id': 9001})
        self.assertEqual(post_calls, ['https://api.github.com/repos/OpenRootdev/toolindex/actions/runs/9001/rerun-failed-jobs'])

        # 2. watch event skips still-failing PRs and reruns only when prerequisite now passes.
        post_calls.clear()
        no_rerun = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex', sender='contrib', now=post_now, opener=opener,
            star_fn=lambda l, token='': False, badge_fn=lambda e: False,
        )
        self.assertEqual(no_rerun, [])
        self.assertEqual(post_calls, [])

        did_rerun = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex', sender='contrib', now=post_now, opener=opener,
            star_fn=lambda l, token='': l == 'contrib', badge_fn=lambda e: False,
        )
        self.assertEqual(did_rerun, [{'action': 'rerun', 'pr': 42, 'run_id': 9001}])
        self.assertEqual(len(post_calls), 1)

        # 3. Scheduled sweep catches external site badge/backlink updates without new commits.
        post_calls.clear()
        sched_rerun = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex', now=post_now, opener=opener,
            star_fn=lambda l, token='': False, badge_fn=lambda e: True,
        )
        self.assertEqual(sched_rerun, [{'action': 'rerun', 'pr': 42, 'run_id': 9001}])
        self.assertEqual(len(post_calls), 1)

    def test_recheck_skips_malformed_listing_and_continues_sweep(self):
        import base64, json
        good = copy.deepcopy(c.entries()[0])
        good['id'] = 'good-listing'
        good['repository'] = 'https://github.com/contrib/good-listing'
        bad = copy.deepcopy(good)
        bad['id'] = 'bad-listing'
        bad['distribution'] = 'service'
        bad['manual_setup'] = 'none'
        bad_b64 = base64.b64encode(json.dumps(bad).encode('utf-8')).decode('ascii')
        good_b64 = base64.b64encode(json.dumps(good).encode('utf-8')).decode('ascii')
        post_calls = []

        class FakeResp:
            def __init__(self, body=b'{}', status=200):
                self._b = body
                self.status = status
                self.headers = {}
            def read(self, n=-1):
                return self._b if n < 0 else self._b[:n]
            def __enter__(self): return self
            def __exit__(self, *a): return False

        def opener(req, timeout=15):
            url = req.full_url
            if req.get_method() == 'POST':
                post_calls.append(url)
                return FakeResp(b'', 201)
            if '/pulls?state=open' in url:
                return FakeResp(json.dumps([
                    {'number': 42, 'user': {'login': 'bad-contrib'}, 'head': {'sha': 'a' * 40}},
                    {'number': 43, 'user': {'login': 'contrib'}, 'head': {'sha': 'b' * 40}},
                ]).encode())
            if '/actions/workflows/check.yml/runs' in url:
                sha = parse_qs(urlsplit(url).query)['head_sha'][0]
                run_id = 9001 if sha == 'a' * 40 else 9002
                return FakeResp(json.dumps({'workflow_runs': [
                    {'id': run_id, 'status': 'completed', 'conclusion': 'failure', 'created_at': '2026-12-16T01:00:00Z'},
                ]}).encode())
            if '/pulls/42/files' in url:
                return FakeResp(json.dumps([{'filename': 'data/listings/bad-listing.json', 'status': 'added'}]).encode())
            if '/pulls/43/files' in url:
                return FakeResp(json.dumps([{'filename': 'data/listings/good-listing.json', 'status': 'added'}]).encode())
            if '/pulls/42/commits' in url:
                return FakeResp(json.dumps([{'sha': 'a' * 40, 'author': {'login': 'bad-contrib'}}]).encode())
            if '/pulls/43/commits' in url:
                return FakeResp(json.dumps([{'sha': 'b' * 40, 'author': {'login': 'contrib'}}]).encode())
            if '/contents/data/listings/bad-listing.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': bad_b64}).encode())
            if '/contents/data/listings/good-listing.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': good_b64}).encode())
            raise AssertionError(f'Unexpected URL {url}')

        reruns = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex', sender='contrib', now=c.parse_time('2026-12-16T12:00:00Z'), opener=opener,
            star_fn=lambda l, token='': l == 'contrib', badge_fn=lambda e: False,
        )
        self.assertEqual(reruns, [{'action': 'rerun', 'pr': 43, 'run_id': 9002}])
        self.assertEqual(post_calls, ['https://api.github.com/repos/OpenRootdev/toolindex/actions/runs/9002/rerun-failed-jobs'])
        bad_items, _ = prereq.pr_entries_from_api('OpenRootdev/toolindex', 42, 'a' * 40, opener=opener)
        self.assertEqual(bad_items, [])

    def test_trusted_api_prereq_isolates_stargazers_token_and_updates_status_and_comment(self):
        import base64, json
        sha = 'a' * 40
        entry = copy.deepcopy(c.entries()[0])
        entry['id'] = 'private-tool'
        entry['repository'] = 'https://github.com/private-dev/private-tool'
        b64 = base64.b64encode(json.dumps(entry).encode('utf-8')).decode('ascii')
        requests_seen = []
        status_posts = []
        comment_patches = []

        class FakeResp:
            def __init__(self, body=b'{}', status=200):
                self._b = body
                self.status = status
                self.headers = {}
            def read(self, n=-1):
                return self._b if n < 0 else self._b[:n]
            def __enter__(self): return self
            def __exit__(self, *a): return False

        def opener(req, timeout=15):
            url = req.full_url
            auth = req.get_header('Authorization') or ''
            requests_seen.append((req.get_method(), url, auth))
            # Guard: STARGAZERS_TOKEN must NEVER leave the stargazers endpoint.
            if 'SG_SECRET' in auth:
                self.assertTrue(prereq.STARGAZERS_URL_RE.fullmatch(url), f'STARGAZERS_TOKEN leaked to {url}')
            if req.get_method() == 'POST' and url.endswith(f'/statuses/{sha}'):
                status_posts.append(json.loads(req.data.decode('utf-8')))
                return FakeResp(b'{}', 201)
            if req.get_method() == 'PATCH' and '/issues/comments/777' in url:
                comment_patches.append(json.loads(req.data.decode('utf-8')))
                return FakeResp(b'{}', 200)
            if '/stargazers' in url:
                return FakeResp(json.dumps([{'login': 'Private-Dev'}]).encode())
            if url.endswith('/pulls/99'):
                return FakeResp(json.dumps({
                    'number': 99, 'state': 'open', 'created_at': '2026-12-16T01:00:00Z',
                    'user': {'login': 'private-dev'}, 'head': {'sha': sha},
                }).encode())
            if '/pulls?state=open' in url:
                return FakeResp(json.dumps([{
                    'number': 99, 'state': 'open', 'created_at': '2026-12-16T01:00:00Z',
                    'user': {'login': 'private-dev'}, 'head': {'sha': sha},
                }]).encode())
            if url.endswith(f'/commits/{sha}/status'):
                return FakeResp(json.dumps({'statuses': [{'context': prereq.STATUS_CONTEXT, 'state': 'failure'}]}).encode())
            if '/actions/workflows/check.yml/runs' in url:
                return FakeResp(json.dumps({'workflow_runs': []}).encode())
            if '/pulls/99/files' in url:
                return FakeResp(json.dumps([{'filename': 'data/listings/private-tool.json', 'status': 'added'}]).encode())
            if '/pulls/99/commits' in url:
                return FakeResp(json.dumps([{'sha': sha, 'author': {'login': 'private-dev'}}]).encode())
            if '/contents/data/listings/private-tool.json' in url:
                return FakeResp(json.dumps({'encoding': 'base64', 'content': b64}).encode())
            if '/issues/99/comments' in url:
                return FakeResp(json.dumps([{
                    'id': 777,
                    'body': '<!-- toolindex-prereq-check -->\n### One more step before review',
                    'user': {'login': 'openroot-review[bot]', 'type': 'Bot'},
                }]).encode())
            raise AssertionError(f'Unexpected URL {url}')

        post_now = c.parse_time('2026-12-16T12:00:00Z')
        actions = rp.handle_watch_or_schedule(
            'OpenRootdev/toolindex',
            sender='private-dev',
            now=post_now,
            token='GH_TOKEN',
            stargazers_token='SG_SECRET',
            comment_token='APP_TOKEN',
            bot_login='openroot-review[bot]',
            post_status=True,
            opener=opener,
            badge_fn=lambda e: False,
        )
        self.assertEqual(actions, [{'action': 'status_success', 'pr': 99}])
        self.assertEqual(len(status_posts), 1)
        self.assertEqual(status_posts[0]['state'], 'success')
        self.assertEqual(status_posts[0]['context'], 'Submission prerequisite')
        self.assertEqual(len(comment_patches), 1)
        self.assertIn('Submission prerequisite met', comment_patches[0]['body'])
        # Confirm workflow files never expose STARGAZERS_TOKEN to fork-code workflows.
        wf = c.ROOT / '.github/workflows'
        self.assertNotIn('STARGAZERS_TOKEN', (wf / 'check.yml').read_text(encoding='utf-8'))
        for name in ('prereq.yml', 'recheck.yml'):
            text = (wf / name).read_text(encoding='utf-8')
            self.assertIn('ref: main', text)
            self.assertIn('persist-credentials: false', text)
            self.assertNotIn('pull_request_target', text)

    def test_pr_changelog_and_terminal_vs_code_blocks(self):
        entry = copy.deepcopy(c.entries()[0])
        entry['installation'] = [
            {'title': 'Run CLI', 'body': 'Install via npx.', 'command': 'npx demo-tool --help'},
            {'title': 'Configure MCP', 'body': 'Paste JSON config.', 'code': '{"mcpServers":{"demo":{"url":"https://demo.test/mcp"}}}', 'language': 'json'}
        ]
        entry['changelog'] = [
            {'date': '2026-12-24', 'type': 'new', 'version': 'v1.2.0', 'title': 'Dark mode is live', 'body': 'Added dark mode and faster CLI startup.'}
        ]
        c.validate_entry(entry)
        entry['review'] = dict(status='setup-reviewed', reviewed_at='2026-12-24', evidence='Checked setup.', url=entry['repository'], built_with_harneloop=False)
        html = p.detail(entry)
        self.assertIn('class="codebox is-terminal"', html)
        self.assertIn('class="codebox is-code"', html)
        self.assertIn('copy-icon-btn', html)
        self.assertIn('JSON', html)
        self.assertIn('class="aside-section changelog-aside"', html)
        self.assertIn('Dark mode is live', html)
        self.assertNotIn('<h3>Setup reviewed</h3>', html)
        md = p.markdown_entry(entry)
        self.assertIn('## Changelog', md)
        self.assertIn('Dark mode is live', md)


if __name__ == '__main__':
    unittest.main()
