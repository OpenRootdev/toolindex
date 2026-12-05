import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import verify_sources as v


def entry(**over):
    e = {
        'id': 'demo', 'license': 'MIT', 'version': '0.1.2',
        'repository': 'https://github.com/someone/demo',
        'distribution': {'kind': 'package', 'url': 'https://pypi.org/project/demo/'},
        'installation': [{'title': 'Install', 'body': 'x', 'command': 'pip install demo'}],
    }
    e.update(over)
    return e


def fake(repo_license='MIT', pypi=None, tags=None, missing=()):
    pypi = pypi if pypi is not None else {'info': {'version': '0.1.2', 'license_expression': 'MIT'}, 'releases': {'0.1.1': [], '0.1.2': []}}

    def fetch(url):
        if any(m in url for m in missing):
            raise v.NotFound(url)
        if url.endswith('/tags?per_page=100'):
            return [{'name': t} for t in (tags or [])]
        if 'api.github.com' in url:
            return {'private': False, 'archived': False, 'license': {'spdx_id': repo_license}}
        return pypi
    return fetch


class VerifySourcesTests(unittest.TestCase):
    def test_matching_listing_passes(self):
        self.assertEqual(v.check(entry(), fake()), ([], []))

    def test_license_mismatch_fails(self):
        errors, _ = v.check(entry(license='Apache-2.0'), fake(repo_license='AGPL-3.0'))
        self.assertTrue(any('license' in e for e in errors))

    def test_compound_license_with_repo_license_passes(self):
        errors, _ = v.check(entry(license='AGPL-3.0-or-later OR Commercial'), fake(repo_license='AGPL-3.0'))
        self.assertEqual(errors, [])

    def test_unpublished_version_fails_and_old_version_warns(self):
        errors, _ = v.check(entry(version='9.9.9'), fake())
        self.assertTrue(any('not a published' in e for e in errors))
        errors, warnings = v.check(entry(version='0.1.1'), fake())
        self.assertEqual(errors, [])
        self.assertTrue(any('latest' in w for w in warnings))

    def test_missing_repo_and_package_fail(self):
        errors, _ = v.check(entry(), fake(missing=('api.github.com', 'pypi.org')))
        self.assertTrue(any('repository' in e for e in errors))
        self.assertTrue(any('not published' in e for e in errors))

    def test_install_command_naming_other_package_fails(self):
        e = entry(installation=[{'title': 't', 'body': 'b', 'command': 'pip install demo-evil'}])
        errors, _ = v.check(e, fake())
        self.assertTrue(any('installs demo-evil' in x for x in errors))

    def test_uvx_from_and_normalised_names(self):
        self.assertEqual(v.installed_packages('uvx --from Demo_Pkg demo-mcp'), [('pypi', 'Demo_Pkg')])
        self.assertTrue(v.same_package('pypi', 'Demo_Pkg', 'demo-pkg'))
        self.assertEqual(v.installed_packages('npx -y @scope/tool@1.2.0'), [('npm', '@scope/tool')])

    def test_repository_tag_version(self):
        e = entry(distribution={'kind': 'focused-repository', 'url': 'https://github.com/someone/demo'}, installation=[])
        self.assertEqual(v.check(e, fake(tags=['mcp-v0.1.2']))[1], [])
        self.assertTrue(v.check(e, fake(tags=['v0.0.9']))[1])


if __name__ == '__main__':
    unittest.main()
