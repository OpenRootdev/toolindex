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

function activeBoost(row) {
  const now = Date.now();
  const start = Date.parse(row.dataset.boostStart);
  const end = Date.parse(row.dataset.boostEnd);
  const checked = Date.parse(row.dataset.boostChecked);
  return start <= now && now < end && checked <= now && now - checked <= 48 * 3600 * 1000;
}

function refreshResults() {
  const query = $('#search').value.toLocaleLowerCase();
  const order = $('#sort-order')?.value || 'random';
  const ordered = [...rows].sort((a, b) => {
    if (order === 'popular') return Number(b.dataset.visits || 0) - Number(a.dataset.visits || 0) || randomRank.get(a) - randomRank.get(b);
    if (order === 'recent') return (Date.parse(b.dataset.published) || 0) - (Date.parse(a.dataset.published) || 0) || randomRank.get(a) - randomRank.get(b);
    return randomRank.get(a) - randomRank.get(b);
  });
  if ($('#sort-help')) $('#sort-help').textContent = ({random:'A fresh mix of tools on each visit.', popular:'Most tool-page visits since counting began. Ties keep the random order.', recent:'Newest listings first.'})[order];
  let count = 0;
  for (const row of ordered) {
    const type = $('#tool-type').value;
    row.hidden = !((category === 'All' || row.dataset.category === category) && (type === 'All' || row.dataset.type === type) && row.dataset.search.toLocaleLowerCase().includes(query));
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

// Keep the neutral initials visible if an optional external image fails.
for (const image of document.querySelectorAll('.tool-logo')) {
  const fallback = () => { image.hidden = true; image.parentElement.classList.remove('has-logo'); };
  image.addEventListener('error', fallback);
  if (image.complete && image.naturalWidth === 0) fallback();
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
    const head = make('div', undefined, 'community-head'), title = make('h2', 'Awards'); title.id = 'community-title';
    head.append(title, make('p', 'Members spend the emeralds they earn to give awards to tools they rate.', 'hint'));
    const shelf = make('ul', undefined, 'award-shelf');
    for (const a of awards.catalog) {
      const li = make('li', undefined, 'award award-' + a.id); li.title = a.name + ': ' + a.label;
      li.append(icon(a.id, a.id === 'anvil' ? 34 : a.id === 'hammer' ? 28 : 22), make('strong', String(awards.counts[a.id] || 0)), make('span', a.name));
      shelf.append(li);
    }
    const parts = [head, shelf];
    if (data.ribbon) {
      const ribbon = make('p', (['', 'Winner', 'Second place', 'Third place'][data.ribbon.place]) + ' · Workshop ' + data.ribbon.week, 'ribbon');
      const link = make('a'); link.href = '/workshop/'; link.append(ribbon); parts.unshift(link);
    }
    if (awards.anvils.length) {
      const givers = make('p', 'Anvils from ', 'anvil-givers');
      awards.anvils.forEach((g, i) => {
        if (i) givers.append(', ');
        if (g.handle) { const link = make('a', g.displayName); link.href = '/people/' + encodeURIComponent(g.handle) + '/'; givers.append(link); }
        else givers.append(g.displayName);
      });
      parts.push(givers);
    }
    const action = make('div', undefined, 'award-actions'), note = make('p', undefined, 'hint'); note.setAttribute('role', 'status');
    if (!me.signedIn) { const link = make('a', 'Sign in to give an award'); link.href = '/account/sign-in/?next=' + encodeURIComponent(location.pathname); action.append(link); }
    else if (!me.profile) { const link = make('a', 'Create your profile to give awards'); link.href = '/account/'; action.append(link); }
    else if (me.owner) action.append(make('p', 'This is your tool. Others can give it awards.', 'hint'));
    else if (me.awardedThisWeek) action.append(make('p', 'You gave this tool an award this week. You can give it another next week.', 'hint'));
    else {
      action.append(make('p', 'Your emeralds: ' + me.balance, 'balance'));
      for (const a of awards.catalog) {
        const b = make('button', 'Give ' + a.name + ' · ' + a.cost); b.type = 'button'; b.disabled = me.balance < a.cost;
        b.prepend(icon(a.id, 18));
        b.onclick = async () => {
          if (!confirm('Give ' + a.name + ' for ' + a.cost + ' emeralds?')) return;
          for (const x of action.querySelectorAll('button')) x.disabled = true;
          try {
            const r = await fetch('/api/tools/' + encodeURIComponent(id) + '/awards', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({kind: a.id})});
            const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not give the award.');
            await load(); panel.querySelector('.award-actions .hint')?.replaceChildren('Thank you. Your ' + a.name + ' is on this tool.');
          } catch (e) { note.textContent = e.message; for (const x of action.querySelectorAll('button')) x.disabled = false; }
        };
        action.append(b);
      }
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
