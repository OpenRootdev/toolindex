import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { MemoryStore } from '../store.js';
import { domain } from '../domain.js';
import { createApp } from '../server.js';
import { AWARDS, STREAK_REWARDS } from '../economy.js';
import { styleClasses, styleDecorHTML } from '../cosmetics.js';

const origin = 'https://toolindex.org';
const alice = {uid: 'alice', email: 'alice@example.test', email_verified: true};
const bob = {uid: 'bob', email: 'bob@example.test', email_verified: true};
const admin = {uid: 'admin', email: 'reviewer@example.test', email_verified: true, admin: true};
const aliceProfile = {handle: 'alice-tools', displayName: 'Alice', bio: 'Builds clean CLIs', website: '', avatar: '', discoverable: true};
const bobProfile = {handle: 'bob-tools', displayName: 'Bob', bio: 'Builds agents', website: '', avatar: '', discoverable: true};
const sampleTool = name => ({
  name, summary: 'A focused agent utility.', type: 'CLI', category: 'Coding',
  repository: 'https://example.org/' + name.toLowerCase().replace(/\s+/g, '-'),
  version: '1.0', license: 'MIT', installation: 'Install the complete package.',
  manualSetup: 'None', pricing: 'Free', imageUrl: '', imageAlt: '', imageSource: ''
});

async function seedEmeralds(store, uid, amount) {
  await store.atomic(async tx => {
    const row = await tx.get('userStats', uid) || {};
    tx.set('userStats', uid, {...row, emeralds: (row.emeralds || 0) + amount});
  });
}

test('escalating 7-day daily return streak pays more each day, respects 36h grace, and resets on gaps', async () => {
  let clock = Date.parse('2026-12-01T12:00:00.000Z');
  const store = new MemoryStore();
  const api = domain(store, {listings: []}, origin, {now: () => clock, moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})});
  await api.saveProfile(alice, aliceProfile);

  const earned = [];
  for (let d = 0; d < 7; d++) {
    const before = (await store.get('userStats', 'alice'))?.emeralds || 0;
    await api.dailyVisit(alice);
    // Repeat visit on same UTC day must not pay twice.
    await api.dailyVisit(alice);
    const after = (await store.get('userStats', 'alice')).emeralds;
    // Account for Streak achievement payouts on day 3 (+25) and day 7 (+25).
    const achBonus = (d === 2 || d === 6) ? 25 : 0;
    earned.push(after - before - achBonus);
    clock += 24 * 3600_000;
  }
  assert.deepEqual(earned, STREAK_REWARDS);
  const w = await api.wallet(alice);
  assert.equal(w.streak.days, 7);
  assert.equal(w.streak.longest, 7);
  assert.equal(w.tasks.dailyDone, false); // clock already advanced 24h past day 7

  // Jump 48 hours past last visit (beyond 36h grace) -> streak resets to 1.
  clock += 24 * 3600_000;
  await api.dailyVisit(alice);
  const afterReset = await api.wallet(alice);
  assert.equal(afterReset.streak.days, 1);
  assert.equal(afterReset.streak.longest, 7);
  assert.equal(afterReset.tasks.dailyDone, true);
});

test('all 9 pixel awards exist with expected prices and shine flags', () => {
  const ids = Object.keys(AWARDS);
  assert.deepEqual(ids, ['spark', 'nail', 'coffee', 'brain', 'hammer', 'rocket', 'gear', 'anvil', 'crown']);
  assert.equal(AWARDS.spark.cost, 5);
  assert.equal(AWARDS.crown.cost, 500);
  assert.equal(AWARDS.crown.shine, 'prismatic');
  assert.equal(AWARDS.anvil.shine, 'gold');
  assert.equal(AWARDS.spark.shine, '');
});

