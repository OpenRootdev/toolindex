// Peer reviews of listings, helpful votes and reports. Review text is member content: it is stored apart from
// listings and only reaches people through the tool page's community panel, never catalog.json, llms*.txt or .md pages.
import { createHash } from 'node:crypto';
import { ledgerStep, EARN, today, nowISO } from './economy.js';
import { reviewGate, maskSwears } from './moderation.js';

const hash = v => createHash('sha256').update(String(v)).digest('hex').slice(0, 16);
const fail = (status, message) => Object.assign(new Error(message), {status});
export const ACCEPT_AFTER = 24 * 3600000;
export const REPORTS_TO_HIDE = 3;

export function reviewsModule(store, {ownerOf, profileOf, toolExists, moderate, quota, refreshStanding, now = () => Date.now()}) {
  // A review is accepted once it has been live for 24 hours without being hidden. Paying for it is idempotent.
  async function settle(id) {
    const paid = await store.atomic(async tx => {
      const r = await tx.get('reviews', id);
      if (!r || r.status !== 'live' || r.accepted || now() - Date.parse(r.liveAt) < ACCEPT_AFTER) return null;
      const step = await ledgerStep(tx, r.uid, 'review-' + id, EARN.review, 'Review accepted', r.toolId);
      tx.set('reviews', id, {...r, accepted: true, acceptedAt: new Date(now()).toISOString()});
      if (step && !step.short) step.write({reviews: (step.row.reviews || 0) + 1});
      return r.uid;
    });
    return paid;
  }
  async function settleFor(uid) {
    const mine = await store.list('reviews', {filters: [['uid', uid]], limit: 1000});
    let changed = false;
    for (const r of mine) if (r.status === 'live' && !r.accepted && now() - Date.parse(r.liveAt) >= ACCEPT_AFTER) changed = Boolean(await settle(r._key)) || changed;
    return changed;
  }
  const stamp = () => new Date(now()).toISOString();
  const reviewId = (toolId, uid) => toolId + '--' + hash(uid);

  return {
    settleFor,
    async write(user, toolId, input) {
      if (!user.email_verified) throw fail(403, 'Verify your email before writing reviews.');
      const author = await profileOf(user.uid);
      if (!author) throw fail(412, 'Create your profile before writing reviews.');
      if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
      if (await ownerOf(toolId) === user.uid) throw fail(403, 'You cannot review your own tool.');
      if (typeof input !== 'string') throw fail(400, 'Write your review first.');
      const text = input.trim().replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
      if (text.length > 3000) throw fail(400, 'Reviews can be up to 3,000 characters.');
      const problem = reviewGate(text);
      if (problem) throw fail(422, problem);
      const body = maskSwears(text);
      const id = reviewId(toolId, user.uid);
      if (await store.get('reviews', id)) throw fail(409, 'You already reviewed this tool.');
      await store.atomic(async tx => (await quota(tx, 'review:' + user.uid, 10))());
      const check = await moderate({kind: 'review', text: body, context: 'review of the listing ' + toolId});
      if (check.verdict === 'block') throw fail(422, check.reason || 'This review cannot be published.');
      const status = check.verdict === 'allow' ? 'live' : 'held';
      return store.atomic(async tx => {
        if (await tx.get('reviews', id)) throw fail(409, 'You already reviewed this tool.');
        const row = {toolId, uid: user.uid, handle: author.handle, text: body, status, helpful: 0, reports: 0, accepted: false,
          moderation: {verdict: check.verdict, reason: check.reason, by: check.by}, createdAt: stamp(), ...(status === 'live' ? {liveAt: stamp()} : {})};
        tx.set('reviews', id, row);
        return {id, status, note: status === 'held' ? 'Thanks. Your review is waiting for a moderator before it appears.' : 'Your review is live.'};
      });
    },
    // Live reviews for a tool, plus the visitor's own review whatever its state.
    async forTool(toolId, user) {
      const rows = await store.list('reviews', {filters: [['toolId', toolId]], limit: 1000});
      for (const r of rows) if (r.status === 'live' && !r.accepted && now() - Date.parse(r.liveAt) >= ACCEPT_AFTER) await settle(r._key);
      const voted = user ? new Set((await store.list('reviewVotes', {filters: [['voterUid', user.uid]], limit: 1000})).map(v => v.reviewId)) : new Set();
      const shown = rows.filter(r => r.status === 'live' || (user && r.uid === user.uid && r.status !== 'removed'))
        .sort((a, b) => (b.helpful - a.helpful) || b.createdAt.localeCompare(a.createdAt));
      return Promise.all(shown.map(async r => {
        const p = await store.get('publicProfiles', r.handle);
        return {id: r._key, displayName: p?.displayName || 'A ToolIndex member', handle: p ? p.handle : '', avatar: p?.avatar || '', standing: p?.standing || {}, text: r.text, createdAt: r.createdAt,
          helpful: r.helpful, mine: Boolean(user && r.uid === user.uid), voted: voted.has(r._key), status: r.status};
      }));
    },
    async vote(user, id) {
      if (!user.email_verified || !await profileOf(user.uid)) throw fail(412, 'Create your profile before voting.');
      const voteId = id + '--' + hash(user.uid);
      const author = await store.atomic(async tx => {
        const [r, done] = [await tx.get('reviews', id), await tx.get('reviewVotes', voteId)];
        if (!r || r.status !== 'live') throw fail(404, 'Review not found');
        if (r.uid === user.uid) throw fail(403, 'You cannot vote for your own review.');
        if (done) throw fail(409, 'You already marked this review helpful.');
        // The author earns 2 emeralds a vote, up to 20 a day; every vote still counts toward their stats.
        const stats = await tx.get('userStats', r.uid) || {};
        const day = today(), earnedToday = stats.helpfulDay === day ? stats.helpfulEarned || 0 : 0;
        const pay = earnedToday + EARN.helpful <= EARN.helpfulDailyCap ? await ledgerStep(tx, r.uid, 'helpful-' + voteId, EARN.helpful, 'Review marked helpful', r.toolId) : null;
        tx.set('reviewVotes', voteId, {reviewId: id, voterUid: user.uid, createdAt: nowISO()});
        tx.set('reviews', id, {...r, helpful: (r.helpful || 0) + 1});
        const extra = {helpfulVotes: (stats.helpfulVotes || 0) + 1, helpfulDay: day, helpfulEarned: earnedToday + (pay && !pay.short ? EARN.helpful : 0)};
        if (pay && !pay.short) pay.write(extra); else tx.set('userStats', r.uid, {...stats, ...extra});
        return r.uid;
      });
      await refreshStanding(author);
      return {ok: true};
    },
    // Three reports from different members hide an item until a moderator looks at it.
    async report(user, collection, id, reason = '') {
      if (!user.email_verified || !await profileOf(user.uid)) throw fail(412, 'Create your profile before reporting.');
      const reportId = collection + '--' + id + '--' + hash(user.uid);
      return store.atomic(async tx => {
        const [item, done] = [await tx.get(collection, id), await tx.get('reports', reportId)];
        if (!item || !['live', 'held'].includes(item.status)) throw fail(404, 'Not found');
        if (item.uid === user.uid) throw fail(403, 'You cannot report your own text.');
        if (done) return {ok: true};
        const reports = (item.reports || 0) + 1;
        tx.set('reports', reportId, {collection, itemId: id, reporterUid: user.uid, reason: String(reason).slice(0, 300), createdAt: nowISO()});
        tx.set(collection, id, {...item, reports, ...(reports >= REPORTS_TO_HIDE && item.status === 'live' ? {status: 'hidden'} : {})});
        return {ok: true};
      });
    }
  };
}

