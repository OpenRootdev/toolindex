import copy
import os
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import catalog as c

class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.entry=c.entries()[0]
        self.now=datetime(2026,10,10,12,tzinfo=c.UTC)
        self.badge=f'[![Listed in Harness Library]({c.SITE}badges/{self.entry["id"]}.svg)]({c.SITE}#{self.entry["id"]})'
    def test_seed_entries_valid(self):
        published,listed=len(c.checked_catalog()['listings']),len(c.entries())
        # Pull requests may add a listing before its maintainer review; main requires every listing reviewed.
        if os.environ.get('TOOLINDEX_ALLOW_PENDING')=='1':self.assertLessEqual(published,listed)
        else:self.assertEqual(published,listed)
    def test_install_and_manual_setup_are_required(self):
        for field in ['installation','manual_setup']:
            e=copy.deepcopy(self.entry);e.pop(field)
            with self.assertRaises(ValueError):c.validate_entry(e)
    def test_mixed_repo_needs_focused_distribution(self):
        e=copy.deepcopy(self.entry);e['distribution']['kind']='focused-repository'
        with self.assertRaisesRegex(ValueError,'Mixed'):c.validate_entry(e)
    def test_non_dict_distribution_raises_value_error(self):
        for bad_dist in ['service', '', None, 123, ['url']]:
            e=copy.deepcopy(self.entry);e['distribution']=bad_dist
            with self.assertRaisesRegex(ValueError,'Distribution'):c.validate_entry(e)
        e=copy.deepcopy(self.entry);e.pop('distribution')
        with self.assertRaisesRegex(ValueError,'Distribution'):c.validate_entry(e)
    def test_open_source_is_optional_but_boolean(self):
        e=copy.deepcopy(self.entry);e['open_source']=True;c.validate_entry(e)
        e['open_source']='yes'
        with self.assertRaisesRegex(ValueError,'open_source'):c.validate_entry(e)
    def test_language_is_optional_and_normalized(self):
        e=copy.deepcopy(self.entry);e['language']='Rust';c.validate_entry(e)
        e['language']='Blood';c.validate_entry(e)
        e['language']='Elixir';c.validate_entry(e)
        self.assertEqual(c.normalize_language('rs'),'Rust')
        self.assertEqual(c.normalize_language('c++'),'C++')
        self.assertEqual(c.normalize_language('asm'),'Assembly')
        self.assertEqual(c.language_meta('Rust')['icon'],'rust')
        self.assertEqual(c.language_meta('Elixir')['icon'],'code')
        for bad in [123,'','   ','Rust\nPython','x'*41]:
            e['language']=bad
            with self.assertRaises(ValueError):c.validate_entry(e)
    def test_published_catalog_supports_documented_language_filters(self):
        listings=c.checked_catalog()['listings']
        slugs={meta['slug'] for entry in listings if (meta:=c.language_meta(entry.get('language')))}
        for required_slug in ('typescript','rust','python'):
            self.assertIn(required_slug,slugs,f'No published listing carries language={required_slug!r}; language filter matches nothing')
    def test_cannot_award_review_or_boost_in_submission(self):
        for key in ['review','boost','verified','built_with_harneloop']:
            e=copy.deepcopy(self.entry);e[key]=True
            with self.assertRaises(ValueError):c.validate_entry(e)
    def test_media_needs_https_urls_and_alt_text(self):
        e=copy.deepcopy(self.entry);e['media']=[{'url':'https://example.com/demo.gif','alt':'Demo of the tool'}];c.validate_entry(e)
        e['media_layout']='carousel';c.validate_entry(e)
        e['media_layout']='grid';c.validate_entry(e)
        for bad_layout in ['slider',123]:
            e['media_layout']=bad_layout
            with self.assertRaises(ValueError):c.validate_entry(e)
        e.pop('media_layout')
        e['image']={'url':'https://example.com/logo.png','alt':'Logo','source':'https://example.com','in_header':True,'transparent':True}
        c.validate_entry(e)
        e['media']=[]
        c.validate_entry(e)
        for media in [[{'url':'http://example.com/a.gif','alt':'Demo'}],[{'url':'https://example.com/a.gif'}],[{'url':'https://example.com/a.gif','alt':'Demo','x':1}],[{'url':'https://example.com/a.gif','alt':'Demo'}]*7]:
            e['media']=media
            with self.assertRaises(ValueError):c.validate_entry(e)
    def test_unsafe_links_are_rejected(self):
        for url in ['javascript:alert(1)','http://example.com','https://user:secret@example.com','https://example.com/x\ny']:
            e=copy.deepcopy(self.entry);e['distribution']['url']=url
            with self.assertRaises(ValueError):c.validate_entry(e)
    def test_badge_needs_exact_image_backlink_and_top_placement(self):
        self.assertTrue(c.has_badge('# Name\n'+self.badge,self.entry['id']))
        self.assertFalse(c.has_badge(self.badge.replace('#'+self.entry['id'],'#other'),self.entry['id']))
        self.assertFalse(c.has_badge('\n'*31+self.badge,self.entry['id']))
        self.assertFalse(c.has_badge('```md\n'+self.badge+'\n```',self.entry['id']))
        self.assertFalse(c.has_badge('<!--'+self.badge+'-->',self.entry['id']))
        self.assertFalse(c.has_badge('<!--\n'+self.badge+'\n'*30+'-->',self.entry['id']))
        self.assertFalse(c.has_badge('<!--\n'+'comment\n'*32+'-->\n'+self.badge,self.entry['id']))
        self.assertFalse(c.has_badge('`'+self.badge+'`',self.entry['id']))
    def test_actual_html_badge_is_supported(self):
        slug=self.entry['id'];html=f'<p><a href="{c.SITE}#{slug}"><img src="{c.SITE}badges/{slug}.svg" alt="Listed in Harness Library"></a></p>'
        self.assertTrue(c.has_badge(html,slug))
        light_md=f'[![Listed in ToolIndex]({c.SITE}badges/{slug}-light.svg)]({c.SITE}tools/{slug}/)'
        light_html=f'<a href="{c.SITE}tools/{slug}/"><img src="{c.SITE}badges/{slug}-light.svg" alt="Listed in ToolIndex"></a>'
        self.assertTrue(c.has_badge(light_md,slug))
        self.assertTrue(c.has_badge(light_html,slug))
        self.assertIn('fill="#191716"',c.badge(slug,'dark'))
        self.assertIn('fill="#ffffff"',c.badge(slug,'light'))
    def test_owner_migration_preserves_legacy_badge_and_grant(self):
        slug=self.entry['id'];old='https://kaelux-labs.github.io/harness-library/'
        legacy=f'[![Listed in Harness Library]({old}badges/{slug}.svg)]({old}#{slug})'
        receipt={'grants':{}};fetch=lambda e:(legacy,e['repository']+'/blob/main/README.md')
        c.refresh([self.entry],receipt,self.now,fetch)
        original=receipt['grants'][slug]['expires_at']
        c.refresh([self.entry],receipt,self.now+timedelta(days=2),lambda e:(self.badge,e['repository']+'/blob/main/README.md'))
        self.assertEqual(receipt['grants'][slug]['expires_at'],original)
        self.assertTrue(c.active(receipt['grants'][slug],self.now+timedelta(days=2)))
    def test_boost_expires_at_exactly_14_days_and_does_not_renew(self):
        receipt={'grants':{}};fetch=lambda e:(self.badge,e['repository']+'/blob/main/README.md')
        c.refresh([self.entry],receipt,self.now,fetch);grant=receipt['grants'][self.entry['id']]
        self.assertTrue(c.active(grant,self.now));c.validate_grants(receipt['grants'])
        original=grant['expires_at'];end=self.now+timedelta(days=14)
        c.refresh([self.entry],receipt,end,fetch)
        self.assertFalse(c.active(grant,end));self.assertEqual(grant['expires_at'],original)
    def test_removing_and_readding_badge_does_not_reset_window(self):
        r={'grants':{}};fetch=lambda e:(self.badge,e['repository']+'/blob/main/README.md')
        c.refresh([self.entry],r,self.now,fetch);g=r['grants'][self.entry['id']];initial=g['granted_at']
        c.refresh([self.entry],r,self.now+timedelta(days=1),lambda e:('',e['repository']+'/blob/main/README.md'))
        self.assertFalse(c.active(g,self.now+timedelta(days=1)))
        c.refresh([self.entry],r,self.now+timedelta(days=2),fetch)
        self.assertEqual(g['granted_at'],initial);self.assertTrue(c.active(g,self.now+timedelta(days=2)))
    def test_stale_or_future_badge_check_cannot_rank_as_active(self):
        r={'grants':{}};c.refresh([self.entry],r,self.now,lambda e:(self.badge,e['repository']+'/blob/main/README.md'));g=r['grants'][self.entry['id']]
        self.assertFalse(c.active(g,self.now+timedelta(hours=49)));self.assertFalse(c.active(g,self.now-timedelta(seconds=1)))
        g['expires_at']=c.iso(self.now+timedelta(days=15))
        with self.assertRaises(ValueError):c.validate_grants(r['grants'])
    def test_network_failure_does_not_invent_a_badge(self):
        def fail(e):raise TimeoutError()
        receipt=c.refresh([self.entry],{'grants':{}},self.now,fail)
        self.assertEqual(receipt['grants'],{})

if __name__=='__main__':unittest.main()
