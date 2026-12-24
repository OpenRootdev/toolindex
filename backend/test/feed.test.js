import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../store.js';
import { domain } from '../domain.js';

const origin = 'https://toolindex.org';
const user = uid => ({uid, email: uid + '@example.test', email_verified: true});
const [alice, bob, carol] = ['alice', 'bob', 'carol'].map(user);
const admin = {...user('admin'), admin: true};
const prof = h => ({handle: h, displayName: h, bio: '', website: '', avatar: '', discoverable: true});

async function setup(verdict = 'allow', aged = true) {
  let clock = Date.now();
  const store = new MemoryStore();
  const api = domain(store, {listings: [{id: 'repo-tool', name: 'Repo tool', summary: 'From GitHub', publishedAt: new Date().toISOString(), repository: 'https://github.com/x/y'}]}, origin,
    {moderate: async ({text}) => ({verdict: text.includes('spam') ? 'block' : text.includes('maybe') ? 'hold' : verdict, reason: 'Looks like spam.', by: 'test'}), now: () => clock});
  for (const u of [alice, bob, carol]) await api.saveProfile(u, prof(u.uid + '-x'));
  if (aged) clock += 2 * 86400000; // accounts are older than a day
  return {store, api, tick: ms => { clock += ms; }};
}

test('posts are checked, limited and shown newest first with new listings', async () => {
  const {api, tick} = await setup();
  await assert.rejects(api.feed.post(alice, {text: 'buy spam now'}), /Looks like spam/);
  await assert.rejects(api.feed.post(alice, {text: 'see https://bit.ly/x'}), /shorteners/);
  await assert.rejects(api.feed.post(alice, {text: 'x'.repeat(1001)}), /1,000 characters/);
  await assert.rejects(api.feed.post(alice, {text: 'about this', toolId: 'nope'}), /not found/);
  const first = await api.feed.post(alice, {text: 'First project post', toolId: 'repo-tool'}); tick(1000);
  const second = await api.feed.post(bob, {text: 'Second idea post'});
  const page = await api.feed.page();
  assert.deepEqual(page.posts.map(p => p.id), [second.id, first.id]);
  assert.equal(page.posts[1].toolId, 'repo-tool');
  for (let i = 0; i < 5; i++) await api.feed.post(carol, {text: 'Post ' + i});
  await assert.rejects(api.feed.post(carol, {text: 'One too many'}), /Daily limit/);
});

test('new accounts get one post a day', async () => {
  const {api, store} = await setup('allow', false);
  const dan = user('dan'); await api.saveProfile(dan, prof('dan-x'));
  await api.feed.post(dan, {text: 'Hello everyone'});
  await assert.rejects(api.feed.post(dan, {text: 'Second post'}), /Daily limit/);
  // Profiles made before createdAt was recorded are not treated as new.
  const old = user('olga'); await api.saveProfile(old, prof('olga-x'));
  const p = await store.get('profiles', 'olga'); await store.atomic(async tx => tx.set('profiles', 'olga', {...p, createdAt: ''}));
  await api.feed.post(old, {text: 'One'}); await api.feed.post(old, {text: 'Two'});
});

test('replies, held items, moderation and reports', async () => {
  const {api} = await setup();
  const {id} = await api.feed.post(alice, {text: 'A project to discuss'});
  await api.feed.reply(bob, id, 'Nice, how do you install it?');
  const held = await api.feed.reply(carol, id, 'maybe a link later');
  assert.equal(held.status, 'held');
  assert.equal((await api.feed.page()).posts[0].replies, 1);
  assert.equal((await api.feed.replies(undefined, id)).length, 1);
  assert.equal((await api.feed.replies(carol, id)).length, 2, 'the writer sees their held reply');
  await api.moderate(admin, 'feedReplies', held.id, 'allow');
  assert.equal((await api.feed.page()).posts[0].replies, 2);
  const heldPost = await api.feed.post(bob, {text: 'maybe this one'});
  assert.equal((await api.feed.page()).posts.some(p => p.id === heldPost.id), false);
  assert.equal((await api.feed.page(bob)).posts.some(p => p.id === heldPost.id), true);
  for (const u of [bob, carol, user('erin')]) { if (u.uid === 'erin') await api.saveProfile(u, prof('erin-x')); await api.report(u, 'feedPosts', id); }
  assert.equal((await api.feed.page()).posts.some(p => p.id === id), false);
  assert.ok((await api.moderationQueue()).some(i => i.collection === 'feedPosts' && i.status === 'hidden'));
});

test('feed rules: only toolindex.org links, swear words masked', async () => {
  const {api, store} = await setup();
  for (const text of ['see https://example.com/x', 'go to www.example.net', 'try evil.xyz today', 'mirror at sub.toolindex.org.evil.com'])
    await assert.rejects(api.feed.post(alice, {text}), /Only links to toolindex.org/, text);
  const ok = await api.feed.post(alice, {text: 'Listed at https://toolindex.org/tools/repo-tool/ and toolindex.org/feed/, see package.json and node.js'});
  assert.equal(ok.status, 'live');
  const masked = await api.feed.post(bob, {text: 'This is fucking great, no bullshit, Sh1t works. Scunthorpe and peacock stay.'});
  const row = await store.get('feedPosts', masked.id);
  assert.equal(row.text, 'This is f****** great, no b*******, S*** works. Scunthorpe and peacock stay.');
  const {api: api2} = await setup();
  const reply = await api2.feed.reply(carol, (await api2.feed.post(alice, {text: 'Hello there'})).id, 'well shit, nice');
  assert.equal(reply.status, 'live');
});

test('without a model key, feed text and reviews that pass the rules go live immediately', async () => {
  const { claudeModerator } = await import('../moderation.js');
  const moderate = claudeModerator({apiKey: ''});
  assert.equal((await moderate({kind: 'post', text: 'hi'})).verdict, 'allow');
  assert.equal((await moderate({kind: 'reply', text: 'hi'})).by, 'rules');
  assert.equal((await moderate({kind: 'review', text: 'hi'})).verdict, 'allow');
  assert.equal((await moderate({kind: 'review', text: 'hi'})).by, 'rules');
});

test('replies bump posts to the top and listing comments bump listings with logos', async () => {
  const {api, tick} = await setup();
  const p1 = await api.feed.post(alice, {text: 'Older post waiting for a reply'});
  tick(1000);
  await api.feed.post(carol, {text: 'Newer post posted second'});
  // Replying to the older post bumps its lastActivityAt above the newer post.
  tick(1000);
  await api.feed.reply(carol, p1.id, 'Replying to bump this older post back to the top!');
  tick(1000);
  await api.feed.commentListing(carol, 'repo-tool', {text: 'Really handy tool, tested it today!'});
  const pg = await api.feed.page(alice);
  assert.equal(pg.posts[0].id, p1.id, 'replied post bumps to top');
  assert.equal(pg.posts[0].bumped, true);
  assert.ok(pg.bumpedListings.some(l => l.id === 'repo-tool'), 'commented listing appears in bumpedListings');
  const bumped = pg.bumpedListings.find(l => l.id === 'repo-tool');
  assert.equal(bumped.latestActivity.kind, 'comment');
  assert.match(bumped.latestActivity.text, /Really handy tool/);
});
