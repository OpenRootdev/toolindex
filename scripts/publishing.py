"""Public static pages and text resources. Submitted strings are escaped, never executed."""
from __future__ import annotations
from html import escape
import json
import re
from pathlib import Path
from xml.etree import ElementTree as ET

from site_config import SITE, BASE, REPOSITORY, FORM, TOOL_TYPES
from catalog import language_meta
DEFINITION = ('ToolIndex is an open directory of tools AI agents can use: skills, MCP servers, '
              'command-line tools, APIs, libraries, plugins, workflows and harnesses. '
              'Each listing links directly to its source and explains access, installation, '
              'configuration, licensing and review scope.')
PR_GUIDE = 'https://github.com/OpenRootdev/toolindex/blob/main/AGENTS.md'
WELCOME = 'New submissions are welcome. Share a useful tool that an AI agent can actually use.'
SUBMIT_STEPS = [
    ('Create your profile', 'Sign in to ToolIndex, choose a creator handle and add your bio and website. No GitHub account is needed for this route.'),
    ('Explain how to use it', 'Link the package, focused source, service or API documentation. State version, license or service terms, installation or connection steps, costs and manual setup.'),
    ('Get reviewed and listed', 'Save a private draft and request review from your account or through MCP. Review feedback stays in your workspace; approved listings link directly to their source.')
]
FAQ = [
    ('Which tools can I submit?', 'Skills, MCP servers, CLIs, APIs, libraries, plugins, workflows and harnesses are welcome. Explain how an agent uses the tool and what users need to set up.'),
    ('Do I need to use Harneloop?', 'No. Tools can use any agent or framework. Built with Harneloop is an optional attribution, reviewed separately from the listing.'),
    ('Can I submit a hosted or commercial tool?', 'Yes. Link the source or official documentation and service endpoint, explain authentication, pricing and usage terms, and disclose required accounts. For mixed source repositories, identify a focused installation path.'),
    ('Does a listing mean it works with every model?', 'No. Each page states its review scope, evidence and manual prerequisites. Setup reviewed and artifacts checked are different claims; neither guarantees every platform or model.'),
    ('Is an image required?', 'No. A logo, screenshots and demo GIFs are optional, but strongly recommended — visual previews help people understand what your tool does at a glance. Only supply images you are entitled to use.'),
    ('Does ToolIndex track visitors?', 'Only anonymously. ToolIndex uses PostHog, hosted in the EU, to count page views, searches and which tool links people follow. It sets no cookies, stores nothing on your device, records no sessions and does not identify you. Browsers that send Do Not Track or Global Privacy Control are not counted.'),
    ('Is submitting free?', 'Yes. Browsing and submitting to ToolIndex are free. The listed tool may have its own pricing. A ToolIndex account is needed to submit through the UI or MCP. Browsing stays public without authentication.')
]

COLLECTIONS = [
    {
        'slug': 'mcp-servers',
        'type': 'MCP server',
        'name': 'MCP servers',
        'title': 'Reviewed MCP Servers for AI Agents | ToolIndex',
        'h1': 'MCP servers for AI agents.',
        'kicker': 'Reviewed MCP directory',
        'description': 'Reviewed Model Context Protocol (MCP) servers for Claude Code, Codex, Cursor and other AI agents, with direct source links, setup instructions, authentication notes and review scope.',
        'lead': 'Connect your AI agent to external tools and services over MCP (stdio or Streamable HTTP). Every server below links straight to its source or endpoint and states installation steps, manual setup, license and review scope.',
        'faq': [
            ('How does ToolIndex review MCP servers?', 'Each listing is checked for clear connection steps, source or endpoint documentation, required credentials, licensing and declared scope. Review labels state what was inspected; they do not certify every host or model.'),
            ('Does ToolIndex itself have an MCP server?', 'Yes. Connect any MCP client to https://toolindex.org/mcp (Streamable HTTP with OAuth PKCE) to search tools, manage drafts and submit listings for review. See /developers/ for setup.'),
            ('Is listing an MCP server free?', 'Yes. Browsing and submitting are free via GitHub pull request, /account/, remote MCP or npx toolindex.')
        ]
    },
    {
        'slug': 'skills',
        'type': 'Skill',
        'name': 'Agent skills',
        'title': 'Reviewed Agent Skills for Claude Code, Codex & AI Agents | ToolIndex',
        'h1': 'Skills for AI agents.',
        'kicker': 'Reviewed skills directory',
        'description': 'Reviewed reusable agent skills (SKILL.md bundles, workflows and plugins) for Claude Code, Codex, Gemini CLI and other coding agents, with clear setup and source links.',
        'lead': 'Reusable skill packs give coding and research agents repeatable workflows, scripts and references. Every skill below links straight to its source and documents installation, prerequisites, license and review scope.',
        'faq': [
            ('What qualifies as an agent skill on ToolIndex?', 'A focused, reusable instruction bundle (such as SKILL.md with helper scripts or references) that an AI agent can install and follow without hunting through an unrelated repository.'),
            ('Do skills only work with one agent?', 'Most skills are plain Markdown plus optional scripts and work across Claude Code, Codex, Gemini CLI, Cursor and similar agents. Each listing notes any runtime or tool prerequisites.'),
            ('Is listing an agent skill free?', 'Yes. Browsing and submitting are free via GitHub pull request, /account/, remote MCP or npx toolindex.')
        ]
    }
]

AWARDED_FAQ = [
    ('How does a listing earn the Awarded distinction?', 'A published listing qualifies if it wins 1st place in any settled Weekly Workshop competition, or accumulates at least 20 pixel award weight from at least 3 distinct ToolIndex members.'),
    ('Does Awarded replace the tool’s regular category?', 'No. Every listing keeps its subject category (such as Coding, Research, or Data) for accurate search and structured metadata, while gaining the Awarded badge and filter.'),
    ('What extra visibility do Awarded listings receive?', 'Awarded listings appear on this Hall of Fame leaderboard, under the top Awarded filter on Browse, near the top of llms.txt and sitemap discovery for AI agents, and at the top of the GitHub README.')
]

def h(value):
    return escape(str(value), quote=True)

def local(path=''):
    return BASE + path

def tool_path(e):
    return 'tools/' + e['id'] + '/'

# Keep the Python helper compatible for existing integrations.
harness_path = tool_path

def boost_attributes(e):
    boost = e.get('boost') or {}
    return ' '.join(f'data-{key}="{h(boost.get(field,""))}"' for key,field in [('boost-start','granted_at'),('boost-end','expires_at'),('boost-checked','last_checked_at')])

