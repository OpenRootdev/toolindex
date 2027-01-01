'use strict';
const $ = selector => document.querySelector(selector);
const rows = [...document.querySelectorAll('.listing')];
const base = document.body.dataset.siteBase;
let category = 'All';
// Fisher-Yates runs once so search, filters and expiry checks never move the mix.
const shuffled = [...rows];
for (let i = shuffled.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}
const randomRank = new Map(shuffled.map((row, i) => [row, i]));

function activeBadgeBoost(row) {
  const now = Date.now();
  const start = Date.parse(row.dataset.boostStart);
  const end = Date.parse(row.dataset.boostEnd);
  const checked = Date.parse(row.dataset.boostChecked);
  return start <= now && now < end && checked <= now && now - checked <= 48 * 3600 * 1000;
}
function activeEmeraldSpot(row) {
  const spot = Number(row.dataset.emeraldBoostSpot || 0);
  const end = Date.parse(row.dataset.emeraldBoostEnd);
  return spot > 0 && end > Date.now() ? spot : 0;
}
function activeBoost(row) {
  return activeEmeraldSpot(row) > 0 || activeBadgeBoost(row);
}

let closeInlinePreview = () => {};
let inlinePreviewOpen = () => false;

const SEARCH_SYNONYM_GROUPS = [
  {
    triggers: new Set(['addon', 'addons', 'add-on', 'add-ons', 'plugin', 'plugins', 'plug-in', 'plug-ins', 'extension', 'extensions']),
    stems: ['addon', 'add-on', 'plugin', 'plug-in', 'extension']
  }
];
function expandSearchToken(tok) {
  for (const g of SEARCH_SYNONYM_GROUPS) {
    if (g.triggers.has(tok)) return g.stems;
  }
  return [tok];
}

function refreshResults() {
  closeInlinePreview({animate: false});
  const query = $('#search').value.toLocaleLowerCase().trim();
  const tokens = query ? query.split(/\s+/).filter(Boolean).map(expandSearchToken) : [];
  const order = $('#sort-order')?.value || 'random';
  const ordered = [...rows].sort((a, b) => {
    const sa = activeEmeraldSpot(a), sb = activeEmeraldSpot(b);
    if (sa !== sb) {
      if (sa > 0 && sb > 0) return sa - sb;
      return sa > 0 ? -1 : 1;
    }
    const ba = activeBadgeBoost(a), bb = activeBadgeBoost(b);
    if (ba !== bb) return ba ? -1 : 1;
    if (order === 'popular') return Number(b.dataset.visits || 0) - Number(a.dataset.visits || 0) || randomRank.get(a) - randomRank.get(b);
    if (order === 'recent') return (Date.parse(b.dataset.published) || 0) - (Date.parse(a.dataset.published) || 0) || randomRank.get(a) - randomRank.get(b);
    return randomRank.get(a) - randomRank.get(b);
  });
  if ($('#sort-help')) $('#sort-help').textContent = ({random:'A fresh mix of tools on each visit.', popular:'Most tool-page visits since counting began. Ties keep the random order.', recent:'Newest listings first.'})[order];
  let count = 0;
  for (const row of ordered) {
    const type = $('#tool-type').value, open = $('#open-source')?.value || 'All', lang = $('#language-filter')?.value || 'All';
    const matchCategory = category === 'All' || (category === 'Awarded' ? row.dataset.awarded === 'true' : row.dataset.category === category);
    const hay = (row.dataset.search || '').toLocaleLowerCase();
    const matchQuery = !tokens.length || tokens.every(alts => alts.some(a => hay.includes(a)));
    row.hidden = !(matchCategory && (type === 'All' || row.dataset.type === type) && (open === 'All' || row.dataset.openSource === open) && (lang === 'All' || row.dataset.language === lang) && matchQuery);
    if (!row.hidden) count++;
    $('#listings').append(row);
    const label = row.querySelector('[data-boost-for]');
    if (label) label.hidden = !activeBoost(row);
  }
  const emptyEl = $('#empty');
  if (category === 'Awarded') {
    emptyEl.textContent = 'No tools have earned Awarded yet. Win 1st place in a Weekly Workshop or reach 20+ award weight from 3+ members.';
  } else {
    emptyEl.replaceChildren();
    const msg = document.createElement('span');
    msg.textContent = 'No tools match these filters yet. Try adjusting your search or exploring MCP servers.';
    const actions = document.createElement('span');
    actions.className = 'empty-actions';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'empty-btn';
    resetBtn.textContent = 'Reset filters';
    resetBtn.onclick = () => {
      if (ssrFiltered) { location.assign(buildBrowseUrl({reset: true})); return; }
      $('#search').value = '';
      $('#tool-type').value = 'All';
      if ($('#open-source')) $('#open-source').value = 'All';
      if ($('#language-filter')) $('#language-filter').value = 'All';
      const allBtn = $('#categories [data-category="All"]');
      if (allBtn && category !== 'All') allBtn.click();
      else refreshResults();
    };
    actions.append(resetBtn);
    if ($('#tool-type').value !== 'MCP server') {
      const mcpBtn = document.createElement('button');
      mcpBtn.type = 'button';
      mcpBtn.className = 'empty-btn';
      mcpBtn.textContent = 'Browse MCP servers';
      mcpBtn.onclick = () => {
        $('#tool-type').value = 'MCP server';
        category = 'All';
        if (ssrFiltered) { location.assign(buildBrowseUrl()); return; }
        const allBtn = $('#categories [data-category="All"]');
        if (allBtn) allBtn.click();
        else refreshResults();
      };
      actions.append(mcpBtn);
    }
    emptyEl.append(msg, actions);
  }
  emptyEl.hidden = count > 0;
  $('#count').textContent = count + ' tool' + (count === 1 ? '' : 's') + ' shown';
  syncBrowseQuery();
}
const ssrFiltered = $('#listings')?.dataset.ssrFiltered === '1';
let ssrUrlSince = '', ssrUrlDays = '';
function buildBrowseUrl({reset = false} = {}) {
  const next = new URLSearchParams();
  if (!reset) {
    const q = $('#search').value.trim();
    const type = $('#tool-type').value;
    const open = $('#open-source')?.value || 'All';
    const lang = $('#language-filter')?.value || 'All';
    const sort = $('#sort-order')?.value || 'random';
    if (q) next.set('q', q);
    if (type && type !== 'All') next.set('type', type);
    if (category && category !== 'All') next.set('category', category);
    if (lang && lang !== 'All') next.set('language', lang);
    if (open && open !== 'All') next.set('open', open);
    if (sort && sort !== 'random') next.set('sort', sort);
    if (ssrUrlSince) next.set('since', ssrUrlSince);
    if (ssrUrlDays) next.set('days', ssrUrlDays);
  }
  const qs = next.toString();
  return location.pathname + (qs ? '?' + qs : '') + location.hash;
}
function syncBrowseQuery() {
  if (!$('#search')) return;
  const target = buildBrowseUrl();
  if (target !== location.pathname + location.search + location.hash) history.replaceState(null, '', target);
}
const BROWSE_TYPE_ALIASES = {
  mcp: 'MCP server', 'mcp-server': 'MCP server', 'mcp_server': 'MCP server', 'mcp servers': 'MCP server',
  skill: 'Skill', skills: 'Skill', 'agent-skill': 'Skill',
  cli: 'CLI', clis: 'CLI', terminal: 'CLI',
  api: 'API', apis: 'API', sdk: 'API',
  lib: 'Library', library: 'Library', libraries: 'Library',
  plugin: 'Plugin', plugins: 'Plugin', 'plug-in': 'Plugin', 'plug-ins': 'Plugin', extension: 'Plugin', extensions: 'Plugin', addon: 'Plugin', addons: 'Plugin', 'add-on': 'Plugin', 'add-ons': 'Plugin',
  workflow: 'Workflow', workflows: 'Workflow',
  harness: 'Harness', harnesses: 'Harness',
  other: 'Other'
};
const BROWSE_CAT_ALIASES = {
  '3d': '3D & Blender', blender: '3D & Blender', '3d-blender': '3D & Blender', '3d and blender': '3D & Blender',
  ops: 'Operations', devops: 'Operations', operations: 'Operations', infra: 'Operations',
  coding: 'Coding', code: 'Coding', dev: 'Coding',
  research: 'Research', search: 'Research',
  data: 'Data', db: 'Data', database: 'Data',
  creative: 'Creative', design: 'Creative', media: 'Creative',
  awarded: 'Awarded', other: 'Other'
};
const BROWSE_OPEN_ALIASES = {yes: 'yes', 'true': 'yes', '1': 'yes', no: 'no', 'false': 'no', '0': 'no'};
const BROWSE_LANG_ALIASES = {
  rs: 'rust', rustlang: 'rust', 'c++': 'cpp', cxx: 'cpp', cplusplus: 'cpp',
  asm: 'assembly', x86: 'assembly', x86_64: 'assembly', arm64: 'assembly', nasm: 'assembly',
  py: 'python', python3: 'python', ts: 'typescript', js: 'javascript', node: 'javascript', nodejs: 'javascript',
  golang: 'go', bash: 'shell', sh: 'shell', zsh: 'shell', pwsh: 'shell', powershell: 'shell'
};
const BROWSE_SORT_ALIASES = {popular: 'popular', visits: 'popular', recent: 'recent', newest: 'recent', random: 'random'};
function setSelectParam(sel, val, aliases = null) {
  if (!sel || !val) return;
  const raw = String(val).trim().toLowerCase();
  const mapped = aliases && aliases[raw] ? aliases[raw].toLowerCase() : raw;
  const match = [...sel.options].find(o => o.value.toLowerCase() === mapped || o.textContent.toLowerCase() === mapped);
  if (match) sel.value = match.value;
}

// Ordinary links navigate to complete static pages. Older listing badges still work.
function legacyLink() {
  if (document.body.dataset.page !== 'home') return;
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  if (rows.some(row => row.dataset.toolId === id)) location.replace(base + 'tools/' + id + '/');
}

