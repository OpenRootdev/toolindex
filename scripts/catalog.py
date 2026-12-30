"""Validate community metadata, verify opt-in badges and build the static directory."""
from __future__ import annotations
import argparse
import base64
import json
import re
import shutil
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, quote
from urllib.request import Request, urlopen
import os

ROOT = Path(__file__).resolve().parents[1]
from site_config import SITE, TOOL_TYPES, LEGACY_SITES
CATEGORIES = ['Creative', '3D & Blender', 'Coding', 'Research', 'Data', 'Operations', 'Other']
KNOWN_LANGUAGES = [
    ('rust', 'Rust', 'rust', ('rust', 'rs', 'rustlang')),
    ('cpp', 'C++', 'cpp', ('c++', 'cpp', 'cxx', 'cplusplus', 'c plus plus')),
    ('c', 'C', 'c', ('c', 'clang', 'c99', 'c11', 'c17', 'c23')),
    ('assembly', 'Assembly', 'assembly', ('assembly', 'asm', 'x86', 'x86_64', 'x86-64', 'arm64', 'aarch64', 'nasm', 'masm', 'gas')),
    ('blood', 'Blood', 'blood', ('blood', 'blood-lang', 'bloodlang')),
    ('python', 'Python', 'python', ('python', 'py', 'python3')),
    ('typescript', 'TypeScript', 'typescript', ('typescript', 'ts')),
    ('javascript', 'JavaScript', 'javascript', ('javascript', 'js', 'node', 'nodejs', 'node.js', 'ecmascript')),
    ('go', 'Go', 'go', ('go', 'golang')),
    ('zig', 'Zig', 'zig', ('zig', 'ziglang')),
    ('shell', 'Shell', 'shell', ('shell', 'bash', 'sh', 'zsh', 'fish', 'powershell', 'pwsh')),
]
_LANG_BY_ALIAS = {alias: (slug, label, icon) for slug, label, icon, aliases in KNOWN_LANGUAGES for alias in aliases}
_VALID_LANG = re.compile(r'[A-Za-z0-9][A-Za-z0-9_+.#/ -]{0,39}\Z')

def normalize_language(value):
    if not isinstance(value, str):
        raise ValueError('language must be short text (for example Rust, Python, TypeScript, C++, Assembly or Blood)')
    if any(ch in '\r\n\t' for ch in value):
        raise ValueError('language must be a single line (no newlines or tabs)')
    cleaned = re.sub(r' +', ' ', value).strip()
    if not cleaned or not _VALID_LANG.fullmatch(cleaned):
        raise ValueError('language must be 1-40 characters (letters, digits, +, #, ., /, -)')
    hit = _LANG_BY_ALIAS.get(cleaned.lower())
    return hit[1] if hit else cleaned

def language_meta(value):
    if not value or not isinstance(value, str) or not value.strip():
        return None
    label = normalize_language(value)
    hit = _LANG_BY_ALIAS.get(label.lower())
    if hit:
        return {'slug': hit[0], 'label': hit[1], 'icon': hit[2]}
    lc = label.lower()
    if lc == 'c#':
        slug = 'csharp'
    elif lc == 'f#':
        slug = 'fsharp'
    else:
        slug = re.sub(r'[^a-z0-9]+', '-', lc).strip('-')
    return {'slug': slug, 'label': label, 'icon': 'code'}

REPO = re.compile(r'https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)\Z')
SLUG = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*\Z')
UTC = timezone.utc
CHANGELOG_TYPES = {'new', 'improved', 'fixed', 'breaking', 'announcement'}

def load(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))

def save(path, value):
    path = Path(path)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)

def https(value):
    if not isinstance(value, str):
        raise ValueError('URL must be text')
    p = urlparse(value)
    if p.scheme != 'https' or not p.hostname or p.username or p.password or any(c.isspace() for c in value):
        raise ValueError('Use a public HTTPS URL without credentials')
    return value

