import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../store.js';
import { domain } from '../domain.js';
import { evaluate, computeXp, emblem, githubContributors, githubStarred, githubOwner, renameKeys } from '../standing.js';
import { card, detail } from '../render.js';

const origin = 'https://toolindex.org';
const alice = {uid: 'alice', email: 'alice@example.test', email_verified: true};
const bob = {uid: 'bob', email: 'bob@example.test', email_verified: true};
const admin = {uid: 'admin', email: 'reviewer@example.test', email_verified: true, admin: true};
const profile = {handle: 'alice-tools', displayName: 'Alice', bio: '', website: '', avatar: '', discoverable: true};
const tool = {name: 'Example tool', summary: 'A focused example for agents.', type: 'CLI', category: 'Coding', repository: 'https://example.org/docs', version: '1.0', license: 'MIT', installation: 'Install the complete package.', manualSetup: '', pricing: '', imageUrl: '', imageAlt: '', imageSource: ''};
const base = {listings: [{id: 'alice-repo', name: 'Repo tool', summary: 'From GitHub', type: 'CLI', category: 'Coding', repository: 'https://github.com/AliceGH/repo-tool'}]};

async function setup(counts = new Map()) {
  const store = new MemoryStore(), api = domain(store, base, origin, {
    now: () => Date.parse('2026-12-20T12:00:00Z'),
    contributors: async () => counts,
    fetchPage: async () => '[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)'
  });
  await api.saveProfile(alice, profile); return {store, api};
}

test('tiers and achievements follow Builder XP (including achievement XP) and stats', () => {
  const zero = {toolsPublished: 0, toolVisits: 0, contributions: 0, reviews: 0, helpfulVotes: 0, awardsReceived: 0, awardsGiven: 0, competitionsEntered: 0, podiums: 0, wins: 0, feedPosts: 0, feedLikes: 0, longestStreak: 0};
  assert.equal(evaluate(zero, {createdAt: '2027-02-01'}).tier, '');
  assert.equal(evaluate(zero, {createdAt: '2027-02-01'}).xp, 0);
  assert.deepEqual(evaluate(zero, {createdAt: '2027-02-01'}).unlocked, []);
  // Achievements award Builder XP (+50 lvl 1, +100 lvl 2, +200 lvl 3): Founding Member alone = 50 XP (still Starter).
  assert.equal(evaluate(zero, {createdAt: '2026-12-01'}).xp, 50);
  assert.equal(evaluate(zero, {createdAt: '2026-12-01'}).tier, '');
  // 1 tool = 150 activity XP + 50 Toolsmith XP = 200 XP -> Copper; 10 tools alone = 1850 XP -> Gold (still far from Gauntlet!).
  assert.equal(computeXp({...zero, toolsPublished: 1}), 150);
  assert.equal(evaluate({...zero, toolsPublished: 1}, {createdAt: '2027-02-01'}).xp, 200);
  assert.equal(evaluate({...zero, toolsPublished: 1}, {createdAt: '2027-02-01'}).tier, 'copper');
  assert.equal(evaluate({...zero, toolsPublished: 3}, {createdAt: '2027-02-01'}).tier, 'silver');
  assert.equal(evaluate({...zero, toolsPublished: 10}, {createdAt: '2027-02-01'}).tier, 'gold');
  assert.equal(evaluate({...zero, toolsPublished: 10, wins: 4, podiums: 4}, {createdAt: '2027-02-01'}).tier, 'forge');
  assert.equal(evaluate({...zero, toolsPublished: 20, wins: 10, toolVisits: 20000}, {createdAt: '2027-02-01'}).tier, 'crystal');
  assert.equal(evaluate({...zero, toolsPublished: 30, wins: 16, toolVisits: 25000}, {createdAt: '2027-02-01'}).tier, 'emerald');
  assert.equal(evaluate({...zero, toolsPublished: 40, wins: 25, podiums: 20, toolVisits: 20000}, {createdAt: '2027-02-01'}).tier, 'gauntlet');
  assert.equal(evaluate(zero, {}, {grantedTier: 'obsidian'}).tier, 'obsidian');
  assert.ok(evaluate({...zero, contributions: 2}).unlocked.includes('contributor-1'));
  assert.deepEqual(evaluate({...zero, reviews: 5}, {createdAt: '2027-02-01'}).unlocked, ['reviews-1', 'reviews-2']);
  assert.deepEqual(evaluate({...zero, longestStreak: 7}, {createdAt: '2027-02-01'}).unlocked, ['streak-1', 'streak-2']);
  assert.deepEqual(evaluate({...zero, feedPosts: 1, feedLikes: 10}, {createdAt: '2027-02-01'}).unlocked, ['community-1', 'community-2']);
  assert.deepEqual(evaluate({...zero, awardWeightReceived: 200}, {createdAt: '2027-02-01'}).unlocked, ['acclaim-1', 'acclaim-2', 'acclaim-3', 'acclaim-4']);
  // 3D faceted shield PNGs + alpha-masked shine for Gold/Forge/Crystal/Emerald/Gauntlet + Chosen One badge, zero inline styles.
  assert.match(emblem('copper'), /src="\/assets\/badges\/copper\.png"/);
  assert.match(emblem('gold', {contributor: true}), /^<span class="emblem emblem-gold emblem-contributor shine-wrap shine-gold"/);
  assert.match(emblem('forge'), /mask-badge-forge/);
  assert.match(emblem('crystal'), /shine-crystal.*mask-badge-crystal/);
  assert.match(emblem('chosen-one'), /emblem-ach emblem-chosen-one shine-wrap shine-prismatic.*\/assets\/badges\/chosen-one\.png/);
  assert.match(emblem('gauntlet'), /shine-prismatic.*mask-badge-gauntlet/);
  assert.doesNotMatch(emblem('gauntlet'), /style=/);
  assert.deepEqual(renameKeys({'first-launch': 'a', 'critic': 'b', 'reviews-1': 'c'}), {'tools-1': 'a', 'reviews-2': 'b', 'reviews-1': 'c'});
  assert.equal(emblem('<script>'), '');
});

