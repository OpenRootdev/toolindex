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

function refreshResults() {
  const query = $('#search').value.toLocaleLowerCase();
  const order = $('#sort-order')?.value || 'random';
  const ordered = [...rows].sort((a, b) => {
    const sa = activeEmeraldSpot(a), sb = activeEmeraldSpot(b);
    if (sa !== sb) {
      if (sa > 0 && sb > 0) return sa - sb;
      return sa > 0 ? -1 : 1;
    }
    if (order === 'popular') return Number(b.dataset.visits || 0) - Number(a.dataset.visits || 0) || randomRank.get(a) - randomRank.get(b);
    if (order === 'recent') return (Date.parse(b.dataset.published) || 0) - (Date.parse(a.dataset.published) || 0) || randomRank.get(a) - randomRank.get(b);
    return randomRank.get(a) - randomRank.get(b);
  });
  if ($('#sort-help')) $('#sort-help').textContent = ({random:'A fresh mix of tools on each visit.', popular:'Most tool-page visits since counting began. Ties keep the random order.', recent:'Newest listings first.'})[order];
  let count = 0;
  for (const row of ordered) {
    const type = $('#tool-type').value, open = $('#open-source')?.value || 'All';
    row.hidden = !((category === 'All' || row.dataset.category === category) && (type === 'All' || row.dataset.type === type) && (open === 'All' || row.dataset.openSource === open) && row.dataset.search.toLocaleLowerCase().includes(query));
    if (!row.hidden) count++;
    $('#listings').append(row);
    const label = row.querySelector('[data-boost-for]');
    if (label) label.hidden = !activeBoost(row);
  }
  $('#empty').hidden = count > 0;
  $('#count').textContent = count + ' tool' + (count === 1 ? '' : 's') + ' shown';
}

// Ordinary links navigate to complete static pages. Older listing badges still work.
function legacyLink() {
  if (document.body.dataset.page !== 'home') return;
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  if (rows.some(row => row.dataset.toolId === id)) location.replace(base + 'tools/' + id + '/');
}

if ($('#search')) {
  $('#search').disabled = false;
  $('#search').addEventListener('input', refreshResults);
  $('#tool-type').disabled = false;
  $('#tool-type').addEventListener('change', refreshResults);
  if ($('#open-source')) { $('#open-source').disabled = false; $('#open-source').addEventListener('change', refreshResults); }
  $('#sort-order').disabled = false;
  $('#sort-order').addEventListener('change', refreshResults);
  for (const button of $('#categories').children) {
    button.disabled = false;
    button.addEventListener('click', () => {
      category = button.textContent;
      for (const sibling of $('#categories').children) sibling.setAttribute('aria-pressed', String(sibling === button));
      refreshResults();
    });
  }
  refreshResults();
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
  if ($('#search')) refreshResults();
}
refreshBoosts();
// Refresh promotional placement when an open tab outlives a grant or check.
setInterval(refreshBoosts, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshBoosts(); });

for (const button of document.querySelectorAll('.copy[data-copy-target]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copyTarget);
    try {
      await navigator.clipboard.writeText(source.textContent);
      button.textContent = 'Copied';
      $('#announcement').textContent = 'Copied to clipboard';
      setTimeout(() => button.textContent = 'Copy', 1800);
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(source);
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = 'Select and copy';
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

// Keep the neutral initials visible if an optional external image fails.
for (const image of document.querySelectorAll('.tool-logo')) {
  const fallback = () => { image.hidden = true; image.parentElement.classList.remove('has-logo'); };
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
    // The awards a listing has received, and a workshop ribbon, sit at the top under its name.
    const heading = communityTool.querySelector('h1');
    communityTool.querySelector('.listing-honours')?.remove();
    const honours = make('div', undefined, 'listing-honours'), badges = awardBadges(id, awards.counts, {large: true});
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
    action.append(note); parts.push(action, ...reviewSection(data));
    panel.replaceChildren(...parts); panel.hidden = false;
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
      const item = make('article', undefined, 'review'), head = make('p', undefined, 'review-by');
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
    const parts = [title, make('p', 'Reviews are written by members who tried the tool. They are not checked by ToolIndex.', 'hint'), list];
    if (me.signedIn && me.profile && !me.owner && !reviews.some(r => r.mine)) {
      const form = make('form', undefined, 'review-form'), label = make('label', 'Write a review'), box = make('textarea');
      box.rows = 5; box.minLength = 140; box.maxLength = 3000; box.required = true; box.placeholder = 'What did you use it for? What worked, and what did not? At least 140 characters, no links.';
      const count = make('small', '0 / 140'); box.oninput = () => { count.textContent = box.value.trim().length + ' / 140'; };
      label.append(box, count);
      const send = make('button', 'Publish review', 'button');
      form.append(label, send, make('p', 'Reviews are checked automatically. Accepted reviews earn 10 emeralds after a day.', 'hint'));
      form.onsubmit = async e => {
        e.preventDefault(); send.disabled = true;
        try { const d = await post('/api/tools/' + encodeURIComponent(id) + '/reviews', {text: box.value}); await load(); panel.querySelector('.review-list')?.before(make('p', d.note, 'hint')); }
        catch (err) { status.textContent = err.message; send.disabled = false; }
      };
      parts.push(form);
    } else if (!me.signedIn) { const a = make('a', 'Sign in to write a review'); a.href = '/account/sign-in/?next=' + encodeURIComponent(location.pathname); parts.push(a); }
    parts.push(status);
    return parts;
  };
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
      mk('/account/', '/assets/emerald.svg', 11, 18, d.balance || 0, 'Emeralds: ' + (d.balance || 0))
    );
    headerStats.hidden = false;
  }).catch(() => {});
}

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