test('cosmetics shop charges emeralds for themes, strictly locks all 7 rank frames and Chosen One frame, removes ASCII, and supports unequip', async () => {
  const store = new MemoryStore();
  const api = domain(store, {listings: []}, origin, {moderate: async () => ({verdict: 'allow', reason: '', by: 'test'}), fetchPage: async () => `[![Listed in ToolIndex](${origin}/badges/toolindex.svg)](${origin}/)`});
  await api.saveProfile(alice, aliceProfile);
  await api.saveProfile(bob, bobProfile);
  const d = await api.saveTool(alice, sampleTool('Clean Lint'));
  await api.submit(alice, d.id, d.revision);
  await api.review(admin, d.id, d.revision, 'publish', 'Verified installation');

  // ASCII theme has been removed.
  await assert.rejects(api.cosmetics.buy(alice, 'ascii'), {status: 400});
  assert.equal(styleClasses({theme: 'ascii', color: 'green'}), '');

  // ALL 7 rank frames + Chosen One Ancient Marble frame cannot be bought with emeralds.
  for (const frameId of ['copper-rivets', 'iron-brackets', 'img-brass', 'img-forge', 'img-crystal', 'img-vines', 'img-gauntlet', 'img-chosen']) {
    await assert.rejects(api.cosmetics.buy(alice, frameId), {status: 403});
  }
  // Alice has Copper rank (1 published tool), so she can equip copper-rivets, NOT gold img-brass or Chosen One img-chosen.
  await assert.rejects(api.cosmetics.equipProfile(alice, {theme: 'default', color: 'ink', frame: 'img-brass'}), {status: 403});
  await assert.rejects(api.cosmetics.equipProfile(alice, {theme: 'default', color: 'ink', frame: 'img-chosen'}), {status: 403});

  // Unlocking 200 weighted award points grants Chosen One & Ancient Marble frame, zero inline styles.
  await store.atomic(async tx => {
    const row = await tx.get('userStats', alice.uid) || {};
    tx.set('userStats', alice.uid, {...row, awardWeightReceived: 200});
  });
  await api.refreshStanding(alice.uid);
  const chosenFrame = await api.cosmetics.equipProfile(alice, {theme: 'default', color: 'ink', frame: 'img-chosen'});
  assert.deepEqual(chosenFrame, {theme: 'default', color: 'ink', frame: 'img-chosen'});
  const chosenDecor = styleDecorHTML(chosenFrame, {isListing: false});
  assert.ok(chosenDecor.includes('/assets/frames/chosen-center.png'));
  assert.ok(chosenDecor.includes('/assets/frames/chosen-tl.png'));
  assert.ok(!chosenDecor.includes('style='));
  // Cannot equip unowned Blueprint theme.
  await assert.rejects(api.cosmetics.equipProfile(alice, {theme: 'blueprint', color: 'cobalt', frame: 'none'}), {status: 403});
  // Insufficient emeralds -> 402.
  await store.atomic(async tx => {
    const row = await tx.get('userStats', 'alice') || {};
    tx.set('userStats', 'alice', {...row, emeralds: 10});
  });
  await assert.rejects(api.cosmetics.buy(alice, 'blueprint'), {status: 402});

  // Fund Alice and buy Blueprint Drafting (45e).
  await seedEmeralds(store, 'alice', 200);
  const boughtBp = await api.cosmetics.buy(alice, 'blueprint');
  assert.equal(boughtBp.owned, true);
  assert.equal(boughtBp.balance, 165);
  // Buying again is idempotent and does not charge twice.
  const boughtAgain = await api.cosmetics.buy(alice, 'blueprint');
  assert.equal(boughtAgain.balance, 165);

  // Profile can equip bought theme + color + rank-earned Copper Bevel frame.
  const equipped = await api.cosmetics.equipProfile(alice, {theme: 'blueprint', color: 'cobalt', frame: 'copper-rivets'});
  assert.deepEqual(equipped, {theme: 'blueprint', color: 'cobalt', frame: 'copper-rivets'});
  const pub = await api.publishedProfile('alice-tools');
  assert.deepEqual(pub.cosmetics, equipped);

  // Unequip resets back to Default Ink + Clean Border.
  const unequipped = await api.cosmetics.equipProfile(alice, {theme: 'default', color: 'ink', frame: 'none'});
  assert.deepEqual(unequipped, {theme: 'default', color: 'ink', frame: 'none'});

  // Listings ignore over-the-border frames (Browse stays clean & professional).
  const listStyle = await api.cosmetics.equipListing(alice, d.id, {theme: 'blueprint', color: 'green', frame: 'copper-rivets'});
  assert.deepEqual(listStyle, {theme: 'blueprint', color: 'green', frame: 'none'});
  await assert.rejects(api.cosmetics.equipListing(bob, d.id, {theme: 'default'}), {status: 403});

  // Zero inline styles in generated CSS classes & decorative markup (strict CSP).
  assert.equal(styleClasses(equipped, {isListing: false}), 'style-blueprint bp-cobalt style-copper-rivets');
  assert.equal(styleClasses(equipped, {isListing: true}), 'style-blueprint bp-cobalt');
  const decorProfile = styleDecorHTML(equipped, {isListing: false});
  const decorListing = styleDecorHTML(equipped, {isListing: true});
  assert.ok(decorProfile.includes('deco-copper'));
  assert.ok(!decorListing.includes('deco-copper'));
  assert.doesNotMatch(decorProfile, /style=/);
});

test('Workshop listing boosts enforce minimum bids, rank higher bids first, allow +5 raises, and expire cleanly', async () => {
  let clock = Date.parse('2026-12-05T10:00:00.000Z');
  const store = new MemoryStore();
  const api = domain(store, {listings: []}, origin, {now: () => clock, moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})});
  await api.saveProfile(alice, aliceProfile);
  await api.saveProfile(bob, bobProfile);
  const tA = await api.saveTool(alice, sampleTool('Alpha Tool'));
  await api.submit(alice, tA.id, tA.revision);
  await api.review(admin, tA.id, tA.revision, 'publish', 'Verified');
  const tB = await api.saveTool(bob, sampleTool('Beta Tool'));
  await api.submit(bob, tB.id, tB.revision);
  await api.review(admin, tB.id, tB.revision, 'publish', 'Verified');

  await seedEmeralds(store, 'alice', 100);
  await seedEmeralds(store, 'bob', 100);

  // Below 15e minimum for new 24h boost -> 400.
  await assert.rejects(api.listingBoosts.bid(alice, tA.id, {amount: 10, duration: '24h'}), {status: 400});
  // Cannot boost someone else's listing -> 403.
  await assert.rejects(api.listingBoosts.bid(bob, tA.id, {amount: 20, duration: '24h'}), {status: 403});

  // Alice starts 24h boost at 15e -> spot #1.
  const b1 = await api.listingBoosts.bid(alice, tA.id, {amount: 15, duration: '24h'});
  assert.equal(b1.spot, 1);
  assert.equal(b1.bid, 15);

  // Bob starts 72h boost at 30e -> overtakes spot #1.
  const b2 = await api.listingBoosts.bid(bob, tB.id, {amount: 30, duration: '72h'});
  assert.equal(b2.spot, 1);
  assert.equal(b2.ladder[1].toolId, tA.id);

  // Alice tops up +20e (total 35e) -> reclaims spot #1.
  const b3 = await api.listingBoosts.bid(alice, tA.id, {amount: 20, duration: '24h'});
  assert.equal(b3.spot, 1);
  assert.equal(b3.bid, 35);

  // 7-day Workshop boost requires 60 emeralds minimum bid and lasts 168 hours.
  const tC = await api.saveTool(bob, sampleTool('Gamma 7d Tool'));
  await api.submit(bob, tC.id, tC.revision);
  await api.review(admin, tC.id, tC.revision, 'publish', 'Verified');
  await assert.rejects(api.listingBoosts.bid(bob, tC.id, {amount: 50, duration: '7d'}), {status: 400});
  const b7d = await api.listingBoosts.bid(bob, tC.id, {amount: 60, duration: '7d'});
  assert.equal(b7d.duration, '7d');
  assert.equal(Date.parse(b7d.expiresAt) - clock, 168 * 3600_000);

  // Advance 25 hours -> Alice's 24h boost expires, Bob's 72h & 7d boosts stay active.
  clock += 25 * 3600_000;
  const active = await api.listingBoosts.activeList();
  assert.equal(active.length, 2);
  assert.equal(active[0].toolId, tC.id);
  assert.equal(active[0].spot, 1);
});