if ($('#search')) {
  let ssrSearchTimer = null;
  const onBrowseChange = (immediate = true) => {
    if (!ssrFiltered) { refreshResults(); return; }
    const go = () => location.assign(buildBrowseUrl());
    if (immediate) go();
    else { clearTimeout(ssrSearchTimer); ssrSearchTimer = setTimeout(go, 350); }
  };
  $('#search').disabled = false;
  $('#search').addEventListener('input', () => onBrowseChange(false));
  $('#search').addEventListener('keydown', e => { if (e.key === 'Enter' && ssrFiltered) { e.preventDefault(); onBrowseChange(true); } });
  $('#tool-type').disabled = false;
  $('#tool-type').addEventListener('change', () => onBrowseChange(true));
  if ($('#open-source')) { $('#open-source').disabled = false; $('#open-source').addEventListener('change', () => onBrowseChange(true)); }
  if ($('#language-filter')) { $('#language-filter').disabled = false; $('#language-filter').addEventListener('change', () => onBrowseChange(true)); }
  $('#sort-order').disabled = false;
  $('#sort-order').addEventListener('change', () => onBrowseChange(true));
  const urlParams = new URLSearchParams(location.search);
  ssrUrlSince = urlParams.get('since') || '';
  ssrUrlDays = urlParams.get('days') || '';
  const reqQ = [urlParams.get('q'), urlParams.get('topic')].filter(Boolean).join(' ').trim();
  if (reqQ) $('#search').value = reqQ;
  setSelectParam($('#tool-type'), urlParams.get('type'), BROWSE_TYPE_ALIASES);
  setSelectParam($('#open-source'), urlParams.get('open') || urlParams.get('open_source'), BROWSE_OPEN_ALIASES);
  setSelectParam($('#language-filter'), urlParams.get('language') || urlParams.get('lang'), BROWSE_LANG_ALIASES);
  $('#listings')?.addEventListener('click', e => {
    const pill = e.target.closest('a[data-lang-filter]');
    if (!pill || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const sel = $('#language-filter');
    if (!sel) return;
    const slug = pill.dataset.langFilter;
    if ([...sel.options].some(o => o.value === slug)) {
      e.preventDefault();
      sel.value = slug;
      onBrowseChange(true);
    }
  });
  setSelectParam($('#sort-order'), urlParams.get('sort'), BROWSE_SORT_ALIASES);
  const rawCat = urlParams.get('category') || (['yes', 'true', '1'].includes(String(urlParams.get('awarded') || '').toLowerCase()) ? 'Awarded' : '');
  const reqCategory = rawCat ? (BROWSE_CAT_ALIASES[rawCat.trim().toLowerCase()] || rawCat.trim()) : '';
  for (const button of $('#categories').children) {
    button.disabled = false;
    const value = button.dataset.category || button.textContent;
    if (reqCategory && value.toLowerCase() === reqCategory.toLowerCase()) {
      category = value;
    }
    button.addEventListener('click', () => {
      category = value;
      for (const sibling of $('#categories').children) sibling.setAttribute('aria-pressed', String(sibling === button));
      onBrowseChange(true);
    });
  }
  if (reqCategory) {
    for (const sibling of $('#categories').children) {
      const value = sibling.dataset.category || sibling.textContent;
      sibling.setAttribute('aria-pressed', String(value === category));
    }
  }
  if (!ssrFiltered) refreshResults();
  else {
    const emptyEl = $('#empty');
    if (emptyEl) emptyEl.hidden = rows.length > 0;
  }
  legacyLink();
  window.addEventListener('hashchange', legacyLink);
}

// Count visible detail-page visits once per tab session. The server stores aggregate totals. The session
// cookie goes along so a signed-in visit can count once a day for a tool competing in the workshop.
const detailTool = document.body.dataset.page === 'detail' && document.querySelector('[data-tool-id]');
if (detailTool) {
  let recording = false;
  const recordVisit = async () => {
    if (document.hidden || recording) return;
    const key = 'toolindex-visit:' + detailTool.dataset.toolId;
    try { if (sessionStorage.getItem(key)) return; } catch {}
    recording = true;
    try {
      const response = await fetch('/api/public/tools/' + encodeURIComponent(detailTool.dataset.toolId) + '/visit', {method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:'{}'});
      if (response.ok) { try { sessionStorage.setItem(key, '1'); } catch {} }
    } catch {} finally { recording = false; }
  };
  recordVisit();
  document.addEventListener('visibilitychange', recordVisit);
}

function refreshBoosts() {
  for (const harness of document.querySelectorAll('[data-tool-id]')) {
    for (const label of harness.querySelectorAll('[data-boost-for]')) label.hidden = !activeBoost(harness);
  }
  if ($('#search') && !ssrFiltered && !inlinePreviewOpen()) refreshResults();
}
refreshBoosts();
// Refresh promotional placement when an open tab outlives a grant or check.
setInterval(refreshBoosts, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshBoosts(); });

const COPY_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="1"></rect><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"></path></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
for (const button of document.querySelectorAll('.copy[data-copy-target]')) {
  button.hidden = false;
  const isIcon = button.classList.contains('copy-icon-btn');
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copyTarget);
    try {
      await navigator.clipboard.writeText(source.textContent);
      if (isIcon) {
        button.innerHTML = CHECK_SVG;
        button.classList.add('is-copied');
        button.title = 'Copied!';
      } else {
        button.textContent = 'Copied';
      }
      $('#announcement').textContent = 'Copied to clipboard';
      setTimeout(() => {
        if (isIcon) {
          button.innerHTML = COPY_SVG;
          button.classList.remove('is-copied');
          button.title = 'Copy';
        } else {
          button.textContent = 'Copy';
        }
      }, 1800);
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(source);
      selection.removeAllRanges();
      selection.addRange(range);
      if (!isIcon) button.textContent = 'Select and copy';
      $('#announcement').textContent = 'Text selected for manual copying.';
    }
  });
}

// Listing page Dark / Light embed badge switcher: updates the copyable Markdown snippet live.
for (const picker of document.querySelectorAll('[data-badge-picker]')) {
  const target = document.getElementById(picker.dataset.target);
  const buttons = [...picker.querySelectorAll('.badge-variant')];
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === btn));
      if (target && btn.dataset.snippet) {
        const code = target.querySelector('code') || target;
        code.textContent = btn.dataset.snippet;
      }
    });
  }
}

