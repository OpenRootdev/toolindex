import { standingEmblem, ACHIEVEMENTS, TRACKS, TIERS, STAT_LABELS, SPECIAL_TITLES, githubOwner } from './standing.js';
import { AWARDS } from './economy.js';
import { AWARDED_CRITERIA } from './awarded.js';
import { languageMeta, SUGGESTED_LANGUAGES } from './languages.js';
import { PROFILE_FRAMES, styleClasses, styleDecorHTML } from './cosmetics.js';
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const jsonLD = value => JSON.stringify(value).replace(/</g, '\\u003c');
const link = (label, url, cls='') => {
  const s = String(url || '');
  const ext = /^https?:\/\//i.test(s) && !s.startsWith('https://toolindex.org/') ? ' target="_blank" rel="noopener noreferrer"' : '';
  return `<a class="${esc(cls)}" href="${esc(url)}"${ext}>${esc(label)}</a>`;
};

// "who" is a public profile (or null when the author keeps their profile private).
export function nameTag(who, handle, {title = false, size = 24} = {}) {
  if (!who) return handle ? `<span class="author-name">@${esc(handle)}</span>` : '';
  const st = who.standing || {};
  const badgeHtml = standingEmblem(st, {size});
  return `<a class="author-name" href="/people/${esc(who.handle)}/">${esc(who.displayName)}</a>${title && st.title ? titleTag(st.title) : ''}${badgeHtml}${!badgeHtml && st.contributor ? '<span class="contributor-mark" title="ToolIndex contributor">Contributor</span>' : ''}`;
}
export const avatarImg = (p, size, cls) => p.avatar
  ? `<img class="${cls}" src="${esc(p.avatar)}" alt="" width="${size}" height="${size}" loading="lazy" referrerpolicy="no-referrer">`
  : `<span class="${cls} avatar-initials" aria-hidden="true">${esc((p.displayName || p.handle || '?').trim().slice(0, 1).toUpperCase())}</span>`;
export const titleTag = (title, tag = 'span') => `<${tag} class="user-title${SPECIAL_TITLES.has(title) ? ' special' : ''}">${esc(title)}</${tag}>`;
export const byline = (who, handle) => `<p class="by">by ${nameTag(who, handle, {size: 22})}</p>`;
export function creatorByline(who, handle) {
  if (!who) return `<p class="by aside-creator">${nameTag(null, handle, {title: true, size: 24})}</p>`;
  const av = who.avatar
    ? `<a class="aside-creator-av-link" href="/people/${esc(who.handle)}/" tabindex="-1"><img class="aside-creator-av" src="${esc(who.avatar)}" alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer"></a>`
    : '';
  return `<p class="by aside-creator">${av}<span class="aside-creator-meta">${nameTag(who, handle, {title: true, size: 24})}</span></p>`;
}

// Green pixelated lightning bolt with hover tooltip (replaces bulky "Community boost" text tag on Browse cards).
export function boostZap(id, {badge = null, emerald = null} = {}) {
  if (!badge && !emerald) return '';
  const head = emerald
    ? `Workshop Boost #${emerald.spot} · ${emerald.bid} staked`
    : 'Community Badge Boost';
  const until = (emerald?.expiresAt || badge?.expires_at || '').slice(0, 10);
  const body = emerald
    ? `Spotlight placement via Workshop emeralds until ${until || 'expiry'}. Higher bids rank further ahead.`
    : `Free 14-day boost for carrying the Listed in ToolIndex badge${until ? ' (until ' + until + ')' : ''}.`;
  return `<span class="boost-zap" data-boost-for="${esc(id)}" tabindex="0"><img src="/assets/boost-zap.svg" alt="" width="16" height="18"><span class="boost-zap-tip" aria-hidden="true"><strong>${esc(head)}</strong>${esc(body)}</span></span>`;
}

export function topDevsCard({week = [], allTime = [], totalCreators = 0, limit = 3} = {}) {
  const row = (d, i, weekly) => {
    const href = d.placeholder ? (d.url || ('https://github.com/' + encodeURIComponent(d.handle))) : ('/people/' + encodeURIComponent(d.handle) + '/');
    const ext = d.placeholder ? ' target="_blank" rel="noopener"' : '';
    const av = d.avatar
      ? `<img class="top-dev-av" src="${esc(d.avatar)}" alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer">`
      : `<span class="top-dev-av avatar-initials" aria-hidden="true">${esc((d.displayName || d.handle || '?').trim().slice(0, 1).toUpperCase())}</span>`;
    const shieldHtml = standingEmblem({tier: d.tier, badge: d.badge, contributor: Boolean(d.contributor)}, {size: 18});
    const meta = weekly
      ? (d.weeklyXp > 0 ? `+${Number(d.weeklyXp).toLocaleString('en')} XP this wk${d.activity ? ' · ' + d.activity : ''}` : `${d.toolCount} ${d.toolCount === 1 ? 'tool' : 'tools'}`)
      : `${d.toolCount} ${d.toolCount === 1 ? 'tool' : 'tools'}${d.xp ? ' · ' + Number(d.xp).toLocaleString('en') + ' XP' : ''}`;
    const pill = weekly && d.activity ? `<span class="top-dev-pill">${esc(d.activity)}</span>` : `<span class="top-dev-pill">#${i + 1}</span>`;
    return `<li><a class="top-dev-row" href="${esc(href)}"${ext}><span class="top-dev-rank">${i + 1}</span>${av}<span class="top-dev-info"><span class="top-dev-name"><strong>${esc(d.displayName || d.handle)}</strong>${shieldHtml}</span><span class="top-dev-meta">${esc(meta)}</span></span>${pill}</a></li>`;
  };
  const weekHtml = week.slice(0, limit).map((d, i) => row(d, i, true)).join('');
  const allHtml = allTime.slice(0, limit).map((d, i) => row(d, i, false)).join('');
  if (!weekHtml && !allHtml) return '';
  const weekFoot = 'See top creators this week →';
  const allFoot = totalCreators > 0 ? `See all ${totalCreators.toLocaleString('en')} creators →` : 'See all creators →';
  return `<aside class="hero-top-devs" data-top-devs aria-labelledby="hero-top-devs-title">
    <div class="top-devs-head">
      <h2 id="hero-top-devs-title">Top Devs</h2>
      <div class="top-devs-toggle" role="group" aria-label="Top Devs timeframe">
        <button type="button" data-devs-tab="week" aria-pressed="true">This week</button>
        <button type="button" data-devs-tab="all" aria-pressed="false">All-time</button>
      </div>
    </div>
    <ol class="top-devs-list" data-devs-pane="week">${weekHtml || allHtml}</ol>
    <ol class="top-devs-list" data-devs-pane="all" hidden>${allHtml || weekHtml}</ol>
    <a class="winners-link" href="/people/?sort=week" data-devs-link data-week-href="/people/?sort=week" data-all-href="/people/" data-week-label="${esc(weekFoot)}" data-all-label="${esc(allFoot)}">${esc(weekFoot)}</a>
  </aside>`;
}

export function personCard(p, {sort = 'top'} = {}) {
  const weeklyTags = sort === 'week' && p.weeklyXp > 0
    ? [`<span class="label label-weekly">+${Number(p.weeklyXp).toLocaleString('en')} XP this wk</span>`, ...(p.weeklyActivity ? [`<span class="label">${esc(p.weeklyActivity)}</span>`] : [])]
    : [];
  const xpTag = sort !== 'week' && p.xp > 0 ? `<span class="label">${Number(p.xp).toLocaleString('en')} XP</span>` : '';
  if (p.placeholder) {
    const ghUrl = esc(p.url || ('https://github.com/' + encodeURIComponent(p.handle)));
    const toolsTag = p.toolCount > 0 ? `<span class="label">${p.toolCount} ${p.toolCount === 1 ? 'tool' : 'tools'}</span>` : '';
    const extraTags = weeklyTags.length ? weeklyTags.join('') : (toolsTag + xpTag);
    return `<article class="person person-placeholder"><a class="person-avatar-link" href="${ghUrl}" target="_blank" rel="noopener" tabindex="-1">${avatarImg(p, 54, 'person-avatar')}</a><div><h2><a class="author-name" href="${ghUrl}" target="_blank" rel="noopener">${esc(p.displayName)} ↗</a></h2><p class="person-handle">github.com/${esc(p.github || p.handle)}</p></div><p class="person-bio">${esc(p.bio)}</p><div class="person-tags">${extraTags}<span class="label">GitHub</span><a class="person-claim" href="/account/">Claim profile →</a></div></article>`;
  }
  const cls = styleClasses(p.cosmetics, {isListing: false});
  const decor = styleDecorHTML(p.cosmetics, {isListing: false});
  const st = p.standing || {};
  const tags = [];
  if (weeklyTags.length) {
    tags.push(...weeklyTags);
  } else {
    if (p.toolCount > 0) tags.push(`<span class="label">${p.toolCount} ${p.toolCount === 1 ? 'tool' : 'tools'}</span>`);
    if (xpTag) tags.push(xpTag);
  }
  if (st.title) tags.push(titleTag(st.title));
  const titleHtml = tags.length ? `<div class="person-tags">${tags.join('')}</div>` : '';
  return `<article class="person${cls ? ' ' + cls : ''}">${decor}<a class="person-avatar-link" href="/people/${esc(p.handle)}/" tabindex="-1">${avatarImg(p, 54, 'person-avatar')}</a><div><h2>${nameTag(p, p.handle, {size: 26})}</h2><p class="person-handle">@${esc(p.handle)}</p></div><p class="person-bio">${esc(p.bio)}</p>${titleHtml}</article>`;
}

