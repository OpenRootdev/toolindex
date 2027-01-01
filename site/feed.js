'use strict';
// The Feed page. Member text is placed with textContent; only plain https links become anchors, marked nofollow ugc.
// Features: daily grouped new-tool drops with logos, activity-bumped posts & listings when someone replies/comments/reviews,
// compact chat-style rows with avatars & stickers, expandable inline threads, and a rich sticky sidebar.
(() => {
  const root = document.getElementById('feed'), compose = document.getElementById('feed-compose'), sidebar = document.getElementById('feed-sidebar');
  if (!root) return;
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const call = async (url, body) => {
    const r = await fetch(url, body ? {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {credentials: 'same-origin'});
    const d = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(d.error || 'Something went wrong.'); e.status = r.status; throw e; } return d;
  };
  const when = iso => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return String(iso || '');
    const s = Math.max(0, (Date.now() - ms) / 1000);
    return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : iso.slice(0, 10);
  };
  const formatDay = day => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return day || 'Recent';
    const d = new Date(day + 'T00:00:00Z');
    const today = new Date().toISOString().slice(0, 10);
    const nice = d.toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
    return day === today ? 'Today · ' + nice : nice;
  };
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
  const shieldEl = (tier, size = 18, badge = '') => {
    if (badge && /^[a-z0-9-]+$/.test(badge) && badge !== 'rank' && badge !== 'none') {
      const img = make('img', undefined, 'feed-shield feed-badge-ach');
      img.src = '/assets/badges/' + badge + '.png';
      img.alt = badge.replace(/-/g, ' ') + ' badge'; img.width = size; img.height = size;
      return img;
    }
    if (!tier || !/^[a-z]+$/.test(tier)) return null;
    const img = make('img', undefined, 'feed-shield');
    img.src = '/assets/badges/' + (tier === 'obsidian' ? 'gauntlet' : tier) + '.png';
    img.alt = tier + ' rank shield'; img.width = size; img.height = size;
    return img;
  };
  const toolLogoEl = (item, small = false) => {
    if (!item.image?.url) return null;
    const wrap = make('div', undefined, 'feed-tool-logo' + (small ? ' is-sm' : ''));
    const a = make('a', undefined, 'feed-tool-logo-link');
    a.href = '/tools/' + encodeURIComponent(item.id) + '/';
    a.setAttribute('aria-label', item.name || item.id);
    const img = make('img', undefined, 'feed-tool-logo-img');
    img.src = item.image.url; img.alt = item.image.alt || item.name || '';
    img.width = small ? 34 : 42; img.height = small ? 34 : 42; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    img.onerror = () => { a.remove(); };
    wrap.append(img);
    a.append(wrap);
    return a;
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
    const sh = shieldEl(item.standing?.tier, 18, item.standing?.badge); if (sh) span.append(sh);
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
    if (post.bumped && post.lastActivityAt) head.append(make('span', 'Replied ' + when(post.lastActivityAt), 'label feed-bumped-pill'));
    if (post.status === 'held') head.append(make('span', 'waiting for a moderator', 'review-state'));
    body.append(head);
    if (post.text) body.append(linked(post.text));
    const stk = stickerImg(post.sticker); if (stk) body.append(stk);
    if (post.toolId) { const a = make('a', 'View the listing →', 'feed-tool'); a.href = '/tools/' + encodeURIComponent(post.toolId) + '/'; body.append(a); }

    const actions = make('div', undefined, 'feed-actions-right');
    const thread = make('div', undefined, 'feed-replies'); thread.hidden = true;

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
              status.textContent = d.note;
              if (d.emeraldsEarned > 0) {
                window.ToolIndexToast?.('Daily challenge: Helpful Feed reply!', 'success', {emeralds: d.emeraldsEarned});
              } else {
                window.ToolIndexToast?.(d.note || 'Reply posted.', d.status === 'live' ? 'success' : 'info');
              }
              await load();
              loadSidebar();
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

  // Reusable expandable Comment / Review thread wired to any listing row (bumped or inside a daily drop).
  function createListingThread(e, countLabel, threadBtn, thread, status) {
    let threadNotice = null;
    const showThreadStatus = (text, kind = 'info') => {
      if (!text) { status.hidden = true; status.textContent = ''; return; }
      status.hidden = false;
      status.className = 'form-notice feed-status is-' + kind;
      status.textContent = (kind === 'error' || kind === 'info' ? '' : '✓ ') + text;
      if (kind === 'error' || kind === 'success') window.ToolIndexToast?.(text, kind);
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
        const totalCount = reviews.length + comments.length;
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
        for (const c of comments) list.append(replyRow(c, status));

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
                  if (d.status === 'live') await load();
                  else await loadListingThread('comment');
                } catch (err) { showThreadStatus(err.message, 'error'); send.disabled = false; send.textContent = 'Post comment'; }
              };
              formSlot.append(form);
            } else {
              if (!canReview) {
                formSlot.append(make('p', cMe.owner ? 'This is your own tool. You can still post comments above.' : 'You already reviewed this tool.', 'hint'));
              } else {
                const form = make('form', undefined, 'feed-form feed-inline-form');
                form.noValidate = true;
                const box = make('textarea'); box.rows = 3; box.minLength = 40; box.maxLength = 3000; box.required = true;
                box.placeholder = 'What did you use ' + e.name + ' for? What worked and what did not? At least 40 characters, no links.';
                const count = make('small', '0 / 40 min chars', 'review-count');
                box.oninput = () => {
                  const len = box.value.trim().length;
                  count.textContent = len >= 40 ? '✓ ' + len + ' chars (ready)' : len + ' / 40 min chars';
                  count.className = len >= 40 ? 'review-count is-ready' : 'review-count';
                };
                const bar = make('div', undefined, 'feed-form-bar');
                const send = make('button', 'Publish review', 'button btn-sm');
                bar.append(count, send);
                form.append(box, bar);
                form.onsubmit = async ev => {
                  ev.preventDefault();
                  const text = box.value.trim();
                  if (text.length < 40) {
                    showThreadStatus('Reviews need at least 40 characters (currently ' + text.length + ' / 40).', 'error');
                    box.focus();
                    return;
                  }
                  send.disabled = true; send.textContent = 'Publishing…';
                  showThreadStatus('');
                  try {
                    const d = await call('/api/tools/' + encodeURIComponent(e.id) + '/reviews', {text});
                    threadNotice = {kind: d.status === 'live' ? 'success' : 'pending', text: d.note};
                    showThreadStatus(d.note, d.status === 'live' ? 'success' : 'pending');
                    if (d.status === 'live') await load();
                    else await loadListingThread('review');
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
  }

  // Active bumped listing card: floats to top whenever someone comments or writes a review.
  function bumpedListingCard(e) {
    const card = make('article', undefined, 'feed-post feed-listing feed-bumped-listing');
    const act = e.latestActivity || {};
    const topBar = make('div', undefined, 'feed-bump-banner');
    const badgeText = act.kind === 'review' ? 'New review' : 'Active discussion';
    topBar.append(make('span', badgeText, 'label feed-bumped-pill'));
    if (act.displayName) {
      const bySpan = make('span', undefined, 'feed-bump-by');
      if (act.handle) { const a = make('a', act.displayName); a.href = '/people/' + encodeURIComponent(act.handle) + '/'; bySpan.append(a); }
      else bySpan.append(act.displayName);
      bySpan.append(act.kind === 'review' ? ' reviewed this listing' : ' commented');
      topBar.append(bySpan);
    }
    topBar.append(make('span', when(e.lastActivityAt || e.at), 'feed-time'));

    const row = make('div', undefined, 'feed-listing-row feed-listing-with-logo');
    const main = make('div', undefined, 'feed-listing-main');
    const head = make('div', undefined, 'feed-head');
    if (e.type) head.append(make('span', e.type, 'label'));
    if (e.category) head.append(make('span', e.category, 'label category'));
    if (e.language) {
      const lb = make('a', undefined, 'label label-lang');
      lb.href = '/?language=' + encodeURIComponent(e.languageSlug || e.language.toLowerCase());
      const ic = document.createElement('img');
      ic.className = 'lang-icon pixelated'; ic.src = e.languageIcon || '/assets/languages/code.png'; ic.alt = ''; ic.width = 16; ic.height = 16;
      lb.append(ic, document.createTextNode(e.language));
      head.append(lb);
    }
    const a = make('a', e.name); a.href = '/tools/' + encodeURIComponent(e.id) + '/';
    const h = make('h2'); h.append(a);
    main.append(head, h, make('p', e.summary, 'feed-listing-summary'));

    if (act.text) {
      const quote = make('blockquote', '“' + act.text + (act.text.length >= 180 ? '…' : '') + '”', 'feed-bump-quote');
      main.append(quote);
    }

    const totalCount = (e.reviewCount || 0) + (e.commentCount || 0);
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
    createListingThread(e, countLabel, threadBtn, thread, status);

    const logo = toolLogoEl(e, false);
    if (logo) row.append(logo);
    row.append(main, actions);
    card.append(topBar, row, thread, status);
    return card;
  }

  // Daily grouped new listings card (cleanly bundles same-day launches with logos + "Show N more" + inline threads).
  function dailyListingsCard(day, tools) {
    const card = make('article', undefined, 'feed-post feed-daily-card');
    const head = make('div', undefined, 'feed-daily-head');
    const left = make('div', undefined, 'feed-daily-title');
    left.append(make('span', 'New tools', 'label category'), make('h2', formatDay(day)));
    head.append(left, make('span', tools.length + (tools.length === 1 ? ' new listing' : ' new listings'), 'feed-daily-count'));

    const list = make('div', undefined, 'feed-daily-list');
    const INITIAL = 5;
    const extraNodes = [];

    for (let i = 0; i < tools.length; i++) {
      const e = tools[i];
      const item = make('div', undefined, 'feed-daily-item');
      const row = make('div', undefined, 'feed-daily-row');
      const info = make('div', undefined, 'feed-daily-info');
      const titleLine = make('div', undefined, 'feed-daily-name-line');
      const link = make('a', e.name, 'feed-daily-name');
      link.href = '/tools/' + encodeURIComponent(e.id) + '/';
      titleLine.append(link);
      if (e.type) titleLine.append(make('span', e.type, 'label'));
      if (e.category) titleLine.append(make('span', e.category, 'label'));
      if (e.language) {
        const lb = make('a', undefined, 'label label-lang');
        lb.href = '/?language=' + encodeURIComponent(e.languageSlug || e.language.toLowerCase());
        const ic = document.createElement('img');
        ic.className = 'lang-icon pixelated'; ic.src = e.languageIcon || '/assets/languages/code.png'; ic.alt = ''; ic.width = 16; ic.height = 16;
        lb.append(ic, document.createTextNode(e.language));
        titleLine.append(lb);
      }
      info.append(titleLine, make('p', e.summary, 'feed-daily-summary'));

      const totalCount = (e.reviewCount || 0) + (e.commentCount || 0);
      const threadBtn = make('button', undefined, 'reply-icon-btn thread-toggle-btn');
      threadBtn.type = 'button';
      threadBtn.setAttribute('aria-expanded', 'false');
      threadBtn.title = 'Comment or review ' + e.name;
      const countLabel = make('span', totalCount ? String(totalCount) + ' · Thread' : 'Comment', 'thread-btn-label');
      threadBtn.append(replyArrowSvg(), countLabel);

      const thread = make('div', undefined, 'feed-listing-thread'); thread.hidden = true;
      const status = make('div', undefined, 'form-notice feed-status'); status.setAttribute('role', 'status'); status.hidden = true;
      createListingThread(e, countLabel, threadBtn, thread, status);

      const logo = toolLogoEl(e, true);
      if (logo) row.append(logo);
      row.append(info, threadBtn);
      item.append(row, thread, status);
      if (i >= INITIAL) { item.hidden = true; extraNodes.push(item); }
      list.append(item);
    }

    card.append(head, list);
    if (extraNodes.length) {
      let expanded = false;
      const moreBtn = make('button', 'Show ' + extraNodes.length + ' more from ' + formatDay(day) + ' →', 'feed-daily-more');
      moreBtn.type = 'button';
      moreBtn.onclick = () => {
        expanded = !expanded;
        extraNodes.forEach(n => { n.hidden = !expanded; });
        moreBtn.textContent = expanded ? 'Show fewer' : 'Show ' + extraNodes.length + ' more from ' + formatDay(day) + ' →';
      };
      card.append(moreBtn);
    }
    return card;
  }

  const CL_LABELS = {new: 'New', improved: 'Improved', fixed: 'Fixed', breaking: 'Breaking', announcement: 'Announcement'};
  function changelogFeedCard(c) {
    const isPlat = Boolean(c.isPlatform);
    const card = make('article', undefined, 'feed-post feed-changelog-card' + (isPlat ? ' is-platform' : ''));
    const topBar = make('div', undefined, 'feed-daily-head feed-cl-head');
    const left = make('div', undefined, 'feed-daily-title');
    const ctype = CL_LABELS[c.type] ? c.type : 'new';
    left.append(
      make('span', isPlat ? 'ToolIndex Update' : 'Changelog', isPlat ? 'label category' : 'label'),
      make('span', CL_LABELS[ctype], 'cl-type is-' + ctype),
      ...(c.version ? [make('span', c.version, 'cl-ver')] : [])
    );
    topBar.append(left, make('span', when(c.at) || c.date || '', 'feed-time'));

    const row = make('div', undefined, 'feed-cl-row');
    const main = make('div', undefined, 'feed-cl-main');
    if (isPlat) {
      const logoWrap = make('div', undefined, 'feed-tool-logo feed-platform-mark');
      const img = make('img', undefined, 'feed-platform-mark-img');
      img.src = '/assets/mark.svg'; img.alt = ''; img.width = 28; img.height = 28;
      logoWrap.append(img);
      main.append(make('h2', c.title, 'feed-cl-title'), make('p', c.body, 'feed-cl-body preserve-lines'));
      const foot = make('div', undefined, 'feed-cl-foot');
      foot.append(make('span', 'ToolIndex platform changelog', 'feed-cl-sub'));
      const ext = make('a', 'Read changelog ↗', 'feed-side-link');
      ext.href = c.url || 'https://github.com/OpenRootdev/toolindex/blob/main/CHANGELOG.md';
      ext.target = '_blank'; ext.rel = 'noopener noreferrer';
      foot.append(ext);
      main.append(foot);
      row.append(logoWrap, main);
    } else {
      const logo = toolLogoEl({id: c.toolId, name: c.toolName, image: c.toolImage}, false);
      const toolMeta = make('div', undefined, 'feed-cl-tool-meta');
      const toolA = make('a', c.toolName, 'feed-cl-tool-link');
      toolA.href = '/tools/' + encodeURIComponent(c.toolId) + '/';
      toolMeta.append(toolA);
      if (c.toolType) toolMeta.append(make('span', c.toolType, 'label'));
      if (c.toolCategory) toolMeta.append(make('span', c.toolCategory, 'label category'));
      main.append(toolMeta, make('h2', c.title, 'feed-cl-title'), make('p', c.body, 'feed-cl-body preserve-lines'));
      const foot = make('div', undefined, 'feed-cl-foot');
      if (c.handle) {
        const by = make('span', 'by ', 'feed-cl-sub');
        const pa = make('a', c.displayName || ('@' + c.handle)); pa.href = '/people/' + encodeURIComponent(c.handle) + '/';
        by.append(pa);
        foot.append(by);
      }
      const openA = make('a', 'View tool & changelog →', 'feed-side-link');
      openA.href = '/tools/' + encodeURIComponent(c.toolId) + '/';
      foot.append(openA);
      main.append(foot);
      if (logo) row.append(logo);
      row.append(main);
    }
    card.append(topBar, row);
    return card;
  }

  function buildFeedNodes(page) {
    const entries = [];
    for (const p of (page.posts || [])) {
      entries.push({at: p.lastActivityAt || p.createdAt, el: () => postCard(p)});
    }
    for (const c of (page.changelogs || [])) {
      entries.push({at: c.at || (c.date + 'T12:00:00.000Z'), el: () => changelogFeedCard(c)});
    }
    const bumpedIds = new Set();
    for (const b of (page.bumpedListings || [])) {
      bumpedIds.add(b.id);
      entries.push({at: b.lastActivityAt || b.at, el: () => bumpedListingCard(b)});
    }
    // Group remaining quiet listings by UTC day into clean daily launch cards.
    const byDay = new Map();
    for (const l of (page.listings || [])) {
      if (bumpedIds.has(l.id)) continue;
      const day = l.day || (l.at || '').slice(0, 10) || 'recent';
      if (!byDay.has(day)) byDay.set(day, {day, latestAt: l.at, tools: []});
      const g = byDay.get(day);
      if (l.at > g.latestAt) g.latestAt = l.at;
      g.tools.push(l);
    }
    for (const g of byDay.values()) {
      entries.push({at: g.latestAt, el: () => dailyListingsCard(g.day, g.tools)});
    }
    return entries.sort((a, b) => b.at.localeCompare(a.at)).map(x => x.el());
  }

  function renderTopDevsSidebarCard(topDevs) {
    const card = make('section', undefined, 'feed-side-card');
    const head = make('div', undefined, 'top-devs-head');
    head.append(make('h2', 'Top Devs'));
    const toggle = make('div', undefined, 'top-devs-toggle');
    toggle.setAttribute('role', 'group'); toggle.setAttribute('aria-label', 'Top Devs timeframe');
    const bWeek = make('button', 'This week'); bWeek.type = 'button'; bWeek.setAttribute('aria-pressed', 'true');
    const bAll = make('button', 'All-time'); bAll.type = 'button'; bAll.setAttribute('aria-pressed', 'false');
    toggle.append(bWeek, bAll);
    head.append(toggle);

    const buildList = (rows, weekly) => {
      const ol = make('ol', undefined, 'top-devs-list');
      rows.slice(0, 5).forEach((d, i) => {
        const li = make('li');
        const a = make('a', undefined, 'top-dev-row');
        a.href = d.placeholder ? (d.url || ('https://github.com/' + encodeURIComponent(d.handle))) : ('/people/' + encodeURIComponent(d.handle) + '/');
        if (d.placeholder) { a.target = '_blank'; a.rel = 'noopener'; }
        a.append(make('span', String(i + 1), 'top-dev-rank'));
        if (d.avatar) {
          const av = make('img', undefined, 'top-dev-av');
          av.src = d.avatar; av.alt = ''; av.width = 28; av.height = 28; av.loading = 'lazy'; av.referrerPolicy = 'no-referrer';
          a.append(av);
        } else {
          const init = make('span', (d.displayName || d.handle || '?').slice(0, 1).toUpperCase(), 'top-dev-av avatar-initials');
          init.setAttribute('aria-hidden', 'true');
          a.append(init);
        }
        const info = make('span', undefined, 'top-dev-info');
        const nm = make('span', undefined, 'top-dev-name');
        nm.append(make('strong', d.displayName || d.handle));
        const sh = shieldEl(d.tier, 16, d.badge); if (sh) nm.append(sh);
        const metaText = weekly
          ? (d.weeklyXp > 0 ? '+' + Number(d.weeklyXp).toLocaleString('en') + ' XP this wk' : d.toolCount + (d.toolCount === 1 ? ' tool' : ' tools'))
          : (d.toolCount + (d.toolCount === 1 ? ' tool' : ' tools') + (d.xp ? ' · ' + Number(d.xp).toLocaleString('en') + ' XP' : ''));
        info.append(nm, make('span', metaText, 'top-dev-meta'));
        a.append(info);
        if (weekly && d.activity) a.append(make('span', d.activity, 'top-dev-pill'));
        li.append(a);
        ol.append(li);
      });
      return ol;
    };

    const weekList = buildList(topDevs.week || [], true);
    const allList = buildList(topDevs.allTime || [], false);
    allList.hidden = true;
    const weekLabel = 'See top creators this week →';
    const allLabel = topDevs.totalCreators ? 'See all ' + Number(topDevs.totalCreators).toLocaleString('en') + ' creators →' : 'See all creators →';
    const foot = make('a', weekLabel, 'winners-link');
    foot.href = '/people/?sort=week';
    bWeek.onclick = () => {
      if (bWeek.getAttribute('aria-pressed') === 'true') { window.location.href = '/people/?sort=week'; return; }
      bWeek.setAttribute('aria-pressed', 'true'); bAll.setAttribute('aria-pressed', 'false');
      weekList.hidden = false; allList.hidden = true;
      foot.href = '/people/?sort=week'; foot.textContent = weekLabel;
    };
    bAll.onclick = () => {
      if (bAll.getAttribute('aria-pressed') === 'true') { window.location.href = '/people/'; return; }
      bAll.setAttribute('aria-pressed', 'true'); bWeek.setAttribute('aria-pressed', 'false');
      allList.hidden = false; weekList.hidden = true;
      foot.href = '/people/'; foot.textContent = allLabel;
    };

    card.append(head, weekList, allList, foot);
    return card;
  }

  async function loadSidebar() {
    if (!sidebar) return;
    try {
      const data = await call('/api/feed/sidebar');
      const frag = document.createDocumentFragment();
      const sMe = data.me;
      if (sMe?.profile) {
        // 1. Your Builder Card (XP, rank, emeralds, tools, streak)
        const meCard = make('section', undefined, 'feed-side-card');
        const top = make('div', undefined, 'feed-me-top');
        const av = avatarEl({avatar: sMe.profile.avatar, displayName: sMe.profile.displayName, handle: sMe.profile.handle}, false);
        const idBox = make('div', undefined, 'feed-me-id');
        const nameRow = make('div', undefined, 'top-dev-name');
        nameRow.append(make('strong', sMe.profile.displayName || sMe.profile.handle));
        const eqBadge = sMe.equippedBadge && sMe.equippedBadge !== 'rank' && sMe.equippedBadge !== 'none' ? sMe.equippedBadge : '';
        const sh = shieldEl(sMe.tier, 19, eqBadge); if (sh) nameRow.append(sh);
        const rankText = eqBadge === 'chosen-one' ? 'Chosen One Badge' : (sMe.tier ? sMe.tier[0].toUpperCase() + sMe.tier.slice(1) + ' Shield' : '');
        idBox.append(nameRow, make('div', '@' + sMe.profile.handle + (rankText ? ' · ' + rankText : ''), 'top-dev-meta'));
        const accLink = make('a', 'Account →', 'feed-side-link'); accLink.href = '/account/';
        top.append(av, idBox, accLink);
        meCard.append(top);

        const xpWrap = make('div');
        const xpRow = make('div', undefined, 'feed-xp-row');
        xpRow.append(make('span', Number(sMe.xp || 0).toLocaleString('en') + ' XP'), make('span', sMe.nextTier ? 'Next: ' + sMe.nextTier.name + ' (' + Number(sMe.nextTier.xp).toLocaleString('en') + ')' : 'Max rank reached'));
        const bar = make('div', undefined, 'feed-xp-bar');
        const fill = make('div', undefined, 'feed-xp-fill');
        const pct = sMe.nextTier ? Math.max(4, Math.min(100, Math.round(((sMe.xp || 0) / sMe.nextTier.xp) * 100))) : 100;
        fill.style.width = pct + '%';
        bar.append(fill);
        xpWrap.append(xpRow, bar);
        meCard.append(xpWrap);

        const stats = make('div', undefined, 'feed-me-stats');
        for (const [val, lbl] of [[Number(sMe.emeralds || 0).toLocaleString('en'), 'Emeralds'], [String(sMe.toolsPublished || 0), 'Tools'], [String(sMe.streakDays || 0) + 'd', 'Streak']]) {
          const box = make('div', undefined, 'feed-me-stat');
          box.append(make('strong', val), make('span', lbl));
          stats.append(box);
        }
        meCard.append(stats);
        frag.append(meCard);

        // 2. Your Listings quick access
        const listCard = make('section', undefined, 'feed-side-card');
        const lHead = make('div', undefined, 'top-devs-head');
        lHead.append(make('h2', 'Your listings (' + (sMe.totalListings || 0) + ')'));
        const newBtn = make('a', '+ New', 'feed-side-link'); newBtn.href = '/account/#new-submission';
        lHead.append(newBtn);
        listCard.append(lHead);
        if (sMe.listings?.length) {
          const ul = make('ul', undefined, 'feed-my-listings');
          for (const t of sMe.listings.slice(0, 5)) {
            const li = make('li');
            const a = make('a', t.name); a.href = t.url;
            const st = make('span', t.status === 'published' ? 'Live' : t.status.replace('_', ' '), 'top-dev-pill');
            li.append(a, st);
            ul.append(li);
          }
          listCard.append(ul);
        } else {
          listCard.append(make('p', 'No tools listed yet. Submit your first tool to start climbing Builder XP.', 'hint'));
        }
        const manageLink = make('a', 'Manage submissions →', 'winners-link'); manageLink.href = '/account/#submissions-section';
        listCard.append(manageLink);
        frag.append(listCard);

        // 3. Active Challenges & Workshop
        const chCard = make('section', undefined, 'feed-side-card');
        const cHead = make('div', undefined, 'top-devs-head');
        cHead.append(make('h2', 'Challenges'));
        const wsLink = make('a', 'Workshop →', 'feed-side-link'); wsLink.href = '/workshop/';
        cHead.append(wsLink);
        chCard.append(cHead);
        const cList = make('div', undefined, 'feed-chal-list');
        for (const ch of (sMe.challenges || []).slice(0, 2)) {
          const box = make('div', undefined, 'feed-chal-item');
          const rh = make('div', undefined, 'feed-chal-head');
          rh.append(make('strong', ch.name), make('span', ch.current + ' / ' + ch.target));
          box.append(rh, make('p', ch.description + ' (+' + ch.xp + ' XP · +' + ch.emeralds + 'e)', 'feed-chal-sub'));
          const b = make('div', undefined, 'feed-chal-bar');
          const f = make('i'); f.style.width = Math.min(100, Math.round((ch.current / Math.max(1, ch.target)) * 100)) + '%';
          b.append(f); box.append(b);
          cList.append(box);
        }
        if (data.workshop) {
          const wBox = make('div', undefined, 'feed-chal-item');
          const wh = make('div', undefined, 'feed-chal-head');
          wh.append(make('strong', 'Weekly Workshop'), make('span', data.workshop.running ? 'Live' : data.workshop.nextEntries + '/' + data.workshop.minField));
          wBox.append(wh, make('p', data.workshop.running ? 'Week ' + data.workshop.current + ' is live — visit tools and give awards.' : 'Write 5 reviews this week to enter your tool for 300 emeralds.', 'feed-chal-sub'));
          cList.append(wBox);
        }
        chCard.append(cList);
        frag.append(chCard);
      } else {
        const joinCard = make('section', undefined, 'feed-side-card');
        joinCard.append(make('h2', 'Join the community'), make('p', sMe?.signedIn ? 'Create your creator profile to track Builder XP, listings and challenges here.' : 'Sign in to post updates, track your XP & listings, and join Weekly Workshop challenges.', 'hint'));
        const cta = make('a', sMe?.signedIn ? 'Create profile →' : 'Sign in →', 'button btn-sm');
        cta.href = sMe?.signedIn ? '/account/' : '/account/sign-in/?next=%2Ffeed%2F';
        joinCard.append(cta);
        frag.append(joinCard);
      }

      // 4. Top Devs (This week / All-time)
      if (data.topDevs && ((data.topDevs.week || []).length || (data.topDevs.allTime || []).length)) {
        frag.append(renderTopDevsSidebarCard(data.topDevs));
      }
      sidebar.replaceChildren(frag);
    } catch {}
  }

  async function load(more) {
    const page = await call('/api/feed' + (more && next ? '?after=' + encodeURIComponent(next) : ''));
    next = page.next;
    const nodes = buildFeedNodes(page);
    if (!more) {
      root.replaceChildren(...nodes);
      newest = (page.posts || []).find(p => p.status === 'live')?.id || '';
    } else {
      root.querySelector('.feed-more')?.before(...nodes);
    }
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
        if (d.newlyUnlocked?.length) {
          const u = d.newlyUnlocked[0];
          window.ToolIndexToast?.('Achievement unlocked: ' + u.name + '!', 'success', {emeralds: (u.emeralds || 0) + (d.emeraldsEarned || 0), xp: (u.xp || 0) + (d.xpEarned || 0)});
        } else if (d.emeraldsEarned > 0 || d.xpEarned > 0) {
          window.ToolIndexToast?.(d.emeraldsEarned > 0 ? 'Daily challenge: Useful Feed post!' : 'Posted to Feed!', 'success', {emeralds: d.emeraldsEarned || 0, xp: d.xpEarned || 0});
        } else {
          window.ToolIndexToast?.(d.note || 'Posted.', d.status === 'live' ? 'success' : 'info');
        }
        await load();
        loadSidebar();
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
      const page = await call('/api/feed'), top = (page.posts || []).find(p => p.status === 'live')?.id || '';
      if (top && top !== newest && !root.querySelector('.feed-new')) {
        const b = make('button', 'Show new posts', 'feed-new button'); b.type = 'button'; b.onclick = () => load().catch(() => {}); root.prepend(b);
      }
    } catch {}
  }
  (async () => {
    try { const d = await call('/api/me'); me = {profile: Boolean(d.profile)}; } catch { me = null; }
    composer();
    await Promise.all([
      load().catch(e => root.replaceChildren(make('p', e.message, 'hint'))),
      loadSidebar()
    ]);
    setInterval(poll, 20000);
  })();
})();