// The moderator's queue covers held and hidden reviews, posts and replies.
export const MODERATED = ['reviews', 'feedPosts', 'feedReplies'];
export async function moderationQueue(store) {
  const out = [];
  for (const collection of MODERATED) for (const status of ['held', 'hidden']) {
    for (const r of await store.list(collection, {filters: [['status', status]], limit: 200})) out.push({collection, id: r._key, status, handle: r.handle, text: r.text, toolId: r.toolId || '', reports: r.reports || 0, moderation: r.moderation || {}, createdAt: r.createdAt});
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function decide(store, collection, id, decision) {
  if (!MODERATED.includes(collection)) throw fail(400, 'Unknown item type');
  if (!['allow', 'remove'].includes(decision)) throw fail(400, 'Unknown decision');
  return store.atomic(async tx => {
    const item = await tx.get(collection, id);
    if (!item) throw fail(404, 'Not found');
    // A reply that goes live counts on its post.
    const parent = collection === 'feedReplies' && decision === 'allow' && item.status !== 'live' ? await tx.get('feedPosts', item.postId) : null;
    if (parent) tx.set('feedPosts', item.postId, {...parent, replies: (parent.replies || 0) + 1});
    // Allowing restarts the 24-hour clock for reviews, so a hidden review cannot count early.
    tx.set(collection, id, {...item, status: decision === 'allow' ? 'live' : 'removed', liveAt: decision === 'allow' ? nowISO() : item.liveAt || '', reports: decision === 'allow' ? 0 : item.reports, decidedAt: nowISO()});
    return {ok: true};
  });
}