def json_script(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')

def a(text, url, cls=''):
    s = str(url or '')
    ext = ' target="_blank" rel="noopener noreferrer"' if s.startswith(('https://', 'http://')) and not s.startswith(SITE) else ''
    return f'<a href="{h(url)}"' + (f' class="{h(cls)}"' if cls else '') + f'{ext}>{h(text)}</a>'

COPY_ICON_SVG = (
    '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" '
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    '<rect x="9" y="9" width="13" height="13" rx="1"></rect>'
    '<path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"></path></svg>'
)
TERMINAL_LANGS = {'bash', 'sh', 'shell', 'zsh', 'fish', 'powershell', 'pwsh', 'cmd', 'terminal', 'console'}
CODE_PREFIX_RE = re.compile(r'^(?:\{|\[|<|import\s|export\s|from\s|def\s|class\s|function\s|const\s|let\s|var\s|//|/\*|<!--|---|\w+\s*=\s*[\[\{"\'])')

def infer_block_kind(value, explicit='', is_code_field=False, language=''):
    if explicit in ('terminal', 'code'):
        return explicit
    lang = str(language or '').strip().lower()
    if lang:
        return 'terminal' if lang in TERMINAL_LANGS else 'code'
    if is_code_field:
        return 'code'
    stripped = str(value or '').lstrip()
    if CODE_PREFIX_RE.match(stripped):
        return 'code'
    return 'terminal'

def codebox(value, identifier, label='Copy code or path', kind='code', language=''):
    k = 'terminal' if kind == 'terminal' else 'code'
    lang_label = str(language or '').strip()
    if k == 'terminal':
        badge = '<span class="codebox-kind">Terminal</span>'
    else:
        tag = lang_label.upper() if lang_label else 'Code'
        badge = f'<span class="codebox-kind"><span class="codebox-glyph" aria-hidden="true">&lt;/&gt;</span> {h(tag)}</span>'
    return (f'<div class="codebox is-{k}" data-block-kind="{k}">'
            f'<div class="codebox-bar">{badge}'
            f'<button type="button" class="copy copy-icon-btn" data-copy-target="{h(identifier)}" '
            f'aria-label="{h(label)}" title="Copy" hidden>{COPY_ICON_SVG}</button></div>'
            f'<pre id="{h(identifier)}"><code>{h(value)}</code></pre></div>')

CHANGELOG_LABELS = {'new': 'New', 'improved': 'Improved', 'fixed': 'Fixed', 'breaking': 'Breaking', 'announcement': 'Announcement'}

def changelog_aside_html(e):
    entries = sorted(e.get('changelog') or [], key=lambda x: str(x.get('date', '')), reverse=True)
    if entries:
        items = []
        for c in entries[:6]:
            ctype = c.get('type', 'new')
            if ctype not in CHANGELOG_LABELS:
                ctype = 'new'
            ver = f'<span class="cl-ver">{h(c["version"])}</span>' if c.get('version') else ''
            items.append(
                f'<li class="cl-item"><div class="cl-item-head">'
                f'<span class="cl-type is-{ctype}">{h(CHANGELOG_LABELS[ctype])}</span>{ver}'
                f'<time class="cl-date" datetime="{h(c["date"])}">{h(c["date"])}</time></div>'
                f'<strong class="cl-title">{h(c["title"])}</strong>'
                f'<p class="cl-body preserve-lines">{h(c["body"])}</p></li>'
            )
        body = '<ul class="cl-list">' + ''.join(items) + '</ul>'
    else:
        body = '<p class="hint cl-empty">No updates posted yet.</p>'
    return (f'<section class="aside-section changelog-aside" data-changelog-host="{h(e["id"])}" aria-label="Changelog">'
            f'<div class="cl-head"><h3>Changelog</h3></div>'
            f'<div class="cl-content">{body}</div></section>')

def lang_label(e):
    meta = language_meta(e.get('language'))
    if not meta:
        return ''
    return (f'<a class="label label-lang" href="{BASE}?language={h(meta["slug"])}" data-lang-filter="{h(meta["slug"])}">'
            f'<img class="lang-icon pixelated" src="{local("assets/languages/" + meta["icon"] + ".png")}" alt="" width="16" height="16">'
            f'{h(meta["label"])}</a>')

def labels(e):
    parts = [f'<span class="label category">{h(e["category"])}</span>', f'<span class="label">{h(e.get("type", "Harness"))}</span>']
    ll = lang_label(e)
    if ll: parts.append(ll)
    if e['review']['built_with_harneloop']:
        parts.append(a('Built with Harneloop', e['harneloop']['url'], 'label'))
    kind = {'package':'Packaged','dedicated-branch':'Dedicated branch','focused-repository':'Focused repository','service':'Hosted service','api':'API endpoint'}[e['distribution']['kind']]
    parts.append(f'<span class="label">{kind}</span>')
    if e.get('open_source') is True: parts.append('<span class="label">Open source</span>')
    return '<div class="labels">' + ' '.join(parts) + '</div>'

def boost_zap(e):
    b = e.get('boost')
    if not b:
        return ''
    until = str(b.get('expires_at', ''))[:10]
    tail = f' (until {until})' if until else ''
    return (f'<span class="boost-zap" data-boost-for="{h(e["id"])}" tabindex="0">'
            f'<img src="{local("assets/boost-zap.svg")}" alt="" width="16" height="18">'
            f'<span class="boost-zap-tip" aria-hidden="true"><strong>Community Badge Boost</strong>'
            f'Free 14-day boost for carrying the Listed in ToolIndex badge{h(tail)}.</span></span>')

def media_section(e):
    items = e.get('media') or []
    if not items:
        return ''
    slides_attr = h(json.dumps([{'url': m['url'], 'alt': m.get('alt') or e['name']} for m in items]))
    layout = e.get('media_layout', 'grid')
    if layout == 'carousel':
        first = items[0]
        if len(items) > 1:
            thumbs = ''.join(
                f'<button type="button" class="media-thumb-btn" data-car-idx="{i}" '
                f'aria-pressed="{"true" if i == 0 else "false"}" '
                f'aria-label="Show {h(m.get("alt") or f"media {i + 1}")}">'
                f'<img src="{h(m["url"])}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>'
                for i, m in enumerate(items)
            )
            controls = (
                '<div class="media-carousel-bar"><div class="media-carousel-nav">'
                '<button type="button" class="media-car-btn" data-car-prev aria-label="Previous screenshot">← Prev</button>'
                f'<span class="media-car-count" data-car-count>1 / {len(items)}</span>'
                '<button type="button" class="media-car-btn" data-car-next aria-label="Next screenshot">Next →</button>'
                '</div><span class="media-car-hint">Click preview to enlarge</span></div>'
                f'<div class="media-carousel-thumbs" role="list">{thumbs}</div>'
            )
        else:
            controls = '<div class="media-carousel-bar"><span class="media-car-hint">Click preview to enlarge</span></div>'
        return (
            '<section class="tool-media" aria-label="Screenshots and demos" data-media-layout="carousel">'
            f'<h2>Screenshots and demos</h2><div class="media-carousel" data-media-carousel data-media-items="{slides_attr}">'
            f'<figure class="media-carousel-stage"><a class="media-open-trigger" href="{h(first["url"])}" data-media-index="0" rel="noopener nofollow">'
            f'<img src="{h(first["url"])}" alt="{h(first["alt"])}" loading="eager" referrerpolicy="no-referrer">'
            '<span class="media-zoom-pill" aria-hidden="true">Expand ↗</span></a>'
            f'<figcaption>{h(first["alt"])}</figcaption></figure>{controls}</div></section>'
        )
    figures = ''.join(
        f'<figure><a class="media-open-trigger" href="{h(m["url"])}" data-media-index="{i}" rel="noopener nofollow">'
        f'<img src="{h(m["url"])}" alt="{h(m["alt"])}" loading="lazy" referrerpolicy="no-referrer">'
        '<span class="media-zoom-pill" aria-hidden="true">Expand</span></a>'
        f'<figcaption>{h(m["alt"])}</figcaption></figure>'
        for i, m in enumerate(items)
    )
    return f'<section class="tool-media" aria-label="Screenshots and demos" data-media-layout="grid" data-media-items="{slides_attr}"><h2>Screenshots and demos</h2><div class="media-grid">{figures}</div></section>'

def list_section(title, values, cls='', level=3):
    items = ''.join(f'<li>{h(v)}</li>' for v in values)
    body = '<ul>' + items + '</ul>' if items else '<p>None declared.</p>'
    return f'<section class="{h(cls)}"><h{level}>{h(title)}</h{level}>{body}</section>'

def icon(name):
    return f'<svg class="icon" viewBox="0 0 256 256" aria-hidden="true"><use href="{local("assets/icons.svg")}#{name}"></use></svg>'

def tool_image(e):
    image = e.get('image')
    if not image or not image.get('url'):
        return ''
    url = local(image['url']) if image['url'].startswith('assets/logos/') else image['url']
    return (f'<div class="thumb has-logo"><img class="tool-logo" src="{h(url)}" '
            f'alt="{h(image.get("alt") or e["name"])}" width="80" height="80" loading="lazy" referrerpolicy="no-referrer"></div>')

GITHUB_OWNER_ALIASES = {'openrootdev': 'Ker102'}

def github_owner(url):
    m = re.match(r'https://github\.com/([A-Za-z0-9-]+)/', url + '/')
    if not m:
        return ''
    owner = m.group(1)
    return GITHUB_OWNER_ALIASES.get(owner.lower(), owner)

def reviewed_notice(reviewed_at):
    date = str(reviewed_at or '').strip()
    if not date:
        return ''
    return (
        f'<div class="reviewed-notice">'
        f'<span>Last reviewed <time datetime="{h(date)}">{h(date)}</time></span>'
        '<span class="info-tip-wrap">'
        '<button type="button" class="info-tip-btn" aria-label="About ToolIndex review and security">?</button>'
        '<span class="info-tip-bubble" role="tooltip">'
        f'<strong>Review scope &amp; safety</strong>'
        f'Last reviewed on {h(date)}. Every new listing and update on ToolIndex is reviewed for clear setup, source links and disclosures before going live. '
        'We do not run submitted code, so security is not verified by ToolIndex — always inspect the source code before installing.'
        '</span></span></div>'
    )

def byline(e):
    """Repo listings name their GitHub owner. The backend swaps in the owner's profile once they link GitHub."""
    owner = github_owner(e['repository'])
    return f'<p class="by" data-github="{h(owner)}">by {a(owner, "https://github.com/"+owner)}</p>' if owner else ''

def open_attribute(e):
    """Open source or not, when the listing states it. Listings that don't say are left out of that filter."""
    value = e.get('open_source')
    return f' data-open-source="{"yes" if value else "no"}"' if isinstance(value, bool) else ''

def listing(e):
    meta = language_meta(e.get('language'))
    lang_attr = f' data-language="{h(meta["slug"])}"' if meta else ''
    search = ' '.join([e['name'], e['summary'], e['category'], e.get('type','Harness'), meta['label'] if meta else '', *e['notes'], *e.get('contents',{}).get('tools',[])])
    return (f'<article id="{h(e["id"])}" class="listing" data-tool-id="{h(e["id"])}" data-category="{h(e["category"])}" data-type="{h(e.get("type","Harness"))}"{lang_attr}{open_attribute(e)} data-search="{h(search)}" data-published="{h(e.get("publishedAt", e["review"].get("reviewed_at", "")))}" {boost_attributes(e)}>'
            + tool_image(e) + '<div class="listing-body"><h2>' + a(e['name'],local(tool_path(e))) + boost_zap(e) + '</h2>'
            + f'<p>{h(e["summary"])}</p>{byline(e)}{labels(e)}</div><div class="listing-action">'
            + f'<a href="{local(tool_path(e))}">View tool {icon("ArrowRight")}</a>'
            + a('Source ↗',e['repository']) + '</div></article>')

def faq_html(items=FAQ):
    return '<div class="faq-list">' + ''.join(f'<details><summary>{h(q)}</summary><p>{h(answer)}</p></details>' for q,answer in items) + '</div>'

def invitation():
    return ('<section class="submission-callout" id="submissions" aria-labelledby="welcome-title">'
            '<div><p class="welcome-label"><span>02</span>New submissions welcome</p><h2 id="welcome-title">Your tool could be next.</h2>'
            '<p>Built a useful skill, MCP server, CLI, API or agent tool? We’d love to list it. Open a pull request that adds one JSON file, or submit from your account or through your agent.</p>'
            '<p class="submission-note">Free to submit. A pull request makes you a contributor.</p></div>'
            '<div class="submission-action">' + a('Submit your tool →',local('submit/'),'button')
            + '<span class="welcome-hand" aria-hidden="true">share the good stuff</span></div></section>')

def home(catalog):
    buttons = ''.join(f'<button type="button" data-category="{h(value)}" aria-pressed="{str(value=="All").lower()}" disabled>{h(value)}</button>'
                      for value in ['All', 'Awarded', *dict.fromkeys(e['category'] for e in catalog['listings'])])
    langs = sorted({(m['slug'], m['label']) for e in catalog['listings'] if (m := language_meta(e.get('language')))}, key=lambda x: x[1].casefold())
    static_owners = list(dict.fromkeys(o for e in catalog['listings'] if (o := github_owner(e['repository']))))
    static_devs = len({o.lower() for o in static_owners})
    preferred_av_order = ('gptenv', 'rishibanota', 'emirflux', 'walkover-mcp', 'RitualDev-Lab')
    owners_by_lower = {o.lower(): o for o in static_owners}
    featured_owners = [owners_by_lower[k.lower()] for k in preferred_av_order if k.lower() in owners_by_lower]
    for o in static_owners:
        if len(featured_owners) >= 5:
            break
        if o not in featured_owners:
            featured_owners.append(o)
    static_avatar_imgs = ''.join(
        f'<img class="hero-dev-av" src="https://github.com/{h(o)}.png?size=64" alt="" width="24" height="24" loading="lazy" referrerpolicy="no-referrer">'
        for o in featured_owners[:5]
    )
    return ('<section id="browse"><div class="hero"><div class="hero-copy">'
            '<p class="kicker"><span>01</span>Directory of useful tools</p><h1>Find the right tool<br><span class="hl">for the job.</span></h1>'
            '<p>Scripts, CLIs, skills, MCP servers, APIs and more. Find useful tools, check their setup and go straight to the source.</p>'
            f'<p class="hero-dev-count"><a class="hero-dev-inline" href="{local("people/")}"><span class="hero-dev-copy">Join <strong data-creator-count>{static_devs}</strong> '
            f'<span class="hero-dev-avatars" data-creator-avatars aria-hidden="true">{static_avatar_imgs}</span> '
            '<span class="hero-dev-under">active developers</span> on ToolIndex <span class="hero-dev-arrow" aria-hidden="true">→</span></span></a></p>'
            # LaunchIgniter asks for its badge near the top of the homepage. Kept small and faded so it does not compete with the hero.
            '<a class="top-badge" href="https://launchigniter.com/product/toolindex-org?ref=badge-toolindex-org" target="_blank" rel="noopener"><img src="https://launchigniter.com/api/badge/toolindex-org?theme=light" alt="Featured on LaunchIgniter" width="212" height="55"></a></div>'
            # Spotlight stack: Workshop winner + Top Devs (populated live by the server).
            '<div class="hero-stack">'
            f'<aside class="hero-winners" id="hero-winners" aria-labelledby="hero-winners-title"><p class="winners-kicker"><span class="tag-new">New</span>Weekly workshop</p>'
            '<h2 id="hero-winners-title">Workshop winner</h2><ol class="winners-list"></ol>'
            '<p class="winners-empty">Every published tool competes automatically starting Monday. The winner gets this spot, and the top 3 get a ribbon, emeralds and a shout-out from OpenRoot.</p>'
            f'<a class="winners-link" href="{local("workshop/")}">See the workshop →</a></aside>'
            '<!-- TOP_DEVS_SLOT -->'
            '</div></div>'
            f'<div class="controls"><label class="search">{icon("MagnifyingGlass")}'
            '<span class="sr-only">Search tools</span><input id="search" type="search" placeholder="Search tools…" autocomplete="off" disabled></label>'
            '<label class="type-filter"><span class="sr-only">Tool type</span><select id="tool-type" disabled><option value="All">All tool types</option>'
            + ''.join(f'<option>{h(kind)}</option>' for kind in TOOL_TYPES) + '</select></label>'
            + '<label class="type-filter"><span class="sr-only">Source code</span><select id="open-source" disabled>'
              '<option value="All">Any source</option><option value="yes">Open source</option><option value="no">Not open source</option></select></label>'
            + '<label class="type-filter"><span class="sr-only">Coding language</span><select id="language-filter" disabled>'
              '<option value="All">All languages</option>'
            + ''.join(f'<option value="{h(slug)}">{h(label)}</option>' for slug, label in langs)
            + '</select></label>'
            +
            '</div><div class="browse-toolbar">'
            f'<div id="categories" class="categories" role="group" aria-label="Filter by category">{buttons}</div>'
            '<label class="sort-filter">Sort by <select id="sort-order" disabled aria-describedby="sort-help"><option value="random">Random</option><option value="popular">Popular</option><option value="recent">Recent</option></select></label></div>'
            '<p id="sort-help" class="sort-help">A fresh mix of tools on each visit.</p>'
            '<noscript><p class="no-js-note">Search needs JavaScript. You can still browse every tool and its installation page below.</p></noscript>'
            f'<p id="count" class="sr-only" role="status" aria-live="polite">{len(catalog["listings"])} tools shown</p>'
            '<div id="listings" aria-label="Tool listings">' + ''.join(listing(e) for e in catalog['listings']) + '</div>'
            '<p id="empty" class="empty" hidden>No tools match yet. Try another search or category.</p></section>'
            + invitation() + '<section class="library-intro" aria-labelledby="harness-definition"><h2 id="harness-definition">Tools for any agent workflow.</h2>'
            f'<p>{h(DEFINITION)}</p><p>{a("How the library works →",local("about/"))}</p></section>')

def header_logo(e):
    image = e.get('image')
    if not image or image.get('in_header') is False:
        return ''
    raw_url = image['url']
    url = local(raw_url) if raw_url.startswith('assets/logos/') else raw_url
    is_svg = raw_url.lower().split('?', 1)[0].endswith('.svg')
    boxless = image.get('transparent') is True or (is_svg and image.get('transparent') is not False)
    cls = 'detail-title-logo is-boxless' if boxless else 'detail-title-logo is-framed'
    probe = ' data-probe-transparent="1"' if (not boxless and 'transparent' not in image) else ''
    return (f'<div class="{cls}"><img src="{h(url)}" alt="{h(image.get("alt") or e["name"])}" '
            f'width="56" height="56" loading="eager" referrerpolicy="no-referrer"{probe}></div>')

def detail(e):
    steps = []
    for i,step in enumerate(e['installation']):
        body = f'<li><h3>{h(step["title"])}</h3><p>{h(step["body"])}</p>'
        if step.get('url'): body += a(step['label']+' ↗',step['url'])
        if step.get('command'):
            k = infer_block_kind(step['command'], step.get('block_type',''), False, step.get('language',''))
            body += codebox(step['command'],f'copy-{e["id"]}-{i}','Copy '+step['title'],kind=k,language=step.get('language',''))
        if step.get('code'):
            k = infer_block_kind(step['code'], step.get('block_type',''), True, step.get('language',''))
            body += codebox(step['code'],f'copy-{e["id"]}-{i}-code','Copy '+step['title']+' code',kind=k,language=step.get('language',''))
        steps.append(body+'</li>')
    names = {'skills':'skills','references':'references','renderers':'renderers','files':'skill files','mcp_tools':'top-level MCP tools'}
    counts = ''.join(f'<div><strong>{value}</strong><span>{h(names[key].removesuffix("s") if value==1 else names[key])}</span></div>'
                     for key,value in e.get('contents',{}).items() if key!='tools')
    r=e['review']
    owner = github_owner(e['repository'])
    submitted_by = (
        f'<section class="aside-section"><h3>Submitted by</h3>'
        f'<p class="by aside-creator" data-github="{h(owner)}">'
        f'<a class="aside-creator-link" href="https://github.com/{h(owner)}" target="_blank" rel="noopener noreferrer">'
        f'<img class="aside-creator-av" src="https://github.com/{h(owner)}.png?size=64" alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer">'
        f'<span class="author-name">{h(owner)}</span></a></p></section>'
    ) if owner else ''
    aside = '<aside class="detail-aside"><div class="aside-head">'+tool_image(e)+'<h2>About this tool</h2></div>'+submitted_by+'<div class="inside">'+counts+'</div>'
    if e.get('contents',{}).get('tools'): aside += list_section('Execution tools',e['contents']['tools'])
    aside += (changelog_aside_html(e)
              + f'<section class="aside-section"><h3>License</h3><p>{h(e["license"])}</p>'
              + a('Upstream documentation ↗',e.get('documentation',e['repository']))+'</section>')
    if r['built_with_harneloop']: aside += f'<section class="aside-section"><h3>Built with Harneloop</h3><p>{h(e["harneloop"]["detail"])}</p></section>'
    snippet_dark = f'[![Listed in ToolIndex]({SITE}badges/{e["id"]}.svg)]({SITE}{harness_path(e)})'
    snippet_light = f'[![Listed in ToolIndex]({SITE}badges/{e["id"]}-light.svg)]({SITE}{harness_path(e)})'
    aside += ('<section class="badge-offer"><h3>Listed here? Add the badge.</h3>'
              f'<p>Place the dark or light badge near the top of your README or site to earn <span class="badge-emerald-pill">+30 <img class="inline-em-icon" src="{local("assets/emerald.svg")}" alt="" width="11" height="17"> emeralds</span> once per listing (halfway to a 7-day listing boost).</p>'
              f'<div class="badge-picker" data-badge-picker data-target="copy-badge-{h(e["id"])}">'
              f'<button type="button" class="badge-variant" data-variant="dark" data-snippet="{h(snippet_dark)}" aria-pressed="true">'
              f'<span class="badge-variant-label">Dark</span>'
              f'<img src="{local("badges/"+e["id"]+".svg")}" alt="Listed in ToolIndex (dark)" width="218" height="28"></button>'
              f'<button type="button" class="badge-variant" data-variant="light" data-snippet="{h(snippet_light)}" aria-pressed="false">'
              f'<span class="badge-variant-label">Light</span>'
              f'<img src="{local("badges/"+e["id"]+"-light.svg")}" alt="Listed in ToolIndex (light)" width="218" height="28"></button>'
              '</div>'
              + codebox(snippet_dark,'copy-badge-'+e['id'],'Copy listing badge Markdown',kind='code',language='Markdown') + a('How the boost works ↗',REPOSITORY+'/blob/main/docs/badge-program.md'))
    if e.get('boost'): aside += f'<p class="version-line" data-boost-for="{h(e["id"])}">Active until <time datetime="{h(e["boost"]["expires_at"])}">{h(e["boost"]["expires_at"])}</time> (UTC).</p>'
    aside += '</section></aside>'
    logo_html = header_logo(e)
    heading_html = f'<h1 id="harness-title">{h(e["name"])}</h1>'
    title_block = f'<div class="detail-title-row">{logo_html}{heading_html}</div>' if logo_html else heading_html
    return (a('← Back to library',BASE,'back') + f'<section aria-labelledby="harness-title" data-tool-id="{h(e["id"])}" {boost_attributes(e)}><div class="detail-head">{title_block}'
            f'<p>{h(e["summary"])}</p>{labels(e)}{reviewed_notice(r.get("reviewed_at", ""))}</div><div class="detail-grid"><div>'+media_section(e)+f'<h2>Installation</h2><div class="actions">'
            + a(e['distribution']['label']+' ↓',e['distribution']['url'],'button') + a('Source repository ↗',e['repository'])
            + f'</div><p class="version-line">Version {h(e["version"])} · {h(e["distribution"]["scope"])}</p>'
            + '<ol class="install-steps">'+''.join(steps)+'</ol>'
            + list_section('Manual setup',e['manual_setup'],'manual') + list_section('Additional notes',e['notes'],'notes')
            + '</div>'+aside+'</div></section>')

def submission():
    steps=''.join(f'<li><h2>{h(title)}</h2><p>{h(body)}</p></li>' for title,body in SUBMIT_STEPS)
    methods = (
        '<section class="submit-ways" aria-labelledby="ways-heading">'
        '<h2 id="ways-heading" class="sr-only">Four ways to submit</h2>'
        '<div class="submit-methods">'
        '<article class="submit-method">'
        '<span class="submit-method-num">01 · GitHub</span>'
        '<h3>Open a pull request</h3>'
        '<p>Add one JSON file under <code>data/listings/</code> from GitHub or your agent. Merged PRs earn the Contributor badge.</p>'
        f'<a class="submit-method-cta" href="{h(PR_GUIDE)}">Read PR guide ↗</a>'
        '</article>'
        '<div class="submit-or" aria-hidden="true"><span>OR</span></div>'
        '<article class="submit-method">'
        '<span class="submit-method-num">02 · Website</span>'
        '<h3>Use the web form</h3>'
        '<p>No GitHub needed. Fill in the form from your ToolIndex account, upload a logo or demo GIF and track review status.</p>'
        f'<a class="submit-method-cta" href="{local("account/#new-submission")}">Open web form →</a>'
        '</article>'
        '<div class="submit-or" aria-hidden="true"><span>OR</span></div>'
        '<article class="submit-method">'
        '<span class="submit-method-num">03 · Agent MCP</span>'
        '<h3>Submit through MCP</h3>'
        '<p>Connect your agent to <code>https://toolindex.org/mcp</code> with OAuth PKCE to save drafts and request review from chat.</p>'
        f'<a class="submit-method-cta" href="{local("developers/")}">Connect via MCP →</a>'
        '</article>'
        '<div class="submit-or" aria-hidden="true"><span>OR</span></div>'
        '<article class="submit-method">'
        '<span class="submit-method-num">04 · Terminal</span>'
        '<h3>Use the CLI</h3>'
        '<p>Run <code>npx toolindex login</code> and <code>npx toolindex new --file listing.json --submit</code> from your shell or CI.</p>'
        f'<a class="submit-method-cta" href="{local("developers/#cli")}">See CLI guide →</a>'
        '</article>'
        '</div></section>'
    )
    prereq = (
        '<aside class="submit-prereq-banner" aria-label="Submission prerequisite">'
        '<strong>100% free to submit — one prerequisite before requesting review</strong>'
        '<p>Submitting to ToolIndex costs nothing. The only thing we ask before requesting review is either a '
        '<a href="https://github.com/OpenRootdev/toolindex" target="_blank" rel="noopener">GitHub star on OpenRootdev/toolindex ↗</a> '
        '<strong>or</strong> adding the '
        f'<a href="{h(REPOSITORY)}/blob/main/docs/badge-program.md" target="_blank" rel="noopener">Listed in ToolIndex badge / link back</a> '
        'on your README or site (verified badges also earn +30 emeralds once published).</p>'
        '</aside>'
    )
    return (a('← Back to library',BASE,'back')+'<div class="guide-head"><p class="welcome-label">New submissions welcome</p>'
            '<h1>Share a tool agents can use.</h1><p>'+h(WELCOME)+' A skill, MCP server, CLI, API, library, plugin or workflow can qualify. Harneloop is optional.</p>'
            '<p class="hint">Pick whichever route fits your workflow best. Every submission goes through the same human review.</p></div>'
            + prereq + methods +
            '<div class="guide-grid"><section aria-label="Submission steps"><ol class="submit-steps">'+steps+'</ol>'
            '<section class="guide-checklist"><h2>What to have ready</h2><ul>'
            '<li>Your source link, tool name and type and a short description of the task.</li>'
            '<li>Install or connection steps, version, license or service terms, and manual setup notes.</li>'
            '<li>A focused installation path for mixed repositories, or service/API access instructions.</li>'
            '</ul><p>A logo, screenshots and demo GIFs are optional, <strong>but strongly recommended</strong> — visual previews help people see what your tool does right away. Component counts and test evidence are optional; write “none” where no manual setup is needed.</p>'
            '<p>Create a ToolIndex account and verify your email to submit on the site, through MCP or with the CLI. Share setup requirements, never secrets or credentials.</p></section></section>'
            '<aside class="submission-aside"><h2>What we’re looking for</h2><p>Useful tools for coding, research, data, creative work, Blender and operations. Local packages and hosted services are welcome.</p>'
            '<h3>Clear setup matters</h3><p>We review installation, package scope and any claimed evidence before publishing. Review feedback and status appear in your account and MCP tools.</p>'
            '<h3>Star or badge prerequisite</h3><p>Starting December 16, 2026 UTC, new submissions require either starring OpenRootdev/toolindex on GitHub or displaying the Listed in ToolIndex badge on your README or website. Verified listing badges earn +30 emeralds once published (halfway to a 7-day listing boost at 60 emeralds).</p>'
            + a('Read the badge & boost guide ↗',REPOSITORY+'/blob/main/docs/badge-program.md')+'</aside></div>'
            '<section class="faq-section"><h2>Before you submit</h2>'+faq_html(FAQ[:3]+FAQ[4:])+'</section>')

def about():
    return (a('← Back to library',BASE,'back')+'<article class="about-content"><h1>An open index of tools for AI agents.</h1>'
            '<p class="guide-lead">Find a reusable starting point, understand its setup, and improve it for your task.</p>'
            '<h2>What this directory includes</h2><p>'+h(DEFINITION)+'</p>'
            '<p>Each listing links directly to its source and package or service, explains installation and manual connections, and states the license and review scope. Component counts are optional.</p>'
            '<h2>Skills, MCP servers, APIs and more</h2><p>A skill supplies instructions, an MCP server exposes operations, a CLI runs commands and an API connects an agent to a service. Libraries, plugins, workflows and full harnesses can all qualify when their purpose and setup are clear.</p>'
            '<p>For background on the general term, see '+a('Anthropic’s agent evaluation glossary','https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents')+'.</p>'
            '<h2>Review and attribution</h2><p>“Setup reviewed” means the installation and distribution were examined. “Artifacts checked” refers to the specific evidence described on the page. Neither means every model or platform was tested.</p>'
            '<p>Harneloop is optional. “Built with Harneloop” is a separate attribution for harnesses created or improved through '+a('Harneloop','https://harneloop.kaelux.dev/')+'. The directory is not limited to that framework.</p>'
            '<h2>Who maintains it?</h2><p>Maintained by '+a('Kristofer Jussmann (@Ker102)','https://github.com/Ker102')
            + '. The source and code changes are public in '+a('the ToolIndex repository',REPOSITORY)+'.</p>'
            '<p>'+h(WELCOME)+' '+a('See how to submit →',local('submit/'))+'</p>'
            '<section id="accessibility" aria-labelledby="a11y-about-heading">'
            '<h2 id="a11y-about-heading">Accessibility</h2>'
            '<p>ToolIndex includes optional display and keyboard controls built for people with low vision, color-vision deficiency, reading fatigue or keyboard-only workflows. Settings save in your browser without needing an account.</p>'
            '<ul>'
            '<li><strong>Contrast presets:</strong> Default, High Contrast Light and High Contrast Dark.</li>'
            '<li><strong>Colorblind-safe palettes:</strong> Red-Green safe (Protanopia / Deuteranopia) and Blue-Yellow safe (Tritanopia), paired with text and icon indicators.</li>'
            '<li><strong>Text scaling:</strong> 100%, 115%, 130% and 150% layout-safe scaling.</li>'
            '<li><strong>Simplified view:</strong> Strips textured/blueprint card backgrounds, expands truncated card summaries, widens line spacing and reveals security review explanations inline on listing pages.</li>'
            '<li><strong>Keyboard navigation:</strong> Visible focus outlines everywhere, <code>Escape</code> closes modals and popovers, optional <code>I</code>/<code>J</code>/<code>K</code>/<code>L</code> or Arrow keys (Up/Left/Down/Right) across all pages, <code>P</code> inline preview, <code>/</code> search focus, <code>?</code> shortcuts help and <code>Alt+A</code> to open Accessibility settings anytime. Single-character shortcuts can be toggled off independently for screen-reader compatibility.</li>'
            '</ul>'
            '<p><button type="button" class="button" data-open-a11y>Open accessibility settings</button> '
            + a('Read ACCESSIBILITY.md on GitHub ↗', REPOSITORY + '/blob/main/ACCESSIBILITY.md') + '</p></section>'
            '<h2>Common questions</h2>'+faq_html()+'</article>')

def collection_page(col, items):
    nav = ''.join([
        a('All tools', BASE, 'label'),
        *[a(c['name'], local(c['slug'] + '/'), 'label category' if c['slug'] == col['slug'] else 'label') for c in COLLECTIONS]
    ])
    return (a('← Back to all tools', BASE, 'back')
            + f'<section class="collection-page" data-collection-type="{h(col["type"])}">'
            + f'<div class="guide-head"><p class="welcome-label">{h(col["kicker"])}</p>'
            + f'<h1>{h(col["h1"])}</h1><p class="guide-lead">{h(col["lead"])}</p>'
            + f'<div class="collection-nav" aria-label="Tool collections">{nav}</div></div>'
            + f'<p id="count" class="collection-count">{len(items)} reviewed {h(col["name"].lower())}</p>'
            + '<div id="listings" aria-label="Tool listings">' + ''.join(listing(e) for e in items) + '</div>'
            + '<section class="faq-section"><h2>Common questions</h2>' + faq_html(col['faq']) + '</section>'
            + invitation() + '</section>')

def markdown_collection(col, items):
    lines = [
        f'# {col["h1"]}',
        f'\n> {col["description"]}',
        f'\nCanonical page: {SITE}{col["slug"]}/',
        f'\n{col["lead"]}',
        '\n## Listed tools',
        '\n'.join(f'- [{e["name"]}]({SITE}{harness_path(e)}index.md): {e["summary"]}' for e in items) or 'No listings yet.',
        '\n## Common questions',
        '\n\n'.join(f'### {q}\n\n{ans}' for q, ans in col['faq']),
        f'\nAll tools: {SITE}index.md\nMachine-readable catalog: {SITE}catalog.json\nSubmit: {SITE}submit/index.md\n'
    ]
    return '\n\n'.join(lines) + '\n'

def awarded_page():
    return (a('← Back to library', BASE, 'back')
            + '<article class="about-content awarded-page"><div class="guide-head">'
            + '<p class="welcome-label">Strict Hall of Fame · 0 qualifying listings</p>'
            + '<h1>Awarded tools</h1>'
            + '<p class="guide-lead">A criteria-earned distinction for the standout tools on ToolIndex. Listings keep their domain category and earn priority indexing across Browse, the GitHub README and agent discovery.</p>'
            + f'<div class="actions">{a("Weekly Workshop →", local("workshop/"), "button")}{a("Filter Awarded on Browse", BASE + "?category=Awarded", "button-secondary")}</div></div>'
            + '<section class="ws-section" aria-labelledby="awarded-criteria-heading"><h2 id="awarded-criteria-heading">How Listings Earn Awarded</h2>'
            + '<div class="ws-steps-grid awarded-criteria-grid">'
            + '<div class="ws-step-card"><span class="ws-step-num">Path 01 · Workshop</span><h3>Win 1st place in the Workshop</h3><p>Finish <strong>#1</strong> in any settled Weekly Workshop week (5+ competing entries).</p></div>'
            + '<div class="ws-step-card"><span class="ws-step-num">Path 02 · Community Awards</span><h3>20+ award weight from 3+ givers</h3><p>Collect at least <strong>20 points</strong> of pixel awards from <strong>3 or more distinct ToolIndex members</strong> (never self-awards).</p></div>'
            + '</div></section>'
            + '<section class="awarded-empty" aria-labelledby="awarded-empty-title"><span class="label label-awarded">0 Awarded tools yet</span>'
            + '<h2 id="awarded-empty-title">The Hall of Fame is open for its first inductee.</h2>'
            + '<p>No listing on ToolIndex meets the Hall of Fame bar yet. Win 1st place in a Weekly Workshop or reach 20+ pixel award weight from 3+ members.</p></section>'
            + '<section class="faq-section"><h2>Common questions</h2>' + faq_html(AWARDED_FAQ) + '</section></article>')

def markdown_awarded():
    faq = '\n\n'.join(f'### {q}\n\n{ans}' for q, ans in AWARDED_FAQ)
    return (f'# Awarded Tools (Hall of Fame)\n\n> Criteria-earned distinction for standout tools on ToolIndex.\n\nCanonical page: {SITE}awarded/\nJSON API: {SITE}api/awarded\n\n'
            f'## Qualification criteria\n\n- **Workshop 1st place**: Finish #1 in any settled Weekly Workshop week.\n- **Community recognition**: Reach at least 20 total pixel award weight from at least 3 distinct members.\n\n'
            f'## Leaderboard (0)\n\nNo listings qualify yet.\n\n## Common questions\n\n{faq}\n\nAll tools: {SITE}index.md\nMachine-readable catalog: {SITE}catalog.json\n')

def graph(path, title, description, entries, kind='WebPage', e=None, faq_items=None):
    page_url=SITE+path
    website={'@type':'WebSite','@id':SITE+'#website','url':SITE,'name':'ToolIndex','description':'An open directory of tools AI agents can use, with clear installation and access instructions.','publisher':{'@id':SITE+'#maintainer'}}
    person={'@type':'Person','@id':SITE+'#maintainer','name':'Kristofer Jussmann','url':'https://github.com/Ker102'}
    page={'@type':kind,'@id':page_url+'#page','url':page_url,'name':title,'description':description,'isPartOf':{'@id':SITE+'#website'},'inLanguage':'en'}
    nodes=[website,person,page]
    if kind=='CollectionPage':
        page['mainEntity']={'@type':'ItemList','itemListElement':[{'@type':'ListItem','position':i+1,'name':row['name'],'url':SITE+harness_path(row)} for i,row in enumerate(entries)]}
    if path:
        crumb_name = e['name'] if e else 'Awarded tools' if path=='awarded/' else 'Submit a tool' if path=='submit/' else 'About ToolIndex' if path=='about/' else next((c['name'] for c in COLLECTIONS if c['slug']+'/' == path), title)
        crumb={'@type':'BreadcrumbList','@id':page_url+'#breadcrumbs','itemListElement':[{'@type':'ListItem','position':1,'name':'ToolIndex','item':SITE},{'@type':'ListItem','position':2,'name':crumb_name,'item':page_url}]}
        page['breadcrumb']={'@id':crumb['@id']};nodes.append(crumb)
    if kind=='AboutPage':
        nodes.append({'@type':'FAQPage','@id':page_url+'#faq','mainEntity':[{'@type':'Question','name':q,'acceptedAnswer':{'@type':'Answer','text':answer}} for q,answer in FAQ]})
    elif faq_items:
        nodes.append({'@type':'FAQPage','@id':page_url+'#faq','mainEntity':[{'@type':'Question','name':q,'acceptedAnswer':{'@type':'Answer','text':answer}} for q,answer in faq_items]})
    if e:
        work={'@type':'CreativeWork','@id':page_url+'#tool','name':e['name'],'description':e['summary'],'url':page_url,'sameAs':e['repository'],'version':e['version'],'genre':e['category'],'license':e['license'],'encoding':{'@type':'MediaObject','contentUrl':e['distribution']['url']}}
        if e.get('review', {}).get('reviewed_at'):
            work['dateModified'] = str(e['review']['reviewed_at'])[:10]
        page['mainEntity']={'@id':work['@id']};nodes.append(work)
    return {'@context':'https://schema.org','@graph':nodes}

def metadata(path,title,description,structured,noindex=False):
    url=SITE+path;image=SITE+'assets/social-card.png'
    pieces=[f'<title>{h(title)}</title>',f'<meta name="description" content="{h(description)}">',
            f'<meta name="robots" content="{"noindex,follow" if noindex else "index,follow,max-image-preview:large"}">']
    if not noindex:
        pieces += [f'<link rel="canonical" href="{url}">',f'<link rel="alternate" type="text/markdown" href="{url}index.md">']
    pieces += [f'<link rel="describedby" href="{SITE}llms.txt">',f'<link rel="sitemap" type="application/xml" href="{SITE}sitemap.xml">',
               '<meta property="og:type" content="website">','<meta property="og:site_name" content="ToolIndex">',
               f'<meta property="og:title" content="{h(title)}">',f'<meta property="og:description" content="{h(description)}">',
               f'<meta property="og:url" content="{url}">',f'<meta property="og:image" content="{image}">',
               '<meta property="og:image:width" content="1200">','<meta property="og:image:height" content="630">','<meta property="og:image:type" content="image/png">',
               '<meta property="og:image:alt" content="ToolIndex: discover and share tools for AI agents">',
               '<meta name="twitter:card" content="summary_large_image">',f'<meta name="twitter:title" content="{h(title)}">',
               f'<meta name="twitter:description" content="{h(description)}">',f'<meta name="twitter:image" content="{image}">',
               '<script type="application/ld+json">'+json_script(structured)+'</script>']
    return '\n  '.join(pieces)

def markdown_entry(e):
    lang_line = f'\nLanguage: {m["label"]}' if (m := language_meta(e.get('language'))) else ''
    lines=[f'# {e["name"]}',f'\n> {e["summary"]}',f'\nCanonical page: {SITE}{harness_path(e)}',
           f'\nType: {e.get("type","Harness")}\nCategory: {e["category"]}{lang_line}\nVersion: {e["version"]}\nLicense: {e["license"]}' + ({True: '\nOpen source: yes', False: '\nOpen source: no'}.get(e.get('open_source')) or ''),
           f'\nSource: {e["repository"]}\nDistribution: {e["distribution"]["url"]}\nScope: {e["distribution"]["scope"]}',
           ]
    if e.get('media'):
        lines.append('\n## Screenshots and demos');lines.extend(f'- [{m["alt"]}]({m["url"]})' for m in e['media'])
    lines.append('\n## Installation')
    for i,step in enumerate(e['installation']):
        lines += [f'\n### {i+1}. {step["title"]}',step['body']]
        if step.get('url'): lines.append(f'{step["label"]}: {step["url"]}')
        if step.get('command'):
            fence='`'*max(3,1+max(map(len,re.findall(r'`+',step['command'])),default=0))
            lines += [fence,step['command'],fence]
        if step.get('code'):
            fence='`'*max(3,1+max(map(len,re.findall(r'`+',step['code'])),default=0))
            lang = step.get('language','')
            lines += [fence+lang,step['code'],fence]
    if e.get('changelog'):
        lines.append('\n## Changelog')
        for c in sorted(e['changelog'], key=lambda x: str(x.get('date','')), reverse=True):
            ver = f' ({c["version"]})' if c.get('version') else ''
            lines.append(f'- [{c["date"]}] [{c.get("type","new").upper()}]{ver} **{c["title"]}**: {c["body"]}')
    for name,key in [('Manual setup','manual_setup'),('Additional notes','notes')]:
        lines.append('\n## '+name);lines.extend('- '+value for value in e[key]);
        if not e[key]:lines.append('None declared.')
    if e.get('contents'):
        lines.append('\n## Contents');lines.extend(f'- {key}: {", ".join(map(str,value)) if isinstance(value,list) else value}' for key,value in e['contents'].items())
    r=e['review'];lines += ['\n## Review scope',f'{r["status"]}; reviewed {r["reviewed_at"]}.',r['evidence'],f'Evidence source: {r["url"]}']
    if r['built_with_harneloop']:lines += ['\n## Built with Harneloop',e['harneloop']['detail'],e['harneloop']['url']]
    return '\n\n'.join(lines)+'\n'

def markdown_submit():
    parts=['# Submit an agent tool to ToolIndex','\n> '+WELCOME,f'\nCanonical page: {SITE}submit/',f'\nSubmission workspace: {SITE}account/',f'\nAgent and MCP guide: {SITE}developers/',f'\nCommand line: npx toolindex login, then npx toolindex new --file listing.json --submit. Guide: {SITE}developers/#cli',f'\nPreferred: open a pull request that adds one JSON file, from the GitHub website or through your agent. It makes you a contributor. Guide: {PR_GUIDE}','You can also submit on the site, where no fork or pull request is needed. Sign in to ToolIndex and verify your email before submitting; every submission requires review.']
    for i,(title,body) in enumerate(SUBMIT_STEPS):parts += [f'\n## {i+1}. {title}',body]
    parts += ['\n## Before you submit','Bring a source link, tool type, purpose/category, package or service URL, version, license or terms, setup steps and authentication/cost notes. Images, component counts and test evidence are optional. Harneloop is optional.']
    for q,answer in FAQ:parts += ['\n## '+q,answer]
    return '\n\n'.join(parts)+'\n'

def publish(root, destination, catalog):
    layout=(root/'site/layout.html').read_text(encoding='utf-8')
    entries=catalog['listings']
    home_md='# ToolIndex\n\n> An open directory of tools AI agents can use.\n\n'+DEFINITION+'\n\n'+WELCOME+'\n\n'
    home_md+='\n'.join(f'- [{e["name"]}]({SITE}{harness_path(e)}index.md): {e["summary"]}' for e in entries)
    home_md+=f'\n\nSubmit: {SITE}submit/index.md\nAbout: {SITE}about/index.md\nMachine-readable catalog: {SITE}catalog.json\n'
    about_md='# About ToolIndex\n\n'+DEFINITION+'\n\nMaintained by Kristofer Jussmann (@Ker102): https://github.com/Ker102\n\nSource and review records: '+REPOSITORY+'\n\nHarneloop is optional. Setup reviews and artifact checks are scoped evidence, not universal model/platform certification.\n\n'
    about_md+='\n\n'.join('## '+q+'\n\n'+answer for q,answer in FAQ)+'\n'
    pages=[('', 'Tools for AI Agents | ToolIndex','Discover skills, MCP servers, CLIs, APIs, libraries and plugins for AI agents, with direct source links and clear setup notes.',home(catalog),home_md,'CollectionPage',None,entries,None),
           ('awarded/','Awarded Tools | ToolIndex','Strict Hall of Fame of standout tools on ToolIndex that won 1st place in a Weekly Workshop or reached 20+ community award weight from 3+ members.',awarded_page(),markdown_awarded(),'CollectionPage',None,[],AWARDED_FAQ),
           ('submit/','Submit an Agent Tool | ToolIndex','New tool submissions are welcome. Open a pull request that adds one JSON file, or share your repository and installation notes through a short form.',submission(),markdown_submit(),'WebPage',None,entries,None),
           ('about/','Tools for AI Agents and How Reviews Work | ToolIndex','Explore agent tool types, source links, optional images and the scope of ToolIndex reviews.',about(),about_md,'AboutPage',None,entries,None)]
    for col in COLLECTIONS:
        items = [e for e in entries if e.get('type') == col['type']]
        pages.append((col['slug']+'/', col['title'], col['description'], collection_page(col, items), markdown_collection(col, items), 'CollectionPage', None, items, col['faq']))
    for e in entries:
        pages.append((harness_path(e),e['name']+': Install & Setup | ToolIndex',e['summary']+' Installation, manual setup, license and review scope in ToolIndex.',detail(e),markdown_entry(e),'WebPage',e,entries,None))
    def write_page(path,title,description,body,md,kind,e=None,list_items=entries,faq_items=None,noindex=False):
        content=layout.replace('@@METADATA@@',metadata(path,title,description,graph(path,title,description,list_items,kind,e,faq_items),noindex))
        content=content.replace('@@PAGE@@','home' if not path else 'detail' if e else path.split('/')[0])
        content=content.replace('@@BROWSE_CURRENT@@','aria-current="page"' if not path else '')
        content=content.replace('@@SUBMIT_CURRENT@@','aria-current="page"' if path=='submit/' else '')
        content=content.replace('@@CONTENT@@',body).replace('@@BASE@@',BASE)
        target=destination/path;target.mkdir(parents=True,exist_ok=True)
        (target/'index.html').write_text(content,encoding='utf-8')
        if md:(target/'index.md').write_text(md,encoding='utf-8')
        return content
    for row in pages:write_page(*row)
    # Legacy listing routes stay navigable, but are excluded from the sitemap.
    for e in entries:
        target = SITE+tool_path(e)
        old = destination/'harnesses'/e['id'];old.mkdir(parents=True,exist_ok=True)
        redirect = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
                    + f'<meta http-equiv="refresh" content="0;url={h(target)}"><link rel="canonical" href="{h(target)}">'
                    + '<meta name="robots" content="noindex,follow"><title>Tool moved | ToolIndex</title></head>'
                    + '<body>'+a('Continue to '+e['name'],target)+'</body></html>')
        (old/'index.html').write_text(redirect,encoding='utf-8')
        (old/'index.md').write_text('Moved to '+target+'index.md\n',encoding='utf-8')
    not_found=write_page('404/','Page Not Found | ToolIndex','This page could not be found.',
                         '<section class="error"><h1>Page not found.</h1><p>This tool may have moved.</p>'+a('Browse the library →',BASE)+'</section>',None,'WebPage',noindex=True)
    (destination/'404.html').write_text(not_found,encoding='utf-8')
    # No lastmod: a routine badge check does not mean the content was updated.
    ET.register_namespace('', 'http://www.sitemaps.org/schemas/sitemap/0.9')
    sitemap=ET.Element('{http://www.sitemaps.org/schemas/sitemap/0.9}urlset')
    for path,*_ in pages:
        row=ET.SubElement(sitemap,'{http://www.sitemaps.org/schemas/sitemap/0.9}url');ET.SubElement(row,'{http://www.sitemaps.org/schemas/sitemap/0.9}loc').text=SITE+path
    ET.ElementTree(sitemap).write(destination/'sitemap.xml',encoding='utf-8',xml_declaration=True)
    llms='# ToolIndex\n\n> Open directory of tools AI agents can use, with source links and clear setup instructions.\n\n'+DEFINITION+'\n\nBrowsing and submitting are free (formerly Harness Library). New community submissions are welcome via GitHub pull request, ToolIndex web accounts, remote MCP (/mcp), or the CLI (npx toolindex). Harneloop is optional. Review labels describe specific evidence; they do not guarantee every model/platform.\n\n## Directory\n'
    llms+=f'- [Catalog]({SITE}index.md): Overview and available tools.\n- [Awarded tools]({SITE}awarded/index.md): Strict Hall of Fame leaderboard (Workshop 1st-place winners or 20+ pixel award weight from 3+ members).\n- [MCP servers]({SITE}mcp-servers/index.md): Reviewed Model Context Protocol servers for AI agents.\n- [Agent skills]({SITE}skills/index.md): Reviewed reusable skills for Claude Code, Codex and coding agents.\n- [About ToolIndex]({SITE}about/index.md): Definitions, pricing (free), maintainer, review scope and FAQ.\n- [Submit a tool]({SITE}submit/index.md): Submit via GitHub pull request, web account, remote MCP (/mcp) or CLI (npx toolindex).\n- [For agents and developers]({SITE}developers/index.md): Public REST API, remote MCP server and npx toolindex CLI guide.\n- [Creators]({SITE}people/): Public creator profiles and published tools.\n- [Workshop]({SITE}workshop/): Weekly community tool competition and emerald listing boosts.\n- [Rank Shields & Builder XP]({SITE}ranks/): 6-tier progression ladder and Builder XP breakdown.\n'
    llms+='\n## Tool installation and access guides\n'+'\n'.join(f'- [{e["name"]}]({SITE}{harness_path(e)}index.md): {e["summary"]}' for e in entries)
    llms+=f'\n\n## Data & low-token discovery\n- [Facets & top topics API]({SITE}api/public/facets): Counts by type, category, open source, coding languages and top topics (~100 tokens; supports ?format=text).\n- [Filtered compact/TSV search API]({SITE}api/public/tools?view=compact&format=tsv&limit=20): Filter by q, topic, type, category, language, open_source, awarded, sort, fields (~25 tokens/tool in TSV).\n- [Single tool compact detail]({SITE}api/public/tools/acswi?view=compact): Install commands, setup, license and review date (~200 tokens; supports ?format=text).\n- [Machine-readable catalog]({SITE}catalog.json): Full reviewed listings with source, distribution, install steps, manual setup, license and evidence.\n- [Full text]({SITE}llms-full.txt): Combined public guide and installation text.\n'
    (destination/'llms.txt').write_text(llms,encoding='utf-8')
    (destination/'llms-full.txt').write_text(home_md+'\n\n'+markdown_submit()+'\n\n'+about_md+'\n\n'+'\n\n'.join(markdown_entry(e) for e in entries),encoding='utf-8')
    (destination/'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: '+SITE+'sitemap.xml\n',encoding='utf-8')
    return pages
