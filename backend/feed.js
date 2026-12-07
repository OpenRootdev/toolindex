// The Feed: posts about projects and ideas, one level of replies, and new listings. Member text only.
// It never enters catalog.json, llms*.txt or the Markdown pages; the page loads it with JavaScript and shows it as text.
import { createHash } from 'node:crypto';
import { guardrails, feedLinkRule, maskSwears } from './moderation.js';
import { nowISO } from './economy.js';

const hash = v => createHash('sha256').update(String(v)).digest('hex').slice(0, 12);
const fail = (status, message) => Object.assign(new Error(message), {status});
export const LIMITS = {post: 5, newPost: 1, reply: 30, postChars: 1000, replyChars: 500};
// Ids that sort newest first, since the store lists documents by id.
const newestFirst = ms => String(9999999999999 - ms).padStart(13, '0');

export function feedModule(store, {profileOf, toolExists, moderate, quota, catalog, now = () => Date.now()}) {
  const clean = (input, max) => {
    if (typeof input !== 'string') throw fail(400, 'Write something first.');
    const text = input.trim().replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
    if (text.length < 2) throw fail(400, 'Write something first.');
    if (text.length > max) throw fail(400, `Keep it under ${max.toLocaleString('en')} characters.`);
    const problem = guardrails(text, {maxLinks: 2}) || feedLinkRule(text);
    if (problem) throw fail(422, problem);
    return maskSwears(text);
  };
  async function author(user) {
    if (!user.email_verified) throw fail(403, 'Verify your email before posting.');
    const p = await profileOf(user.uid);
    if (!p) throw fail(412, 'Create your profile before posting.');
    return p;
  }
  const shown = async (rows, user) => Promise.all(rows.map(async ({_key, uid, ...r}) => {
    const p = await store.get('publicProfiles', r.handle);
    return {id: _key, text: r.text, toolId: r.toolId || '', createdAt: r.createdAt, replies: r.replies || 0, status: r.status,
      displayName: p?.displayName || 'A ToolIndex member', handle: p ? p.handle : '', standing: p?.standing || {}, mine: Boolean(user && uid === user.uid)};
  }));

  return {
    async post(user, {text, toolId = ''} = {}) {
      const p = await author(user), body = clean(text, LIMITS.postChars);
      if (toolId && (typeof toolId !== 'string' || !await toolExists(toolId))) throw fail(404, 'That listing was not found.');
      // New accounts (under 24 hours) get one post a day while they settle in.
      const fresh = Boolean(p.createdAt) && now() - Date.parse(p.createdAt) < 86400000;
      await store.atomic(async tx => (await quota(tx, 'post:' + user.uid, fresh ? LIMITS.newPost : LIMITS.post))());
      const check = await moderate({kind: 'post', text: body});
      if (check.verdict === 'block') throw fail(422, check.reason || 'This post cannot be published.');
      const id = newestFirst(now()) + '-' + hash(user.uid + now());
      const status = check.verdict === 'allow' ? 'live' : 'held';
      await store.atomic(async tx => tx.set('feedPosts', id, {uid: user.uid, handle: p.handle, text: body, toolId: toolId || '', status, replies: 0, reports: 0,
        moderation: {verdict: check.verdict, reason: check.reason, by: check.by}, createdAt: new Date(now()).toISOString()}));
      return {id, status, note: status === 'held' ? 'Thanks. Your post is waiting for a moderator before it appears.' : 'Posted.'};
    },
    async reply(user, postId, text) {
      const p = await author(user), body = clean(text, LIMITS.replyChars);
      const parent = await store.get('feedPosts', postId);
      if (!parent || parent.status !== 'live') throw fail(404, 'Post not found');
      await store.atomic(async tx => (await quota(tx, 'reply:' + user.uid, LIMITS.reply))());
      const check = await moderate({kind: 'reply', text: body, context: 'a reply in the ToolIndex feed'});
      if (check.verdict === 'block') throw fail(422, check.reason || 'This reply cannot be published.');
      const id = postId + '--' + String(now()).padStart(13, '0') + hash(user.uid);
      const status = check.verdict === 'allow' ? 'live' : 'held';
      await store.atomic(async tx => {
        const post = await tx.get('feedPosts', postId);
        if (!post) throw fail(404, 'Post not found');
        tx.set('feedReplies', id, {postId, uid: user.uid, handle: p.handle, text: body, status, reports: 0,
          moderation: {verdict: check.verdict, reason: check.reason, by: check.by}, createdAt: new Date(now()).toISOString()});
        if (status === 'live') tx.set('feedPosts', postId, {...post, replies: (post.replies || 0) + 1});
      });
      return {id, status, note: status === 'held' ? 'Thanks. Your reply is waiting for a moderator before it appears.' : 'Replied.'};
    },
    // One page of the timeline: live posts newest first, plus the listings published in the same span of time.
    async page(user, after) {
      const rows = await store.list('feedPosts', {filters: [['status', 'live']], limit: 30, after});
      const mineHeld = user && !after ? (await store.list('feedPosts', {filters: [['uid', user.uid]], limit: 200})).filter(r => r.status === 'held') : [];
      const posts = await shown([...mineHeld, ...rows], user);
      const oldest = rows.length === 30 ? rows.at(-1).createdAt : '';
      const newest = after ? (await store.get('feedPosts', after))?.createdAt || '' : '';
      const listings = (await catalog()).listings.map(e => ({id: e.id, name: e.name, summary: e.summary, author: e.author || '', at: e.publishedAt || (e.review?.reviewed_at ? e.review.reviewed_at + 'T00:00:00.000Z' : '')}))
        .filter(e => e.at && e.at >= oldest && (!newest || e.at < newest)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
      return {posts, listings, next: rows.length === 30 ? rows.at(-1)._key : null};
    },
    async replies(user, postId) {
      const rows = (await store.list('feedReplies', {filters: [['postId', postId]], limit: 500}))
        .filter(r => r.status === 'live' || (user && r.uid === user.uid && r.status === 'held'));
      return shown(rows, user);
    }
  };
}
