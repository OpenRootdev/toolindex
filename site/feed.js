'use strict';
// The Feed page. Member text is placed with textContent; only plain https links become anchors, marked nofollow ugc.
// Compact chat-style rows with avatars, inline right-side Like & curved reply-arrow actions, custom cutout stickers,
// and collapsed-by-default expandable comment/review threads directly on listing items.
(() => {
  const root = document.getElementById('feed'), compose = document.getElementById('feed-compose'); if (!root) return;
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const call = async (url, body) => {
    const r = await fetch(url, body ? {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {credentials: 'same-origin'});
    const d = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(d.error || 'Something went wrong.'); e.status = r.status; throw e; } return d;
  };
  const when = iso => { const s = (Date.now() - Date.parse(iso)) / 1000; return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : iso.slice(0, 10); };
  const linked = (text, cls = 'feed-text preserve-lines') => {
    const p = make('p', undefined, cls); let last = 0;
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
    img.alt = tier + ' rank shield'; img.width = 18; img.height = 18;
    return img;
  };
  const avatarEl = (item, small = false) => {
    const cls = small ? 'feed-avatar feed-avatar-sm' : 'feed-avatar';
    const sz = small ? 26 : 34;
    let node;
    if (item.avatar) {
      node = make('img', undefined, cls);
      node.src = item.avatar; node.alt = ''; node.width = sz; node.height = sz; node.loading = 'lazy'; node.referrerPolicy = 'no-referrer';
    } else {
      node = make('span', (item.displayName || item.handle || '?').trim().slice(0, 1).toUpperCase(), cls + ' avatar-initials');
      node.setAttribute('aria-hidden', 'true');
    }
    if (item.handle) {
      const a = make('a', undefined, 'feed-avatar-link');
      a.href = '/people/' + encodeURIComponent(item.handle) + '/';
      a.setAttribute('aria-label', item.displayName || item.handle);
      a.append(node);
      return a;
    }
    return node;
  };
  const replyArrowSvg = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '15'); svg.setAttribute('height', '15');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2.1');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true'); svg.classList.add('reply-arrow-icon');
    const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    p1.setAttribute('points', '9 14 4 9 9 4');
    const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p2.setAttribute('d', 'M20 20v-7a4 4 0 0 0-4-4H4');
    svg.append(p1, p2);
    return svg;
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
    const b = make('button', 'Report', 'feed-report-btn'); b.type = 'button';
    b.onclick = async () => { if (!confirm('Report this to the moderators?')) return; try { await call('/api/report/' + collection + '/' + encodeURIComponent(item.id), {}); b.disabled = true; b.textContent = 'Reported'; } catch (e) { status.textContent = e.message; } };
    return b;
  };

  function replyRow(r, status) {
    const item = make('div', undefined, 'feed-reply-row');
    const body = make('div', undefined, 'feed-body');
    const h = make('div', undefined, 'feed-head');
    h.append(who(r), make('span', when(r.createdAt), 'feed-time'));
    if (r.status === 'held') h.append(make('span', 'waiting for a moderator', 'review-state'));
    body.append(h);
    if (r.text) body.append(linked(r.text));
    const rstk = stickerImg(r.sticker); if (rstk) body.append(rstk);
    const right = make('div', undefined, 'feed-actions-right');
    if (me?.profile && !r.mine) right.append(reportButton('feedReplies', r, status));
    item.append(avatarEl(r, true), body, right);
    return item;
  }

  function postCard(post) {
    const card = make('article', undefined, 'feed-post');
    const row = make('div', undefined, 'feed-row');
    const body = make('div', undefined, 'feed-body');
    const head = make('div', undefined, 'feed-head');
    const status = make('p', undefined, 'hint feed-status');
    status.setAttribute('role', 'status');

    head.append(who(post), make('span', when(post.createdAt), 'feed-time'));
    if (post.status === 'held') head.append(make('span', 'waiting for a moderator', 'review-state'));
    body.append(head);
    if (post.text) body.append(linked(post.text));
    const stk = stickerImg(post.sticker); if (stk) body.append(stk);
    if (post.toolId) { const a = make('a', 'View the listing →', 'feed-tool'); a.href = '/tools/' + encodeURIComponent(post.toolId) + '/'; body.append(a); }

    const actions = make('div', undefined, 'feed-actions-right');
    const thread = make('div', undefined, 'feed-replies'); thread.hidden = true;

    // Inline compact Like button on the right (no extra bottom row)
    const likeBtn = make('button', '▲ ' + (post.likes || 0), 'like-btn' + (post.liked ? ' liked' : ''));
    likeBtn.type = 'button';
    likeBtn.title = post.liked ? 'Liked' : 'Like (+2 emeralds to author)';
    likeBtn.setAttribute('aria-label', (post.liked ? 'Liked, ' : 'Like, ') + (post.likes || 0) + ' likes');
    likeBtn.disabled = !me?.profile || post.mine || post.liked || post.status !== 'live';
    likeBtn.onclick = async () => {
      likeBtn.disabled = true;
      try {
        const d = await call('/api/feed/' + encodeURIComponent(post.id) + '/like', {});
        likeBtn.textContent = '▲ ' + d.likes;
        likeBtn.classList.add('liked');
        likeBtn.setAttribute('aria-label', 'Liked, ' + d.likes + ' likes');
      } catch (e) { status.textContent = e.message; likeBtn.disabled = false; }
    };

    // Right-side Reply button with classic curved turn arrow icon
    const replyCount = post.replies || 0;
    const toggle = make('button', undefined, 'reply-icon-btn');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', replyCount ? replyCount + (replyCount === 1 ? ' reply' : ' replies') : 'Reply');
    toggle.title = 'Reply';
    const countSpan = make('span', replyCount ? String(replyCount) : '', 'reply-count');
    toggle.append(replyArrowSvg(), countSpan);

    const loadReplies = async () => {
      thread.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      try {
        const {replies} = await call('/api/feed/' + encodeURIComponent(post.id) + '/replies');
        countSpan.textContent = replies.length ? String(replies.length) : '';
        thread.replaceChildren(...replies.map(r => replyRow(r, status)));
        if (me?.profile && post.status === 'live') {
          const form = make('form', undefined, 'feed-form feed-inline-form'), box = make('textarea');
          box.rows = 2; box.maxLength = 500; box.placeholder = 'Write a reply or attach a sticker…';
          const picker = buildStickerPicker(() => {});
          const bar = make('div', undefined, 'feed-form-bar');
          const send = make('button', 'Reply', 'button btn-sm');
          bar.append(picker.el, send);
          form.append(box, bar);
          form.onsubmit = async e => {
            e.preventDefault(); send.disabled = true;
            try {
              const d = await call('/api/feed/' + encodeURIComponent(post.id) + '/replies', {text: box.value, sticker: picker.get()});
              status.textContent = d.note; await loadReplies();
            } catch (err) { status.textContent = err.message; send.disabled = false; }
          };
          thread.append(form);
        }
      } catch (e) { status.textContent = e.message; }
    };
    toggle.onclick = () => {
      if (!thread.hidden) { thread.hidden = true; toggle.setAttribute('aria-expanded', 'false'); return; }
      loadReplies();
    };

    actions.append(likeBtn, toggle);
    if (me?.profile && !post.mine && post.status === 'live') actions.append(reportButton('feedPosts', post, status));

    row.append(avatarEl(post, false), body, actions);
    card.append(row, thread, status);
    return card;
  }

  function listingCard(e) {
    const card = make('article', undefined, 'feed-post feed-listing');
    const row = make('div', undefined, 'feed-listing-row');
    const main = make('div', undefined, 'feed-listing-main');
    const head = make('div', undefined, 'feed-head');
    head.append(make('span', 'New tool', 'label category'));
    if (e.type) head.append(make('span', e.type, 'label'));
    head.append(make('span', when(e.at), 'feed-time'));
    const a = make('a', e.name); a.href = '/tools/' + encodeURIComponent(e.id) + '/';
    const h = make('h2'); h.append(a);
    main.append(head, h, make('p', e.summary, 'feed-listing-summary'));

    let totalCount = (e.reviewCount || 0) + (e.commentCount || 0);
    const threadBtn = make('button', undefined, 'reply-icon-btn thread-toggle-btn');
    threadBtn.type = 'button';
    threadBtn.setAttribute('aria-expanded', 'false');
    threadBtn.title = 'Expand comments & reviews';
    const countLabel = make('span', totalCount ? String(totalCount) + ' · Thread' : 'Comment / Review', 'thread-btn-label');
    threadBtn.append(replyArrowSvg(), countLabel);

    const actions = make('div', undefined, 'feed-actions-right');
    actions.append(threadBtn);

    const thread = make('div', undefined, 'feed-listing-thread'); thread.hidden = true;
    const status = make('div', undefined, 'form-notice feed-status'); status.setAttribute('role', 'status'); status.hidden = true;
    let threadNotice = null;
    const showThreadStatus = (text, kind = 'info') => {
      if (!text) { status.hidden = true; status.textContent = ''; return; }
      status.hidden = false;
      status.className = 'form-notice feed-status is-' + kind;
      status.textContent = (kind === 'error' || kind === 'info' ? '' : '✓ ') + text;
    };

    const loadListingThread = async (activeTab = 'comment') => {
      thread.hidden = false;
      threadBtn.setAttribute('aria-expanded', 'true');
      thread.replaceChildren(make('p', 'Loading thread…', 'hint'));
      try {
        const [community, commentsRes] = await Promise.all([
          call('/api/tools/' + encodeURIComponent(e.id) + '/community'),
          call('/api/feed/tool/' + encodeURIComponent(e.id) + '/comments')
        ]);
        const reviews = community.reviews || [];
        const comments = commentsRes.comments || [];
        const cMe = community.me || {};
        totalCount = reviews.length + comments.length;
        countLabel.textContent = totalCount ? String(totalCount) + ' · Thread' : 'Comment / Review';

        const list = make('div', undefined, 'feed-thread-list');
        if (threadNotice) {
          const banner = make('div', '✓ ' + threadNotice.text, 'form-notice is-' + threadNotice.kind);
          banner.setAttribute('role', 'status');
          list.append(banner);
        }
        if (!reviews.length && !comments.length) {
          list.append(make('p', 'No comments or reviews yet. Start the thread below.', 'hint'));
        }
        for (const r of reviews) {
          const item = make('div', undefined, 'feed-reply-row feed-thread-review');
          const b = make('div', undefined, 'feed-body');
          const rh = make('div', undefined, 'feed-head');
          rh.append(who(r), make('span', 'Review', 'label'), make('span', when(r.createdAt), 'feed-time'));
          if (r.mine && r.status !== 'live') rh.append(make('span', 'waiting for a moderator', 'review-state'));
          b.append(rh, make('p', r.text, 'feed-text preserve-lines'));
          const right = make('div', undefined, 'feed-actions-right');
          const helpfulBtn = make('button', '▲ ' + (r.helpful || 0), 'like-btn' + (r.voted ? ' liked' : ''));
          helpfulBtn.type = 'button';
          helpfulBtn.title = r.voted ? 'Marked helpful' : 'Mark review helpful';
          helpfulBtn.disabled = !cMe.signedIn || !cMe.profile || r.mine || r.voted || r.status !== 'live';
          helpfulBtn.onclick = async () => {
            helpfulBtn.disabled = true;
            try { await call('/api/reviews/' + encodeURIComponent(r.id) + '/helpful', {}); await loadListingThread(activeTab); }
            catch (err) { showThreadStatus(err.message, 'error'); helpfulBtn.disabled = false; }
          };
          right.append(helpfulBtn);
          if (cMe.signedIn && cMe.profile && !r.mine && r.status === 'live') right.append(reportButton('reviews', r, status));
          item.append(avatarEl(r, true), b, right);
          list.append(item);
        }
        for (const c of comments) {
          list.append(replyRow(c, status));
        }

        const composerBox = make('div', undefined, 'feed-thread-composer');
        if (!cMe.signedIn) {
          const link = make('a', 'Sign in to comment or write a review →');
          link.href = '/account/sign-in/?next=%2Ffeed%2F';
          composerBox.append(link);
        } else if (!cMe.profile) {
          const link = make('a', 'Create your profile to comment or review →');
          link.href = '/account/';
          composerBox.append(link);
        } else {
          const tabs = make('div', undefined, 'thread-mode-tabs');
          const tCom = make('button', 'Comment', 'thread-mode-tab'); tCom.type = 'button';
          const tRev = make('button', 'Review (+10 emeralds)', 'thread-mode-tab'); tRev.type = 'button';
          const canReview = !cMe.owner && !reviews.some(r => r.mine);
          const formSlot = make('div');

          const showTab = tab => {
            tCom.setAttribute('aria-pressed', String(tab === 'comment'));
            tRev.setAttribute('aria-pressed', String(tab === 'review'));
            formSlot.replaceChildren();
            if (tab === 'comment') {
              const form = make('form', undefined, 'feed-form feed-inline-form');
              const box = make('textarea'); box.rows = 2; box.maxLength = 500; box.placeholder = 'Leave a quick comment or sticker about ' + e.name + '…';
              const picker = buildStickerPicker(() => {});
              const bar = make('div', undefined, 'feed-form-bar');
              const send = make('button', 'Post comment', 'button btn-sm');
              bar.append(picker.el, send);
              form.append(box, bar);
              form.onsubmit = async ev => {
                ev.preventDefault(); send.disabled = true; send.textContent = 'Posting…';
                showThreadStatus('');
                try {
                  const d = await call('/api/feed/tool/' + encodeURIComponent(e.id) + '/comments', {text: box.value, sticker: picker.get()});
                  threadNotice = {kind: d.status === 'live' ? 'success' : 'pending', text: d.note};
                  showThreadStatus(d.note, d.status === 'live' ? 'success' : 'pending');
                  await loadListingThread('comment');
                } catch (err) { showThreadStatus(err.message, 'error'); send.disabled = false; send.textContent = 'Post comment'; }
              };
              formSlot.append(form);
            } else {
              if (!canReview) {
                formSlot.append(make('p', cMe.owner ? 'This is your own tool. You can still post comments above.' : 'You already reviewed this tool.', 'hint'));
              } else {
                const form = make('form', undefined, 'feed-form feed-inline-form');
                form.noValidate = true;
                const box = make('textarea'); box.rows = 3; box.minLength = 140; box.maxLength = 3000; box.required = true;
                box.placeholder = 'What did you use ' + e.name + ' for? What worked and what did not? At least 140 characters, no links.';
                const count = make('small', '0 / 140 min chars', 'review-count');
                box.oninput = () => {
                  const len = box.value.trim().length;
                  count.textContent = len >= 140 ? '✓ ' + len + ' chars (ready)' : len + ' / 140 min chars';
                  count.className = len >= 140 ? 'review-count is-ready' : 'review-count';
                };
                const bar = make('div', undefined, 'feed-form-bar');
                const send = make('button', 'Publish review', 'button btn-sm');
                bar.append(count, send);
                form.append(box, bar);
                form.onsubmit = async ev => {
                  ev.preventDefault();
                  const text = box.value.trim();
                  if (text.length < 140) {
                    showThreadStatus('Reviews need at least 140 characters (currently ' + text.length + ' / 140).', 'error');
                    box.focus();
                    return;
                  }
                  send.disabled = true; send.textContent = 'Publishing…';
                  showThreadStatus('');
                  try {
                    const d = await call('/api/tools/' + encodeURIComponent(e.id) + '/reviews', {text});
                    threadNotice = {kind: d.status === 'live' ? 'success' : 'pending', text: d.note};
                    showThreadStatus(d.note, d.status === 'live' ? 'success' : 'pending');
                    await loadListingThread('review');
                  } catch (err) { showThreadStatus(err.message, 'error'); send.disabled = false; send.textContent = 'Publish review'; }
                };
                formSlot.append(form);
              }
            }
          };
          tCom.onclick = () => showTab('comment');
          tRev.onclick = () => showTab('review');
          tabs.append(tCom, tRev);
          composerBox.append(tabs, formSlot);
          showTab(activeTab);
        }

        thread.replaceChildren(list, composerBox);
      } catch (err) {
        thread.replaceChildren(make('p', err.message, 'hint'));
      }
    };

    threadBtn.onclick = () => {
      if (!thread.hidden) { thread.hidden = true; threadBtn.setAttribute('aria-expanded', 'false'); return; }
      loadListingThread('comment');
    };

    row.append(main, actions);
    card.append(row, thread, status);
    return card;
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
    const form = make('form', undefined, 'feed-form'), box = make('textarea'), count = make('small', '0 / 1000'), send = make('button', 'Post', 'button'), status = make('div', undefined, 'form-notice');
    status.hidden = true;
    box.rows = 3; box.maxLength = 1000; box.placeholder = 'Share a project, useful tip or sticker. Links can only point to toolindex.org. Posts over 40 chars earn +5 emeralds daily.';
    box.oninput = () => { count.textContent = box.value.length + ' / 1000'; };
    const picker = buildStickerPicker(() => {});
    const bar = make('div', undefined, 'feed-form-bar');
    bar.append(picker.el, count, send);
    status.setAttribute('role', 'status'); form.append(box, bar, status);
    form.onsubmit = async e => {
      e.preventDefault(); send.disabled = true;
      try {
        const d = await call('/api/feed', {text: box.value, sticker: picker.get()});
        box.value = ''; count.textContent = '0 / 1000'; picker.clear();
        status.hidden = false; status.className = 'form-notice is-' + (d.status === 'live' ? 'success' : 'pending');
        status.textContent = '✓ ' + d.note;
        await load();
      } catch (err) {
        status.hidden = false; status.className = 'form-notice is-error';
        status.textContent = err.message;
      }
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