test('publishing a tool earns a copper crown, the title is only shown once unlocked', async () => {
  const {api, store} = await setup();
  await api.saveProfile(alice, {...profile, title: 'Toolsmith'});
  assert.equal((await api.publishedProfile('alice-tools')).standing.title, '');
  const d = await api.saveTool(alice, tool); await api.submit(alice, d.id, d.revision);
  await api.review(admin, d.id, d.revision, 'publish', 'Reviewed package scope');
  const pub = await api.publishedProfile('alice-tools');
  assert.equal(pub.standing.tier, 'copper');
  assert.equal(pub.standing.title, 'Toolsmith');
  const mine = await api.myStanding(alice);
  assert.equal(mine.stats.toolsPublished, 1);
  assert.ok(mine.achievements.find(a => a.id === 'tools-1').unlockedAt);
  const builder = mine.tracks.find(t => t.id === 'tools');
  assert.deepEqual([builder.reached, builder.levels.length, builder.levels.map(l => l.name)], [1, 3, ['Toolsmith', 'Orchestrator', 'The Gauntlet']]);
  await api.saveProfile(alice, {...profile, title: 'Toolsmith', showEmblem: false});
  assert.equal((await api.publishedProfile('alice-tools')).standing.tier, '');
  assert.equal((await store.get('userStats', 'alice')).tier, 'copper');
});

test('linking GitHub is unique, survives profile saves, claims repo listings and grants the contributor badge', async () => {
  const {api, store} = await setup(new Map([['alicegh', 3]]));
  await api.linkGithub(alice, {id: 42, login: 'AliceGH'});
  await api.saveProfile(alice, {...profile, bio: 'Updated'});
  assert.equal((await store.get('profiles', 'alice')).github.login, 'AliceGH');
  const pub = await api.publishedProfile('alice-tools');
  assert.equal(pub.github, 'AliceGH');
  assert.equal(pub.standing.contributor, true);
  assert.equal(pub.standing.tier, 'silver');
  const mine = await api.myStanding(alice);
  assert.equal(mine.stats.toolsPublished, 1);
  assert.equal(mine.stats.contributions, 3);
  await assert.rejects(api.linkGithub(bob, {id: 7, login: 'BobGH'}), {status: 412});
  await api.saveProfile(bob, {...profile, handle: 'bob-tools'});
  await assert.rejects(api.linkGithub(bob, {id: 42, login: 'AliceGH'}), {status: 409});
  await api.unlinkGithub(alice);
  assert.equal((await api.publishedProfile('alice-tools')).standing.contributor, false);
  await api.linkGithub(bob, {id: 42, login: 'AliceGH'});
});