test('Feed custom stickers, post likes (+2e to author, no self-like) and daily post/reply emerald tasks', async () => {
  let clock = Date.parse('2026-12-06T12:00:00.000Z');
  const store = new MemoryStore();
  const api = domain(store, {listings: []}, origin, {now: () => clock, moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})});
  await api.saveProfile(alice, aliceProfile);
  await api.saveProfile(bob, bobProfile);
  await store.atomic(async tx => {
    const p = await tx.get('profiles', 'alice');
    tx.set('profiles', 'alice', {...p, createdAt: '2026-11-01T00:00:00.000Z'});
  });

  // Unknown sticker rejected.
  await assert.rejects(api.feed.post(alice, {text: 'Hi', sticker: 'evil-sticker'}), {status: 400});

  // Useful post (>= 40 chars) with cutout sticker pays +5 emeralds (+25 for Signal community-1 achievement).
  const beforePost = (await store.get('userStats', 'alice'))?.emeralds || 0;
  const post = await api.feed.post(alice, {
    text: 'Just shipped a clean CLI wrapper for local builds with zero external dependencies.',
    sticker: 'linus-thumbs'
  });
  assert.equal(post.status, 'live');
  const afterPost = (await store.get('userStats', 'alice')).emeralds;
  assert.equal(afterPost - beforePost, 30);

  // Self-like is forbidden.
  await assert.rejects(api.feed.like(alice, post.id), {status: 403});

  // Bob likes Alice's post -> +2 emeralds to Alice, cannot like twice.
  const likeRes = await api.feed.like(bob, post.id);
  assert.equal(likeRes.likes, 1);
  assert.equal((await store.get('userStats', 'alice')).emeralds, afterPost + 2);
  await assert.rejects(api.feed.like(bob, post.id), {status: 409});

  // Bob writes a helpful reply (>= 15 chars) with sticker -> +2 emeralds to Bob.
  const bobBefore = (await store.get('userStats', 'bob'))?.emeralds || 0;
  const rep = await api.feed.reply(bob, post.id, {text: 'Tried it on Windows and it ran cleanly!', sticker: 'sam-wholesome'});
  assert.equal(rep.status, 'live');
  assert.equal((await store.get('userStats', 'bob')).emeralds, bobBefore + 2);

  // Feed page exposes sticker, likes, and liked state.
  const feedForBob = await api.feed.page(bob);
  const found = feedForBob.posts.find(p => p.id === post.id);
  assert.equal(found.sticker, 'linus-thumbs');
  assert.equal(found.likes, 1);
  assert.equal(found.liked, true);
});

test('HTTP: header pills API, profile customization on /people/, and boosted Browse listing with pixel zap', async t => {
  const store = new MemoryStore();
  const users = {alice, bob, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: users[uid]?.email_verified}),
    verifySessionCookie: async token => { if (!users[token]) throw new Error('bad'); return users[token]; }
  };
  const {app, api} = await createApp({store, catalog: {listings: []}, auth, admins: admin.email, origin, contributors: async () => new Map(), moderate: async () => ({verdict: 'allow', reason: '', by: 'test'}), fetchPage: async () => `[![Listed in ToolIndex](${origin}/badges/toolindex.svg)](${origin}/)`});
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (path, {method = 'GET', user = 'alice', body} = {}) => fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      ...(user !== 'none' ? {Cookie: '__session=' + user} : {}),
      ...(body !== undefined ? {'Content-Type': 'application/json'} : {})
    },
    ...(body !== undefined ? {body: JSON.stringify(body)} : {})
  });

  await api.saveProfile(alice, aliceProfile);
  const d = await api.saveTool(alice, sampleTool('Pixel Zap Tool'));
  await api.submit(alice, d.id, d.revision);
  await api.review(admin, d.id, d.revision, 'publish', 'Checked package');
  await seedEmeralds(store, 'alice', 200);

  // GET /api/me/header returns emerald + streak summary for nav bar pills.
  const hdr = await (await call('/api/me/header')).json();
  assert.equal(hdr.signedIn, true);
  assert.equal(typeof hdr.balance, 'number');
  assert.ok(hdr.streak >= 1);

  // Anonymous header returns signedIn: false.
  const anonHdr = await (await call('/api/me/header', {user: 'none'})).json();
  assert.equal(anonHdr.signedIn, false);

  // Buy & equip Blueprint (default black) + rank-earned Copper Bevel frame on profile; Blueprint on listing.
  assert.equal((await call('/api/me/cosmetics/buy', {method: 'POST', body: {itemId: 'blueprint'}})).status, 200);
  assert.equal((await call('/api/me/cosmetics', {method: 'PUT', body: {theme: 'blueprint', color: 'ink', frame: 'copper-rivets'}})).status, 200);
  assert.equal((await call('/api/me/tools/' + d.id + '/cosmetics', {method: 'PUT', body: {theme: 'blueprint', color: 'ink', frame: 'copper-rivets'}})).status, 200);

  // /people/ renders profile with Blueprint + Copper Bevel corners + Copper shield (no inline styles).
  const peopleHtml = await (await call('/people/', {user: 'none'})).text();
  assert.ok(peopleHtml.includes('style-blueprint bp-ink style-copper-rivets'));
  assert.ok(peopleHtml.includes('deco-copper'));
  assert.ok(peopleHtml.includes('/assets/badges/copper.png'));

  // /ranks/ public showcase renders all 7 large 128px shields & exclusive frame previews.
  const ranksRes = await call('/ranks/', {user: 'none'});
  assert.equal(ranksRes.status, 200);
  const ranksHtml = await ranksRes.text();
  assert.ok(ranksHtml.includes('emblem-showcase'));
  assert.ok(ranksHtml.includes('/assets/badges/forge.png'));
  assert.ok(ranksHtml.includes('/assets/badges/crystal.png'));
  assert.ok(ranksHtml.includes('10,000 XP'));
  assert.ok(ranksHtml.includes('15,000 XP'));
  assert.ok(ranksHtml.includes('/assets/badges/gauntlet.png'));
  assert.ok(ranksHtml.includes('/assets/frames/brass-crown.png'));
  assert.ok(ranksHtml.includes('/assets/frames/crystal-tr.png'));

  // Dynamic /mcp-servers/ & /mcp-servers/index.md merge approved community MCP servers and exclude CLIs.
  const mcp = await api.saveTool(alice, {...sampleTool('Live Community MCP'), type: 'MCP server'});
  await api.submit(alice, mcp.id, mcp.revision);
  await api.review(admin, mcp.id, mcp.revision, 'publish', 'Verified MCP endpoint');
  const mcpRes = await call('/mcp-servers/', {user: 'none'});
  assert.equal(mcpRes.status, 200);
  const mcpHtml = await mcpRes.text();
  assert.ok(mcpHtml.includes('Live Community MCP'));
  assert.ok(!mcpHtml.includes('Pixel Zap Tool'));
  const mcpMd = await (await call('/mcp-servers/index.md', {user: 'none'})).text();
  assert.ok(mcpMd.includes('Live Community MCP'));
  assert.equal((await call('/skills/', {user: 'none'})).status, 200);

  // Boost listing via HTTP & verify Browse SSR injects spot + green pixel zap + clean theme (no profile border).
  const boostRes = await call('/api/workshop/boosts/' + d.id + '/bid', {method: 'POST', body: {amount: 20, duration: '24h'}});
  assert.equal(boostRes.status, 200);
  const homeHtml = await (await call('/', {user: 'none'})).text();
  assert.ok(homeHtml.includes('data-emerald-boost-spot="1"'));
  assert.ok(homeHtml.includes('/assets/boost-zap.svg'));
  assert.ok(homeHtml.includes('style-blueprint bp-ink'));
  assert.ok(!homeHtml.includes('deco-copper'));

  // Dark and Light embed badges both serve SVG with inverted colors.
  const darkSvg = await (await call('/badges/' + d.id + '.svg', {user: 'none'})).text();
  const lightSvg = await (await call('/badges/' + d.id + '-light.svg', {user: 'none'})).text();
  assert.ok(darkSvg.includes('fill="#191716"') && darkSvg.includes('fill="#ffffff"'));
  assert.ok(lightSvg.includes('fill="#ffffff"') && lightSvg.includes('stroke="#191716"'));

  // Feed listing comments thread: post & read comments directly on a listing in the Feed.
  await api.saveProfile(bob, bobProfile);
  const comPost = await call('/api/feed/tool/' + d.id + '/comments', {method: 'POST', user: 'bob', body: {text: 'Super crisp CLI, works great on Windows!'}});
  assert.equal(comPost.status, 200);
  const comList = await (await call('/api/feed/tool/' + d.id + '/comments', {user: 'none'})).json();
  assert.equal(comList.comments.length, 1);
  assert.equal(comList.comments[0].text, 'Super crisp CLI, works great on Windows!');
  const feedData = await (await call('/api/feed', {user: 'none'})).json();
  const feedListing = feedData.listings.find(l => l.id === d.id);
  assert.equal(feedListing.commentCount, 1);
});