// Mobile foldable navigation bar toggle.
const navToggle = document.getElementById('nav-toggle');
const mainNav = document.getElementById('main-nav');
const siteHeader = document.querySelector('.site-header');
if (navToggle && mainNav && siteHeader) {
  const setNavOpen = open => {
    navToggle.setAttribute('aria-expanded', String(open));
    siteHeader.classList.toggle('nav-open', open);
    mainNav.classList.toggle('is-open', open);
  };
  navToggle.addEventListener('click', e => {
    e.stopPropagation();
    setNavOpen(navToggle.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('click', e => {
    if (siteHeader.classList.contains('nav-open') && !siteHeader.contains(e.target)) setNavOpen(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && siteHeader.classList.contains('nav-open')) { setNavOpen(false); navToggle.focus(); }
  });
  mainNav.addEventListener('click', e => {
    if (e.target.closest('a')) setNavOpen(false);
  });
}

// Remove the logo container cleanly if an optional external image fails to load.
for (const image of document.querySelectorAll('.tool-logo')) {
  const fallback = () => { image.parentElement?.remove(); };
  image.addEventListener('error', fallback);
  if (image.complete && image.naturalWidth === 0) fallback();
}

// Award badges: all 9 pixelated awards, highest value first. Special high-tier awards shine cleanly via CSS alpha masks.
const AWARD_KINDS = [
  ['crown', 'Emerald Crown', 'Emerald Crowns', 'prismatic'],
  ['anvil', 'Anvil', 'Anvils', 'gold'],
  ['gear', 'Golden Gear', 'Golden Gears', 'gold'],
  ['rocket', 'Rocket', 'Rockets', 'gold'],
  ['hammer', "Smith's Hammer", "Smith's Hammers", ''],
  ['brain', 'Big Brain', 'Big Brains', ''],
  ['coffee', 'Coffee', 'Coffees', ''],
  ['nail', 'Iron Nail', 'Iron Nails', ''],
  ['spark', 'Spark', 'Sparks', '']
];
function pixelAwardIcon(kind, size, shine = '') {
  const wrap = document.createElement('span');
  wrap.className = 'award-icon' + (shine ? ' shine-wrap shine-' + shine : '');
  const img = document.createElement('img');
  img.className = 'pixelated';
  img.src = '/assets/awards/' + kind + '.png';
  img.alt = ''; img.width = size; img.height = size;
  wrap.append(img);
  if (shine) {
    const m = document.createElement('i');
    m.className = 'shine-mask mask-award-' + kind;
    m.setAttribute('aria-hidden', 'true');
    wrap.append(m);
  }
  return wrap;
}
function awardBadges(toolId, counts, {large = false} = {}) {
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const given = AWARD_KINDS.filter(([kind]) => counts?.[kind] > 0);
  if (!given.length) return null;
  const box = make('div', undefined, 'award-badges' + (large ? ' large' : ''));
  const pop = make('div', undefined, 'award-givers'); pop.hidden = true; pop.setAttribute('role', 'dialog');
  let open = '';
  const close = () => { pop.hidden = true; open = ''; box.querySelectorAll('button').forEach(b => b.setAttribute('aria-expanded', 'false')); };
  for (const [kind, one, many, shine] of given) {
    const n = counts[kind], b = make('button', undefined, 'award-badge award-' + kind); b.type = 'button';
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', n + ' ' + (n === 1 ? one : many) + '. Show who gave ' + (n === 1 ? 'it' : 'them') + '.');
    const size = large ? 24 : 18;
    b.append(pixelAwardIcon(kind, size, shine), make('strong', String(n)));
    if (large) b.append(make('span', n === 1 ? one : many));
    b.onclick = async e => {
      e.preventDefault();
      if (open === kind) { close(); return; }
      close(); open = kind; b.setAttribute('aria-expanded', 'true');
      pop.replaceChildren(make('p', 'Loading…', 'hint')); pop.hidden = false;
      try {
        const r = await fetch('/api/tools/' + encodeURIComponent(toolId) + '/awards/' + kind);
        const {givers} = await r.json(); if (open !== kind) return;
        const list = make('ul');
        for (const g of givers) {
          const li = make('li');
          if (g.handle) { const a = make('a', g.displayName); a.href = '/people/' + encodeURIComponent(g.handle) + '/'; li.append(a); } else li.append(g.displayName);
          li.append(make('time', ' · ' + (g.createdAt || '').slice(0, 10)));
          list.append(li);
        }
        pop.replaceChildren(make('strong', (givers.length === 1 ? one : many) + ' from'), list);
      } catch { pop.replaceChildren(make('p', 'Could not load the givers.', 'hint')); }
    };
    box.append(b);
  }
  box.append(pop);
  document.addEventListener('click', e => { if (!box.contains(e.target)) close(); });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  return box;
}
// Browse cards: one request for every listing's award counts.
if (rows.length) {
  fetch('/api/awards', {cache: 'no-cache'}).then(r => r.ok ? r.json() : {awards: {}}).then(({awards}) => {
    for (const row of rows) {
      const badges = awardBadges(row.dataset.toolId, awards[row.dataset.toolId]);
      if (badges) (row.querySelector('.listing-body p.by') || row.querySelector('.listing-body h2'))?.after(badges);
    }
  }).catch(() => {});
}

// Community panel on tool pages: awards now, reviews later. Loaded from the server so user text never
// enters the static page, catalog.json or the Markdown copies that agents read.
const communityTool = document.body.dataset.page === 'detail' && document.querySelector('[data-tool-id]');
if (communityTool) {
  const id = communityTool.dataset.toolId;
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const icon = (kind, size) => Object.assign(make('img'), {src: '/assets/awards/' + kind + '.svg', alt: '', width: size, height: size});
  const panel = make('section', undefined, 'community-panel'); panel.setAttribute('aria-labelledby', 'community-title'); panel.hidden = true;
  communityTool.after(panel);
  const render = data => {
    const {awards, me} = data;
    // The awards a listing has received, and any Hall of Fame / workshop honours, sit at the top under its name.
    const heading = communityTool.querySelector('h1');
    communityTool.querySelector('.listing-honours')?.remove();
    const honours = make('div', undefined, 'listing-honours'), badges = awardBadges(id, awards.counts, {large: true});
    if (data.awarded) {
      const aw = make('a', 'Awarded #' + data.awarded.rank + ' · ' + data.awarded.reason, 'ribbon ribbon-awarded');
      aw.href = '/awarded/';
      honours.append(aw);
      const labelRow = communityTool.querySelector('.detail-head .labels');
      if (labelRow && !labelRow.querySelector('.label-awarded')) {
        labelRow.prepend(make('span', 'Awarded', 'label label-awarded'));
      }
    }
    if (data.ribbon) {
      const link = make('a', (['', 'Winner', 'Second place', 'Third place'][data.ribbon.place]) + ' · Workshop ' + data.ribbon.week, 'ribbon'); link.href = '/workshop/'; honours.append(link);
    }
    if (badges) honours.append(badges);
    if (honours.childElementCount) heading.after(honours);
    const head = make('div', undefined, 'community-head'), title = make('h2', 'Awards & Reviews'); title.id = 'community-title';
    head.append(title, make('p', 'Spend earned emeralds on pixelated awards for tools you rate. Higher-tier awards shine.', 'hint'));
    const parts = [head];
    // Reddit-style award menu: compact trigger button that opens a clean grid popover with all 9 awards + prices.
    const action = make('div', undefined, 'award-actions award-menu-host'), note = make('p', undefined, 'hint'); note.setAttribute('role', 'status');
    if (!me.signedIn) { const link = make('a', 'Sign in to give an award'); link.href = '/account/sign-in/?next=' + encodeURIComponent(location.pathname); action.append(link); }
    else if (!me.profile) { const link = make('a', 'Create your profile to give awards'); link.href = '/account/'; action.append(link); }
    else if (me.owner) action.append(make('p', 'This is your tool. Others can give it awards.', 'hint'));
    else if (me.awardedThisWeek) action.append(make('p', 'You gave this tool an award this week. You can give it another next week.', 'hint'));
    else {
      const trigger = make('button', undefined, 'award-trigger'); trigger.type = 'button'; trigger.setAttribute('aria-expanded', 'false');
      const trigIcon = make('img', undefined, 'pixelated'); Object.assign(trigIcon, {src: '/assets/awards/spark.png', alt: '', width: 16, height: 16});
      trigger.append(trigIcon, make('span', 'Give award'), make('span', '▾', 'award-caret'));
      const bal = make('span', undefined, 'award-menu-balance');
      const balEm = make('img'); Object.assign(balEm, {src: '/assets/emerald.svg', alt: 'Emeralds', width: 11, height: 18});
      bal.append(balEm, make('strong', String(me.balance)));
      const pop = make('div', undefined, 'award-popover'); pop.hidden = true; pop.setAttribute('role', 'dialog');
      const popHead = make('div', undefined, 'award-popover-head');
      const closeBtn = make('button', 'Close', 'quiet'); closeBtn.type = 'button';
      popHead.append(make('strong', 'Give a Pixel Award'), closeBtn);
      const grid = make('div', undefined, 'award-popover-grid');
      for (const a of awards.catalog) {
        const b = make('button', undefined, 'award-option'); b.type = 'button'; b.disabled = me.balance < a.cost;
        const price = make('span', undefined, 'award-option-price');
        const em = make('img'); em.src = '/assets/emerald.svg'; em.alt = ''; em.width = 10; em.height = 16;
        price.append(em, make('span', String(a.cost)));
        b.append(pixelAwardIcon(a.id, 34, a.shine || ''), make('strong', a.name), make('small', a.label), price);
        b.onclick = async () => {
          if (!confirm('Give ' + a.name + ' for ' + a.cost + ' emeralds?')) return;
          for (const x of grid.querySelectorAll('button')) x.disabled = true;
          try {
            const r = await fetch('/api/tools/' + encodeURIComponent(id) + '/awards', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({kind: a.id})});
            const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not give the award.');
            pop.hidden = true;
            await load(); panel.querySelector('.award-actions .hint')?.replaceChildren('Thank you. Your ' + a.name + ' is on this tool.');
          } catch (e) { note.textContent = e.message; for (const x of grid.querySelectorAll('button')) x.disabled = false; }
        };
        grid.append(b);
      }
      const closePop = () => { pop.hidden = true; trigger.setAttribute('aria-expanded', 'false'); };
      trigger.onclick = e => { e.stopPropagation(); const open = pop.hidden; pop.hidden = !open; trigger.setAttribute('aria-expanded', String(open)); };
      closeBtn.onclick = closePop;
      document.addEventListener('click', e => { if (!action.contains(e.target)) closePop(); });
      pop.append(popHead, grid);
      action.append(trigger, bal, pop);
    }
    action.append(note); parts.push(action, ...reviewSection(data), ...commentsSection(data));
    panel.replaceChildren(...parts); panel.hidden = false;
    renderChangelogAside(data);
    if (!openedChangelogFromParam && data.me?.owner && new URLSearchParams(location.search).get('changelog') === 'new') {
      openedChangelogFromParam = true;
      history.replaceState(null, '', location.pathname + location.hash);
      openChangelogModal(null);
    }
  };
  let openedChangelogFromParam = false;
  const CHANGE_TYPES = [
    ['new', 'New'],
    ['improved', 'Improved'],
    ['fixed', 'Fixed'],
    ['breaking', 'Breaking'],
    ['announcement', 'Announcement']
  ];
  const CHANGE_LABELS = Object.fromEntries(CHANGE_TYPES);

  function openChangelogModal(existing = null) {
    document.querySelector('.cl-modal-backdrop')?.remove();
    const backdrop = make('div', undefined, 'cl-modal-backdrop');
    const dialog = make('div', undefined, 'cl-modal');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'cl-modal-title');

    const head = make('div', undefined, 'cl-modal-head');
    const h2 = make('h2', existing ? 'Edit changelog entry' : 'New changelog entry');
    h2.id = 'cl-modal-title';
    const xBtn = make('button', '×', 'cl-modal-close');
    xBtn.type = 'button'; xBtn.setAttribute('aria-label', 'Close');
    const close = () => { backdrop.remove(); document.removeEventListener('keydown', onEsc); };
    const onEsc = e => { if (e.key === 'Escape') close(); };
    xBtn.onclick = close;
    backdrop.onclick = e => { if (e.target === backdrop) close(); };
    document.addEventListener('keydown', onEsc);
    head.append(h2, xBtn);

    const form = make('form', undefined, 'cl-modal-form');
    form.noValidate = true;

    const titleLbl = make('label', 'Title');
    const titleInp = make('input');
    titleInp.name = 'title'; titleInp.required = true; titleInp.maxLength = 120; titleInp.minLength = 3;
    titleInp.placeholder = 'Dark mode is live';
    titleInp.value = existing?.title || '';
    const titleCount = make('small', (titleInp.value.length) + ' / 120', 'cl-char-count');
    titleInp.oninput = () => { titleCount.textContent = titleInp.value.length + ' / 120'; };
    titleLbl.append(titleInp, titleCount);

    const bodyLbl = make('label', 'Description');
    const bodyInp = make('textarea');
    bodyInp.name = 'body'; bodyInp.required = true; bodyInp.rows = 6; bodyInp.maxLength = 4000; bodyInp.minLength = 10;
    bodyInp.placeholder = 'Describe what changed, what improved, or what users should try next…';
    bodyInp.value = existing?.body || '';
    const bodyCount = make('small', (bodyInp.value.length) + ' / 4,000 chars', 'cl-char-count');
    bodyInp.oninput = () => { bodyCount.textContent = bodyInp.value.length + ' / 4,000 chars'; };
    bodyLbl.append(bodyInp, bodyCount);

    const metaRow = make('div', undefined, 'cl-modal-meta-row');
    const typeLbl = make('label', 'Change type');
    const typeSel = make('select'); typeSel.name = 'type';
    for (const [val, lbl] of CHANGE_TYPES) typeSel.append(new Option(lbl, val));
    typeSel.value = existing?.type || 'new';
    typeLbl.append(typeSel);

    const verLbl = make('label', 'Version');
    const verInp = make('input');
    verInp.name = 'version'; verInp.maxLength = 40; verInp.placeholder = 'v1.0.0';
    verInp.value = existing?.version || '';
    verLbl.append(verInp);

    const dateLbl = make('label', 'Published');
    const dateInp = make('input');
    dateInp.type = 'date'; dateInp.name = 'date';
    dateInp.value = existing?.date || new Date().toISOString().slice(0, 10);
    dateLbl.append(dateInp);
    metaRow.append(typeLbl, verLbl, dateLbl);

    const statusBox = make('div', undefined, 'form-notice'); statusBox.hidden = true; statusBox.setAttribute('role', 'status');
    const foot = make('div', undefined, 'cl-modal-foot');
    const cancelBtn = make('button', 'Cancel', 'button-secondary'); cancelBtn.type = 'button'; cancelBtn.onclick = close;
    const submitBtn = make('button', existing ? 'Save changes' : 'Publish', 'button'); submitBtn.type = 'submit';
    foot.append(cancelBtn, submitBtn);

    form.append(titleLbl, bodyLbl, metaRow, statusBox, foot);
    form.onsubmit = async e => {
      e.preventDefault();
      const payload = {
        title: titleInp.value.trim(),
        body: bodyInp.value.trim(),
        type: typeSel.value,
        version: verInp.value.trim(),
        date: dateInp.value.trim()
      };
      if (payload.title.length < 3) {
        statusBox.hidden = false; statusBox.className = 'form-notice is-error'; statusBox.textContent = 'Give a title of at least 3 characters.';
        titleInp.focus(); return;
      }
      if (payload.body.length < 10) {
        statusBox.hidden = false; statusBox.className = 'form-notice is-error'; statusBox.textContent = 'Write at least 10 characters describing the update.';
        bodyInp.focus(); return;
      }
      submitBtn.disabled = true; submitBtn.textContent = existing ? 'Saving…' : 'Publishing…';
      try {
        const url = existing
          ? '/api/tools/' + encodeURIComponent(id) + '/changelog/' + encodeURIComponent(existing.id)
          : '/api/tools/' + encodeURIComponent(id) + '/changelog';
        const r = await fetch(url, {
          method: existing ? 'PUT' : 'POST',
          credentials: 'same-origin',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(payload)
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Could not save changelog entry.');
        close();
        window.ToolIndexToast?.(existing ? 'Changelog entry updated.' : 'Changelog update published and shared to Feed!', 'success');
        await load();
      } catch (err) {
        statusBox.hidden = false; statusBox.className = 'form-notice is-error'; statusBox.textContent = err.message || 'Could not save.';
        window.ToolIndexToast?.(statusBox.textContent, 'error');
        submitBtn.disabled = false; submitBtn.textContent = existing ? 'Save changes' : 'Publish';
      }
    };

    dialog.append(head, form);
    backdrop.append(dialog);
    document.body.append(backdrop);
    titleInp.focus();
  }

  function renderChangelogAside({changelog = [], me}) {
    const host = document.querySelector('[data-changelog-host="' + id + '"]') || document.querySelector('.changelog-aside');
    if (!host) return;
    const head = make('div', undefined, 'cl-head');
    head.append(make('h3', 'Changelog'));
    if (me?.owner) {
      const addBtn = make('button', '+ New entry', 'cl-add-btn');
      addBtn.type = 'button';
      addBtn.onclick = () => openChangelogModal(null);
      head.append(addBtn);
    }
    const content = make('div', undefined, 'cl-content');
    if (!changelog.length) {
      content.append(make('p', me?.owner ? 'Share progress, fixes, and new releases — updates also appear in the Feed.' : 'No updates posted yet.', 'hint cl-empty'));
    } else {
      const ul = make('ul', undefined, 'cl-list');
      for (const c of changelog.slice(0, 8)) {
        const li = make('li', undefined, 'cl-item');
        const ih = make('div', undefined, 'cl-item-head');
        const ctype = CHANGE_LABELS[c.type] ? c.type : 'new';
        ih.append(make('span', CHANGE_LABELS[ctype], 'cl-type is-' + ctype));
        if (c.version) ih.append(make('span', c.version, 'cl-ver'));
        const tm = make('time', c.date || (c.createdAt || '').slice(0, 10), 'cl-date');
        ih.append(tm);
        li.append(ih, make('strong', c.title, 'cl-title'), make('p', c.body, 'cl-body preserve-lines'));
        if (me?.owner && c.editable) {
          const acts = make('div', undefined, 'cl-item-acts');
          const ed = make('button', 'Edit', 'cl-act-btn'); ed.type = 'button';
          ed.onclick = () => openChangelogModal(c);
          const del = make('button', 'Delete', 'cl-act-btn is-danger'); del.type = 'button';
          del.onclick = async () => {
            if (!confirm('Delete changelog entry "' + c.title + '"?')) return;
            try {
              const r = await fetch('/api/tools/' + encodeURIComponent(id) + '/changelog/' + encodeURIComponent(c.id), {method: 'DELETE', credentials: 'same-origin'});
              const d = await r.json();
              if (!r.ok) throw new Error(d.error || 'Could not delete.');
              window.ToolIndexToast?.('Changelog entry deleted.', 'success');
              await load();
            } catch (err) { window.ToolIndexToast?.(err.message, 'error'); }
          };
          acts.append(ed, del);
          li.append(acts);
        } else if (me?.owner && c.source === 'github') {
          li.append(make('span', 'Via GitHub PR', 'hint cl-src-tag'));
        }
        ul.append(li);
      }
      content.append(ul);
    }
    host.replaceChildren(head, content);
  }

  let commentNotice = null;
  const commentsSection = ({comments = [], me}) => {
    const wrap = make('section', undefined, 'comments-section');
    wrap.setAttribute('aria-labelledby', 'comments-title');
    const title = make('h2', 'Comments (' + comments.length + ')'); title.id = 'comments-title';
    const sub = make('p', 'No minimum length — ask questions, share tips, or reply. Makers can reply right under their own tool (synced with Feed).', 'hint');
    const list = make('div', undefined, 'comment-list');
    list.setAttribute('data-user-content', 'comments');
    if (commentNotice) {
      const box = make('div', (commentNotice.kind === 'error' ? '' : '✓ ') + commentNotice.text, 'form-notice is-' + commentNotice.kind);
      box.setAttribute('role', 'status');
      list.append(box);
    }
    if (!comments.length) {
      list.append(make('p', 'No comments yet. Start the discussion below.', 'hint'));
    } else {
      for (const c of comments) {
        const item = make('article', undefined, 'comment-item' + (c.isMaker ? ' is-maker' : ''));
        const head = make('div', undefined, 'comment-head');
        if (c.handle) {
          const a = make('a', c.displayName, 'author-name'); a.href = '/people/' + encodeURIComponent(c.handle) + '/';
          head.append(a);
        } else {
          head.append(make('strong', c.displayName));
        }
        if (c.isMaker) head.append(make('span', 'Maker', 'maker-pill'));
        head.append(make('time', (c.createdAt || '').slice(0, 10), 'comment-date'));
        if (c.mine && c.status === 'held') head.append(make('span', 'waiting for a moderator', 'review-state'));
        item.append(head, make('p', c.text, 'comment-body preserve-lines'));
        if (me.signedIn && me.profile && !c.mine && c.status === 'live') {
          const rep = make('button', 'Report', 'quiet comment-report'); rep.type = 'button';
          rep.onclick = async () => {
            if (!confirm('Report this comment to moderators?')) return;
            try { await post('/api/report/feedReplies/' + encodeURIComponent(c.id)); rep.disabled = true; rep.textContent = 'Reported'; }
            catch (err) { window.ToolIndexToast?.(err.message, 'error'); }
          };
          item.append(rep);
        }
        list.append(item);
      }
    }
    wrap.append(title, sub, list);
    if (me.signedIn && me.profile) {
      const form = make('form', undefined, 'comment-form');
      form.noValidate = true;
      const lbl = make('label', me.owner ? 'Reply or post a note as the maker' : 'Add a comment');
      const box = make('textarea');
      box.rows = 3; box.maxLength = 500; box.required = true;
      box.placeholder = me.owner ? 'Answer questions, share tips, or follow up on feedback…' : 'Ask a question or share a quick tip…';
      lbl.append(box);
      const send = make('button', 'Post comment', 'button'); send.type = 'submit';
      const st = make('div', undefined, 'form-notice'); st.hidden = true; st.setAttribute('role', 'status');
      form.append(lbl, send, st);
      form.onsubmit = async e => {
        e.preventDefault();
        const text = box.value.trim();
        if (text.length < 2) {
          st.hidden = false; st.className = 'form-notice is-error'; st.textContent = 'Write a comment first.';
          box.focus(); return;
        }
        send.disabled = true; send.textContent = 'Posting…';
        try {
          const d = await post('/api/feed/tool/' + encodeURIComponent(id) + '/comments', {text});
          commentNotice = {kind: d.status === 'live' ? 'success' : 'pending', text: d.note || 'Comment posted.'};
          window.ToolIndexToast?.(commentNotice.text, d.status === 'live' ? 'success' : 'info');
          await load();
        } catch (err) {
          st.hidden = false; st.className = 'form-notice is-error'; st.textContent = err.message || 'Could not post comment.';
          window.ToolIndexToast?.(st.textContent, 'error');
          send.disabled = false; send.textContent = 'Post comment';
        }
      };
      wrap.append(form);
    } else if (!me.signedIn) {
      const a = make('a', 'Sign in to comment'); a.href = '/account/sign-in/?next=' + encodeURIComponent(location.pathname);
      wrap.append(a);
    } else {
      const a = make('a', 'Create your profile to comment'); a.href = '/account/';
      wrap.append(a);
    }
    return [wrap];
  };
  const post = async (url, body) => {
    const r = await fetch(url, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body || {})});
    const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Something went wrong.'); return d;
  };
  // Reviews are member text. They are shown with textContent only, and marked as member content for readers and agents.
  const reviewSection = ({reviews = [], me}) => {
    const title = make('h2', 'Reviews'), list = make('div', undefined, 'review-list');
    list.setAttribute('data-user-content', 'reviews'); list.setAttribute('aria-label', 'Reviews written by ToolIndex members');
    const status = make('p', undefined, 'hint'); status.setAttribute('role', 'status');
    for (const r of reviews) {
      const item = make('article', undefined, 'review' + (r.mine ? ' is-mine' : '')), head = make('p', undefined, 'review-by');
      if (r.handle) { const a = make('a', r.displayName); a.href = '/people/' + encodeURIComponent(r.handle) + '/'; head.append(a); } else head.append(r.displayName);
      head.append(' · ' + r.createdAt.slice(0, 10));
      if (r.mine && r.status !== 'live') head.append(make('span', r.status === 'held' ? ' · waiting for a moderator' : ' · hidden after reports', 'review-state'));
      const body = make('p', r.text, 'preserve-lines'), tools = make('div', undefined, 'review-tools');
      tools.append(make('span', r.helpful + ' found this helpful', 'hint'));
      if (me.signedIn && me.profile && !r.mine && r.status === 'live') {
        const helpful = make('button', r.voted ? 'Marked helpful' : 'Helpful'); helpful.type = 'button'; helpful.disabled = r.voted;
        helpful.onclick = async () => { try { await post('/api/reviews/' + encodeURIComponent(r.id) + '/helpful'); await load(); } catch (e) { status.textContent = e.message; } };
        const report = make('button', 'Report'); report.type = 'button'; report.className = 'quiet';
        report.onclick = async () => { if (!confirm('Report this review to the moderators?')) return; try { await post('/api/report/reviews/' + encodeURIComponent(r.id)); report.disabled = true; report.textContent = 'Reported'; } catch (e) { status.textContent = e.message; } };
        tools.append(helpful, report);
      }
      item.append(head, body, tools); list.append(item);
    }
    if (!reviews.length) list.append(make('p', 'No reviews yet.', 'hint'));
    const reviewLead = make('p', 'Reviews are written by members who tried the tool (40+ chars, no links, +10 emeralds after 24h). Have a quick question instead? ', 'hint');
    const jumpCom = make('a', 'Use Comments below →'); jumpCom.href = '#comments-title';
    reviewLead.append(jumpCom);
    const parts = [title, reviewLead];
    if (reviewNotice) {
      const box = make('div', (reviewNotice.kind === 'error' ? '' : '✓ ') + reviewNotice.text, 'form-notice is-' + reviewNotice.kind + ' review-notice');
      box.setAttribute('role', 'status');
      parts.push(box);
    } else if (reviews.some(r => r.mine && r.status === 'held')) {
      const box = make('div', 'Your review below was received and is waiting for moderator approval before appearing publicly.', 'form-notice is-pending review-notice');
      box.setAttribute('role', 'status');
      parts.push(box);
    }
    parts.push(list);
    if (me.signedIn && me.profile && !me.owner && !reviews.some(r => r.mine)) {
      const form = make('form', undefined, 'review-form'), label = make('label', 'Write a review'), box = make('textarea');
      form.noValidate = true;
      box.rows = 5; box.minLength = 40; box.maxLength = 3000; box.required = true; box.placeholder = 'What did you use it for? What worked, and what did not? At least 40 characters, no links.';
      const count = make('small', '0 / 40 min chars', 'review-count');
      box.oninput = () => {
        const len = box.value.trim().length;
        count.textContent = len >= 40 ? '✓ ' + len + ' chars (ready)' : len + ' / 40 min chars';
        count.className = len >= 40 ? 'review-count is-ready' : 'review-count';
      };
      label.append(box, count);
      const send = make('button', 'Publish review', 'button');
      send.type = 'submit';
      const reviewStatus = make('div', undefined, 'form-notice'); reviewStatus.setAttribute('role', 'status'); reviewStatus.hidden = true;
      form.append(label, send, reviewStatus, make('p', 'Checked automatically for links, spam and language — goes live right away. Accepted reviews earn 10 emeralds after 24 hours.', 'hint'));
      form.onsubmit = async e => {
        e.preventDefault();
        const text = box.value.trim();
        if (text.length < 40) {
          reviewStatus.hidden = false;
          reviewStatus.className = 'form-notice is-error';
          reviewStatus.textContent = 'Reviews need at least 40 characters (currently ' + text.length + ' / 40). Share what you used the tool for and how it went.';
          box.focus();
          return;
        }
        send.disabled = true; send.textContent = 'Publishing review…';
        reviewStatus.hidden = false; reviewStatus.className = 'form-notice is-info'; reviewStatus.textContent = 'Sending your review…';
        try {
          const d = await post('/api/tools/' + encodeURIComponent(id) + '/reviews', {text});
          reviewNotice = {kind: d.status === 'live' ? 'success' : 'pending', text: d.note || 'Review submitted.'};
          window.ToolIndexToast?.(reviewNotice.text, d.status === 'live' ? 'success' : 'info');
          await load();
          const noticeEl = panel.querySelector('.review-notice') || panel.querySelector('.review-list');
          noticeEl?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
        } catch (err) {
          reviewStatus.hidden = false;
          reviewStatus.className = 'form-notice is-error';
          reviewStatus.textContent = err.message || 'Could not submit review.';
          send.disabled = false; send.textContent = 'Publish review';
        }
      };
      parts.push(form);
    } else if (me.signedIn && me.profile && me.owner) {
      parts.push(make('p', 'You can’t review your own tool, but you can reply in Comments below or share updates in the Changelog on the right.', 'hint'));
    } else if (!me.signedIn) { const a = make('a', 'Sign in to write a review'); a.href = '/account/sign-in/?next=' + encodeURIComponent(location.pathname); parts.push(a); }
    parts.push(status);
    return parts;
  };
  let reviewNotice = null;
  const load = async () => {
    try { const r = await fetch('/api/tools/' + encodeURIComponent(id) + '/community', {credentials: 'same-origin'}); if (r.ok) render(await r.json()); } catch {}
  };
  load();
}

// Signed-in top header pills: clean black-bordered pixel streak flame + tall pixel emerald (no "emeralds" label).
const headerStats = document.getElementById('header-stats');
if (headerStats) {
  fetch('/api/me/header', {credentials: 'same-origin'}).then(r => r.ok ? r.json() : null).then(d => {
    if (!d?.signedIn) return;
    const mk = (href, src, w, h, val, label) => {
      const a = document.createElement('a'); a.className = 'hdr-stat-pill'; a.href = href; a.setAttribute('aria-label', label); a.title = label;
      const img = document.createElement('img'); img.src = src; img.alt = ''; img.width = w; img.height = h;
      const n = document.createElement('span'); n.textContent = String(val);
      a.append(img, n); return a;
    };
    headerStats.replaceChildren(
      mk('/account/', '/assets/streak-fire.svg', 16, 16, d.streak || 0, 'Daily streak: ' + (d.streak || 0) + ' days'),
      (() => { const p = mk('/account/', '/assets/emerald.svg', 11, 18, d.balance || 0, 'Emeralds: ' + (d.balance || 0)); p.dataset.headerEmeralds = '1'; return p; })()
    );
    headerStats.hidden = false;
    if (d.dailyEarned > 0 && typeof window.ToolIndexToast === 'function') {
      const label = (d.streak || 0) > 1 ? 'Daily challenge: Day ' + d.streak + ' visit streak!' : 'Daily challenge: Visit check-in complete!';
      window.ToolIndexToast(label, 'success', {emeralds: d.dailyEarned});
    }
  }).catch(() => {});
}

// Global top slide-down toast notification for saves, updates and errors across the site.
(() => {
  let tray = null, activeTimer = null, activeToast = null;
  function ensureTray() {
    if (tray && document.body.contains(tray)) return tray;
    tray = document.createElement('div');
    tray.id = 'ti-toast-tray';
    tray.className = 'ti-toast-tray';
    tray.setAttribute('aria-live', 'polite');
    document.body.append(tray);
    return tray;
  }
  function dismiss(node) {
    if (!node || !node.parentNode) return;
    if (activeTimer) { clearTimeout(activeTimer); activeTimer = null; }
    node.classList.add('is-leaving');
    setTimeout(() => { if (node.parentNode) node.remove(); if (activeToast === node) activeToast = null; }, 190);
  }
  window.ToolIndexToast = function showToast(message, kind = 'success', {duration, emeralds = 0, xp = 0} = {}) {
    const text = String(message || '').trim();
    if (!text) return;
    const host = ensureTray();
    if (activeTimer) { clearTimeout(activeTimer); activeTimer = null; }
    if (activeToast && activeToast.parentNode) activeToast.remove();

    const tone = kind === true ? 'error' : kind === false ? 'success' : (['error', 'info', 'success'].includes(kind) ? kind : 'success');
    const toast = document.createElement('div');
    toast.className = 'ti-toast is-' + tone + (emeralds > 0 || xp > 0 ? ' has-reward' : '');
    toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');

    const icon = document.createElement('span');
    icon.className = 'ti-toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = tone === 'error' ? '!' : tone === 'info' ? '…' : '✓';

    const body = document.createElement('span');
    body.className = 'ti-toast-msg';
    body.textContent = text;

    const rewards = document.createElement('span');
    rewards.className = 'ti-toast-rewards';
    if (emeralds > 0) {
      const emChip = document.createElement('span');
      emChip.className = 'ti-toast-chip is-emerald';
      const emImg = document.createElement('img');
      emImg.src = '/assets/emerald.svg'; emImg.alt = ''; emImg.width = 10; emImg.height = 16;
      emChip.append(document.createTextNode('+' + Number(emeralds).toLocaleString('en') + ' '), emImg);
      rewards.append(emChip);
    }
    if (xp > 0) {
      const xpChip = document.createElement('span');
      xpChip.className = 'ti-toast-chip is-xp';
      xpChip.textContent = '+' + Number(xp).toLocaleString('en') + ' XP';
      rewards.append(xpChip);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'ti-toast-close';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.textContent = '×';
    close.onclick = () => dismiss(toast);

    toast.append(icon, body, ...(rewards.childElementCount ? [rewards] : []), close);
    host.append(toast);
    activeToast = toast;

    const ms = duration ?? (tone === 'error' ? 9000 : tone === 'info' ? 3500 : (emeralds > 0 || xp > 0 ? 6000 : 4800));
    const startTimer = () => {
      if (ms > 0) activeTimer = setTimeout(() => dismiss(toast), ms);
    };
    toast.addEventListener('mouseenter', () => { if (activeTimer) { clearTimeout(activeTimer); activeTimer = null; } });
    toast.addEventListener('mouseleave', () => { if (activeToast === toast) startTimer(); });
    startTimer();
  };
})();

// Homepage: the top 3 of the latest finished workshop week, beside the heading.
const winnersBox = document.getElementById('hero-winners');
if (winnersBox) {
  fetch('/api/workshop/winners').then(r => r.ok ? r.json() : null).then(data => {
    if (!data?.winners?.length) return;
    const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
    winnersBox.querySelector('#hero-winners-title').textContent = 'Week ' + Number(data.week.split('-W')[1]) + ' winner';
    winnersBox.querySelector('.winners-empty').hidden = true;
    winnersBox.querySelector('.winners-list').replaceChildren(...data.winners.slice(0, 1).map(w => {
      const li = make('li', undefined, 'place-' + w.place), tool = make('a', w.toolName, 'winner-tool'), by = make('span', 'by ', 'winner-by');
      tool.href = '/tools/' + encodeURIComponent(w.toolId) + '/';
      if (w.handle) { const a = make('a', w.displayName); a.href = '/people/' + encodeURIComponent(w.handle) + '/'; by.append(a); } else by.append(w.displayName);
      li.append(make('span', ['', '1st', '2nd', '3rd'][w.place], 'winner-place'), tool, by);
      return li;
    }));
  }).catch(() => {});
}

// Inline Expanding Listing Preview on Browse & Collection grids:
// Clicking "Preview" expands the card across its own row and downward (rows above never move),
// smoothly gliding neighboring cards into the rows below with CSP-safe Web Animations FLIP,
// and centers the viewport on the expanded preview.
(() => {
  const grid = document.getElementById('listings');
  if (!grid || !rows.length) return;

  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const safeHttps = url => typeof url === 'string' && /^https:\/\//i.test(url.trim()) ? url.trim() : '';
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const toolCache = new Map();
  const toolInflight = new Map();
  const communityCache = new Map();
  const communityInflight = new Map();
  const activeAnims = new WeakMap();

  let state = null; // { card, anchor, id, reqToken }
  let pendingBtn = null;
  let seq = 0;

  inlinePreviewOpen = () => Boolean(state);

  const visibleCards = () => [...grid.children].filter(el => el.classList.contains('listing') && !el.hidden);
  const gridCols = () => {
    const tpl = getComputedStyle(grid).gridTemplateColumns || '';
    const n = tpl.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, n);
  };

  function cancelAnim(el) {
    const prev = activeAnims.get(el);
    if (prev) { try { prev.cancel(); } catch {} activeAnims.delete(el); }
  }

  function captureRects(cards) {
    const map = new Map();
    const vh = window.innerHeight || 900;
    for (const el of cards) {
      cancelAnim(el);
      const r = el.getBoundingClientRect();
      if (r.bottom >= -700 && r.top <= vh + 2400) {
        map.set(el, {left: r.left, top: r.top, width: r.width, height: r.height});
      }
    }
    return map;
  }

  function playFlip(beforeMap, {expandedCard = null, duration = 460} = {}) {
    if (reducedMotion()) return;
    const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    for (const [el, b] of beforeMap.entries()) {
      if (!el.isConnected || el.hidden) continue;
      const a = el.getBoundingClientRect();
      if (el === expandedCard) {
        const dx = b.left - a.left, dy = b.top - a.top;
        const insetTop = Math.max(0, Math.round(b.top - a.top));
        const insetLeft = Math.max(0, Math.round(b.left - a.left));
        const insetRight = Math.max(0, Math.round((a.left + a.width) - (b.left + b.width)));
        const insetBottom = Math.max(0, Math.round((a.top + a.height) - (b.top + b.height)));
        if (insetLeft > 1 || insetRight > 1 || insetBottom > 1 || insetTop > 1) {
          const anim = el.animate(
            [
              { clipPath: `inset(${insetTop}px ${insetRight}px ${insetBottom}px ${insetLeft}px)` },
              { clipPath: 'inset(0px 0px 0px 0px)' }
            ],
            { duration, easing }
          );
          activeAnims.set(el, anim);
          anim.onfinish = () => activeAnims.delete(el);
        } else if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          const anim = el.animate(
            [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
            { duration, easing }
          );
          activeAnims.set(el, anim);
          anim.onfinish = () => activeAnims.delete(el);
        }
        continue;
      }
      const dx = b.left - a.left, dy = b.top - a.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const anim = el.animate(
        [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
        { duration, easing }
      );
      activeAnims.set(el, anim);
      anim.onfinish = () => activeAnims.delete(el);
    }
  }

  function scrollToCenterCard(card) {
    const headerH = document.querySelector('.site-header')?.getBoundingClientRect().height || 74;
    const rect = card.getBoundingClientRect();
    const availH = window.innerHeight - headerH;
    let desiredTop;
    if (rect.height <= availH - 36) {
      desiredTop = window.scrollY + rect.top - headerH - (availH - rect.height) / 2;
    } else {
      desiredTop = window.scrollY + rect.top - headerH - 18;
    }
    desiredTop = Math.max(0, Math.round(desiredTop));
    if (Math.abs(desiredTop - window.scrollY) > 12) {
      window.scrollTo({ top: desiredTop, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
  }

  function clearPendingBtn() {
    if (!pendingBtn) return;
    pendingBtn.classList.remove('is-loading');
    if (pendingBtn.getAttribute('aria-expanded') !== 'true') pendingBtn.textContent = 'Preview';
    pendingBtn = null;
  }

  function updateCardButtons(card, open) {
    const btn = card.querySelector('.preview-btn');
    if (btn) {
      btn.classList.remove('is-loading');
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'Close preview' : 'Preview';
    }
    const viewLink = card.querySelector('.listing-action a:first-child');
    if (viewLink && !viewLink.dataset.origLabel) viewLink.dataset.origLabel = viewLink.textContent;
  }

  function restoreDOM(st) {
    if (!st) return;
    st.card.classList.remove('is-expanded');
    st.card.querySelector('.listing-preview')?.remove();
    st.card.querySelector('.preview-close-top')?.remove();
    updateCardButtons(st.card, false);
    if (st.anchor && st.anchor.parentNode === grid) {
      grid.insertBefore(st.card, st.anchor);
      st.anchor.remove();
    }
  }

  closeInlinePreview = ({animate = true} = {}) => {
    clearPendingBtn();
    seq++;
    if (!state) return;
    const cards = animate ? visibleCards() : [];
    const before = animate ? captureRects(cards) : null;
    const prev = state;
    state = null;
    restoreDOM(prev);
    if (animate && before) playFlip(before, {duration: 380});
  };

  const PREVIEW_TERM_LANGS = new Set(['bash', 'sh', 'shell', 'zsh', 'fish', 'powershell', 'pwsh', 'cmd', 'terminal', 'console']);
  const PREVIEW_CODE_RE = /^(?:\{|\[|<|import\s|export\s|from\s|def\s|class\s|function\s|const\s|let\s|var\s|\/\/|\/\*|<!--|---|\w+\s*=\s*[\[\{"'])/;
  function makeCopyBox(snippet, {kind = '', isCodeField = false, language = ''} = {}) {
    const lang = String(language || '').trim();
    const k = (kind === 'terminal' || kind === 'code') ? kind
      : lang ? (PREVIEW_TERM_LANGS.has(lang.toLowerCase()) ? 'terminal' : 'code')
      : isCodeField ? 'code'
      : PREVIEW_CODE_RE.test(String(snippet || '').trimStart()) ? 'code' : 'terminal';
    const wrap = make('div', undefined, 'codebox preview-codebox is-' + k);
    const bar = make('div', undefined, 'codebox-bar');
    const lbl = make('span', undefined, 'codebox-kind');
    if (k === 'terminal') {
      lbl.textContent = 'Terminal';
    } else {
      const gl = make('span', '</>', 'codebox-glyph'); gl.setAttribute('aria-hidden', 'true');
      lbl.append(gl, document.createTextNode(' ' + (lang ? lang.toUpperCase() : 'Code')));
    }
    const btn = make('button', undefined, 'copy copy-icon-btn'); btn.type = 'button';
    btn.setAttribute('aria-label', 'Copy'); btn.title = 'Copy'; btn.innerHTML = COPY_SVG;
    btn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(snippet);
        btn.innerHTML = CHECK_SVG; btn.classList.add('is-copied'); btn.title = 'Copied!';
        $('#announcement').textContent = 'Copied to clipboard';
        setTimeout(() => { btn.innerHTML = COPY_SVG; btn.classList.remove('is-copied'); btn.title = 'Copy'; }, 1600);
      } catch {}
    };
    bar.append(lbl, btn);
    const pre = make('pre'), code = make('code', snippet);
    pre.append(code);
    wrap.append(bar, pre);
    return wrap;
  }

  function fillCommunityBox(box, toolId, community) {
    box.replaceChildren(make('h4', 'Community'));
    if (community) {
      if (community.awarded) {
        const aw = make('a', 'Awarded #' + community.awarded.rank + ' · ' + community.awarded.reason, 'ribbon ribbon-awarded');
        aw.href = base + 'awarded/';
        box.append(aw);
      }
      const revCount = (community.reviews || []).length;
      const badges = awardBadges(toolId, community.awards?.counts, {large: false});
      if (badges) box.append(badges);
      box.append(make('p', revCount ? revCount + (revCount === 1 ? ' member review' : ' member reviews') : 'No member reviews yet.'));
    } else {
      box.append(make('p', 'Read member reviews or give a pixel award.'));
    }
    const revLink = make('a', 'Reviews & pixel awards →', 'preview-inline-link');
    revLink.href = base + 'tools/' + encodeURIComponent(toolId) + '/#community-title';
    box.append(revLink);
  }

  function renderPreviewContent(pane, tool, community) {
    pane.replaceChildren();
    const layout = make('div', undefined, 'preview-grid');
    const main = make('div', undefined, 'preview-main');
    const side = make('aside', undefined, 'preview-aside');

    if (Array.isArray(tool.media) && tool.media.length) {
      const mList = tool.media.map(m => ({url: safeHttps(m.url), alt: m.alt || tool.name})).filter(m => m.url);
      if (mList.length) {
        main.append(buildMediaSection(mList, {layout: tool.media_layout === 'carousel' ? 'carousel' : 'grid', toolName: tool.name, compact: true}));
      }
    }

    if (Array.isArray(tool.installation) && tool.installation.length) {
      const iSec = make('section', undefined, 'preview-section');
      iSec.append(make('h3', 'Installation & setup'));
      const ol = make('ol', undefined, 'install-steps preview-steps');
      for (const step of tool.installation) {
        const li = make('li');
        if (step.title) li.append(make('h4', step.title));
        if (step.body) li.append(make('p', step.body, 'preserve-lines'));
        const stepHref = safeHttps(step.url);
        if (stepHref) {
          const a = make('a', (step.label || 'Documentation') + ' ↗', 'preview-inline-link');
          a.href = stepHref; a.target = '_blank'; a.rel = 'noopener';
          li.append(a);
        }
        if (step.command) li.append(makeCopyBox(step.command, {kind: step.block_type || '', isCodeField: false, language: step.language || ''}));
        if (step.code) li.append(makeCopyBox(step.code, {kind: step.block_type || '', isCodeField: true, language: step.language || ''}));
        ol.append(li);
      }
      iSec.append(ol);
      main.append(iSec);
    }

    const manual = (tool.manual_setup || []).filter(s => s && !/^none(\s+declared)?\.?$/i.test(s.trim()));
    if (manual.length) {
      const manSec = make('section', undefined, 'preview-section');
      manSec.append(make('h3', 'Manual setup'));
      const ul = make('ul', undefined, 'preview-list');
      for (const item of manual) ul.append(make('li', item));
      manSec.append(ul);
      main.append(manSec);
    }

    if (Array.isArray(tool.notes) && tool.notes.length) {
      const nSec = make('section', undefined, 'preview-section');
      nSec.append(make('h3', 'Notes'));
      const ul = make('ul', undefined, 'preview-list');
      for (const item of tool.notes) ul.append(make('li', item));
      nSec.append(ul);
      main.append(nSec);
    }

    const ctaRow = make('div', undefined, 'preview-ctas');
    const distHref = safeHttps(tool.distribution?.url);
    if (distHref) {
      const dl = make('a', (tool.distribution.label || 'Get tool') + ' ↗', 'button preview-cta-btn');
      dl.href = distHref; dl.target = '_blank'; dl.rel = 'noopener';
      ctaRow.append(dl);
    }
    const fullPage = make('a', 'Open full page →', 'button-secondary preview-cta-btn');
    fullPage.href = base + 'tools/' + encodeURIComponent(tool.id) + '/';
    ctaRow.append(fullPage);
    side.append(ctaRow);

    const facts = make('dl', undefined, 'preview-facts');
    const addFact = (dt, dd) => { if (!dd) return; facts.append(make('dt', dt), make('dd', dd)); };
    addFact('Version', tool.version);
    addFact('License / terms', tool.license);
    if (tool.pricing) addFact('Pricing', tool.pricing);
    if (tool.distribution?.scope) addFact('Package scope', tool.distribution.scope);
    if (facts.childElementCount) side.append(facts);

    if (tool.review) {
      const rSec = make('section', undefined, 'preview-aside-box');
      const rTitle = tool.review.status === 'artifact-checked' ? 'Artifacts checked' : 'Setup reviewed';
      rSec.append(make('h4', rTitle));
      if (tool.review.evidence) rSec.append(make('p', tool.review.evidence, 'preserve-lines'));
      if (tool.review.reviewed_at) {
        const revRow = make('div', undefined, 'reviewed-notice');
        revRow.append(make('span', 'Last reviewed ' + tool.review.reviewed_at));
        const tipWrap = make('span', undefined, 'info-tip-wrap');
        const tipBtn = make('button', '?', 'info-tip-btn');
        tipBtn.type = 'button';
        tipBtn.setAttribute('aria-label', 'About ToolIndex review and security');
        const tipBubble = make('span', undefined, 'info-tip-bubble');
        tipBubble.setAttribute('role', 'tooltip');
        tipBubble.append(
          make('strong', 'Review scope & safety'),
          'Last reviewed on ' + tool.review.reviewed_at + '. Every new listing and update on ToolIndex is reviewed for clear setup, source links and disclosures before going live. We do not run submitted code, so security is not verified by ToolIndex — always inspect the source code before installing.'
        );
        tipWrap.append(tipBtn, tipBubble);
        revRow.append(tipWrap);
        rSec.append(revRow);
      }
      side.append(rSec);
    }

    const cSec = make('section', undefined, 'preview-aside-box preview-community-box');
    fillCommunityBox(cSec, tool.id, community);
    side.append(cSec);

    layout.append(main, side);
    pane.append(layout);
    return cSec;
  }

  function fetchTool(id) {
    if (toolCache.has(id)) return Promise.resolve(toolCache.get(id));
    if (toolInflight.has(id)) return toolInflight.get(id);
    const p = fetch('/api/public/tools/' + encodeURIComponent(id))
      .then(r => { if (!r.ok) throw new Error('Could not load listing details.'); return r.json(); })
      .then(d => { toolCache.set(id, d); return d; })
      .finally(() => toolInflight.delete(id));
    toolInflight.set(id, p);
    return p;
  }

  function fetchCommunity(id) {
    if (communityCache.has(id)) return Promise.resolve(communityCache.get(id));
    if (communityInflight.has(id)) return communityInflight.get(id);
    const p = fetch('/api/tools/' + encodeURIComponent(id) + '/community', {credentials: 'same-origin'})
      .then(r => r.ok ? r.json() : null)
      .catch(() => null)
      .then(d => { communityCache.set(id, d); return d; })
      .finally(() => communityInflight.delete(id));
    communityInflight.set(id, p);
    return p;
  }

  function prefetchPreview(id) {
    if (!id) return;
    fetchTool(id).catch(() => {});
    fetchCommunity(id).catch(() => {});
  }

  function recordPreviewVisit(id) {
    const key = 'toolindex-visit:' + id;
    try { if (sessionStorage.getItem(key)) return; } catch {}
    fetch('/api/public/tools/' + encodeURIComponent(id) + '/visit', {
      method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: '{}'
    }).then(r => { if (r.ok) { try { sessionStorage.setItem(key, '1'); } catch {} } }).catch(() => {});
  }

  async function openInlinePreview(card) {
    const id = card.dataset.toolId;
    if (!id) return;
    if (state && state.card === card) { closeInlinePreview({animate: true}); return; }

    const reqToken = ++seq;
    clearPendingBtn();
    const btn = card.querySelector('.preview-btn');

    // Fetch full details BEFORE expanding so the card always unfolds in ONE single smooth motion
    // at its final height (never opening a short box and popping the rest in below later).
    const commPromise = fetchCommunity(id);
    let tool = toolCache.get(id);
    if (!tool) {
      if (btn) { pendingBtn = btn; btn.classList.add('is-loading'); btn.textContent = 'Loading…'; }
      try {
        tool = await fetchTool(id);
      } catch {
        clearPendingBtn();
        return;
      }
      if (reqToken !== seq) return;
      clearPendingBtn();
    }

    // Give community data a tiny 120ms grace window if still in flight so awards/reviews arrive together too.
    let community = communityCache.has(id) ? communityCache.get(id) : await Promise.race([
      commPromise,
      new Promise(resolve => setTimeout(() => resolve(undefined), 120))
    ]);
    if (reqToken !== seq) return;

    const allVisibleBefore = visibleCards();
    const beforeMap = captureRects(allVisibleBefore);

    if (state) {
      const prev = state;
      state = null;
      restoreDOM(prev);
    }

    const vis = visibleCards();
    const idx = vis.indexOf(card);
    if (idx === -1) return;
    const cols = gridCols();
    const col = idx % cols;
    const rowStartIdx = idx - col;
    const rowFirstCard = vis[rowStartIdx];

    const anchor = document.createComment('preview-slot:' + id);
    grid.insertBefore(anchor, card);
    if (col > 0 && rowFirstCard && rowFirstCard !== card) {
      grid.insertBefore(card, rowFirstCard);
    }

    card.classList.add('is-expanded');
    updateCardButtons(card, true);

    const closeTop = make('button', '× Close', 'preview-close-top');
    closeTop.type = 'button';
    closeTop.setAttribute('aria-label', 'Close preview');
    closeTop.onclick = () => closeInlinePreview({animate: true});
    card.append(closeTop);

    const pane = make('div', undefined, 'listing-preview');
    const cBox = renderPreviewContent(pane, tool, community || null);
    const actionBar = card.querySelector('.listing-action');
    if (actionBar) card.insertBefore(pane, actionBar);
    else card.append(pane);

    state = { card, anchor, id, reqToken };

    // Single unified smooth unfold + locked-step sibling push + single smooth scroll!
    playFlip(beforeMap, {expandedCard: card, duration: 460});
    if (!reducedMotion()) {
      pane.animate(
        [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 320, delay: 70, fill: 'backwards', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
    scrollToCenterCard(card);
    recordPreviewVisit(id);

    // If community finished after the 120ms window, fill the right-column box in place cleanly.
    if (community === undefined) {
      commPromise.then(c => {
        if (state && state.reqToken === reqToken && c) fillCommunityBox(cBox, id, c);
      });
    }
  }

  // Inject crisp "Preview" toggle button into every listing card's action bar + prefetch on hover/focus.
  for (const card of rows) {
    const bar = card.querySelector('.listing-action');
    if (!bar || bar.querySelector('.preview-btn')) continue;
    const btn = make('button', 'Preview', 'preview-btn');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('mouseenter', () => prefetchPreview(card.dataset.toolId), {once: true});
    btn.addEventListener('focus', () => prefetchPreview(card.dataset.toolId), {once: true});
    btn.onclick = () => openInlinePreview(card);
    const sourceLink = bar.querySelector('a:last-child');
    if (sourceLink && bar.children.length > 1) bar.insertBefore(btn, sourceLink);
    else bar.append(btn);
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state && !lightboxOpen()) closeInlinePreview({animate: true});
  });
})();

// Shared in-site media Lightbox, Carousel switcher, and optional CORS transparent-logo auto-detection.
function safeMediaUrl(raw) {
  try {
    const u = new URL(String(raw || ''), location.origin);
    if (u.protocol === 'https:' || u.protocol === 'http:' || (u.origin === location.origin && u.pathname.startsWith('/'))) return u.href;
  } catch {}
  return '';
}

let lbState = null;
function lightboxOpen() {
  const el = document.getElementById('media-lightbox');
  return Boolean(el && !el.hidden);
}
function ensureLightbox() {
  let root = document.getElementById('media-lightbox');
  if (root) return root;
  root = document.createElement('div');
  root.id = 'media-lightbox';
  root.className = 'media-lightbox';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Media preview');
  root.hidden = true;

  const dialog = document.createElement('div');
  dialog.className = 'media-lightbox-dialog';

  const head = document.createElement('div');
  head.className = 'media-lightbox-head';
  const countEl = document.createElement('span');
  countEl.className = 'media-lightbox-count';
  const headActions = document.createElement('div');
  headActions.className = 'media-lightbox-head-actions';
  const orig = document.createElement('a');
  orig.className = 'media-lightbox-orig';
  orig.textContent = 'Open original ↗';
  orig.target = '_blank';
  orig.rel = 'noopener nofollow';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'media-lightbox-close';
  closeBtn.textContent = '× Close';
  headActions.append(orig, closeBtn);
  head.append(countEl, headActions);

  const stage = document.createElement('div');
  stage.className = 'media-lightbox-stage';
  const img = document.createElement('img');
  img.referrerPolicy = 'no-referrer';
  stage.append(img);

  const foot = document.createElement('div');
  foot.className = 'media-lightbox-foot';
  const cap = document.createElement('p');
  cap.className = 'media-lightbox-caption';
  const nav = document.createElement('div');
  nav.className = 'media-lightbox-nav';
  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'media-car-btn';
  prevBtn.textContent = '← Prev';
  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'media-car-btn';
  nextBtn.textContent = 'Next →';
  nav.append(prevBtn, nextBtn);
  foot.append(cap, nav);

  dialog.append(head, stage, foot);
  root.append(dialog);
  document.body.append(root);

  const close = () => {
    root.hidden = true;
    const ret = lbState?.trigger;
    lbState = null;
    if (ret && typeof ret.focus === 'function') ret.focus({preventScroll: true});
  };
  const show = idx => {
    if (!lbState?.items?.length) return;
    const total = lbState.items.length;
    lbState.index = ((idx % total) + total) % total;
    const item = lbState.items[lbState.index];
    const url = safeMediaUrl(item.url);
    img.src = url;
    img.alt = item.alt || '';
    cap.textContent = item.alt || '';
    orig.href = url || '#';
    countEl.textContent = total > 1 ? (lbState.index + 1) + ' / ' + total : 'Preview';
    nav.hidden = total <= 1;
  };

  closeBtn.addEventListener('click', close);
  root.addEventListener('click', e => { if (e.target === root) close(); });
  prevBtn.addEventListener('click', () => { if (lbState) show(lbState.index - 1); });
  nextBtn.addEventListener('click', () => { if (lbState) show(lbState.index + 1); });
  document.addEventListener('keydown', e => {
    if (!lightboxOpen()) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowLeft' && lbState?.items?.length > 1) show(lbState.index - 1);
    else if (e.key === 'ArrowRight' && lbState?.items?.length > 1) show(lbState.index + 1);
  });

  root._showSlide = show;
  root._close = close;
  return root;
}

function openMediaLightbox(items, startIndex = 0, triggerEl = null) {
  const valid = (items || []).filter(m => safeMediaUrl(m?.url));
  if (!valid.length) return;
  const root = ensureLightbox();
  lbState = { items: valid, index: startIndex, trigger: triggerEl };
  root._showSlide(startIndex);
  root.hidden = false;
  root.querySelector('.media-lightbox-close')?.focus({preventScroll: true});
}

function wireMediaGalleries(root = document) {
  for (const car of root.querySelectorAll('[data-media-carousel]')) {
    if (car.dataset.wired) continue;
    car.dataset.wired = '1';
    let items = [];
    try { items = JSON.parse(car.dataset.mediaItems || '[]'); } catch {}
    if (!items.length) continue;
    let active = 0;
    const stageLink = car.querySelector('.media-carousel-stage .media-open-trigger');
    const stageImg = car.querySelector('.media-carousel-stage img');
    const stageCap = car.querySelector('.media-carousel-stage figcaption');
    const countEl = car.querySelector('[data-car-count]');
    const thumbs = [...car.querySelectorAll('[data-car-idx]')];
    const setSlide = idx => {
      active = ((idx % items.length) + items.length) % items.length;
      const item = items[active], url = safeMediaUrl(item.url);
      if (stageImg && url) { stageImg.src = url; stageImg.alt = item.alt || ''; }
      if (stageLink) { stageLink.href = url || '#'; stageLink.dataset.mediaIndex = String(active); }
      if (stageCap) stageCap.textContent = item.alt || '';
      if (countEl) countEl.textContent = (active + 1) + ' / ' + items.length;
      thumbs.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.carIdx) === active)));
    };
    car.querySelector('[data-car-prev]')?.addEventListener('click', () => setSlide(active - 1));
    car.querySelector('[data-car-next]')?.addEventListener('click', () => setSlide(active + 1));
    thumbs.forEach(b => b.addEventListener('click', () => setSlide(Number(b.dataset.carIdx) || 0)));
    if (stageLink) {
      stageLink.addEventListener('click', e => {
        e.preventDefault();
        openMediaLightbox(items, active, stageLink);
      });
    }
  }

  for (const sec of root.querySelectorAll('[data-media-layout="grid"], .preview-media-grid')) {
    if (sec.dataset.lbWired) continue;
    sec.dataset.lbWired = '1';
    let items = [];
    try { items = JSON.parse(sec.dataset.mediaItems || '[]'); } catch {}
    const triggers = [...sec.querySelectorAll('.media-open-trigger')];
    if (!items.length) {
      items = triggers.map(a => {
        const img = a.querySelector('img');
        const cap = a.closest('figure')?.querySelector('figcaption');
        return { url: a.getAttribute('href') || img?.src || '', alt: cap?.textContent || img?.alt || '' };
      });
    }
    triggers.forEach((a, idx) => {
      a.addEventListener('click', e => {
        e.preventDefault();
        openMediaLightbox(items, Number(a.dataset.mediaIndex ?? idx), a);
      });
    });
  }
}

function buildMediaSection(items, {layout = 'grid', toolName = '', compact = false} = {}) {
  const valid = (items || []).map(m => ({url: safeMediaUrl(m?.url), alt: String(m?.alt || toolName || '').trim()})).filter(m => m.url);
  const sec = document.createElement('section');
  sec.className = compact ? 'preview-section tool-media' : 'tool-media';
  sec.setAttribute('aria-label', 'Screenshots and demos');
  sec.dataset.mediaLayout = layout === 'carousel' ? 'carousel' : 'grid';
  const heading = document.createElement(compact ? 'h3' : 'h2');
  heading.textContent = 'Screenshots and demos';
  sec.append(heading);
  if (!valid.length) return sec;

  if (layout === 'carousel') {
    const car = document.createElement('div');
    car.className = 'media-carousel';
    car.dataset.mediaCarousel = '1';
    car.dataset.mediaItems = JSON.stringify(valid);

    const fig = document.createElement('figure');
    fig.className = 'media-carousel-stage';
    const a = document.createElement('a');
    a.className = 'media-open-trigger';
    a.href = valid[0].url;
    a.rel = 'noopener nofollow';
    a.dataset.mediaIndex = '0';
    const img = document.createElement('img');
    img.src = valid[0].url;
    img.alt = valid[0].alt;
    img.referrerPolicy = 'no-referrer';
    const pill = document.createElement('span');
    pill.className = 'media-zoom-pill';
    pill.setAttribute('aria-hidden', 'true');
    pill.textContent = 'Expand ↗';
    a.append(img, pill);
    const cap = document.createElement('figcaption');
    cap.textContent = valid[0].alt;
    fig.append(a, cap);
    car.append(fig);

    const bar = document.createElement('div');
    bar.className = 'media-carousel-bar';
    if (valid.length > 1) {
      const nav = document.createElement('div');
      nav.className = 'media-carousel-nav';
      const prev = document.createElement('button');
      prev.type = 'button'; prev.className = 'media-car-btn'; prev.dataset.carPrev = '1'; prev.textContent = '← Prev';
      const count = document.createElement('span');
      count.className = 'media-car-count'; count.dataset.carCount = '1'; count.textContent = '1 / ' + valid.length;
      const next = document.createElement('button');
      next.type = 'button'; next.className = 'media-car-btn'; next.dataset.carNext = '1'; next.textContent = 'Next →';
      nav.append(prev, count, next);
      bar.append(nav);
    }
    const hint = document.createElement('span');
    hint.className = 'media-car-hint'; hint.textContent = 'Click preview to enlarge';
    bar.append(hint);
    car.append(bar);

    if (valid.length > 1) {
      const rail = document.createElement('div');
      rail.className = 'media-carousel-thumbs';
      rail.setAttribute('role', 'list');
      valid.forEach((m, i) => {
        const tb = document.createElement('button');
        tb.type = 'button'; tb.className = 'media-thumb-btn'; tb.dataset.carIdx = String(i);
        tb.setAttribute('aria-pressed', String(i === 0));
        tb.setAttribute('aria-label', 'Show ' + (m.alt || ('media ' + (i + 1))));
        const ti = document.createElement('img');
        ti.src = m.url; ti.alt = ''; ti.loading = 'lazy'; ti.referrerPolicy = 'no-referrer';
        tb.append(ti);
        rail.append(tb);
      });
      car.append(rail);
    }
    sec.append(car);
  } else {
    const gridEl = document.createElement('div');
    gridEl.className = compact ? 'preview-media-grid' : 'media-grid';
    gridEl.dataset.mediaItems = JSON.stringify(valid);
    sec.dataset.mediaItems = JSON.stringify(valid);
    valid.forEach((m, i) => {
      const fig = document.createElement('figure');
      if (compact) fig.className = 'preview-media-item';
      const a = document.createElement('a');
      a.className = 'media-open-trigger';
      a.href = m.url;
      a.rel = 'noopener nofollow';
      a.dataset.mediaIndex = String(i);
      const img = document.createElement('img');
      img.src = m.url; img.alt = m.alt; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      const pill = document.createElement('span');
      pill.className = 'media-zoom-pill'; pill.setAttribute('aria-hidden', 'true'); pill.textContent = 'Expand';
      a.append(img, pill);
      fig.append(a);
      if (m.alt) {
        const cap = document.createElement('figcaption');
        cap.textContent = m.alt;
        fig.append(cap);
      }
      gridEl.append(fig);
    });
    sec.append(gridEl);
  }
  wireMediaGalleries(sec);
  return sec;
}

function probeTransparentLogos(root = document) {
  for (const img of root.querySelectorAll('.detail-title-logo.is-framed img[data-probe-transparent]')) {
    if (img.dataset.probed) continue;
    img.dataset.probed = '1';
    const url = img.currentSrc || img.src;
    if (!url) continue;
    if (/\.svg(?:$|\?)/i.test(url)) {
      img.parentElement?.classList.remove('is-framed');
      img.parentElement?.classList.add('is-boxless');
      continue;
    }
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = 16; c.height = 16;
        const ctx = c.getContext('2d'); if (!ctx) return;
        ctx.drawImage(probe, 0, 0, 16, 16);
        const d = ctx.getImageData(0, 0, 16, 16).data;
        const corners = [0, 15 * 4, 15 * 16 * 4, (15 * 16 + 15) * 4];
        const clear = corners.filter(off => d[off + 3] < 240).length;
        if (clear >= 3) {
          img.parentElement?.classList.remove('is-framed');
          img.parentElement?.classList.add('is-boxless');
        }
      } catch {}
    };
    probe.src = url;
  }
}

// Top Devs timeframe toggle (This week / All-time) on Homepage Spotlight Stack.
document.addEventListener('click', ev => {
  const btn = ev.target.closest('[data-devs-tab]');
  if (!btn) return;
  const wrap = btn.closest('[data-top-devs]');
  if (!wrap) return;
  const target = btn.dataset.devsTab;
  const link = wrap.querySelector('[data-devs-link]');
  // Clicking the already-active tab opens that full leaderboard on /people/.
  if (btn.getAttribute('aria-pressed') === 'true') {
    const dest = target === 'week' ? (link?.dataset.weekHref || '/people/?sort=week') : (link?.dataset.allHref || '/people/');
    window.location.href = dest;
    return;
  }
  wrap.querySelectorAll('[data-devs-tab]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  wrap.querySelectorAll('[data-devs-pane]').forEach(p => { p.hidden = p.dataset.devsPane !== target; });
  if (link) {
    if (target === 'week') {
      link.href = link.dataset.weekHref || '/people/?sort=week';
      if (link.dataset.weekLabel) link.textContent = link.dataset.weekLabel;
    } else {
      link.href = link.dataset.allHref || '/people/';
      if (link.dataset.allLabel) link.textContent = link.dataset.allLabel;
    }
  }
});

window.ToolIndexMedia = { openLightbox: openMediaLightbox, wireMediaGalleries, buildMediaSection, probeTransparentLogos };
wireMediaGalleries(document);
probeTransparentLogos(document);