test('cards and detail pages name the author with emblem, escaped', () => {
  const who = {handle: 'alice-tools', displayName: 'Alice <b>', standing: {tier: 'silver', title: 'Critic', contributor: false}};
  const e = {id: 't1', name: 'Tool', summary: 'Sum', type: 'CLI', category: 'Coding', repository: 'https://example.org/', author: 'alice-tools', version: '1', license: 'MIT', installation: [{body: 'x'}], manual_setup: ['None'], review: {evidence: 'ok', reviewed_at: '2026-12-03'}};
  const html = card(e, who);
  assert.match(html, /<p class="by">by <a class="author-name" href="\/people\/alice-tools\/">Alice &lt;b&gt;<\/a><span class="emblem emblem-silver"/);
  assert.match(detail(e, 'https://toolindex.org', who), /Alice &lt;b&gt;<\/a><span class="user-title">Critic<\/span><span class="emblem emblem-silver"/);
  assert.match(detail(e, 'https://toolindex.org', {...who, standing: {title: 'The Gauntlet'}}), /<span class="user-title special">The Gauntlet<\/span>/);
  assert.match(card(e, null), /by <span class="author-name">@alice-tools<\/span>/);
  const fullHtml = detail(e, origin, who);
  assert.match(fullHtml, /<span class="user-title">Critic<\/span>/);
  assert.match(fullHtml, /<div class="detail-head">/);
  assert.match(fullHtml, /<div class="detail-grid">/);
  assert.match(fullHtml, /<ol class="install-steps">/);
  assert.match(fullHtml, /<aside class="detail-aside">/);
  assert.match(fullHtml, /<section class="badge-offer">/);
});

test('contributors come from the contributors API and Co-authored-by trailers, without bots', async () => {
  const replies = {
    contributors: [{login: 'KristoAlt', type: 'User', contributions: 40}, {login: 'dependabot[bot]', type: 'Bot', contributions: 5}],
    commits: [{commit: {message: 'Merge\n\nCo-authored-by: Wayne <123+waynehamadi@users.noreply.github.com>\nCo-authored-by: Bot <dependabot[bot]@users.noreply.github.com>'}}]
  };
  const fetchImpl = async url => ({ok: true, json: async () => replies[url.includes('/contributors') ? 'contributors' : 'commits']});
  const counts = await githubContributors({fetchImpl, token: ''})();
  assert.equal(counts.get('kristoalt'), 40);
  assert.equal(counts.get('waynehamadi'), 1);
  assert.equal(counts.has('dependabot[bot]'), false);
});

test('achievements earned under the old ids keep their dates, are not paid again, and old titles carry over', async () => {
  const {api, store} = await setup();
  const old = '2026-12-01T00:00:00.000Z';
  await store.atomic(async tx => {
    const row = await tx.get('userStats', 'alice'), prof = await tx.get('profiles', 'alice');
    tx.set('userStats', 'alice', {...row, emeralds: 75,
      achievements: {'founding-member': old, 'first-launch': old, 'workshop-regular': old},
      achievementsPaid: {'founding-member': old, 'first-launch': old, 'workshop-regular': old}});
    tx.set('profiles', 'alice', {...prof, title: 'Artisan'});
  });
  const ledger = async () => (await store.list('emeraldLedger')).filter(r => r.uid === 'alice' && r.ref).map(r => r._key).sort();
  const before = await ledger();
  await api.refreshStanding('alice'); await api.refreshStanding('alice');
  const row = await store.get('userStats', 'alice');
  assert.equal(row.emeralds, 75);
  assert.deepEqual(await ledger(), before);
  assert.deepEqual(Object.keys(row.achievements).sort(), ['founding-1', 'tools-1', 'tools-2']);
  assert.equal(row.achievements['tools-1'], old);
  const mine = await api.myStanding(alice);
  assert.equal(mine.title, 'Orchestrator');
  assert.equal((await api.publishedProfile('alice-tools')).standing.title, 'Orchestrator');
  assert.deepEqual(mine.tracks.find(t => t.id === 'tools').levels.map(l => Boolean(l.unlockedAt)), [true, true, false]);
});