test('HTTP: /people/ shows total creator count, smart ranking (rank + tools before empty A-Z stubs) and numbered pagination', async t => {
  const store = new MemoryStore();
  const users = {admin};
  for (let i = 1; i <= 28; i++) {
    const uid = 'u' + i;
    users[uid] = {uid, email: `${uid}@example.test`, email_verified: true};
  }
  users.zzz = {uid: 'zzz', email: 'zzz@example.test', email_verified: true};
  users.aaa = {uid: 'aaa', email: 'aaa@example.test', email_verified: true};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: true}),
    verifySessionCookie: async token => { if (!users[token]) throw new Error('bad'); return users[token]; }
  };
  const {app, api} = await createApp({store, catalog: {listings: []}, auth, admins: admin.email, origin, contributors: async () => new Map(), moderate: async () => ({verdict: 'allow', reason: '', by: 'test'}), fetchPage: async () => `[![Listed in ToolIndex](${origin}/badges/toolindex.svg)](${origin}/)`});
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  // Empty alphabetical-first stub vs active builder whose handle starts with 'z'
  await api.saveProfile(users.aaa, {handle: 'aaa-stub', displayName: 'Aaa Stub', bio: '', website: '', avatar: '', discoverable: true});
  await api.saveProfile(users.zzz, {handle: 'zzz-builder', displayName: 'Zzz Builder', bio: 'Ships reviewed agent tools.', website: 'https://example.org', avatar: '', discoverable: true});
  const tool = await api.saveTool(users.zzz, sampleTool('Zzz CLI'));
  await api.submit(users.zzz, tool.id, tool.revision);
  await api.review(admin, tool.id, tool.revision, 'publish', 'Verified CLI');
  for (let i = 1; i <= 28; i++) {
    await api.saveProfile(users['u' + i], {handle: `member-${String(i).padStart(2, '0')}`, displayName: `Member ${i}`, bio: 'Maker', website: '', avatar: '', discoverable: true});
  }

  // Page 1: 30 total creators, numbered pagination (2 pages of 24), zzz-builder ranked ahead of aaa-stub
  const p1 = await (await fetch(base + '/people/')).text();
  assert.ok(p1.includes('<strong>30</strong> creators'));
  assert.ok(p1.includes('Showing 1–24 of 30'));
  assert.ok(p1.includes('Page 1 of 2'));
  assert.ok(p1.includes('/people/?page=2'));
  assert.ok(!p1.includes('Next creators'));
  assert.ok(p1.includes('Zzz Builder'));
  assert.ok(p1.includes('1 tool'));
  assert.ok(!p1.includes('Aaa Stub'), 'empty alphabetical stub should not push out active builders on page 1');

  // Page 2: remaining 6 creators including aaa-stub, with Prev link back to page 1
  const p2 = await (await fetch(base + '/people/?page=2')).text();
  assert.ok(p2.includes('Showing 25–30 of 30'));
  assert.ok(p2.includes('Page 2 of 2'));
  assert.ok(p2.includes('rel="prev"'));
  assert.ok(p2.includes('Aaa Stub'));

  // Sort A-Z puts Aaa Stub on page 1
  const az = await (await fetch(base + '/people/?sort=az')).text();
  assert.ok(az.includes('Aaa Stub'));
  assert.ok(az.includes('/people/?sort=az&amp;page=2'));

  // Public JSON API includes total + page metadata and still supports legacy ?after=
  const apiPage = await (await fetch(base + '/api/public/people?page=2&limit=10')).json();
  assert.equal(apiPage.total, 30);
  assert.equal(apiPage.page, 2);
  assert.equal(apiPage.totalPages, 3);
  assert.equal(apiPage.profiles.length, 10);
  const legacy = await (await fetch(base + '/api/public/people?after=aaa-stub')).json();
  assert.equal(legacy.total, 30);
  assert.ok(legacy.profiles.length > 0);
});