def text(value, field):
    if not isinstance(value, str) or not value.strip() or len(value) > 5000:
        raise ValueError(f'{field} needs nonempty text (max 5000 characters)')

def validate_entry(e):
    allowed = {'schema_version','id','name','summary','category','language','repository','license','version','distribution','installation','manual_setup','notes','contents','harneloop','documentation','type','image','media','media_layout','open_source','changelog'}
    if not isinstance(e, dict) or set(e) - allowed:
        raise ValueError('Unknown listing fields; review/boost labels are maintainer-owned')
    if e.get('schema_version') != 1 or not SLUG.fullmatch(e.get('id','')):
        raise ValueError('Use schema_version 1 and a lowercase slug')
    for field in ['name','summary','license','version']:
        text(e.get(field), field)
    if 'open_source' in e and not isinstance(e['open_source'], bool):
        raise ValueError('open_source must be true or false')
    if 'language' in e:
        normalize_language(e['language'])
    if e.get('category') not in CATEGORIES:
        raise ValueError('Unknown category')
    https(e.get('repository'))
    if e.get('type', 'Harness') not in TOOL_TYPES:
        raise ValueError('Unknown tool type')
    if 'image' in e:
        image = e['image']
        if not isinstance(image, dict) or not {'url','alt','source'} <= set(image) or set(image) - {'url','alt','source','in_header','transparent'}:
            raise ValueError('Optional image needs url, alt and source')
        for bkey in ('in_header', 'transparent'):
            if bkey in image and not isinstance(image[bkey], bool):
                raise ValueError(f'image.{bkey} must be true or false')
        text(image['alt'], 'image alt text')
        https(image['source'])
        url = image['url']
        if isinstance(url, str) and url.startswith('assets/logos/'):
            if not re.fullmatch(r'assets/logos/[a-z0-9][a-z0-9.-]*\.(?:png|webp|jpg|svg)', url):
                raise ValueError('Invalid local logo path')
        else:
            https(url)
    if 'media_layout' in e and e['media_layout'] not in {'grid', 'carousel'}:
        raise ValueError('media_layout must be grid or carousel')
    if 'media' in e:
        media = e['media']
        if not isinstance(media, list) or not 1 <= len(media) <= 6:
            raise ValueError('Optional media is a list of 1 to 6 screenshots or demo GIFs')
        for item in media:
            if not isinstance(item, dict) or set(item) != {'url','alt'}:
                raise ValueError('Each media item needs url and alt')
            https(item['url'])
            text(item['alt'], 'media alt text')
    d = e.get('distribution')
    if not isinstance(d, dict):
        raise ValueError('Distribution must be an object')
    if set(d) - {'kind','url','label','scope','repository_has_extra_material','branch'}:
        raise ValueError('Unknown distribution fields')
    if d.get('kind') not in {'package','dedicated-branch','focused-repository','service','api'}:
        raise ValueError('Declare a package, dedicated branch, focused repository, service or API')
    if not isinstance(d.get('repository_has_extra_material'), bool):
        raise ValueError('Declare whether the repository has extra material')
    if d['repository_has_extra_material'] and d['kind'] == 'focused-repository':
        raise ValueError('Mixed repositories require a package or dedicated branch')
    https(d.get('url'))
    text(d.get('label'), 'distribution label')
    text(d.get('scope'), 'distribution scope')
    if d['kind'] == 'dedicated-branch':
        text(d.get('branch'), 'dedicated branch')
        if d['url'] != e['repository'] + '/tree/' + quote(d['branch'], safe='/'):
            raise ValueError('Dedicated branch URL must match the declared source branch')
    if not isinstance(e.get('installation'), list) or not e['installation']:
        raise ValueError('Clear installation instructions are required')
    for step in e['installation']:
        if not isinstance(step, dict) or set(step) - {'title','body','command','code','language','block_type','url','label'}:
            raise ValueError('Invalid install step')
        text(step.get('title'), 'step title')
        text(step.get('body'), 'step body')
        if 'command' in step:
            text(step['command'], 'install command')
        if 'code' in step:
            text(step['code'], 'install code')
        if 'language' in step:
            if not isinstance(step['language'], str) or not re.fullmatch(r'[A-Za-z0-9_+#.-]{1,24}', step['language'].strip()):
                raise ValueError('step language must be a short label like json, toml, python or bash')
        if 'block_type' in step and step['block_type'] not in {'terminal', 'code'}:
            raise ValueError('step block_type must be terminal or code')
        if 'url' in step:
            https(step['url'])
            text(step.get('label'), 'step link label')
    if 'changelog' in e:
        cl = e['changelog']
        if not isinstance(cl, list) or len(cl) > 50:
            raise ValueError('Optional changelog must be a list of up to 50 entries')
        for item in cl:
            if not isinstance(item, dict) or set(item) - {'date','type','title','body','version'} or not {'date','title','body'} <= set(item):
                raise ValueError('Each changelog entry needs date, title and body (optional type and version)')
            if not isinstance(item['date'], str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', item['date'].strip()):
                raise ValueError('Changelog entry date must use YYYY-MM-DD')
            if item.get('type', 'new') not in {'new','improved','fixed','breaking','announcement'}:
                raise ValueError('Changelog entry type must be new, improved, fixed, breaking or announcement')
            text(item['title'], 'changelog title')
            if len(item['title'].strip()) > 120:
                raise ValueError('Changelog title must be at most 120 characters')
            text(item['body'], 'changelog body')
            if 'version' in item and item['version']:
                text(item['version'], 'changelog version')
                if len(item['version'].strip()) > 40:
                    raise ValueError('Changelog version must be at most 40 characters')
    for field in ['manual_setup','notes']:
        if not isinstance(e.get(field), list):
            raise ValueError(f'{field} must be a list (use [] for none)')
        for value in e[field]:
            text(value, field)
    if 'documentation' in e:
        https(e['documentation'])
    if 'contents' in e:
        c = e['contents']
        if not isinstance(c, dict) or set(c) - {'skills','references','renderers','files','mcp_tools','tools'}:
            raise ValueError('Invalid optional component counts')
        for key, value in c.items():
            if key == 'tools':
                if not isinstance(value, list):
                    raise ValueError('tools must be a list')
                for item in value: text(item, 'tool')
            elif not isinstance(value, int) or isinstance(value, bool) or value < 0:
                raise ValueError('Component counts must be nonnegative integers')
    if 'harneloop' in e:
        if not isinstance(e['harneloop'], dict) or set(e['harneloop']) != {'url','detail'}:
            raise ValueError('Harneloop attribution needs url and detail')
        https(e['harneloop']['url'])
        text(e['harneloop']['detail'], 'Harneloop attribution')
    return e

def entries(root=ROOT):
    out=[]
    for file in sorted((root / 'data/listings').glob('*.json')):
        e=validate_entry(load(file))
        if file.stem != e['id']:
            raise ValueError('Filename must match listing id')
        out.append(e)
    if len({e['id'] for e in out}) != len(out):
        raise ValueError('Duplicate ids')
    return out

def parse_time(value):
    date=datetime.fromisoformat(value.replace('Z','+00:00'))
    if date.tzinfo is None: raise ValueError('Boost timestamps require a timezone')
    return date.astimezone(UTC)

def iso(date):
    return date.astimezone(UTC).isoformat(timespec='seconds').replace('+00:00','Z')

def active(grant, now):
    if not grant or grant.get('badge_present') is not True: return False
    start,end,checked=(parse_time(grant[k]) for k in ['granted_at','expires_at','last_checked_at'])
    if end-start != timedelta(days=14): raise ValueError('Boost must last exactly 14 days')
    return start <= now < end and timedelta(0) <= now-checked <= timedelta(hours=48)

def validate_grants(grants):
    for grant in grants.values():
        if set(grant) != {'granted_at','expires_at','last_checked_at','badge_present','readme_url'}:
            raise ValueError('Invalid boost receipt')
        start,end,checked=(parse_time(grant[k]) for k in ['granted_at','expires_at','last_checked_at'])
        if end-start != timedelta(days=14) or checked < start:
            raise ValueError('Invalid 14-day boost timestamps')
        if not isinstance(grant['badge_present'],bool): raise ValueError('Badge presence must be boolean')
        https(grant['readme_url'])

class BadgeHTML(HTMLParser):
    def __init__(self, target, badge):
        super().__init__();self.target=target;self.badge=badge;self.link=False;self.found=False
    def handle_starttag(self, tag, attrs):
        attrs=dict(attrs)
        if tag=='a': self.link=attrs.get('href')==self.target
        if tag=='img' and self.link and attrs.get('src')==self.badge and attrs.get('alt','').lower() in {'listed in toolindex','listed in harness library'}: self.found=True
    def handle_endtag(self, tag):
        if tag=='a': self.link=False

def sanitize_head(readme, full_page=False):
    # Read only first 30 lines for READMEs (or full page for HTML websites), ignore comments/fenced examples. Never execute content.
    lines=readme.splitlines() if full_page else readme.splitlines()[:30]
    head='\n'.join(lines)
    head=re.sub(r'<!--.*?(?:-->|$)','',head,flags=re.S)
    head=re.sub(r'<(script|style|template|noscript|textarea|code|pre)\b[\s\S]*?(?:</\1\s*>|$)','',head,flags=re.I)
    clean=[];fenced=False
    for line in head.splitlines():
        if line.lstrip().startswith(('```','~~~')): fenced=not fenced;continue
        if not fenced and (full_page or not line.startswith(('    ','\t'))): clean.append(line)
    head='\n'.join(clean)
    return re.sub(r'`+[^`]*`+','',head)

def has_badge(readme, slug, allow_generic=False, full_page=False):
    head=sanitize_head(readme,full_page=full_page)
    # Preserve existing grants across the organization migration. Both dark ({slug}.svg) and light ({slug}-light.svg) badges qualify.
    sites=[SITE,*LEGACY_SITES]
    pairs=[(site+'badges/'+slug+suffix+'.svg',target) for site in sites for suffix in ('','-light')
           for target in [site+'#'+slug,site+'tools/'+slug+'/',site+'harnesses/'+slug+'/']]
    if allow_generic:
        pairs.extend((SITE+'badges/'+badge_id+suffix+'.svg',target)
                     for badge_id in ('toolindex',slug) for suffix in ('','-light')
                     for target in (SITE,SITE.rstrip('/'),SITE+'tools/'+slug+'/'))
    for badge,target in pairs:
        if any('[!['+name+']('+badge+')]('+target+')' in head for name in ['Listed in ToolIndex','Listed in Harness Library']): return True
        parser=BadgeHTML(target,badge);parser.feed(head)
        if parser.found: return True
    return False

class BacklinkHTML(HTMLParser):
    def __init__(self, prefix):
        super().__init__();self.prefix=prefix;self.found=False
    def handle_starttag(self, tag, attrs):
        if tag!='a' or self.found: return
        href=dict(attrs).get('href','')
        if href==self.prefix or href.startswith(self.prefix+'/'): self.found=True

def has_backlink(text_body, slug='', full_page=False):
    head=sanitize_head(text_body,full_page=full_page)
    base=SITE.rstrip('/')
    if re.search(r'\]\(\s*' + re.escape(base) + r'(?:/[^\s)]*)?\s*(?:"[^"]*")?\s*\)', head):
        return True
    parser=BacklinkHTML(base);parser.feed(head)
    if parser.found: return True
    return has_badge(text_body, slug, allow_generic=True, full_page=full_page) if slug else False

CUTOFF_AT=datetime(2026,12,16,0,0,0,tzinfo=UTC)

def readme(e):
    match=REPO.fullmatch(e['repository'])
    if not match:
        raise ValueError('Automatic badge verification currently supports GitHub sources only')
    url=f'https://api.github.com/repos/{match[1]}/{match[2]}/readme'
    headers={'Accept':'application/vnd.github+json','User-Agent':'ToolIndex-badge-check'}
    if os.environ.get('GITHUB_TOKEN'): headers['Authorization']='Bearer '+os.environ['GITHUB_TOKEN']
    with urlopen(Request(url,headers=headers),timeout=20) as response:
        data=response.read(1_000_001)
    if len(data)>1_000_000: raise ValueError('README response too large')
    payload=json.loads(data)
    if payload.get('encoding')!='base64': raise ValueError('Unsupported README encoding')
    return base64.b64decode(payload['content']).decode('utf-8'),payload['html_url']

def refresh(listings, receipt, now, fetch=readme):
    grants=receipt.setdefault('grants',{})
    for e in listings:
        try: content,url=fetch(e)
        except Exception as error:
            print(f"Badge check unavailable for {e['id']}: {type(error).__name__}");continue
        present=has_badge(content,e['id']);grant=grants.get(e['id'])
        if present and not grant and now < CUTOFF_AT:
            grant={'granted_at':iso(now),'expires_at':iso(now+timedelta(days=14))};grants[e['id']]=grant
        if grant:
            grant.update(badge_present=present,last_checked_at=iso(now),readme_url=url)
        print(f"{e['id']}: badge {'present' if present else 'absent'}")
    return receipt

def checked_catalog(root=ROOT, now=None):
    now=now or datetime.now(UTC);listing=entries(root);reviews=load(root/'data/reviews.json')['reviews'];grants=load(root/'data/boosts.json')['grants']
    validate_grants(grants)
    ids={e['id'] for e in listing}
    if set(reviews)-ids or set(grants)-ids: raise ValueError('Review/boost references an unknown listing')
    for slug,r in reviews.items():
        if r.get('status') not in {'setup-reviewed','artifact-checked'}: raise ValueError('Unknown review status')
        text(r.get('evidence'),'review evidence');https(r.get('url'))
        datetime.strptime(r['reviewed_at'],'%Y-%m-%d')
        if not isinstance(r.get('built_with_harneloop'),bool): raise ValueError('Attribution review must be boolean')
    result=[]
    for e in listing:
        review=reviews.get(e['id'])
        if not review: continue # Only approved listings are published.
        if review['built_with_harneloop'] and 'harneloop' not in e: raise ValueError('Approved attribution needs a source')
        boost=grants.get(e['id']);is_active=active(boost,now)
        if e.get('image',{}).get('url','').startswith('assets/logos/') and not (root/'site'/e['image']['url']).is_file():
            raise ValueError('Declared local logo is missing')
        lang_norm = normalize_language(e['language']) if e.get('language') else None
        row = {**e,'type':e.get('type','Harness'),'url':SITE+'tools/'+e['id']+'/','review':review,'boost':boost if is_active else None}
        if lang_norm:
            row['language'] = lang_norm
        result.append(row)
    result.sort(key=lambda e:(not bool(e['boost']),e['name'].casefold()))
    return {'generated_at':iso(now),'categories':CATEGORIES,'listings':result}

def badge(slug, variant='dark'):
    logo = '<g transform="translate(8,4) scale(0.42)" fill="{fg}"><path d="M41 10 46 15V46H15L10 41H41Z"/><path d="M5 2H35C36.66 2 38 3.34 38 5V35C38 36.66 36.66 38 35 38H5C3.34 38 2 36.66 2 35V5C2 3.34 3.34 2 5 2ZM9 11 18 20 9 29H15L24 20L15 11ZM22 26V30H32V26Z"/></g>'
    if variant == 'light':
        return '<svg xmlns="http://www.w3.org/2000/svg" width="218" height="28" role="img" aria-label="Listed in ToolIndex"><title>Listed in ToolIndex</title><rect x=".75" y=".75" width="216.5" height="26.5" rx="4" fill="#ffffff" stroke="#191716" stroke-width="1.5"/>' + logo.format(fg='#191716') + '<text x="36" y="18" fill="#191716" font-family="ui-monospace,SFMono-Regular,Menlo,Arial,sans-serif" font-size="11.5" font-weight="700" letter-spacing=".3">Listed in ToolIndex</text></svg>'
    return '<svg xmlns="http://www.w3.org/2000/svg" width="218" height="28" role="img" aria-label="Listed in ToolIndex"><title>Listed in ToolIndex</title><rect width="218" height="28" rx="4" fill="#191716"/>' + logo.format(fg='#ffffff') + '<text x="36" y="18" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,Arial,sans-serif" font-size="11.5" font-weight="700" letter-spacing=".3">Listed in ToolIndex</text></svg>'

def checked_platform_changelog(root=ROOT):
    path=root/'data/changelog.json'
    if not path.is_file(): return []
    items=load(path)
    if not isinstance(items,list): raise ValueError('data/changelog.json must be a list')
    seen=set(); out=[]
    for item in items:
        if not isinstance(item,dict): raise ValueError('Platform changelog item must be an object')
        text(item.get('id'),'platform changelog id')
        cid=item['id']
        if cid in seen: raise ValueError(f'Duplicate platform changelog id: {cid}')
        seen.add(cid)
        text(item.get('date'),'platform changelog date')
        datetime.strptime(item['date'],'%Y-%m-%d')
        ctype=item.get('type','new')
        if ctype not in CHANGELOG_TYPES: raise ValueError(f'Unknown platform changelog type: {ctype}')
        text(item.get('title'),'platform changelog title')
        text(item.get('body'),'platform changelog body')
        if 'version' in item and item['version']: text(item['version'],'platform changelog version')
        if 'url' in item and item['url']: https(item['url'])
        out.append(item)
    return out

def build(root=ROOT):
    catalog=checked_catalog(root);platform_changelog=checked_platform_changelog(root);destination=root/'dist';destination.mkdir(exist_ok=True)
    for source in (root/'site').rglob('*'):
        if source.is_file() and source != root/'site/layout.html':
            target=destination/source.relative_to(root/'site');target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,target)
    save(destination/'catalog.json',catalog)
    save(destination/'changelog.json',platform_changelog)
    (destination/'badges').mkdir(exist_ok=True)
    (destination/'badges'/'toolindex.svg').write_text(badge('toolindex','dark'),encoding='utf-8')
    (destination/'badges'/'toolindex-light.svg').write_text(badge('toolindex','light'),encoding='utf-8')
    for e in catalog['listings']:
        (destination/'badges'/f"{e['id']}.svg").write_text(badge(e['id'],'dark'),encoding='utf-8')
        (destination/'badges'/f"{e['id']}-light.svg").write_text(badge(e['id'],'light'),encoding='utf-8')
    from publishing import publish
    publish(root,destination,catalog)
    (destination/'.nojekyll').touch()
    print(f"Built {len(catalog['listings'])} reviewed listings")

def main():
    parser=argparse.ArgumentParser();parser.add_argument('command',choices=['validate','build','refresh']);args=parser.parse_args()
    if args.command=='refresh':
        receipt=load(ROOT/'data/boosts.json');save(ROOT/'data/boosts.json',refresh(entries(),receipt,datetime.now(UTC)))
    elif args.command=='build': build()
    else: checked_catalog();checked_platform_changelog();print('Catalog valid')

if __name__=='__main__': main()