test('starring the repository from a linked GitHub account earns Stargazer once, with emeralds and the title', async () => {
  const stars = new Set(); let asked = 0;
  const store = new MemoryStore(), api = domain(store, base, origin, {starred: async login => { asked++; return stars.has(login.toLowerCase()); }});
  await api.saveProfile(alice, profile);
  assert.equal(asked, 0, 'no GitHub account, no lookup');
  stars.add('alicegh');
  const before = (await store.get('userStats', 'alice'))?.emeralds || 0;
  await api.linkGithub(alice, {id: 42, login: 'AliceGH'});
  let me = await api.myStanding(alice);
  assert.ok(me.titles.includes('Stargazer'));
  assert.equal(me.tracks[0].id, 'stargazer');
  assert.equal(me.tracks[0].starter, true);
  assert.equal(me.tracks[0].levels[0].emeralds, 40);
  assert.equal(me.tracks.find(t => t.id === 'stargazer').reached, 1);
  const after = (await store.get('userStats', 'alice')).emeralds;
  assert.ok(after - before >= 40, 'Stargazer starter achievement pays boosted emeralds (+40)');
  asked = 0; stars.delete('alicegh');
  me = await api.myStanding(alice);
  assert.ok(me.titles.includes('Stargazer'), 'earned achievements stay earned');
  assert.equal(asked, 0, 'GitHub is not asked again once earned');
  assert.equal((await store.get('userStats', 'alice')).emeralds, after, 'never paid twice');
  assert.deepEqual(await api.awardStargazers(), {checked: 0, awarded: 0});
});

test('the daily job checks linked accounts that have not opened ToolIndex since starring', async () => {
  const stars = new Set();
  const store = new MemoryStore(), api = domain(store, base, origin, {starred: async login => stars.has(login.toLowerCase())});
  await api.saveProfile(alice, profile); await api.linkGithub(alice, {id: 42, login: 'AliceGH'});
  assert.deepEqual(await api.awardStargazers(), {checked: 1, awarded: 0});
  stars.add('alicegh');
  assert.deepEqual(await api.awardStargazers(), {checked: 1, awarded: 1});
  assert.ok((await store.get('userStats', 'alice')).achievements['stargazer-1']);
});