test('HTTP: /people/ includes unclaimed GitHub submitters as PFP placeholders linking to GitHub until claimed', async t => {
  const store = new MemoryStore();
  const users = {alice, bob, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: true}),
    verifySessionCookie: async token => { if (!users[token]) throw new Error('bad'); return users[token]; }
  };
  const baseCatalog = {
    listings: [
      {id: 'gh-tool-1', name: 'OctoSkill', summary: 'A GitHub PR skill.', type: 'Skill', category: 'Coding', repository: 'https://github.com/OctoMaker/octoskill'},
      {id: 'gh-tool-2', name: 'OctoMCP', summary: 'A second GitHub PR tool.', type: 'MCP server', category: 'Coding', repository: 'https://github.com/OctoMaker/octomcp'},
      {id: 'gh-tool-3', name: 'SoloCLI', summary: 'Single CLI from another maker.', type: 'CLI', category: 'Operations', repository: 'https://github.com/SoloDev/solocli'}
    ]
  };
  const {app, api} = await createApp({store, catalog: baseCatalog, auth, admins: admin.email, origin, contributors: async () => new Map(), moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})});
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  // Alice has a claimed ToolIndex profile with 0 tools; OctoMaker (2 tools) & SoloDev (1 tool) have GitHub PR listings only.
  await api.saveProfile(alice, aliceProfile);

  const htmlBefore = await (await fetch(base + '/people/')).text();
  assert.ok(htmlBefore.includes('<strong>3</strong> creators'));
  assert.ok(htmlBefore.includes('person-placeholder'));
  assert.ok(htmlBefore.includes('https://github.com/OctoMaker.png?size=128'));
  assert.ok(htmlBefore.includes('href="https://github.com/OctoMaker"'));
  assert.ok(htmlBefore.includes('OctoSkill, OctoMCP'));
  assert.ok(htmlBefore.includes('2 tools'));
  assert.ok(htmlBefore.includes('Claim profile →'));

  const apiBefore = await (await fetch(base + '/api/public/people')).json();
  assert.equal(apiBefore.total, 3);
  const octo = apiBefore.profiles.find(p => p.github === 'OctoMaker');
  assert.equal(octo.placeholder, true);
  assert.equal(octo.toolCount, 2);
  assert.equal(octo.url, 'https://github.com/OctoMaker');
  // Unclaimed GitHub submitters with published tools rank ahead of 0-tool accounts with no rank shield.
  assert.equal(apiBefore.profiles[0].github, 'OctoMaker');

  // Once Bob signs in, creates a ToolIndex profile and links GitHub "OctoMaker", the placeholder disappears and merges cleanly!
  await api.saveProfile(bob, {...bobProfile, displayName: 'Octo Real Name'});
  await api.linkGithub(bob, {id: 4242, login: 'OctoMaker'});

  const htmlAfter = await (await fetch(base + '/people/')).text();
  assert.ok(htmlAfter.includes('<strong>3</strong> creators'), 'placeholder replaced cleanly without duplicating total count');
  assert.ok(htmlAfter.includes('Octo Real Name'));
  assert.ok(htmlAfter.includes('/people/bob-tools/'));
  assert.ok(!htmlAfter.includes('href="https://github.com/OctoMaker"'), 'placeholder link removed once claimed');
  assert.ok(htmlAfter.includes('href="https://github.com/SoloDev"'), 'unclaimed SoloDev still shown as placeholder');

  // If Bob makes his claimed profile private (discoverable: false), no placeholder leaks for OctoMaker.
  await api.saveProfile(bob, {...bobProfile, displayName: 'Octo Real Name', discoverable: false});
  const apiPrivate = await (await fetch(base + '/api/public/people')).json();
  assert.equal(apiPrivate.total, 2);
  assert.ok(!apiPrivate.profiles.some(p => p.github?.toLowerCase() === 'octomaker'));
});

