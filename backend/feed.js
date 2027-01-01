// The Feed: posts about projects and ideas, custom cutout stickers, likes, one level of replies, and new listings.
// Member text only. Never enters catalog.json, llms*.txt or Markdown pages.
import { createHash } from 'node:crypto';
import { guardrails, feedLinkRule, maskSwears } from './moderation.js';
import { ledgerStep, EARN, today, nowISO } from './economy.js';
import { STICKERS } from './cosmetics.js';
import { languageMeta } from './languages.js';

const hash = v => createHash('sha256').update(String(v)).digest('hex').slice(0, 12);
const fail = (status, message) => Object.assign(new Error(message), {status});
export const LIMITS = {post: 5, newPost: 1, reply: 30, postChars: 1000, replyChars: 500};
const newestFirst = ms => String(9999999999999 - ms).padStart(13, '0');

export function feedModule(store, {profileOf, ownerOf = async () => null, toolExists, moderate, quota, catalog, changelog = null, refreshStanding = async () => {}, now = () => Date.now()}) {
  const cleanSticker = s => {
    if (!s) return '';
    if (typeof s !== 'string' || !Object.hasOwn(STICKERS, s)) throw fail(400, 'Unknown sticker.');
    return s;
  };
  const clean = (input, max, hasSticker = false) => {
    const raw = typeof input === 'string' ? input.trim().replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n') : '';
    if (!raw && hasSticker) return '';
    if (raw.length < 2) throw fail(400, 'Write something first.');
    if (raw.length > max) throw fail(400, `Keep it under ${max.toLocaleString('en')} characters.`);
    const problem = guardrails(raw, {maxLinks: 2}) || feedLinkRule(raw);
    if (problem) throw fail(422, problem);
    return maskSwears(raw);
  };
  async function author(user) {
    if (!user.email_verified) throw fail(403, 'Verify your email before posting.');
    const p = await profileOf(user.uid);
    if (!p) throw fail(412, 'Create your profile before posting.');
    return p;
  }
  const shown = async (rows, user, likedSet = new Set(), ownerUid = null) => Promise.all(rows.map(async ({_key, uid, ...r}) => {
    const p = await store.get('publicProfiles', r.handle);
    return {id: _key, text: r.text || '', sticker: r.sticker || '', toolId: r.toolId || '', createdAt: r.createdAt,
      lastActivityAt: r.lastActivityAt || r.createdAt,
      bumped: Boolean(r.lastActivityAt && r.lastActivityAt > r.createdAt),
      replies: r.replies || 0, likes: r.likes || 0, liked: likedSet.has(_key), status: r.status,
      avatar: p?.avatar || '',
      displayName: p?.displayName || 'A ToolIndex member', handle: p ? p.handle : '', standing: p?.standing || {},
      mine: Boolean(user && uid === user.uid),
      ...(ownerUid ? {isMaker: uid === ownerUid} : {})};
  }));

  return {
    async post(user, {text = '', toolId = '', sticker = ''} = {}) {
      const p = await author(user), stk = cleanSticker(sticker), body = clean(text, LIMITS.postChars, Boolean(stk));
      if (toolId && (typeof toolId !== 'string' || !await toolExists(toolId))) throw fail(404, 'That listing was not found.');
      const fresh = Boolean(p.createdAt) && now() - Date.parse(p.createdAt) < 86400000;
      await store.atomic(async tx => (await quota(tx, 'post:' + user.uid, fresh ? LIMITS.newPost : LIMITS.post))());
      const check = body ? await moderate({kind: 'post', text: body}) : {verdict: 'allow', reason: '', by: 'sticker'};
      if (check.verdict === 'block') throw fail(422, check.reason || 'This post cannot be published.');
      const id = newestFirst(now()) + '-' + hash(user.uid + now());
      const status = check.verdict === 'allow' ? 'live' : 'held';
      const day = today(new Date(now()));
      let emeraldsEarned = 0;
      await store.atomic(async tx => {
        const stats = await tx.get('userStats', user.uid) || {};
        const earnedToday = stats.feedPostDay === day ? (stats.feedPostEarned || 0) : 0;
        // Useful live text posts (>= 40 chars) pay +5 emeralds once per UTC day.
        const eligible = status === 'live' && body.length >= 40 && earnedToday + EARN.feedPost <= EARN.feedPostDailyCap;
        const pay = eligible ? await ledgerStep(tx, user.uid, 'feedpost-' + day, EARN.feedPost, 'Useful Feed post', id) : null;
        tx.set('feedPosts', id, {uid: user.uid, handle: p.handle, text: body, sticker: stk, toolId: toolId || '', status, replies: 0, likes: 0, reports: 0,
          moderation: {verdict: check.verdict, reason: check.reason, by: check.by}, createdAt: new Date(now()).toISOString()});
        if (status === 'live') {
          const paidNow = pay && !pay.short ? EARN.feedPost : 0;
          emeraldsEarned = paidNow;
          const extra = {feedPosts: (stats.feedPosts || 0) + 1, feedPostDay: day, feedPostEarned: earnedToday + paidNow};
          if (paidNow) pay.write(extra); else tx.set('userStats', user.uid, {...stats, ...extra});
        }
      });
      let newlyUnlocked = [];
      if (status === 'live') {
        const stRes = await refreshStanding(user.uid).catch(() => null);
        newlyUnlocked = stRes?.newlyUnlocked || [];
      }
      const xpEarned = status === 'live' ? 15 : 0;
      return {id, status, emeraldsEarned, xpEarned, newlyUnlocked, note: status === 'held' ? 'Thanks. Your post is waiting for a moderator before it appears.' : 'Posted.'};
    },
    async reply(user, postId, input, sticker = '') {
      const text = typeof input === 'object' && input !== null ? input.text : input;
      const stk = cleanSticker(typeof input === 'object' && input !== null ? input.sticker : sticker);
      const p = await author(user), body = clean(text, LIMITS.replyChars, Boolean(stk));
      const parent = await store.get('feedPosts', postId);
      if (!parent || parent.status !== 'live') throw fail(404, 'Post not found');
      await store.atomic(async tx => (await quota(tx, 'reply:' + user.uid, LIMITS.reply))());
      const check = body ? await moderate({kind: 'reply', text: body, context: 'a reply in the ToolIndex feed'}) : {verdict: 'allow', reason: '', by: 'sticker'};
      if (check.verdict === 'block') throw fail(422, check.reason || 'This reply cannot be published.');
      const id = postId + '--' + String(now()).padStart(13, '0') + hash(user.uid);
      const status = check.verdict === 'allow' ? 'live' : 'held';
      const day = today(new Date(now()));
      let emeraldsEarned = 0;
      await store.atomic(async tx => {
        const [post, stats] = [await tx.get('feedPosts', postId), await tx.get('userStats', user.uid) || {}];
        if (!post) throw fail(404, 'Post not found');
        const earnedToday = stats.feedReplyDay === day ? (stats.feedReplyEarned || 0) : 0;
        const eligible = status === 'live' && post.uid !== user.uid && body.length >= 15 && earnedToday + EARN.feedReply <= EARN.feedReplyDailyCap;
        const pay = eligible ? await ledgerStep(tx, user.uid, 'feedreply-' + id, EARN.feedReply, 'Helpful Feed reply', postId) : null;
        const atIso = new Date(now()).toISOString();
        tx.set('feedReplies', id, {postId, uid: user.uid, handle: p.handle, text: body, sticker: stk, status, reports: 0,
          moderation: {verdict: check.verdict, reason: check.reason, by: check.by}, createdAt: atIso});
        if (status === 'live') tx.set('feedPosts', postId, {...post, replies: (post.replies || 0) + 1, lastActivityAt: atIso});
        if (pay && !pay.short) { emeraldsEarned = EARN.feedReply; pay.write({feedReplyDay: day, feedReplyEarned: earnedToday + EARN.feedReply}); }
      });
      return {id, status, emeraldsEarned, note: status === 'held' ? 'Thanks. Your reply is waiting for a moderator before it appears.' : 'Replied.'};
    },
    // Lightweight Feed Like: one per member per post, never self-like, pays +2 emeralds to author (daily cap 12).
    async like(user, postId) {
      await author(user);
      const likeId = postId + '--' + hash(user.uid);
      const day = today(new Date(now()));
      const postAuthor = await store.atomic(async tx => {
        const [post, done] = [await tx.get('feedPosts', postId), await tx.get('feedLikes', likeId)];
        if (!post || post.status !== 'live') throw fail(404, 'Post not found');
        if (post.uid === user.uid) throw fail(403, 'You cannot like your own post.');
        if (done) throw fail(409, 'You already liked this post.');
        const stats = await tx.get('userStats', post.uid) || {};
        const earnedToday = stats.feedLikeDay === day ? (stats.feedLikeEarned || 0) : 0;
        const pay = earnedToday + EARN.feedLike <= EARN.feedLikeDailyCap
          ? await ledgerStep(tx, post.uid, 'feedlike-' + likeId, EARN.feedLike, 'Feed post liked', postId) : null;
        tx.set('feedLikes', likeId, {postId, voterUid: user.uid, createdAt: nowISO()});
        tx.set('feedPosts', postId, {...post, likes: (post.likes || 0) + 1});
        const extra = {feedLikes: (stats.feedLikes || 0) + 1, feedLikeDay: day, feedLikeEarned: earnedToday + (pay && !pay.short ? EARN.feedLike : 0)};
        if (pay && !pay.short) pay.write(extra); else tx.set('userStats', post.uid, {...stats, ...extra});
        return {uid: post.uid, likes: (post.likes || 0) + 1};
      });
      await refreshStanding(postAuthor.uid).catch(() => {});
      return {ok: true, likes: postAuthor.likes};
    },
    async page(user, after) {
      const rows = await store.list('feedPosts', {filters: [['status', 'live']], limit: 30, after});
      const mineHeld = user && !after ? (await store.list('feedPosts', {filters: [['uid', user.uid]], limit: 200})).filter(r => r.status === 'held') : [];
      const liked = user ? new Set((await store.list('feedLikes', {filters: [['voterUid', user.uid]], limit: 1000})).map(l => l.postId)) : new Set();
      const posts = (await shown([...mineHeld, ...rows], user, liked))
        .sort((a, b) => (b.lastActivityAt || b.createdAt).localeCompare(a.lastActivityAt || a.createdAt));
      const oldest = rows.length === 30 ? rows.at(-1).createdAt : '';
      const newest = after ? (await store.get('feedPosts', after))?.createdAt || '' : '';
      const [allReviews, allComments, allProfiles] = await Promise.all([
        store.list('reviews', {filters: [['status', 'live']], limit: 1000}),
        store.list('feedReplies', {filters: [['status', 'live']], limit: 1000}),
        store.list('publicProfiles', {limit: 1000})
      ]);
      const profMap = new Map(allProfiles.map(p => [p._key || p.handle, p]));
      const revCounts = new Map(), comCounts = new Map(), latestByTool = new Map();
      const noteActivity = (toolId, kind, row) => {
        if (!toolId || !row.createdAt) return;
        const prev = latestByTool.get(toolId);
        if (!prev || row.createdAt > prev.at) {
          const prof = row.handle ? profMap.get(row.handle) : null;
          latestByTool.set(toolId, {
            at: row.createdAt,
            kind,
            handle: prof ? prof.handle : '',
            displayName: prof?.displayName || 'A ToolIndex member',
            avatar: prof?.avatar || '',
            text: String(row.text || '').slice(0, 180)
          });
        }
      };
      for (const r of allReviews) if (r.toolId) { revCounts.set(r.toolId, (revCounts.get(r.toolId) || 0) + 1); noteActivity(r.toolId, 'review', r); }
      for (const c of allComments) if (c.toolId) { comCounts.set(c.toolId, (comCounts.get(c.toolId) || 0) + 1); noteActivity(c.toolId, 'comment', c); }
      const normImg = img => img?.url ? {url: img.url.startsWith('assets/logos/') ? '/' + img.url : img.url, alt: img.alt || ''} : null;
      const allListings = (await catalog()).listings.map(e => {
        const at = e.publishedAt || (e.review?.reviewed_at ? e.review.reviewed_at + 'T00:00:00.000Z' : '');
        const act = latestByTool.get(e.id) || null;
        const lastActivityAt = act && act.at > at ? act.at : at;
        const langInfo = languageMeta(e.language);
        return {
          id: e.id, name: e.name, summary: e.summary, type: e.type || '', category: e.category || '', author: e.author || '',
          ...(langInfo ? {language: langInfo.name, languageSlug: langInfo.slug, languageIcon: langInfo.iconUrl} : {}),
          image: normImg(e.image),
          reviewCount: revCounts.get(e.id) || 0, commentCount: comCounts.get(e.id) || 0,
          at, day: at ? at.slice(0, 10) : '',
          lastActivityAt,
          latestActivity: act
        };
      });
      // Active listings that have live comments or reviews bump to the top at their latest comment/review timestamp.
      const bumpedListings = allListings
        .filter(e => e.latestActivity && (!oldest || e.lastActivityAt >= oldest) && (!newest || e.lastActivityAt < newest))
        .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
        .slice(0, 20);
      // Daily drops: recent listings grouped by UTC day on the client (more items allowed so a full day isn't cut short).
      const listings = allListings
        .filter(e => e.at && (!oldest || e.at >= oldest) && (!newest || e.at < newest))
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 80);
      const changelogs = changelog
        ? (await changelog.recent({limit: 40})).filter(c => c.at && (!oldest || c.at >= oldest) && (!newest || c.at < newest))
        : [];
      return {posts, listings, bumpedListings, changelogs, stickers: Object.values(STICKERS), next: rows.length === 30 ? rows.at(-1)._key : null};
    },
    async replies(user, postId) {
      const rows = (await store.list('feedReplies', {filters: [['postId', postId]], limit: 500}))
        .filter(r => r.status === 'live' || (user && r.uid === user.uid && r.status === 'held'));
      return shown(rows, user);
    },
    async listingComments(user, toolId) {
      if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
      const [rows, ownerUid] = await Promise.all([
        store.list('feedReplies', {filters: [['postId', 'tool:' + toolId]], limit: 500}),
        ownerOf(toolId).catch(() => null)
      ]);
      const visible = rows.filter(r => r.status === 'live' || (user && r.uid === user.uid && r.status === 'held'));
      return shown(visible, user, new Set(), ownerUid);
    },
    async commentListing(user, toolId, input, sticker = '') {
      const text = typeof input === 'object' && input !== null ? input.text : input;
      const stk = cleanSticker(typeof input === 'object' && input !== null ? input.sticker : sticker);
      const p = await author(user), body = clean(text, LIMITS.replyChars, Boolean(stk));
      if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
      await store.atomic(async tx => (await quota(tx, 'reply:' + user.uid, LIMITS.reply))());
      const check = body ? await moderate({kind: 'reply', text: body, context: 'a comment on listing ' + toolId + ' in the ToolIndex feed'}) : {verdict: 'allow', reason: '', by: 'sticker'};
      if (check.verdict === 'block') throw fail(422, check.reason || 'This comment cannot be published.');
      const id = 'tool-' + toolId + '--' + String(now()).padStart(13, '0') + hash(user.uid);
      const status = check.verdict === 'allow' ? 'live' : 'held';
      await store.atomic(async tx => {
        tx.set('feedReplies', id, {postId: 'tool:' + toolId, toolId, uid: user.uid, handle: p.handle, text: body, sticker: stk, status, reports: 0,
          moderation: {verdict: check.verdict, reason: check.reason, by: check.by}, createdAt: new Date(now()).toISOString()});
      });
      return {id, status, note: status === 'held' ? 'Thanks. Your comment is waiting for a moderator before it appears.' : 'Comment posted.'};
    }
  };
}