test('the star lookup uses repo stargazers when authenticated, falls back cleanly when unauthenticated, and treats errors as not yet', async () => {
  let fail = false, calls = 0;
  const repoFirst = 'https://api.github.com/repos/OpenRootdev/toolindex/stargazers?per_page=100', repoSecond = `${repoFirst}&page=2`;
  const userFirst = 'https://api.github.com/users/alicegh/starred?per_page=100', userSecond = 'https://api.github.com/user/1/starred?per_page=100&page=2';
  const pages = {
    [repoFirst]: [[{login: 'someone-else'}], `<${repoSecond}>; rel="next"`],
    [repoSecond]: [[{login: 'PrivateAlice'}], ''],
    [userFirst]: [[{full_name: 'someone/else'}], `<${userSecond}>; rel="next"`],
    [userSecond]: [[{full_name: 'OpenRootdev/ToolIndex'}], ''],
  };
  const fetchImpl = async url => { calls++; if (fail) return {ok: false, status: 500}; const [body, link] = pages[url]; return {ok: true, json: async () => body, headers: {get: () => link}}; };
  // Authenticated path checks /repos/.../stargazers (supports private profiles) and caches the set.
  const authed = githubStarred({fetchImpl, token: 'ghp_test', ttl: 60000});
  assert.equal(await authed('privatealice'), true);
  assert.equal(calls, 2);
  assert.equal(await authed('Someone-Else'), true, 'subsequent positive lookups reuse the cached stargazer set');
  assert.equal(calls, 2);
  assert.equal(await authed('not a login!'), false, 'odd logins are never fetched');
  assert.equal(calls, 2);
  // Unauthenticated path queries /users/{login}/starred (avoids 401 on /repos/.../stargazers).
  calls = 0;
  assert.equal(await githubStarred({fetchImpl, token: '', ttl: 0})('AliceGH'), true);
  assert.equal(calls, 2);
  // 401 on repo stargazers falls back to /users/{login}/starred.
  const fallbackFetch = async url => url.includes('/stargazers') ? {ok: false, status: 401} : fetchImpl(url);
  assert.equal(await githubStarred({fetchImpl: fallbackFetch, token: 'bad_token', ttl: 0})('AliceGH'), true);
  fail = true;
  assert.equal(await githubStarred({fetchImpl, token: 'ghp_test', ttl: 0})('PrivateAlice'), false);
  assert.equal(await githubStarred({fetchImpl, token: '', ttl: 0})('AliceGH'), false);
});

test('account workspace opens Stats/Ledger/GitHub by default, shows MCP/GitHub logos, manual MCP config and Stargazer link requirement', async () => {
  const {accountContent} = await import('../render.js');
  const html = accountContent('workspace');
  assert.match(html, /<details class="standing-more" open>/);
  assert.ok(html.includes('icons.svg#GithubLogo'));
  assert.ok(html.includes('viewBox="0 0 180 180"'));
  assert.ok(html.includes('icons.svg#McpLogo'));
  assert.ok(html.includes('class="mcp-manual-box"'));
  assert.ok(html.includes('"mcpServers"'));
  assert.ok(html.includes('https://toolindex.org/mcp'));
  const {TRACKS} = await import('../standing.js');
  const starTrack = TRACKS.find(t => t.id === 'stargazer');
  assert.match(starTrack.levels[0].description, /connect your GitHub/i);
  assert.match(html, /Strongly recommended/i);
});

test('OpenRootdev listings attribute to Ker102, contribution XP is capped, and detail pages show Last reviewed safety tooltip', async () => {
  assert.equal(githubOwner('https://github.com/OpenRootdev/acswi'), 'ker102');
  assert.equal(githubOwner('https://github.com/Ker102/demo'), 'ker102');
  // 622 repo commits should cap at 5 * 100 = 500 XP instead of blowing up to 124,400 XP.
  assert.equal(computeXp({contributions: 622}), 500);
  assert.equal(computeXp({contributions: 3}), 300);
  const e = {id: 't1', name: 'Tool', summary: 'Sum', type: 'CLI', category: 'Coding', repository: 'https://example.org/', author: 'kris', version: '1', license: 'MIT', installation: [{body: 'x'}], manual_setup: ['None'], review: {evidence: 'ok', reviewed_at: '2026-12-23'}};
  const html = detail(e, origin, {handle: 'kris', displayName: 'Ker102', standing: {tier: 'gold'}});
  assert.match(html, /Last reviewed <time datetime="2026-12-23">2026-12-23<\/time>/);
  assert.match(html, /info-tip-btn/);
  assert.match(html, /do not run submitted code/i);
});