test('HTTP: homepage shows live active developer count, contact footer, and puts active badge-boosted listings at the top', async t => {
  const store = new MemoryStore();
  const users = {alice, bob, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: true}),
    verifySessionCookie: async token => { if (!users[token]) throw new Error('bad'); return users[token]; }
  };
  const now = Date.parse('2026-12-13T12:00:00.000Z');
  let boostedId = '';
  const {app, api} = await createApp({store, catalog: {listings: []}, auth, admins: admin.email, origin, now: () => now, fetchPage: async () => `[![Listed in ToolIndex](${origin}/badges/${boostedId}.svg)](${origin}/tools/${boostedId}/)`, contributors: async () => new Map(), moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})});
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  await api.saveProfile(alice, aliceProfile);
  await api.saveProfile(bob, bobProfile);
  const t1 = await api.saveTool(alice, sampleTool('Alpha Unboosted'));
  const t2 = await api.saveTool(bob, {...sampleTool('Beta Badge Boosted'), repository: 'https://boosted.example.org/docs'});
  boostedId = t2.id;
  await api.submit(alice, t1.id, t1.revision);
  await api.submit(bob, t2.id, t2.revision);
  await api.review(admin, t1.id, t1.revision, 'publish', 'Verified package setup');
  await api.review(admin, t2.id, t2.revision, 'publish', 'Verified hosted setup');

  // Claim 14-day community badge boost on Bob's tool
  const claimRes = await fetch(base + '/api/me/tools/' + t2.id + '/badge', {
    method: 'POST',
    headers: {Origin: origin, Cookie: '__session=bob', 'Content-Type': 'application/json'},
    body: JSON.stringify({pageUrl: 'https://boosted.example.org/'})
  });
  assert.equal(claimRes.status, 200);

  const html = await (await fetch(base + '/')).text();
  // Creator count matches /people/ (Alice + Bob = 2) with stacked creator avatars right after the number
  assert.ok(html.includes('<strong data-creator-count>2</strong>'));
  assert.ok(html.includes('class="hero-dev-avatars"'));
  assert.ok(html.includes('<span class="hero-dev-under">active developers</span> on ToolIndex'));
  // Updated hero description & structured contact footer
  assert.ok(html.includes('Scripts, CLIs, skills, MCP servers, APIs'));
  assert.ok(!html.includes('Apps, skills, MCP servers'));
  assert.ok(html.includes('mailto:hello@toolindex.org'));
  assert.ok(html.includes('https://github.com/OpenRootdev/toolindex/issues'));
  assert.ok(!html.includes('startupfa.me" target="_blank" rel="noopener">Startup Fame'));
  // Badge-boosted listing appears BEFORE unboosted listing in SSR order
  const posBoosted = html.indexOf(`data-tool-id="${t2.id}"`);
  const posNormal = html.indexOf(`data-tool-id="${t1.id}"`);
  assert.ok(posBoosted > 0 && posNormal > 0 && posBoosted < posNormal, 'active badge-boosted listing should rank at top of SSR Browse');
});

test('HTTP: starting 2026-12-16 UTC submissions require GitHub star or ToolIndex badge, and badges pay +30 emeralds instead of auto-boost', async t => {
  const store = new MemoryStore();
  const users = {alice, bob, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: true}),
    verifySessionCookie: async token => { if (!users[token]) throw new Error('bad'); return users[token]; }
  };
  let clock = Date.parse('2026-12-16T01:00:00.000Z');
  const pages = new Map();
  const stars = new Set();
  const {app, api} = await createApp({
    store,
    catalog: {listings: []},
    auth,
    admins: admin.email,
    origin,
    now: () => clock,
    starred: async login => stars.has(String(login).toLowerCase()),
    fetchPage: async url => pages.get(url) || '<p>no badge yet</p>',
    contributors: async () => new Map(),
    moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  await api.saveProfile(alice, aliceProfile);
  await api.saveProfile(bob, bobProfile);

  // Alice has neither star nor badge -> /api/me shows prerequisite enforced, submit fails with 412.
  const me1 = await (await fetch(base + '/api/me', {headers: {Cookie: '__session=alice'}})).json();
  assert.equal(me1.submissionPrereq.enforced, true);
  assert.equal(me1.submissionPrereq.badgeEmeraldReward, 30);
  assert.equal(me1.submissionPrereq.weeklyBoostMinBid, 60);

  const d1 = await api.saveTool(alice, {...sampleTool('Badge Tool'), repository: 'https://badged.example.org/docs'});
  const failSub = await fetch(base + '/api/me/tools/' + d1.id + '/submit', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: d1.revision})
  });
  assert.equal(failSub.status, 412);

  // Draft SVG badge & generic SVG badge both render before publish.
  assert.equal((await fetch(base + '/badges/toolindex.svg')).status, 200);
  assert.equal((await fetch(base + '/badges/' + d1.id + '.svg')).status, 200);

  // Alice adds the listing badge to her site, pre-checks it, and submits cleanly.
  pages.set('https://badged.example.org/', `[![Listed in ToolIndex](${origin}/badges/${d1.id}.svg)](${origin}/tools/${d1.id}/)`);
  const preRes = await fetch(base + '/api/me/tools/' + d1.id + '/badge', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({pageUrl: 'https://badged.example.org/'})
  });
  assert.equal(preRes.status, 200);
  const preJson = await preRes.json();
  assert.equal(preJson.precheck, true);
  assert.equal(preJson.badge.badgePresent, true);
  assert.equal(preJson.emeraldsEarned, 0);

  const okSub = await fetch(base + '/api/me/tools/' + d1.id + '/submit', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: d1.revision})
  });
  assert.equal(okSub.status, 200);
  const okSubRow = await okSub.json();
  assert.equal(okSubRow.prerequisite?.method, 'badge');
  assert.match(okSubRow.prerequisite?.summary || '', /https:\/\/badged\.example\.org\//);

  // Admin review queue exposes the satisfied prerequisite on web submissions (before publish).
  const queuePre = await (await fetch(base + '/api/review', {headers: {Cookie: '__session=admin'}})).json();
  assert.equal(queuePre.submissions.find(s => s.id === d1.id)?.prerequisite?.method, 'badge');

  await api.review(admin, d1.id, d1.revision, 'publish', 'Verified listing setup');

  // After publish, claiming badge pays +30 emeralds once and starts NO automatic 14-day boost.
  const balBefore = (await api.wallet(alice)).balance;
  const claim1 = await (await fetch(base + '/api/me/tools/' + d1.id + '/badge', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({pageUrl: 'https://badged.example.org/'})
  })).json();
  assert.equal(claim1.emeraldsEarned, 30);
  assert.equal(claim1.badge.active, false);
  assert.equal((await api.wallet(alice)).balance, balBefore + 30);
  const cat = await (await fetch(base + '/catalog.json')).json();
  assert.equal(cat.listings.find(x => x.id === d1.id).boost, undefined);

  // Claiming again after cooldown never double-pays emeralds.
  clock += 120_000;
  const claim2 = await (await fetch(base + '/api/me/tools/' + d1.id + '/badge', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({pageUrl: 'https://badged.example.org/'})
  })).json();
  assert.equal(claim2.emeraldsEarned, 0);
  assert.equal((await api.wallet(alice)).balance, balBefore + 30);

  // Bob links GitHub + stars OpenRootdev/toolindex -> submits immediately without any badge on repo.
  await api.linkGithub(bob, {id: 777, login: 'BobStarred'});
  stars.add('bobstarred');
  const d2 = await api.saveTool(bob, {...sampleTool('Starred Maker Tool'), repository: 'https://nobody-has-badge.example.org/'});
  const okBobSub = await fetch(base + '/api/me/tools/' + d2.id + '/submit', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=bob', 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: d2.revision})
  });
  assert.equal(okBobSub.status, 200);
  const okBobRow = await okBobSub.json();
  assert.equal(okBobRow.prerequisite?.method, 'github-star');
  assert.equal(okBobRow.prerequisite?.githubLogin, 'BobStarred');

  // Review queue exposes both stored github-star proof and legacy un-annotated submissions cleanly via derived lookup.
  const d3 = await api.saveTool(bob, {...sampleTool('Backlink Tool'), repository: 'https://backlink.example.org/tool'});
  pages.set('https://backlink.example.org/tool', `Check us out on <a href="${origin}/">ToolIndex</a>!`);
  // Temporarily test backlink prerequisite via an unstarred maker (alice without star for a backlink repo).
  const d4 = await api.saveTool(alice, {...sampleTool('Alice Backlink'), repository: 'https://backlink-alice.example.org/docs'});
  pages.set('https://backlink-alice.example.org/docs', `<a href="${origin}/">Listed directory</a>`);
  const blSub = await fetch(base + '/api/me/tools/' + d4.id + '/submit', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: d4.revision})
  });
  assert.equal(blSub.status, 200);
  assert.equal((await blSub.json()).prerequisite?.method, 'backlink');

  const reviewQueue = await (await fetch(base + '/api/review', {headers: {Cookie: '__session=admin'}})).json();
  assert.equal(reviewQueue.submissions.find(s => s.id === d2.id)?.prerequisite?.method, 'github-star');
  assert.equal(reviewQueue.submissions.find(s => s.id === d4.id)?.prerequisite?.method, 'backlink');
  assert.ok(d3.id);
});

