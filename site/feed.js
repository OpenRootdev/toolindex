'use strict';
// The Feed page. Member text is placed with textContent; only plain https links become anchors, marked nofollow ugc.
// Supports custom cutout stickers (90px) and lightweight post likes (+2 emeralds to author).
(() => {
  const root = document.getElementById('feed'), compose = document.getElementById('feed-compose'); if (!root) return;
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const call = async (url, body) => {
    const r = await fetch(url, body ? {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {credentials: 'same-origin'});
    const d = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(d.error || 'Something went wrong.'); e.status = r.status; throw e; } return d;
  };
  const when = iso => { const s = (Date.now() - Date.parse(iso)) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : iso.slice(0, 10); };
  const linked = text => {
    const p = make('p', undefined, 'preserve-lines'); let last = 0;
    for (const m of text.matchAll(/https:\/\/[^\s<>"')]+/g)) {
      p.append(text.slice(last, m.index));
      const a = make('a', m[0]); a.href = m[0]; a.rel = 'nofollow ugc noopener'; a.target = '_blank'; p.append(a); last = m.index + m[0].length;
    }
    p.append(text.slice(last)); return p;
  };
  const STICKERS = [
    {id: 'linus-thumbs',  name: 'Linus Approved', src: '/assets/stickers/linus-thumbs.png'},
    {id: 'linus-finger',  name: 'Linus NACK',     src: '/assets/stickers/linus-finger.png'},
    {id: 'sam-wholesome', name: 'Wholesome Sam',  src: '/assets/stickers/sam-wholesome.png'},
    {id: 'ram-altman',    name: 'RAM Altman',     src: '/assets/stickers/ram-altman.png'}
  ];
  const stickerMap = new Map(STICKERS.map(s => [s.id, s]));
  const stickerImg = id => {
    const s = stickerMap.get(id); if (!s) return null;
    const img = make('img', undefined, 'feed-sticker');
    img.src = s.src; img.alt = s.name; img.title = s.name; img.loading = 'lazy';
    return img;
  };
  const shieldEl = tier => {
    if (!tier || !/^[a-z]+$/.test(tier)) return null;
    const img = make('img', undefined, 'feed-shield');
    img.src = '/assets/badges/' + (tier === 'obsidian' ? 'gauntlet' : tier) + '.png';
    img.alt = tier + ' rank shield'; img.width = 20; img.height = 20;
    return img;
  };
  const who = item => {
    const span = make('span', undefined, 'feed-who');
    if (item.handle) { const a = make('a', item.displayName); a.href = '/people/' + encodeURIComponent(item.handle) + '/'; span.append(a); } else span.append(item.displayName);
    const sh = shieldEl(item.standing?.tier); if (sh) span.append(sh);
    if (item.standing?.title) span.append(make('span', item.standing.title, 'user-title' + (item.standing.special ? ' special' : '')));
    return span;
  };
  const buildStickerPicker = onChange => {
    let selected = '';
    const wrap = make('div', undefined, 'sticker-picker-wrap');
    const toggle = make('button', 'Stickers', 'button-secondary btn-sm'); toggle.type = 'button';
    const picked = make('span', '', 'hint sticker-picked');
    const tray = make('div', undefined, 'sticker-tray'); tray.hidden = true;
    const buttons = [];
    for (const s of STICKERS) {
      const b = make('button', undefined, 'sticker-opt'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      const img = make('img'); img.src = s.src; img.alt = s.name; img.height = 46;
      b.append(img, make('span', s.name));
      b.onclick = () => {
        selected = selected === s.id ? '' : s.id;
        buttons.forEach(([id, btn]) => btn.setAttribute('aria-pressed', String(id === selected)));
        picked.textContent = selected ? 'Attached: ' + s.name : '';
        onChange(selected);
      };
      buttons.push([s.id, b]);
      tray.append(b);
    }
    toggle.onclick = () => { tray.hidden = !tray.hidden; };
    wrap.append(toggle, picked, tray);
    return {el: wrap, get: () => selected, clear: () => { selected = ''; picked.textContent = ''; buttons.forEach(([, b]) => b.setAttribute('aria-pressed', 'false')); tray.hidden = true; }};
  };

  let me = null, newest = '', next = null;

  const reportButton = (collection, item, status) => {
    const b = make('button', 'Report', 'quiet'); b.type = 'button';
    b.onclick = async () => { if (!confirm('Report this to the moderators?')) return; try { await call('/api/report/' + collection + '/' + encodeURIComponent(item.id), {}); b.disabled = true; b.textContent = 'Reported'; } catch (e) { status.textContent = e.message; } };
    return b;
  };
  function postCard(post) {
    const card = make('article', undefined, 'feed-post'), head = make('p', undefined, 'feed-head'), status = make('p', undefined, 'hint');
    status.setAttribute('role', 'status');
    head.append(who(post), make('span', ' · ' + when(post.createdAt), 'hint'));
    if (post.status === 'held') head.append(make('span', ' · waiting for a moderator', 'review-state'));
    card.append(head);
    if (post.text) card.append(linked(post.text));
    const stk = stickerImg(post.sticker); if (stk) card.append(stk);
    if (post.toolId) { const a = make('a', 'View the listing →', 'feed-tool'); a.href = '/tools/' + encodeURIComponent(post.toolId) + '/'; card.append(a); }
    const tools = make('div', undefined, 'review-tools'), thread = make('div', undefined, 'feed-replies');

    // Like button (+2 emeralds for author on other people's live posts)
    const likeBtn = make('button', '▲ ' + (post.likes || 0) + (post.liked ? ' Liked' : ' Like'), 'like-btn' + (post.liked ? ' liked' : ''));
    likeBtn.type = 'button';
    likeBtn.disabled = !me?.profile || post.mine || post.liked || post.status !== 'live';
    likeBtn.onclick = async () => {
      likeBtn.disabled = true;
      try {
        const d = await call('/api/feed/' + encodeURIComponent(post.id) + '/like', {});
        likeBtn.textContent = '▲ ' + d.likes + ' Liked';
        likeBtn.classList.add('liked');
      } catch (e) { status.textContent = e.message; likeBtn.disabled = false; }
    };
    tools.append(likeBtn);

    const toggle = make('button', post.replies ? post.replies + (post.replies === 1 ? ' reply' : ' replies') : 'Reply', 'quiet'); toggle.type = 'button';
    toggle.onclick = async () => {
      if (!thread.hidden && thread.childElementCount) { thread.hidden = true; return; }
      thread.hidden = false;
      try {
        const {replies} = await call('/api/feed/' + encodeURIComponent(post.id) + '/replies');
        thread.replaceChildren(...replies.map(r => {
          const item = make('div', undefined, 'feed-reply'), h = make('p', undefined, 'feed-head');
          h.append(who(r), make('span', ' · ' + when(r.createdAt), 'hint'));
          if (r.status === 'held') h.append(make('span', ' · waiting for a moderator', 'review-state'));
          item.append(h);
          if (r.text) item.append(linked(r.text));
          const rstk = stickerImg(r.sticker); if (rstk) item.append(rstk);
          if (me?.profile && !r.mine) item.append(reportButton('feedReplies', r, status));
          return item;
        }));
        if (me?.profile && post.status === 'live') {
          const form = make('form', undefined, 'feed-form'), box = make('textarea'); box.rows = 2; box.maxLength = 500; box.placeholder = 'Write a reply or attach a sticker';
          const picker = buildStickerPicker(() => {});
          const send = make('button', 'Reply', 'button'); form.append(box, picker.el, send);
          form.onsubmit = async e => {
            e.preventDefault(); send.disabled = true;
            try {
              const d = await call('/api/feed/' + encodeURIComponent(post.id) + '/replies', {text: box.value, sticker: picker.get()});
              status.textContent = d.note; thread.replaceChildren(); thread.hidden = true; toggle.click();
            } catch (err) { status.textContent = err.message; send.disabled = false; }
          };
          thread.append(form);
        }
      } catch (e) { status.textContent = e.message; }
    };
    tools.append(toggle);
    if (me?.profile && !post.mine && post.status === 'live') tools.append(reportButton('feedPosts', post, status));
    card.append(tools, thread, status);
    return card;
  }
  function listingCard(e) {
    const card = make('article', undefined, 'feed-post feed-listing'), head = make('p', undefined, 'feed-head');
    head.append(make('span', 'New tool', 'label'), make('span', ' · ' + when(e.at), 'hint'));
    const a = make('a', e.name); a.href = '/tools/' + encodeURIComponent(e.id) + '/';
    const h = make('h2'); h.append(a); card.append(head, h, make('p', e.summary)); return card;
  }
  const items = page => [...page.posts.map(p => ({at: p.createdAt, el: () => postCard(p)})), ...page.listings.map(l => ({at: l.at, el: () => listingCard(l)}))]
    .sort((a, b) => b.at.localeCompare(a.at)).map(x => x.el());

  async function load(more) {
    const page = await call('/api/feed' + (more && next ? '?after=' + encodeURIComponent(next) : ''));
    next = page.next;
    const nodes = items(page);
    if (!more) { root.replaceChildren(...nodes); newest = page.posts.find(p => p.status === 'live')?.id || ''; }
    else root.querySelector('.feed-more')?.before(...nodes);
    root.querySelector('.feed-more')?.remove();
    if (!nodes.length && !more) root.append(make('p', 'Nothing here yet. Be the first to share a project or an idea.', 'hint'));
    if (next) { const b = make('button', 'Show older', 'feed-more'); b.type = 'button'; b.onclick = () => load(true).catch(() => {}); root.append(b); }
  }
  function composer() {
    if (!me) { const a = make('a', 'Sign in to post'); a.href = '/account/sign-in/?next=%2Ffeed%2F'; compose.replaceChildren(a); return; }
    if (!me.profile) { const a = make('a', 'Create your profile to post'); a.href = '/account/'; compose.replaceChildren(a); return; }
    const form = make('form', undefined, 'feed-form'), box = make('textarea'), count = make('small', '0 / 1000'), send = make('button', 'Post', 'button'), status = make('p', undefined, 'hint');
    box.rows = 3; box.maxLength = 1000; box.placeholder = 'Share a project, useful tip or sticker. Links can only point to toolindex.org. Posts over 40 chars earn +5 emeralds daily.';
    box.oninput = () => { count.textContent = box.value.length + ' / 1000'; };
    const picker = buildStickerPicker(() => {});
    status.setAttribute('role', 'status'); form.append(box, count, picker.el, send, status);
    form.onsubmit = async e => {
      e.preventDefault(); send.disabled = true;
      try {
        const d = await call('/api/feed', {text: box.value, sticker: picker.get()});
        box.value = ''; count.textContent = '0 / 1000'; picker.clear(); status.textContent = d.note; await load();
      } catch (err) { status.textContent = err.message; }
      send.disabled = false;
    };
    compose.replaceChildren(form);
  }
  async function poll() {
    if (document.hidden) return;
    try {
      const page = await call('/api/feed'), top = page.posts.find(p => p.status === 'live')?.id || '';
      if (top && top !== newest && !root.querySelector('.feed-new')) {
        const b = make('button', 'Show new posts', 'feed-new button'); b.type = 'button'; b.onclick = () => load().catch(() => {}); root.prepend(b);
      }
    } catch {}
  }
  (async () => {
    try { const d = await call('/api/me'); me = {profile: Boolean(d.profile)}; } catch { me = null; }
    composer(); await load().catch(e => root.replaceChildren(make('p', e.message, 'hint')));
    setInterval(poll, 20000);
  })();
})();