// Compact numbered pagination window: [1, '…', p-1, p, p+1, '…', total].
function pageWindow(current, total) {
  if (total <= 7) return Array.from({length: total}, (_, i) => i + 1);
  const nums = new Set([1, total, current - 1, current, current + 1].filter(n => n >= 1 && n <= total));
  const sorted = [...nums].sort((a, b) => a - b), out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('…');
    out.push(sorted[i]);
  }
  return out;
}

export function peopleContent({profiles, total, page, totalPages, perPage, sort}) {
  const href = (p, s = sort) => {
    const q = new URLSearchParams();
    if (s && s !== 'top') q.set('sort', s);
    if (p > 1) q.set('page', String(p));
    const qs = q.toString();
    return '/people/' + (qs ? '?' + qs : '');
  };
  const start = total ? (page - 1) * perPage + 1 : 0;
  const end = Math.min(total, (page - 1) * perPage + profiles.length);
  const sorts = [
    ['top', 'Top creators'],
    ['week', 'This week'],
    ['tools', 'Most tools'],
    ['az', 'A–Z']
  ];
  const sortLinks = sorts.map(([id, label]) =>
    `<a class="people-sort-link" href="${esc(href(1, id))}"${sort === id ? ' aria-current="true"' : ''}>${esc(label)}</a>`
  ).join('');

  let pager = '';
  if (totalPages > 1) {
    const prev = page > 1
      ? `<a class="page-btn" href="${esc(href(page - 1))}" rel="prev">← Prev</a>`
      : '<span class="page-btn is-disabled" aria-disabled="true">← Prev</span>';
    const next = page < totalPages
      ? `<a class="page-btn" href="${esc(href(page + 1))}" rel="next">Next →</a>`
      : '<span class="page-btn is-disabled" aria-disabled="true">Next →</span>';
    const nums = pageWindow(page, totalPages).map(item =>
      item === '…'
        ? '<span class="page-ellipsis" aria-hidden="true">…</span>'
        : item === page
          ? `<span class="page-num is-current" aria-current="page">${item}</span>`
          : `<a class="page-num" href="${esc(href(item))}">${item}</a>`
    ).join('');
    pager = `<nav class="pagination" aria-label="Creators pagination"><div class="pagination-controls">${prev}<div class="pagination-pages">${nums}</div>${next}</div><span class="pagination-meta">Page ${page} of ${totalPages}</span></nav>`;
  }

  const hasWeeklyActivity = sort === 'week' && profiles.some(p => p.weeklyXp > 0);
  const totalUnit = hasWeeklyActivity
    ? (total === 1 ? 'creator active this week' : 'creators active this week')
    : (total === 1 ? 'creator' : 'creators');
  return `<section class="people-page">
  <div class="guide-head">
    <p class="welcome-label">Community directory</p>
    <h1>People behind the tools.</h1>
    <p class="guide-lead">Find creators, explore the tools they publish and visit their websites.</p>
  </div>
  <div class="people-toolbar">
    <div class="people-counts">
      <span class="people-total"><strong>${total.toLocaleString('en')}</strong> ${totalUnit}</span>
      ${total > 0 ? `<span class="people-showing">Showing ${start.toLocaleString('en')}–${end.toLocaleString('en')} of ${total.toLocaleString('en')}</span>` : ''}
    </div>
    <div class="people-sort" role="group" aria-label="Sort creators">
      <span class="people-sort-label">Sort:</span>
      ${sortLinks}
    </div>
  </div>
  <div class="people-grid">${profiles.map(p => personCard(p, {sort})).join('') || '<p>Creator profiles will appear here when people choose to publish them.</p>'}</div>
  ${pager}
</section>`;
}

// Open source only when stated true (do not show a noisy "Not open source" badge on closed listings).
const openLabel = e => e.open_source === true ? '<span class="label">Open source</span>' : '';
const openAttr = e => typeof e.open_source === 'boolean' ? ` data-open-source="${e.open_source ? 'yes' : 'no'}"` : '';
export const langLabel = e => {
  const m = languageMeta(e?.language);
  if (!m) return '';
  return `<a class="label label-lang" href="/?language=${esc(m.slug)}" data-lang-filter="${esc(m.slug)}"><img class="lang-icon pixelated" src="${esc(m.iconUrl)}" alt="" width="16" height="16">${esc(m.name)}</a>`;
};
const langAttr = e => {
  const m = languageMeta(e?.language);
  return m ? ` data-language="${esc(m.slug)}"` : '';
};
const toolThumb = e => {
  if (!e.image?.url) return '';
  return `<div class="thumb has-logo"><img class="tool-logo" src="${esc(e.image.url)}" alt="${esc(e.image.alt || e.name || '')}" loading="lazy" width="80" height="80" referrerpolicy="no-referrer"></div>`;
};

export function card(e, who, {style = null, emeraldBoost = null, awarded = null} = {}) {
  const boost = e.boost ? ` data-boost-start="${esc(e.boost.granted_at)}" data-boost-end="${esc(e.boost.expires_at)}" data-boost-checked="${esc(e.boost.last_checked_at)}"` : '';
  const eBoost = emeraldBoost ? ` data-emerald-boost-spot="${emeraldBoost.spot}" data-emerald-boost-bid="${emeraldBoost.bid}" data-emerald-boost-end="${esc(emeraldBoost.expiresAt)}"` : '';
  const awAttr = awarded ? ' data-awarded="true"' : '';
  const awTag = awarded ? '<span class="label label-awarded">Awarded</span>' : '';
  const cls = styleClasses(style, {isListing: true});
  const decor = styleDecorHTML(style, {isListing: true});
  const zap = boostZap(e.id, {badge: e.boost, emerald: emeraldBoost});
  const langMeta = languageMeta(e.language);
  const labelsList = [awTag, `<span class="label">${esc(e.type)}</span>`, `<span class="label category">${esc(e.category)}</span>`, langLabel(e), openLabel(e), '<span class="label">Setup reviewed</span>'].filter(Boolean).join(' ');
  return `<article class="listing${cls ? ' ' + cls : ''}"${boost}${eBoost}${awAttr} data-tool-id="${esc(e.id)}" data-type="${esc(e.type)}" data-category="${esc(e.category)}"${langAttr(e)}${openAttr(e)} data-search="${esc([e.name,e.summary,e.type,e.category,langMeta?.name||'',awarded?'Awarded':''].filter(Boolean).join(' '))}">${decor}${toolThumb(e)}<div class="listing-body"><h2>${link(e.name,'/tools/'+e.id+'/')}${zap}</h2><p>${esc(e.summary)}</p>${byline(who,e.author)}<div class="labels">${labelsList}</div></div><div class="listing-action">${link('View tool →','/tools/'+e.id+'/')}${link('Source ↗',e.repository)}</div></article>`;
}

export function page(layout, origin, path, title, description, content, {privatePage=false, structured}={}) {
  const url=origin+path;
  const meta=`<title>${esc(title)} | ToolIndex</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${privatePage?'noindex,nofollow':'index,follow,max-image-preview:large'}">${privatePage?'':`<link rel="canonical" href="${esc(url)}"><link rel="alternate" type="text/markdown" href="${esc(url)}index.md">`}<link rel="describedby" href="/llms.txt"><link rel="sitemap" href="/sitemap.xml"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${origin}/assets/social-card.png">${structured?`<script type="application/ld+json">${jsonLD(structured)}</script>`:''}`;
  return layout.replace('@@METADATA@@',()=>meta).replaceAll('@@BASE@@','/').replaceAll('@@PAGE@@',path.startsWith('/tools/')?'detail':'accounts').replaceAll('@@CONTENT@@',()=>content).replaceAll('@@BROWSE_CURRENT@@','').replaceAll('@@SUBMIT_CURRENT@@','');
}

export function reviewedNotice(reviewedAt) {
  const date = String(reviewedAt || '').trim();
  if (!date) return '';
  return `<div class="reviewed-notice"><span>Last reviewed <time datetime="${esc(date)}">${esc(date)}</time></span><span class="info-tip-wrap"><button type="button" class="info-tip-btn" aria-label="About ToolIndex review and security">?</button><span class="info-tip-bubble" role="tooltip"><strong>Review scope &amp; safety</strong>Last reviewed on ${esc(date)}. Every new listing and update on ToolIndex is reviewed for clear setup, source links and disclosures before going live. We do not run submitted code, so security is not verified by ToolIndex — always inspect the source code before installing.</span></span></div>`;
}

function detailHeaderLogo(e) {
  const img = e.image;
  if (!img || img.in_header === false) return '';
  const url = img.url.startsWith('assets/logos/') ? '/' + img.url : img.url;
  const isSvg = /\.svg(?:$|\?)/i.test(url);
  const boxless = img.transparent === true || (isSvg && img.transparent !== false);
  const cls = boxless ? 'detail-title-logo is-boxless' : 'detail-title-logo is-framed';
  const probe = !boxless && img.transparent === undefined ? ' data-probe-transparent="1"' : '';
  return `<div class="${cls}"><img src="${esc(url)}" alt="${esc(img.alt || e.name)}" width="56" height="56" loading="eager" referrerpolicy="no-referrer"${probe}></div>`;
}