test('HTTP: /people/ ranks unclaimed creators by XP above lower-XP accounts, supports ?sort=week, and hero Top Devs links there', async t => {
  const store = new MemoryStore();
  const users = {alice, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: true}),
    verifySessionCookie: async token => { if (!users[token]) throw new Error('bad'); return users[token]; }
  };
  const todayStr = new Date().toISOString().slice(0, 10);
  const oldDate = '2026-01-10';
  // Unclaimed GitHub maker with 5 tools (750 XP, 2 published this week -> +300 XP this wk) vs claimed Alice with 1 tool (200 XP, old)
  const baseCatalog = {
    listings: [
      {id: 'u-1', name: 'Unclaimed 1', summary: 'Tool 1', type: 'CLI', category: 'Coding', repository: 'https://github.com/MegaUnclaimed/t1', review: {reviewed_at: todayStr}},
      {id: 'u-2', name: 'Unclaimed 2', summary: 'Tool 2', type: 'CLI', category: 'Coding', repository: 'https://github.com/MegaUnclaimed/t2', review: {reviewed_at: todayStr}},
      {id: 'u-3', name: 'Unclaimed 3', summary: 'Tool 3', type: 'CLI', category: 'Coding', repository: 'https://github.com/MegaUnclaimed/t3', review: {reviewed_at: oldDate}},
      {id: 'u-4', name: 'Unclaimed 4', summary: 'Tool 4', type: 'CLI', category: 'Coding', repository: 'https://github.com/MegaUnclaimed/t4', review: {reviewed_at: oldDate}},
      {id: 'u-5', name: 'Unclaimed 5', summary: 'Tool 5', type: 'CLI', category: 'Coding', repository: 'https://github.com/MegaUnclaimed/t5', review: {reviewed_at: oldDate}},
      {id: 'a-old', name: 'Alice Old', summary: 'Old tool', type: 'CLI', category: 'Coding', repository: 'https://github.com/AliceGH/old', review: {reviewed_at: oldDate}}
    ]
  };
  const {app, api} = await createApp({store, catalog: baseCatalog, auth, admins: admin.email, origin, contributors: async () => new Map(), moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})});
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  await api.saveProfile(alice, aliceProfile);
  await api.linkGithub(alice, {id: 1001, login: 'AliceGH'});

  // Default /api/public/people?sort=top puts MegaUnclaimed (750 XP) ahead of claimed Alice (~200-250 XP)
  const topRes = await (await fetch(base + '/api/public/people?sort=top')).json();
  assert.equal(topRes.profiles[0].handle, 'MegaUnclaimed');
  assert.equal(topRes.profiles[0].xp, 750);
  assert.equal(topRes.profiles[1].handle, 'alice-tools');
  assert.ok(topRes.profiles[0].xp > topRes.profiles[1].xp);

  // /people/?sort=top HTML renders MegaUnclaimed before Alice and displays XP tags
  const topHtml = await (await fetch(base + '/people/')).text();
  assert.ok(topHtml.indexOf('MegaUnclaimed') < topHtml.indexOf('Alice'), 'higher-XP unclaimed creator must rank ahead of lower-XP claimed account');
  assert.ok(topHtml.includes('750 XP'));
  assert.ok(topHtml.includes('/people/?sort=week'));

  // /people/?sort=week & /api/public/people?sort=week return active weekly creators ranked by weeklyXp
  const weekApi = await (await fetch(base + '/api/public/people?sort=week')).json();
  assert.equal(weekApi.sort, 'week');
  assert.equal(weekApi.profiles.length, 1);
  assert.equal(weekApi.profiles[0].handle, 'MegaUnclaimed');
  assert.equal(weekApi.profiles[0].weeklyXp, 300);
  assert.equal(weekApi.profiles[0].weeklyActivity, '2 new tools');

  const weekHtml = await (await fetch(base + '/people/?sort=week')).text();
  assert.ok(weekHtml.includes('aria-current="true">This week</a>'));
  assert.ok(weekHtml.includes('+300 XP this wk'));
  assert.ok(weekHtml.includes('2 new tools'));
  assert.ok(weekHtml.includes('creator active this week'));

  // Hero Top Devs card links to /people/?sort=week for the default "This week" tab and /people/ for "All-time"
  const {topDevsCard} = await import('../render.js');
  const td = await (await fetch(base + '/api/public/top-devs')).json();
  const cardHtml = topDevsCard(td);
  assert.ok(cardHtml.includes('href="/people/?sort=week"'));
  assert.ok(cardHtml.includes('data-week-href="/people/?sort=week"'));
  assert.ok(cardHtml.includes('data-all-href="/people/"'));
});