test('profiles accept X, GitHub and LinkedIn links and Top Devs card links directly to dev profiles', async () => {
  const {api} = await setup();
  const saved = await api.saveProfile(alice, {...profile, x: '@AliceDev', githubUrl: 'AliceGH', linkedin: 'https://linkedin.com/in/alice-dev'});
  assert.equal(saved.x, 'https://x.com/AliceDev');
  assert.equal(saved.githubUrl, 'https://github.com/AliceGH');
  assert.equal(saved.linkedin, 'https://www.linkedin.com/in/alice-dev');
  const pub = await api.publishedProfile('alice-tools');
  assert.equal(pub.x, 'https://x.com/AliceDev');
  assert.equal(pub.githubUrl, 'https://github.com/AliceGH');
  assert.equal(pub.linkedin, 'https://www.linkedin.com/in/alice-dev');
  const {profileContent, topDevsCard} = await import('../render.js');
  const profHtml = profileContent(pub, [], {});
  assert.match(profHtml, /https:\/\/x\.com\/AliceDev/);
  assert.match(profHtml, /https:\/\/github\.com\/AliceGH/);
  assert.match(profHtml, /https:\/\/www\.linkedin\.com\/in\/alice-dev/);
  const cardHtml = topDevsCard({
    week: [{handle: 'alice-tools', displayName: 'Alice', tier: 'silver', toolCount: 2, xp: 800, weeklyXp: 250, activity: '1 new tool', placeholder: false}],
    allTime: [{handle: 'alice-tools', displayName: 'Alice', tier: 'silver', toolCount: 2, xp: 800, placeholder: false}],
    totalCreators: 42
  });
  assert.match(cardHtml, /Top Devs/);
  assert.doesNotMatch(cardHtml, /Community leaders/i);
  assert.match(cardHtml, /href="\/people\/alice-tools\/"/);
});

test('Chosen One acclaim track, Crystal 10k tier, single name-badge slot and pixel milestone awards', async () => {
  const {api, store} = await setup();
  await api.saveProfile(alice, profile);
  const d = await api.saveTool(alice, tool);
  await api.submit(alice, d.id, d.revision);
  await api.review(admin, d.id, d.revision, 'publish', 'Verified listing setup');

  // Cannot equip Chosen One before reaching 200 weighted award points.
  await api.saveProfile(alice, {...profile, equippedBadge: 'chosen-one'});
  let pub = await api.publishedProfile('alice-tools');
  assert.equal(pub.standing.tier, 'copper');
  assert.equal(pub.standing.badge, undefined);

  // Reach 200 weighted award points + 10,000+ XP (Crystal rank).
  await store.atomic(async tx => {
    const row = await tx.get('userStats', alice.uid) || {};
    tx.set('userStats', alice.uid, {...row, awardWeightReceived: 200, awardsReceived: 20, competitionsEntered: 100, wins: 4});
  });
  await api.saveProfile(alice, {...profile, title: 'Chosen One', equippedBadge: 'chosen-one'});
  const mine = await api.myStanding(alice);
  assert.equal(mine.tier, 'crystal');
  assert.equal(mine.equippedBadge, 'chosen-one');
  assert.ok(mine.unlockedBadges.some(b => b.id === 'rank'));
  assert.ok(mine.unlockedBadges.some(b => b.id === 'chosen-one' && b.kind === 'achievement'));
  assert.deepEqual(mine.profileMilestones.map(m => m.id), ['profile-crystal', 'profile-chosen-one']);

  // Single badge slot displays ONLY Chosen One beside name while retaining tier for leaderboard sorting.
  pub = await api.publishedProfile('alice-tools');
  assert.equal(pub.standing.tier, 'crystal');
  assert.equal(pub.standing.badge, 'chosen-one');
  assert.equal(pub.standing.special, true);
  assert.equal((mine.emblemSvg.match(/class="emblem/g) || []).length, 1);
  assert.match(mine.emblemSvg, /chosen-one\.png/);

  const {profileContent, nameTag} = await import('../render.js');
  const tagHtml = nameTag(pub, pub.handle);
  assert.equal((tagHtml.match(/class="emblem/g) || []).length, 1);
  assert.match(tagHtml, /chosen-one\.png/);
  const profHtml = profileContent(pub, [], await api.standingFor(pub.handle));
  assert.match(profHtml, /profile-crystal\.png/);
  assert.match(profHtml, /profile-chosen-one\.png/);

  // Switching to none hides badge completely.
  await api.saveProfile(alice, {...profile, equippedBadge: 'none'});
  pub = await api.publishedProfile('alice-tools');
  assert.equal(pub.standing.tier, '');
  assert.equal(pub.standing.badge, undefined);
});