const COPY_ICON_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="1"></rect><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"></path></svg>';
const TERMINAL_LANGS = new Set(['bash', 'sh', 'shell', 'zsh', 'fish', 'powershell', 'pwsh', 'cmd', 'terminal', 'console']);
const CODE_PREFIX_RE = /^(?:\{|\[|<|import\s|export\s|from\s|def\s|class\s|function\s|const\s|let\s|var\s|\/\/|\/\*|<!--|---|\w+\s*=\s*[\[\{"'])/;

function inferBlockKind(value, {explicit = '', isCodeField = false, language = ''} = {}) {
  if (explicit === 'terminal' || explicit === 'code') return explicit;
  const lang = String(language || '').trim().toLowerCase();
  if (lang) return TERMINAL_LANGS.has(lang) ? 'terminal' : 'code';
  if (isCodeField) return 'code';
  if (CODE_PREFIX_RE.test(String(value || '').trimStart())) return 'code';
  return 'terminal';
}

const escText = value => String(value ?? '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

export function codeboxHtml(content, id, label = 'Copy', {kind = 'code', language = ''} = {}) {
  const k = kind === 'terminal' ? 'terminal' : 'code';
  const langLabel = String(language || '').trim();
  const badge = k === 'terminal'
    ? '<span class="codebox-kind">Terminal</span>'
    : `<span class="codebox-kind"><span class="codebox-glyph" aria-hidden="true">&lt;/&gt;</span> ${esc(langLabel ? langLabel.toUpperCase() : 'Code')}</span>`;
  return `<div class="codebox is-${k}" data-block-kind="${k}"><div class="codebox-bar">${badge}<button type="button" class="copy copy-icon-btn" data-copy-target="${esc(id)}" aria-label="${esc(label)}" title="Copy" hidden>${COPY_ICON_SVG}</button></div><pre id="${esc(id)}"><code>${escText(content)}</code></pre></div>`;
}

// Render installation body text, turning fenced ``` blocks into Terminal or Code codeboxes cleanly.
function renderRichInstallBody(text, idPrefix) {
  const raw = String(text || '');
  if (!raw.includes('```')) return `<p class="preserve-lines">${esc(raw)}</p>`;
  const parts = [];
  const re = /```([A-Za-z0-9_+#.-]*)\r?\n([\s\S]*?)```/g;
  let last = 0, idx = 0, m;
  while ((m = re.exec(raw)) !== null) {
    const before = raw.slice(last, m.index).trim();
    if (before) parts.push(`<p class="preserve-lines">${esc(before)}</p>`);
    const lang = m[1] || '';
    const snippet = m[2].replace(/\r?\n$/, '');
    const kind = inferBlockKind(snippet, {isCodeField: !lang, language: lang});
    parts.push(codeboxHtml(snippet, `${idPrefix}-f${idx++}`, 'Copy snippet', {kind, language: lang}));
    last = re.lastIndex;
  }
  const after = raw.slice(last).trim();
  if (after) parts.push(`<p class="preserve-lines">${esc(after)}</p>`);
  return parts.join('');
}

export function detail(e, origin, who, {awarded = null} = {}) {
  const darkMd = `[![Listed in ToolIndex](${origin}/badges/${e.id}.svg)](${origin}/tools/${e.id}/)`;
  const lightMd = `[![Listed in ToolIndex](${origin}/badges/${e.id}-light.svg)](${origin}/tools/${e.id}/)`;
  const copyId = `copy-badge-${e.id}`;
  const boostAttrs = e.boost
    ? ` data-boost-start="${esc(e.boost.granted_at)}" data-boost-end="${esc(e.boost.expires_at)}" data-boost-checked="${esc(e.boost.last_checked_at)}"`
    : '';
  const awAttr = awarded ? ' data-awarded="true"' : '';
  const awTag = awarded ? '<span class="label label-awarded">Awarded</span>' : '';
  const awBanner = awarded ? `<div class="listing-honours"><a class="ribbon" href="/awarded/">Awarded #${awarded.rank} · ${esc(awarded.reason)}</a></div>` : '';
  const heading = `<h1 id="tool-title">${esc(e.name)}</h1>`;
  const headerLogo = detailHeaderLogo(e);
  const titleBlock = headerLogo ? `<div class="detail-title-row">${headerLogo}${heading}</div>` : heading;
  const primaryUrl = e.distribution?.url || e.repository;
  const primaryLabel = e.distribution?.label || 'Source or documentation';
  const steps = (Array.isArray(e.installation) ? e.installation : []).map((s, i) => {
    const title = s.title || 'Installation or connection';
    const stepCopy = `copy-${esc(e.id)}-${i}`;
    let blocks = '';
    if (s.command) {
      const k = inferBlockKind(s.command, {explicit: s.block_type, isCodeField: false, language: s.language});
      blocks += codeboxHtml(s.command, stepCopy, 'Copy ' + title, {kind: k, language: s.language});
    }
    if (s.code) {
      const k = inferBlockKind(s.code, {explicit: s.block_type, isCodeField: true, language: s.language});
      blocks += codeboxHtml(s.code, stepCopy + '-code', 'Copy ' + title + ' code', {kind: k, language: s.language});
    }
    return `<li><h3>${esc(title)}</h3>${renderRichInstallBody(s.body || '', stepCopy)}${s.url ? link((s.label || 'Open link') + ' ↗', s.url) : ''}${blocks}</li>`;
  }).join('');
  const scope = e.distribution?.scope && e.distribution.scope !== e.installation?.[0]?.body ? ` · ${esc(e.distribution.scope)}` : '';
  const manualList = (Array.isArray(e.manual_setup) ? e.manual_setup : []).filter(Boolean);
  const manualHtml = manualList.length > 1
    ? `<ul>${manualList.map(v => `<li class="preserve-lines">${esc(v)}</li>`).join('')}</ul>`
    : manualList.length === 1
      ? `<p class="preserve-lines">${esc(manualList[0])}</p>`
      : '<p>None declared.</p>';
  const aside = `<aside class="detail-aside">
    <div class="aside-head">${toolThumb(e)}<h2>About this tool</h2></div>
    <section class="aside-section"><h3>Submitted by</h3>${creatorByline(who, e.author)}</section>
    <section class="aside-section changelog-aside" data-changelog-host="${esc(e.id)}" aria-label="Changelog"><div class="cl-head"><h3>Changelog</h3></div><div class="cl-content"><p class="hint cl-empty">No updates posted yet.</p></div></section>
    <section class="aside-section"><h3>License &amp; terms</h3><p class="preserve-lines">${esc(e.license)}</p><p>${link('Upstream documentation ↗', e.documentation || e.repository)}</p></section>
    <section class="badge-offer">
      <h3>Listed here? Add the badge.</h3>
      <p>Place the dark or light badge near the top of your README or site to earn <span class="badge-emerald-pill">+30 <img class="inline-em-icon" src="/assets/emerald.svg" alt="" width="11" height="17"> emeralds</span> once per listing (halfway to a 7-day listing boost).</p>
      <div class="badge-picker" data-badge-picker data-target="${esc(copyId)}">
        <button type="button" class="badge-variant" data-variant="dark" data-snippet="${esc(darkMd)}" aria-pressed="true"><span class="badge-variant-label">Dark</span><img src="/badges/${esc(e.id)}.svg" alt="Listed in ToolIndex (dark)" width="218" height="28"></button>
        <button type="button" class="badge-variant" data-variant="light" data-snippet="${esc(lightMd)}" aria-pressed="false"><span class="badge-variant-label">Light</span><img src="/badges/${esc(e.id)}-light.svg" alt="Listed in ToolIndex (light)" width="218" height="28"></button>
      </div>
      ${codeboxHtml(darkMd, copyId, 'Copy listing badge Markdown', {kind: 'code', language: 'Markdown'})}
      <a href="https://github.com/OpenRootdev/toolindex/blob/main/docs/badge-program.md">How the boost works ↗</a>
      ${e.boost ? `<p class="version-line" data-boost-for="${esc(e.id)}">Active until <time datetime="${esc(e.boost.expires_at)}">${esc(e.boost.expires_at.slice(0, 10))}</time> (UTC).</p>` : ''}
    </section>
  </aside>`;

  const detailLabels = [awTag, `<span class="label category">${esc(e.category)}</span>`, `<span class="label">${esc(e.type)}</span>`, langLabel(e), openLabel(e), '<span class="label">Setup reviewed</span>'].filter(Boolean).join(' ');
  return `${link('← Back to library', '/', 'back')}<section aria-labelledby="tool-title" data-tool-id="${esc(e.id)}"${boostAttrs}${awAttr}>
    <div class="detail-head">${titleBlock}${awBanner}<p>${esc(e.summary)}</p><div class="labels">${detailLabels}</div>${reviewedNotice(e.review?.reviewed_at || '')}</div>
    <div class="detail-grid">
      <div>
        ${media(e)}
        <h2>Installation</h2>
        <div class="actions">${link(primaryLabel + ' ↗', primaryUrl, 'button')}${primaryUrl !== e.repository ? link('Source repository ↗', e.repository) : ''}</div>
        <p class="version-line">Version ${esc(e.version)}${scope}</p>
        <ol class="install-steps">${steps}</ol>
        <section class="manual"><h3>Manual setup</h3>${manualHtml}</section>
        <section class="notes"><h3>Pricing &amp; terms</h3><p class="preserve-lines">${esc(e.pricing || 'No pricing information supplied. Check the source.')}</p></section>
      </div>
      ${aside}
    </div>
  </section>`;
}
function media(e) {
  if (!e.media?.length) return '';
  const items = e.media;
  const layout = e.media_layout === 'carousel' ? 'carousel' : 'grid';
  const slidesAttr = esc(JSON.stringify(items.map(m => ({url: m.url, alt: m.alt || e.name}))));
  if (layout === 'carousel') {
    const first = items[0];
    const controls = items.length > 1
      ? `<div class="media-carousel-bar"><div class="media-carousel-nav"><button type="button" class="media-car-btn" data-car-prev aria-label="Previous screenshot">← Prev</button><span class="media-car-count" data-car-count>1 / ${items.length}</span><button type="button" class="media-car-btn" data-car-next aria-label="Next screenshot">Next →</button></div><span class="media-car-hint">Click preview to enlarge</span></div><div class="media-carousel-thumbs" role="list">${items.map((m, i) => `<button type="button" class="media-thumb-btn" data-car-idx="${i}" aria-pressed="${i === 0 ? 'true' : 'false'}" aria-label="Show ${esc(m.alt || ('media ' + (i + 1)))}"><img src="${esc(m.url)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>`
      : '<div class="media-carousel-bar"><span class="media-car-hint">Click preview to enlarge</span></div>';
    return `<section class="tool-media" aria-label="Screenshots and demos" data-media-layout="carousel"><h2>Screenshots and demos</h2><div class="media-carousel" data-media-carousel data-media-items="${slidesAttr}"><figure class="media-carousel-stage"><a class="media-open-trigger" href="${esc(first.url)}" data-media-index="0" rel="noopener nofollow"><img src="${esc(first.url)}" alt="${esc(first.alt)}" loading="eager" referrerpolicy="no-referrer"><span class="media-zoom-pill" aria-hidden="true">Expand ↗</span></a><figcaption>${esc(first.alt)}</figcaption></figure>${controls}</div></section>`;
  }
  return `<section class="tool-media" aria-label="Screenshots and demos" data-media-layout="grid" data-media-items="${slidesAttr}"><h2>Screenshots and demos</h2><div class="media-grid">${items.map((m, i) => `<figure><a class="media-open-trigger" href="${esc(m.url)}" data-media-index="${i}" rel="noopener nofollow"><img src="${esc(m.url)}" alt="${esc(m.alt)}" loading="lazy" referrerpolicy="no-referrer"><span class="media-zoom-pill" aria-hidden="true">Expand</span></a><figcaption>${esc(m.alt)}</figcaption></figure>`).join('')}</div></section>`;
}
export function markdownTool(e, {awarded = null} = {}) {
  const lm = languageMeta(e.language);
  return `# ${e.name}\n\n${e.summary}\n\nType: ${e.type}\nCategory: ${e.category}\n${lm ? `Language: ${lm.name}\n` : ''}${awarded ? `Distinction: Awarded #${awarded.rank} (${awarded.reason})\n` : ''}Source: ${e.repository}\nVersion: ${e.version}\nLicense or terms: ${e.license}\n${typeof e.open_source === 'boolean' ? 'Open source: ' + (e.open_source ? 'yes' : 'no') + '\n' : ''}Author: @${e.author}\n\n${e.media?.length?'## Screenshots and demos\n\n'+e.media.map(m=>`- [${m.alt}](${m.url})`).join('\n')+'\n\n':''}## Installation\n\n${e.installation.map(s=>s.body).join('\n\n')}\n\n## Manual setup\n\n${e.manual_setup.join('\n')}\n\n## Pricing\n\n${e.pricing || 'Check the source.'}\n\n## Review\n\n${e.review.evidence}\n`;
}

// Award icons a creator's tools have received, most valuable first.
const AWARD_ORDER = Object.keys(AWARDS).reverse();
export function awardIcons(awards = {}) {
  const got = AWARD_ORDER.filter(k => awards[k] > 0);
  return got.length ? `<ul class="profile-awards" aria-label="Awards received">${got.map(k => {
    const a = AWARDS[k], shine = a.shine ? ` shine-wrap shine-${a.shine}` : '', mask = a.shine ? `<i class="shine-mask mask-award-${k}" aria-hidden="true"></i>` : '';
    return `<li class="award-badge award-${k}" title="${awards[k]} ${esc(a.name)}"><span class="award-icon${shine}"><img class="pixelated" src="/assets/awards/${k}.png" alt="" width="22" height="22">${mask}</span><strong>${awards[k]}</strong><span class="sr-only">${esc(a.name)}</span></li>`;
  }).join('')}</ul>` : '';
}

export function profileContent(p, tools, standing, awards = {}) {
  const st = p.standing || {}, stats = standing?.stats || {}, earned = standing?.achievements || {};
  const shown = Object.entries(STAT_LABELS).filter(([k]) => stats[k]);
  const got = TRACKS.map(t => ACHIEVEMENTS.filter(a => a.track === t.id && earned[a.id]).at(-1)).filter(Boolean);
  const frameCls = styleClasses(p.cosmetics, {isListing: false});
  const decor = styleDecorHTML(p.cosmetics, {isListing: false});
  const badgeHtml = standingEmblem(st, {size: 36});
  const milestones = Array.isArray(st.milestones) ? st.milestones : [];
  const milestoneHtml = milestones.map(m => {
    const shine = m.shine ? ` shine-wrap shine-${m.shine}` : '';
    const mask = m.shine ? `<i class="shine-mask mask-award-${m.id}" aria-hidden="true"></i>` : '';
    return `<li class="award-badge profile-milestone" title="${esc(m.desc || m.name)}"><span class="award-icon${shine}"><img class="pixelated" src="${esc(m.img)}" alt="" width="22" height="22">${mask}</span><span class="sr-only">${esc(m.name)}</span></li>`;
  }).join('');
  const awardsInner = Object.keys(awards).filter(k => AWARDS[k] && awards[k] > 0).map(k => {
    const a = AWARDS[k], shine = a.shine ? ` shine-wrap shine-${a.shine}` : '', mask = a.shine ? `<i class="shine-mask mask-award-${k}" aria-hidden="true"></i>` : '';
    return `<li class="award-badge award-${k}" title="${awards[k]} ${esc(a.name)}"><span class="award-icon${shine}"><img class="pixelated" src="/assets/awards/${k}.png" alt="" width="22" height="22">${mask}</span><strong>${awards[k]}</strong><span class="sr-only">${esc(a.name)}</span></li>`;
  }).join('');
  const shelfHtml = (milestoneHtml || awardsInner) ? `<ul class="profile-awards" aria-label="Profile and listing pixel awards">${milestoneHtml}${awardsInner}</ul>` : '';
  const ghHref = p.github ? 'https://github.com/' + p.github : (p.githubUrl || '');
  const ghLabel = p.github ? 'GitHub @' + p.github + ' ↗' : (p.githubUrl ? 'GitHub @' + p.githubUrl.replace(/^https:\/\/github\.com\//i, '') + ' ↗' : '');
  const socialLinks = [];
  if (p.website) socialLinks.push(`<a class="social-link-pill" href="${esc(p.website)}" target="_blank" rel="noopener">Website ↗</a>`);
  if (ghHref) socialLinks.push(`<a class="social-link-pill" href="${esc(ghHref)}" target="_blank" rel="noopener">${esc(ghLabel)}</a>`);
  if (p.x) socialLinks.push(`<a class="social-link-pill" href="${esc(p.x)}" target="_blank" rel="noopener">X @${esc(p.x.replace(/^https:\/\/x\.com\//i, ''))} ↗</a>`);
  if (p.linkedin) socialLinks.push(`<a class="social-link-pill" href="${esc(p.linkedin)}" target="_blank" rel="noopener">LinkedIn ↗</a>`);
  const linksHtml = socialLinks.length ? `<div class="profile-socials" aria-label="Creator links">${socialLinks.join('')}</div>` : '';
  return `<article class="public-profile"><header class="profile-head${frameCls ? ' profile-styled ' + frameCls : ''}">${decor}${avatarImg(p, 96, 'profile-avatar')}<div class="profile-id"><p class="welcome-label">ToolIndex creator</p><h1 class="profile-name">${esc(p.displayName)}${st.title?titleTag(st.title):''}${badgeHtml}</h1><p class="profile-handle">@${esc(p.handle)}${p.github?` · ${link('GitHub @'+p.github+' ↗','https://github.com/'+p.github)}`:''}${st.contributor?' · <span class="contributor-mark">ToolIndex contributor</span>':''}</p>${shelfHtml}</div></header><p class="preserve-lines">${esc(p.bio)}</p>${linksHtml}${shown.length?`<h2>Stats</h2><dl class="stat-grid">${shown.map(([k,label])=>`<div><dt>${esc(label)}</dt><dd>${Number(stats[k]).toLocaleString('en')}</dd></div>`).join('')}</dl>`:''}${got.length?`<h2>Achievements</h2><ul class="achievements">${got.map(a=>`<li${a.special?' class="special"':''}><strong>${esc(a.name)}</strong><small>${esc(a.trackName)} · level ${a.level} of ${a.levels}</small><span>${esc(a.description)}</span></li>`).join('')}</ul>`:''}<h2>Published tools</h2>${tools.length?tools.map(e=>card(e,p)).join(''):'<p>No published tools yet.</p>'}</article>`;
}

export function pendingToolContent(inReview = true) {
  if (inReview) {
    return `${link('← Back to library', '/', 'back')}<section class="pending-review-page" aria-labelledby="pending-title"><p class="welcome-label">Submission status</p><h1 id="pending-title">This listing is in review</h1><p>This submission has not been approved yet, so its public ToolIndex page is not live. If you arrived here from a creator’s README or website badge, check back once human review finishes.</p><p>Are you the creator? Sign in to check review feedback, edit your draft or request review.</p><div class="actions"><a class="button" href="/">Browse ToolIndex →</a><a class="button-secondary" href="/account/">Check your submissions</a></div></section>`;
  }
  return `${link('← Back to library', '/', 'back')}<section class="pending-review-page" aria-labelledby="pending-title"><p class="welcome-label">Not found</p><h1 id="pending-title">Listing not found</h1><p>No published tool or active submission exists at this address.</p><div class="actions"><a class="button" href="/">Browse ToolIndex →</a><a class="button-secondary" href="/submit/">Submit a tool</a></div></section>`;
}

export function accountContent(mode) {
  if (mode==='review') return `<h1>Submission review</h1><p>Only approved snapshots enter the public catalog. Review setup, source, licensing and any claimed evidence.</p><div id="review-queue"></div><p id="account-status" role="status" aria-live="polite"></p>`;
  if (mode==='consent') return `<div class="account-shell"><p class="welcome-label">Connect an agent</p><h1>Authorize ToolIndex</h1><div id="consent-details"></div><div id="consent-actions" hidden><button id="allow-agent" class="button" type="button">Allow access</button><button id="deny-agent" type="button">Cancel</button></div><p id="account-status" role="status" aria-live="polite"></p><p>Only approve clients you recognize. Tools submitted by an agent still need review before publication. You can revoke access in your account.</p></div>`;
  if (mode==='auth') return `<div class="account-shell"><p class="welcome-label">Your ToolIndex account</p><h1>Sign in or create an account</h1><p>Submit tools, manage your profile and connect an agent. Browsing is always public.</p><div id="social-sign-in" class="social-sign-in" role="group" aria-label="Social sign-in" hidden></div><form id="auth-form"><label>Email<input name="email" type="email" autocomplete="email" required maxlength="254"></label><label>Password<input name="password" type="password" autocomplete="current-password" required minlength="10" maxlength="128"></label><div class="actions"><button class="button" name="action" value="signin">Sign in</button><button name="action" value="signup">Create account</button><button name="action" value="reset" formnovalidate>Reset password</button></div></form><p id="account-status" role="status" aria-live="polite"></p><p>Your email address is private. New accounts verify their email before publishing a profile or requesting tool review.</p></div>`;
  if (mode==='email-action') return `<div class="account-shell"><h1>Account verification</h1><p id="account-status" role="status" aria-live="polite">Checking your link...</p><form id="password-reset-form" hidden><label>New password<input name="password" type="password" minlength="10" maxlength="128" autocomplete="new-password" required></label><button class="button">Save password</button></form><p><a href="/account/sign-in/">Return to sign in</a></p></div>`;
  return `<div class="account-top"><div><p class="welcome-label">Creator workspace</p><h1>Your ToolIndex</h1></div><div class="account-actions"><button id="open-profile" class="button-secondary" type="button" aria-controls="profile-editor" aria-expanded="false">Edit profile</button><a id="jump-stats" class="button-secondary" href="#stats-section">Stats</a><a id="jump-achievements" class="button-secondary" href="#achievements-section">Achievements</a><a id="jump-submissions" class="button-secondary" href="#submissions-section">My listings</a><button id="open-wardrobe" class="button-secondary" type="button" aria-controls="wardrobe-panel" aria-expanded="false">Customize &amp; shop</button><button id="open-tool" class="button" type="button" aria-controls="tool-editor" aria-expanded="false">New submission</button><button id="sign-out" type="button">Sign out</button></div></div><p id="account-status" class="sr-only" role="status" aria-live="polite"></p><section id="verification-panel" hidden><h2>Verify your email</h2><p>Verify the address you registered, then sign in again to refresh your account.</p><button id="send-verification" type="button">Send verification email</button></section>
<section id="standing-panel" class="standing" hidden>
  <div class="account-hero-grid">
    <div id="profile-mirror" class="profile-mirror"></div>
    <div class="account-side-stack">
      <div id="wallet-streak-card" class="account-box"></div>
      <div id="emerald-tasks-card" class="account-box"></div>
    </div>
  </div>
  <section id="stats-section" class="account-stats-section" aria-labelledby="stats-heading">
    <div class="section-bar">
      <div><h2 id="stats-heading">Your Stats</h2><p class="hint">Live totals across your published tools, community reviews, Feed activity and Workshop weeks.</p></div>
      <a class="quiet-link" href="#achievements-section">Achievements ↓</a>
    </div>
    <dl id="standing-stats" class="stat-grid"></dl>
  </section>
  <section id="wardrobe-panel" class="wardrobe-panel" hidden>
    <div class="editor-head"><h2>Customize &amp; Buy Styles</h2><button type="button" class="quiet" data-close="wardrobe-panel">Close</button></div>
    <p class="hint">Preview styles live on your own card before equipping or buying themes with earned emeralds. Rank Shield frames are strictly earned through Builder XP.</p>
    <div id="wardrobe-body"></div>
  </section>
</section>
<div class="workspace-grid editors"><section id="profile-editor" class="editor" hidden><div class="editor-head"><h2>Edit profile</h2><button type="button" class="quiet" data-close="profile-editor">Close</button></div><form id="profile-form" novalidate><label>Handle<input name="handle" pattern="[a-z][a-z0-9-]{2,31}" maxlength="32" required><small>3 to 32 lowercase letters, numbers or hyphens. Cannot be changed later.</small></label><label>Display name<input name="displayName" maxlength="80" required></label><label>Bio<textarea name="bio" maxlength="1000" rows="4"></textarea></label><label>Website (optional)<input name="website" type="url" placeholder="https://"></label><label>X / Twitter (optional)<input name="x" maxlength="200" placeholder="https://x.com/handle or @handle"></label><label>GitHub profile (optional)<input name="githubUrl" maxlength="200" placeholder="https://github.com/username or username"><small>Shown on your public profile. To claim repo listings and unlock Stargazer, also link GitHub via OAuth below.</small></label><label>LinkedIn (optional)<input name="linkedin" maxlength="200" placeholder="https://linkedin.com/in/your-name"></label><label>Avatar (optional)<input name="avatar" type="url" placeholder="Upload an image or paste an https:// link"></label><label class="upload">Upload avatar<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-upload="avatar" data-target="avatar"><small>PNG, JPG, WebP or GIF, up to 2 MB.</small></label><label class="check"><input name="discoverable" type="checkbox" checked>Publish my profile so people and search engines can find it</label><label>Title (optional)<select name="title"><option value="">No title</option></select><small>Unlock titles with achievements.</small></label><label>Display badge beside your name<select name="equippedBadge"><option value="rank">Rank shield (highest unlocked)</option><option value="none">Hide name badge</option></select><small>Show at most one 3D badge next to your name (rank shield or a special unlocked achievement badge).</small><input name="showEmblem" type="checkbox" checked hidden></label><div class="actions"><button id="profile-save-btn" class="button">Save profile</button></div><div id="profile-form-status" class="form-notice" role="status" aria-live="polite" hidden></div><p id="profile-link"></p></form></section><section id="tool-editor" class="editor" hidden><div class="editor-head"><h2 id="tool-editor-title">New submission</h2><button type="button" class="quiet" data-close="tool-editor">Close</button></div><p>Save a draft, then request review. You can also add a tool with a <a href="https://github.com/OpenRootdev/toolindex/blob/main/AGENTS.md">pull request</a> on GitHub.</p><aside class="submit-prereq-banner" aria-label="Submission prerequisite"><strong>100% free to submit — one prerequisite before requesting review</strong><p>Submitting is completely free. The only requirement before requesting review is either starring <a href="https://github.com/OpenRootdev/toolindex" target="_blank" rel="noopener">OpenRootdev/toolindex on GitHub ↗</a> <strong>or</strong> adding the <em>Listed in ToolIndex</em> badge / link back on your README or website (verified badges earn <span class="badge-emerald-pill">+30 <img class="inline-em-icon" src="/assets/emerald.svg" alt="" width="11" height="17"> emeralds</span> once published).</p></aside><div class="editor-mode-tabs" role="tablist" aria-label="Submission view mode"><button id="tool-tab-edit" type="button" role="tab" aria-selected="true" aria-controls="tool-form">Edit fields</button><button id="tool-tab-preview" type="button" role="tab" aria-selected="false" aria-controls="tool-preview-pane">Preview listing</button></div><div id="tool-profile-gate" class="form-notice is-pending" hidden></div><div id="tool-draft-notice" class="form-notice is-info" hidden></div><form id="tool-form" novalidate><input name="id" type="hidden"><input name="revision" type="hidden"><label>Tool name<input name="name" maxlength="100" required></label><label>What does it do?<textarea name="summary" maxlength="300" minlength="10" rows="3" required></textarea></label><div class="field-row"><label>Tool type<select name="type">${['Skill','MCP server','CLI','API','Library','Plugin','Workflow','Harness','Other'].map(v=>`<option>${v}</option>`).join('')}</select></label><label>Category<select name="category">${['Creative','3D & Blender','Coding','Research','Data','Operations','Other'].map(v=>`<option>${v}</option>`).join('')}</select></label></div><label>Coding language (optional)<input name="language" maxlength="40" list="tool-lang-options" placeholder="e.g. Rust, Python, TypeScript, C++, Assembly, Blood"><datalist id="tool-lang-options">${SUGGESTED_LANGUAGES.map(l=>`<option value="${esc(l)}"></option>`).join('')}</datalist><small>Shows a clickable language badge with a pixel icon and lets developers filter tools by language.</small></label><label>Source repository or official docs<input name="repository" type="url" placeholder="https://" required></label><div class="field-row"><label>Version<input name="version" maxlength="80" required></label><label>License or terms<input name="license" maxlength="250" required></label></div><label class="check"><input name="openSource" type="checkbox"><span>Open source<small>Tick it if the code that does the work is public under an open-source licence, such as MIT, Apache-2.0 or GPL. Leave it empty for a hosted or paid service whose public repository holds only docs or a small connector.</small></span></label><label>Installation or connection steps<textarea name="installation" rows="5" minlength="10" maxlength="8000" required></textarea></label><label>Manual setup and credentials required<textarea name="manualSetup" rows="3" maxlength="4000" placeholder="Requirements only, never include secrets"></textarea></label><label>Pricing and account requirements<textarea name="pricing" rows="2" maxlength="1000"></textarea></label><p class="media-rec-note"><strong>Tip:</strong> Logos, screenshots and demo GIFs are optional, but <strong>strongly recommended</strong> — listings with visual previews stand out on Browse and help developers see what your tool does immediately.</p><details><summary>Logo or custom image <span class="rec-tag">Optional · Strongly recommended</span></summary><label>Image URL<input name="imageUrl" type="url" placeholder="Upload an image or paste an https:// link"></label><label class="upload">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-upload="logo" data-target="imageUrl"><small>PNG, JPG, WebP or GIF, up to 2 MB.</small></label><label>Image description<input name="imageAlt" maxlength="150"></label><label>Image source URL<input name="imageSource" type="url" placeholder="https://"><small>Not needed for images you upload.</small></label><label class="check"><input name="showHeaderLogo" type="checkbox" checked><span>Show logo next to listing name<small>Displays the logo beside your tool heading on the detail page in addition to the sidebar.</small></span></label><label class="check"><input name="imageTransparent" type="checkbox"><span>Transparent background (no box around header logo)<small>Auto-enabled for transparent uploaded logos and SVGs so the icon blends cleanly onto the page.</small></span></label></details><details><summary>Screenshots and demo GIFs <span class="rec-tag">Optional · Strongly recommended</span></summary><label>One per line: image URL, then | and a short description<textarea name="media" rows="4" maxlength="3000" placeholder="https://example.com/demo.gif | The tool renders a chart from a CSV"></textarea><small>Up to 6. Upload images, or use public HTTPS links to PNG, JPG, WebP or GIF images. The first line appears first (and largest in carousel mode).</small></label><label class="upload">Upload screenshot or GIF<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-upload="media" data-target="media"><small>Up to 8 MB. Add a short description after the | on the new line.</small></label><fieldset class="media-layout-picker"><legend>How screenshots and demos are displayed</legend><label class="layout-choice"><input type="radio" name="mediaLayout" value="grid" checked><span><strong>Show all at once (Grid)</strong><small>Displays every screenshot and GIF together side by side.</small></span></label><label class="layout-choice"><input type="radio" name="mediaLayout" value="carousel"><span><strong>One featured large + carousel</strong><small>Highlights your first demo large with clickable arrows and thumbnails for the rest.</small></span></label></fieldset></details><div class="actions"><button id="tool-save-btn" class="button">Save draft</button><button id="tool-preview-btn" type="button" class="button-secondary">Preview listing</button><button id="new-draft" type="button">New draft</button></div><div id="tool-form-status" class="form-notice" role="status" aria-live="polite" hidden></div></form><div id="tool-preview-pane" class="tool-preview-pane" hidden></div></section></div>
<section id="submissions-section" class="submissions-hub"><div class="section-bar"><div><h2>Your listings &amp; submissions</h2><p class="hint">Edit any submission directly, preview how it looks, and customize each published listing’s Browse card style separately. Edits to published tools go through review again while the current live version stays online.</p></div><button id="submissions-new-btn" class="button" type="button">+ New submission</button></div><div id="my-submissions" class="my-listings-list"></div></section>
<section id="standing-progression" class="standing" hidden>
  <section id="rank-badges-section" class="rank-badges-section" aria-labelledby="rank-badges-heading">
    <div class="section-bar">
      <div><h2 id="rank-badges-heading">Rank Shields &amp; Builder XP</h2><p class="hint">Your rank shield appears next to your name on Browse, Creators and Feed. Climb through 7 tiers with long-run Builder XP. <a href="/ranks/">Open full badge gallery &amp; details →</a></p></div>
      <span id="rank-xp-pill" class="label category">0 XP</span>
    </div>
    <div id="rank-badges-grid" class="rank-badges-grid"></div>
    <details class="xp-guide"><summary>How Builder XP is earned</summary><div id="xp-breakdown" class="xp-breakdown"></div></details>
  </section>
  <section id="achievements-section" class="achievements-section" aria-labelledby="achievements-heading">
    <div class="section-bar">
      <div><h2 id="achievements-heading">Achievements</h2><p class="hint">Click any level to inspect its progress &amp; rewards, or press <strong>Expand</strong> to preview unlockable badges, borders and titles.</p></div>
      <div id="track-filters" class="track-filters" role="group" aria-label="Filter achievements">
        <button type="button" data-filter="all" aria-pressed="true">All</button>
        <button type="button" data-filter="progress" aria-pressed="false">In progress</button>
        <button type="button" data-filter="unlocked" aria-pressed="false">Unlocked</button>
      </div>
    </div>
    <div id="standing-tracks" class="tracks"></div>
  </section>
  <details class="standing-more" open><summary>Emerald Ledger &amp; GitHub</summary><h3>Emerald history</h3><div id="emerald-wallet" class="emerald-wallet"></div><h3 id="github-section" class="heading-with-icon"><svg class="section-brand-icon" viewBox="0 0 256 256" aria-hidden="true"><use href="/assets/icons.svg#GithubLogo"></use></svg><span>GitHub</span></h3><div id="github-link"></div></details>
</section><section id="mcp-section" class="connected-agents-section"><h2 class="heading-with-icon"><svg class="section-brand-icon" viewBox="0 0 180 180" aria-hidden="true"><use href="/assets/icons.svg#McpLogo"></use></svg><span>Connected agents &amp; MCP</span></h2><p>Connect your MCP client to <code>https://toolindex.org/mcp</code>. Your browser will open for account sign-in and permission.</p><div id="agent-connections"></div><div class="mcp-manual-box" aria-labelledby="mcp-how-heading"><h3 id="mcp-how-heading">How to add ToolIndex MCP manually</h3><p class="hint">For Claude Desktop, Cursor, Windsurf, VS Code, Codex or any client where you edit MCP config directly. Sign-in opens in your browser automatically via OAuth PKCE; for headless CI/clients, generate an API key below instead.</p><div class="mcp-manual-grid"><div class="mcp-config-card"><h4>Client JSON config (<code>mcpServers</code>)</h4><p class="hint">Paste into <code>claude_desktop_config.json</code>, <code>.cursor/mcp.json</code> or <code>mcp_config.json</code>:</p>${codeboxHtml('{\n  "mcpServers": {\n    "toolindex": {\n      "type": "http",\n      "url": "https://toolindex.org/mcp"\n    }\n  }\n}', 'copy-mcp-json', 'Copy MCP JSON config', {kind: 'code', language: 'JSON'})}<p class="hint">Using a personal API key instead of OAuth? Add <code>"headers": {"Authorization": "Bearer ti_…"}</code> inside <code>"toolindex"</code>. Older stdio-only clients can use <code>"command": "npx", "args": ["-y", "mcp-remote", "https://toolindex.org/mcp"]</code>.</p></div><div class="mcp-config-card"><h4>Terminal / CLI quick add</h4><p class="hint">Add remote HTTP MCP in one command (Claude Code or OpenAI Codex CLI):</p>${codeboxHtml('claude mcp add --transport http toolindex https://toolindex.org/mcp\n\n# OpenAI Codex CLI\ncodex mcp add toolindex --url https://toolindex.org/mcp', 'copy-mcp-cli', 'Copy MCP terminal commands', {kind: 'terminal'})}<p class="hint">Endpoint URL: <code id="copy-mcp-url">https://toolindex.org/mcp</code> · <a href="/developers/">Full MCP guide →</a></p></div></div></div><details id="api-key-panel"><summary>Create an API key</summary><p>For clients that cannot sign in through the browser, such as a CI job or a registry health check. Send it as <code>Authorization: Bearer ti_…</code>. It works until you revoke it or change your password.</p><form id="api-key-form"><label>Name<input name="name" maxlength="60" required placeholder="Registry health check"></label><fieldset><legend>Access</legend><label class="check"><input name="scope" type="checkbox" value="tools:read" checked>Read tools and my submissions</label><label class="check"><input name="scope" type="checkbox" value="tools:write">Save, submit and withdraw my tools</label><label class="check"><input name="scope" type="checkbox" value="profile:write">Edit my profile</label></fieldset><button class="button">Create key</button></form><div id="api-key-result" hidden><p><strong>Copy this key now. It will not be shown again.</strong></p><input id="api-key-value" readonly aria-label="New API key"></div></details><p><a href="/developers/">Agent and API documentation</a></p></section>`;
}

// The workshop page: visual weekly challenge + emerald listing boosts & competitive spot bidding.
export function workshopContent(s, tools, people, boosts = []) {
  const row = (r, i, {prize = false, hideScores = false} = {}) => {
    const e = tools.get(r.toolId);
    const maker = r.handle ? nameTag(people.get(r.handle), r.handle) : '<span class="hint">GitHub creator</span>';
    const scoreCols = hideScores ? '' : `<td>${r.visitors ?? '—'}</td><td>${r.awardPoints ?? '—'}</td><td><strong>${r.score ?? '—'}</strong></td>`;
    return `<tr><td>${r.place || i + 1}</td><td>${e ? link(e.name, '/tools/' + e.id + '/') : esc(r.toolId)}</td><td>${maker}</td>${scoreCols}${prize ? `<td>${r.prize ?? '—'}</td>` : ''}</tr>`;
  };
  const table = (rows, {prize = false, hideScores = false} = {}) => {
    const scoreHdrs = hideScores ? '' : '<th>Visitors</th><th>Award points</th><th>Score</th>';
    return `<table class="leaderboard"><thead><tr><th>#</th><th>Tool</th><th>Maker</th>${scoreHdrs}${prize ? '<th>Emeralds</th>' : ''}</tr></thead><tbody>${rows.map((r, i) => row(r, i, {prize, hideScores})).join('')}</tbody></table>`;
  };
  const em = '<img class="ws-em-icon" src="/assets/emerald.svg" alt="" width="12" height="19">';
  const startDate = String(s.startsAt || '').slice(0, 10) || 'next Monday';
  const now = s.running
    ? s.scoresHidden
      ? `<div class="ws-panel"><div class="ws-panel-head"><h2>This week: ${esc(s.current)}</h2><span class="label category">Running · Automatic</span></div><p><strong>${Number(s.eligibleCount || 0).toLocaleString('en')} published listings</strong> are competing automatically this week. Live point totals stay hidden until settlement at Sunday 23:59 UTC so makers focus on shipping rather than gaming numbers.</p></div>`
      : `<div class="ws-panel"><div class="ws-panel-head"><h2>This week: ${esc(s.current)}</h2><span class="label category">Live</span></div>${s.leaderboard.length ? table(s.leaderboard) : '<p class="hint">No scores recorded yet.</p>'}<p class="hint">Updated live as people visit and give awards. Final at Sunday 23:59 UTC.</p></div>`
    : `<div class="ws-panel"><div class="ws-panel-head"><h2>This week: ${esc(s.current)}</h2><span class="label">Starts ${esc(startDate)}</span></div><p>No competition is running for ${esc(s.current)}. Automatic weekly competitions across all published listings begin on <strong>Monday ${esc(startDate)} at 00:00 UTC</strong>.</p></div>`;
  const last = s.last ? `<div class="ws-panel"><h2>Last week: ${esc(s.last.week)}</h2>${table(s.last.standings, {prize: true, hideScores: Boolean(s.last.scoresHidden)})}</div>` : '';
  const nextPanel = s.autoNext
    ? `<div class="ws-panel"><div class="ws-panel-head"><h2>Next week: ${esc(s.next)}</h2><span class="label category">Auto-entered · ${Number(s.nextEntries || 0).toLocaleString('en')} tools</span></div><p>Every published listing on ToolIndex is entered automatically — no manual submission or review quota required. Starts <strong>${esc(startDate)} 00:00 UTC</strong>.</p><div id="workshop-me" data-next="${esc(s.next)}"></div></div>`
    : `<div class="ws-panel"><div class="ws-panel-head"><h2>Next week: ${esc(s.next)}</h2><span class="label">${s.nextEntries} / ${s.minField} entries</span></div><progress class="track-bar" max="${Math.max(1, s.minField)}" value="${Math.min(s.nextEntries, s.minField)}"></progress><p class="hint">Entries close Monday 00:00 UTC.</p><div id="workshop-me" data-next="${esc(s.next)}"></div></div>`;
  const boostRows = boosts.length
    ? `<table class="leaderboard"><thead><tr><th>Spot</th><th>Listing</th><th>Maker</th><th>Bid</th><th>Expires (UTC)</th></tr></thead><tbody>${boosts.map(b => {
      const e = tools.get(b.toolId);
      return `<tr><td><strong>#${b.spot}</strong>${b.spotlight ? ' <span class="label category">Spotlight</span>' : ''}</td><td>${e ? link(e.name, '/tools/' + e.id + '/') : esc(b.toolId)}</td><td>${nameTag(people.get(b.handle), b.handle)}</td><td><strong>${b.bid}</strong></td><td>${esc(b.expiresAt.slice(0, 16).replace('T', ' '))}</td></tr>`;
    }).join('')}</tbody></table>`
    : '<p class="hint">No listings are boosted right now. Stake 15 emeralds (24h), 30 emeralds (72h), or 60 emeralds (7d) to claim Spotlight #1.</p>';
  return `<article class="about-content workshop">
<p class="welcome-label">Weekly competition &amp; boosts</p>
<h1>The Workshop</h1>
<p class="guide-lead">Every published tool on ToolIndex enters the weekly community challenge automatically for emerald prizes, ribbons and homepage placement, or bid emeralds to boost a listing right now.</p>

<section class="ws-section" aria-labelledby="ws-prizes-heading">
  <h2 id="ws-prizes-heading">Weekly Challenge Rewards</h2>
  <div class="ws-prize-grid">
    <div class="ws-prize-card prize-1"><span class="ws-rank">1st Place</span><div class="ws-prize-val">${em}<strong>300</strong></div><p>Gold listing ribbon + Homepage feature + OpenRoot social shout-out &amp; +500 Builder XP</p></div>
    <div class="ws-prize-card prize-2"><span class="ws-rank">2nd Place</span><div class="ws-prize-val">${em}<strong>150</strong></div><p>Silver listing ribbon + Homepage feature + OpenRoot social shout-out &amp; +250 Builder XP</p></div>
    <div class="ws-prize-card prize-3"><span class="ws-rank">3rd Place</span><div class="ws-prize-val">${em}<strong>75</strong></div><p>Bronze listing ribbon + Homepage feature + OpenRoot social shout-out &amp; +250 Builder XP</p></div>
    <div class="ws-prize-card prize-all"><span class="ws-rank">Active Finishers</span><div class="ws-prize-val">${em}<strong>20</strong></div><p>Earned once per week by claimed makers whose listings earn activity during the week + +50 Builder XP</p></div>
  </div>
</section>

<section class="ws-section" aria-labelledby="ws-how-heading">
  <h2 id="ws-how-heading">How the Weekly Challenge Works</h2>
  <div class="ws-steps-grid">
    <div class="ws-step-card"><span class="ws-step-num">01</span><h3>Automatic All-Catalog Field</h3><p>Starting Monday 2027-01-04 UTC (${esc(s.autoStartWeek || '2027-W01')}), <strong>every approved listing</strong> participates automatically each week — no manual entry or 5-review gate.</p></div>
    <div class="ws-step-card"><span class="ws-step-num">02</span><h3>Public Rules, Hidden Numbers</h3><p>Scoring formula is open source: <strong>1 pt</strong> per signed-in visitor per day (never your own visits) + <strong>5 × award weight</strong> for pixel awards. Raw point totals stay hidden publicly so builders never play just for numbers.</p></div>
    <div class="ws-step-card"><span class="ws-step-num">03</span><h3>Settle Every Monday UTC</h3><p>Weeks run Monday 00:00 to Sunday 23:59 UTC. Top 3 earn ribbons, Homepage Spotlight, emerald payouts and OpenRoot shout-outs.</p></div>
  </div>
</section>

<section class="ws-live-grid">
  ${now}
  ${nextPanel}
</section>
${last}

<hr class="section-divider">

<section class="workshop-boosts" aria-labelledby="boosts-heading">
  <div class="ws-boost-head">
    <img class="pixelated" src="/assets/boost-zap.svg" alt="" width="20" height="22">
    <div><h2 id="boosts-heading">Listing Boosts &amp; Spot Bids</h2><p class="hint">Get immediate Browse Spotlight placement with a green pixel zap badge next to your tool name.</p></div>
  </div>
  <div class="ws-boost-plans">
    <div class="ws-plan-card" data-boost-plan="24h" tabindex="0" role="button"><strong>24-Hour Boost</strong><span class="ws-plan-price">${em} 15 min</span><p>Fast short-term push for a fresh launch or update.</p></div>
    <div class="ws-plan-card" data-boost-plan="72h" tabindex="0" role="button"><strong>72-Hour Boost</strong><span class="ws-plan-price">${em} 30 min</span><p>Three-day window across a full launch cycle.</p></div>
    <div class="ws-plan-card" data-boost-plan="7d" tabindex="0" role="button"><strong>7-Day Boost</strong><span class="ws-plan-price">${em} 60 min</span><p>Full seven-day Spotlight run. Verified ToolIndex badges pay +30 emeralds, halfway there.</p></div>
    <div class="ws-plan-card ws-plan-info"><strong>Competitive Bidding</strong><span class="ws-plan-price">+5+ raises</span><p>When multiple listings boost at once, higher total bids rank further in front (top 3 hold Spotlight).</p></div>
  </div>
  <div id="workshop-boost-ladder">${boostRows}</div>
  <div id="workshop-boost-form"></div>
</section>
</article><script src="/workshop.js" defer></script>`;
}

// Public Rank Shields & Builder XP showcase page (/ranks/) with large 128px badges and exclusive earned frame previews.
export function ranksContent() {
  const ladder = TIERS.filter(t => t.xp !== null);
  const shineLabel = {gold: 'Gold sheen', ember: 'Ember sheen', crystal: 'Crystal glint', prismatic: 'Prismatic sheen'};
  const cards = ladder.map((t, i) => {
    const frame = PROFILE_FRAMES[t.frame] || PROFILE_FRAMES.none;
    const fCls = styleClasses({theme: 'default', color: 'ink', frame: t.frame}, {isListing: false});
    const fDecor = styleDecorHTML({theme: 'default', color: 'ink', frame: t.frame}, {isListing: false});
    const shineCls = t.shine ? ` shine-wrap shine-${t.shine}` : '';
    const mask = t.shine ? `<i class="shine-mask mask-badge-${t.id}" aria-hidden="true"></i>` : '';
    return `<article class="rank-detail-card">
      <div class="rank-detail-badge">
        <span class="emblem emblem-showcase emblem-${t.id}${shineCls}"><img src="${t.img}" alt="${esc(t.name)} rank shield" width="128" height="128" loading="lazy">${mask}</span>
      </div>
      <div class="rank-detail-body">
        <div class="rank-detail-head">
          <span class="label">Tier ${i + 1} of ${ladder.length}</span>
          <span class="label category">${t.xp.toLocaleString('en')} XP</span>
          ${t.shine ? `<span class="label">${esc(shineLabel[t.shine] || t.shine)}</span>` : ''}
        </div>
        <h2>${esc(t.name)} Shield</h2>
        <p>${esc(t.lore)}</p>
        <div class="rank-frame-unlock">
          <span class="mirror-sublabel">Exclusive Earned Profile Border (Cannot be bought)</span>
          <div class="rank-frame-row">
            <div class="shop-mini-card ${fCls}">${fDecor}<span class="mini-av">K</span><div class="mini-lines"><strong>Creator</strong><span>@handle</span></div></div>
            <div><strong>${esc(frame.name)}</strong><p class="hint">${esc(frame.desc)}</p></div>
          </div>
        </div>
      </div>
    </article>`;
  }).join('');

  const xpSources = [
    ['Publish an approved tool', '+150 XP'],
    ['Merged GitHub PR to ToolIndex (up to 5)', '+100 XP'],
    ['Unlock an achievement (Lvl 1 / 2 / 3 / 4)', '+50 / +100 / +200 / +300 XP'],
    ['Write an accepted review', '+25 XP'],
    ['Receive a helpful vote', '+10 XP'],
    ['Share a live Feed post', '+15 XP'],
    ['Receive a Feed like', '+5 XP'],
    ['Receive a pixel award on your tool', '+18 × award weight'],
    ['Enter a Workshop week', '+50 XP'],
    ['Workshop top-3 podium finish', '+250 XP'],
    ['Win a Workshop week', '+500 XP'],
    ['Visits to your published tools', '+1 XP per 10 visits'],
    ['Longest daily return streak', '+8 XP per day']
  ];

  return `<article class="about-content ranks-page">
<p class="welcome-label">Long-run progression</p>
<h1>Rank Shields &amp; Builder XP</h1>
<p class="guide-lead">Rank shields appear next to your name across Browse, Creators and Feed. Every shield is earned through long-run Builder XP, and each tier unlocks its matching over-the-border profile frame exclusively by rank.</p>
<div class="actions"><a class="button" href="/account/">Track your rank on /account/ →</a><a class="button-secondary" href="/people/">Browse Creators</a></div>

<section class="ranks-showcase" aria-label="All 7 rank shields">
  ${cards}
</section>

<section class="ws-section" aria-labelledby="ranks-xp-heading">
  <h2 id="ranks-xp-heading">How Builder XP Is Earned</h2>
  <p class="hint">Builder XP combines your published work, reviews, community posts, awards, Workshop results, daily streaks and unlocked achievements. Achievements also pay +25 emeralds per level.</p>
  <div class="xp-breakdown">${xpSources.map(([label, pts]) => `<div class="xp-chip"><span>${esc(label)}</span><strong>${esc(pts)}</strong></div>`).join('')}</div>
</section>
</article>`;
}

export const AWARDED_FAQ = [
  ['How does a listing earn the Awarded distinction?', 'A published listing qualifies if it wins 1st place in any settled Weekly Workshop competition, or accumulates at least 20 pixel award weight from at least 3 distinct ToolIndex members.'],
  ['Does Awarded replace the tool’s regular category?', 'No. Every listing keeps its subject category (such as Coding, Research, or Data) for accurate search and structured metadata, while gaining the Awarded badge and filter.'],
  ['What extra visibility do Awarded listings receive?', 'Awarded listings appear on this Hall of Fame leaderboard, under the top Awarded filter on Browse, near the top of llms.txt and sitemap discovery for AI agents, and at the top of the GitHub README.']
];

export function awardedContent({list = [], criteria = AWARDED_CRITERIA, people = {byHandle: new Map(), byGithub: new Map()}} = {}) {
  const ghOwner = url => githubOwner(url);
  const awardWeights = Object.entries(AWARDS).map(([id, a]) =>
    `<div class="awarded-weight-chip"><img class="pixelated" src="/assets/awards/${id}.png" alt="" width="20" height="20"><span>${esc(a.name)}</span><strong>${a.weight} ${a.weight === 1 ? 'pt' : 'pts'}</strong></div>`
  ).join('');

  const leaderboardHtml = list.length
    ? `<ol class="awarded-list">${list.map(item => {
        const who = item.author
          ? people.byHandle?.get(item.author)
          : people.byGithub?.get(ghOwner(item.repository));
        const handle = who?.handle || item.author || '';
        const icons = awardIcons(item.counts);
        return `<li class="awarded-entry rank-${item.rank <= 3 ? item.rank : 'other'}">
          <div class="awarded-rank" aria-label="Rank ${item.rank}"><span>#${item.rank}</span></div>
          <div class="awarded-main">
            <div class="awarded-head">
              ${toolThumb(item)}
              <div class="awarded-title-block">
                <h2>${link(item.name, '/tools/' + item.id + '/')}</h2>
                <p class="by">${handle ? `by ${nameTag(who, handle, {size: 22})}` : (ghOwner(item.repository) ? `github.com/${esc(ghOwner(item.repository))}` : '')}</p>
              </div>
              <div class="awarded-actions">
                ${link('View tool →', '/tools/' + item.id + '/', 'button-secondary')}
                ${link('Source ↗', item.repository)}
              </div>
            </div>
            <p class="awarded-summary">${esc(item.summary)}</p>
            <div class="labels"><span class="label label-awarded">Awarded</span><span class="label">${esc(item.type)}</span><span class="label category">${esc(item.category)}</span><span class="label awarded-proof">${esc(item.reason)}</span></div>
            ${icons}
          </div>
        </li>`;
      }).join('')}</ol>`
    : `<section class="awarded-empty" aria-labelledby="awarded-empty-title">
        <span class="label label-awarded">0 Awarded tools yet</span>
        <h2 id="awarded-empty-title">The Hall of Fame is open for its first inductee.</h2>
        <p>No listing on ToolIndex meets the Hall of Fame bar yet. Win <strong>1st place</strong> in a settled Weekly Workshop or reach <strong>${criteria.minWeight}+ pixel award weight</strong> from <strong>${criteria.minGivers}+ distinct members</strong> to claim #1 here, on Browse, in <code>llms.txt</code> and at the top of the GitHub README.</p>
        <div class="actions"><a class="button" href="/workshop/">Compete in the Workshop →</a><a class="button-secondary" href="/?category=All">Explore tools &amp; give awards</a></div>
      </section>`;

  const faqHtml = '<div class="faq-list">' + AWARDED_FAQ.map(([q, ans]) => `<details><summary>${esc(q)}</summary><p>${esc(ans)}</p></details>`).join('') + '</div>';

  return `<article class="about-content awarded-page">
  ${link('← Back to library', '/', 'back')}
  <div class="guide-head">
    <p class="welcome-label">Strict Hall of Fame · ${list.length} qualifying ${list.length === 1 ? 'listing' : 'listings'}</p>
    <h1>Awarded tools</h1>
    <p class="guide-lead">A criteria-earned distinction for the standout tools on ToolIndex. Listings keep their domain category and earn priority indexing across Browse, the GitHub README and agent discovery.</p>
    <div class="actions"><a class="button" href="/workshop/">Weekly Workshop →</a><a class="button-secondary" href="/?category=Awarded">Filter Awarded on Browse</a></div>
  </div>

  <section class="ws-section" aria-labelledby="awarded-criteria-heading">
    <h2 id="awarded-criteria-heading">How Listings Earn Awarded</h2>
    <div class="ws-steps-grid awarded-criteria-grid">
      <div class="ws-step-card">
        <span class="ws-step-num">Path 01 · Workshop</span>
        <h3>Win 1st place in the Workshop</h3>
        <p>Finish <strong>#1</strong> in any settled Weekly Workshop week (5+ competing entries, scored by unique signed-in visits plus weighted pixel awards).</p>
      </div>
      <div class="ws-step-card">
        <span class="ws-step-num">Path 02 · Community Awards</span>
        <h3>${criteria.minWeight}+ award weight from ${criteria.minGivers}+ givers</h3>
        <p>Collect at least <strong>${criteria.minWeight} points</strong> of pixel awards from <strong>${criteria.minGivers} or more distinct ToolIndex members</strong> (never self-awards).</p>
      </div>
    </div>
    <details class="xp-guide"><summary>Pixel award weights (how points add up)</summary><div class="awarded-weights-grid">${awardWeights}</div></details>
  </section>

  <section class="ws-section" aria-labelledby="awarded-board-heading">
    <div class="section-bar">
      <h2 id="awarded-board-heading">Hall of Fame Leaderboard</h2>
      <span class="label">${list.length} ${list.length === 1 ? 'tool' : 'tools'}</span>
    </div>
    ${leaderboardHtml}
  </section>

  <section class="faq-section" aria-labelledby="awarded-faq-heading">
    <h2 id="awarded-faq-heading">Common questions</h2>
    ${faqHtml}
  </section>
</article>`;
}

export function awardedMarkdown({list = [], criteria = AWARDED_CRITERIA, origin = 'https://toolindex.org'} = {}) {
  const rows = list.length
    ? list.map(item => `- **#${item.rank} [${item.name}](${origin}/tools/${item.id}/index.md)** (${item.type}, ${item.category}) - ${item.reason}: ${item.summary}`).join('\n')
    : `No listings qualify yet. Criteria: 1st place in a settled Weekly Workshop OR ${criteria.minWeight}+ total award weight from ${criteria.minGivers}+ distinct givers.`;
  const faq = AWARDED_FAQ.map(([q, ans]) => `### ${q}\n\n${ans}`).join('\n\n');
  return `# Awarded Tools (Hall of Fame)\n\n> Criteria-earned distinction for standout tools on ToolIndex.\n\nCanonical page: ${origin}/awarded/\nJSON API: ${origin}/api/awarded\n\n## Qualification criteria\n\n- **Workshop 1st place**: Finish #1 in any settled Weekly Workshop week.\n- **Community recognition**: Reach at least ${criteria.minWeight} total pixel award weight from at least ${criteria.minGivers} distinct members.\n\n## Leaderboard (${list.length})\n\n${rows}\n\n## Common questions\n\n${faq}\n\nAll tools: ${origin}/index.md\nMachine-readable catalog: ${origin}/catalog.json\n`;
}