test('HTTP: GitHub PR listings can be edited via Web UI review queue, badge-checked for +30 emeralds, and /account/ exposes shortcuts & reward metadata', async t => {
  const store = new MemoryStore();
  const users = {alice, bob, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: true}),
    verifySessionCookie: async token => { if (!users[token]) throw new Error('bad'); return users[token]; }
  };
  const baseCatalog = {
    listings: [{
      id: 'gh-cli-tool', name: 'GH CLI Tool', summary: 'Original GitHub PR summary for CLI.',
      type: 'CLI', category: 'Coding', language: 'Rust', open_source: true,
      repository: 'https://github.com/AliceGH/gh-cli-tool', version: '1.0.0', license: 'MIT',
      installation: [{title: 'Install', body: 'Run cargo install gh-cli-tool'}],
      manual_setup: ['None declared.'], pricing: 'Free'
    }]
  };
  const badgeHtml = `[![Listed in ToolIndex](${origin}/badges/gh-cli-tool.svg)](${origin}/tools/gh-cli-tool/)`;
  const {app, api} = await createApp({
    store, catalog: baseCatalog, auth, admins: admin.email, origin,
    now: () => Date.parse('2026-12-20T12:00:00Z'),
    contributors: async () => new Map(),
    moderate: async () => ({verdict: 'allow', reason: '', by: 'test'}),
    fetchPage: async () => badgeHtml
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  await api.saveProfile(alice, aliceProfile);
  await api.linkGithub(alice, {id: 9001, login: 'AliceGH'});
  await api.saveProfile(bob, bobProfile);

  // /api/me/header pays daily visit once and reports dailyEarned for toast
  const h1 = await (await fetch(base + '/api/me/header', {headers: {Cookie: '__session=alice'}})).json();
  assert.equal(h1.dailyEarned, 2);
  const h2 = await (await fetch(base + '/api/me/header', {headers: {Cookie: '__session=alice'}})).json();
  assert.equal(h2.dailyEarned, 0);

  // /api/me/standing includes formData for GitHub PR listing and visual reward metadata on Chosen One
  const st1 = await (await fetch(base + '/api/me/standing', {headers: {Cookie: '__session=alice'}})).json();
  const ghPub = st1.publishedTools.find(x => x.id === 'gh-cli-tool');
  assert.ok(ghPub?.formData, 'GitHub PR listing exposes editable formData');
  assert.equal(ghPub.formData.name, 'GH CLI Tool');
  assert.equal(ghPub.formData.openSource, true);
  const acclaim = st1.tracks.find(x => x.id === 'acclaim');
  const chosenLvl = acclaim.levels.find(l => l.id === 'acclaim-4');
  assert.equal(chosenLvl.badgeMeta?.id, 'chosen-one');
  assert.equal(chosenLvl.frameMeta?.id, 'img-chosen');
  assert.equal(chosenLvl.awardMeta?.id, 'profile-chosen-one');

  // Owner can badge-check their GitHub PR listing directly and earn +30 emeralds
  const badgeRes = await (await fetch(base + '/api/me/tools/gh-cli-tool/badge', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({pageUrl: 'https://github.com/AliceGH/gh-cli-tool'})
  })).json();
  assert.equal(badgeRes.emeraldsEarned, 30);
  assert.equal(badgeRes.badge.emeraldsClaimed, true);

  // Non-owner cannot save a web edit draft for Alice's GitHub PR listing
  const bobEdit = await fetch(base + '/api/me/tools/gh-cli-tool', {
    method: 'PUT', headers: {Origin: origin, Cookie: '__session=bob', 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: 0, data: {...ghPub.formData, summary: 'Hijack attempt summary.'}})
  });
  assert.equal(bobEdit.status, 404);

  // Alice edits her GitHub PR listing via Web UI (revision: 0 -> creates rev 1 draft), submits and admin approves
  const balBeforeReview = (await api.wallet(alice)).balance;
  const saveRes = await fetch(base + '/api/me/tools/gh-cli-tool', {
    method: 'PUT', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: 0, data: {...ghPub.formData, summary: 'Updated summary edited cleanly via Web UI.'}})
  });
  assert.equal(saveRes.status, 200);
  const savedDraft = await saveRes.json();
  assert.equal(savedDraft.id, 'gh-cli-tool');
  assert.equal(savedDraft.revision, 1);
  assert.equal(savedDraft.originSource, 'github');

  const subRes = await fetch(base + '/api/me/tools/gh-cli-tool/submit', {
    method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({revision: 1})
  });
  assert.equal(subRes.status, 200);
  await api.review(admin, 'gh-cli-tool', 1, 'publish', 'Verified updated CLI description');

  // Catalog overrides base listing cleanly without duplicating, and does not double-pay first-time approval bonus
  const cat = await (await fetch(base + '/catalog.json')).json();
  const matches = cat.listings.filter(l => l.id === 'gh-cli-tool');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].summary, 'Updated summary edited cleanly via Web UI.');
  assert.equal((await api.wallet(alice)).balance, balBeforeReview);

  // Dynamic detail page serves the approved updated summary
  const detailHtml = await (await fetch(base + '/tools/gh-cli-tool/', {headers: {Accept: 'text/html'}})).text();
  assert.ok(detailHtml.includes('Updated summary edited cleanly via Web UI.'));

  // /account/ HTML ships top shortcuts for Stats and Achievements, and places Stats below top profile hero
  const accHtml = await (await fetch(base + '/account/', {headers: {Cookie: '__session=alice'}})).text();
  assert.ok(accHtml.includes('href="#stats-section"'));
  assert.ok(accHtml.includes('href="#achievements-section"'));
  assert.ok(accHtml.indexOf('id="stats-section"') < accHtml.indexOf('id="submissions-section"'));
  assert.ok(accHtml.includes('<details class="standing-more" open>'));
});
