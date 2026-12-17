import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../store.js';
import { boosts, hasBadge, hasBacklink, publicAddress, checkedURL, pageToCheck, boostActive } from '../boosts.js';

const origin = 'https://toolindex.org', id = 'demo-tool-1a2b3c4d';
const md = `[![Listed in ToolIndex](${origin}/badges/${id}.svg)](${origin}/tools/${id}/)`;
const html = `<a href="${origin}/tools/${id}/"><img src="${origin}/badges/${id}.svg" alt="Listed in ToolIndex" width="218" height="28"></a>`;
const listing = {id, repository: 'https://demo.example.com/docs'};
const HOUR = 3600_000, DAY = 24 * HOUR;

test('finds the badge in Markdown and HTML, and ignores examples', () => {
  const lightMd = `[![Listed in ToolIndex](${origin}/badges/${id}-light.svg)](${origin}/tools/${id}/)`;
  const lightHtml = `<a href="${origin}/tools/${id}/"><img src="${origin}/badges/${id}-light.svg" alt="Listed in ToolIndex" width="218" height="28"></a>`;
  assert.equal(hasBadge('# Demo\n\n' + md, origin, id), true);
  assert.equal(hasBadge('# Demo\n\n' + lightMd, origin, id), true);
  assert.equal(hasBadge(`<footer>${html}</footer>`, origin, id), true);
  assert.equal(hasBadge(`<footer>${lightHtml}</footer>`, origin, id), true);
  assert.equal(hasBadge(html.replace(/&/g, '&amp;'), origin, id), true);
  assert.equal(hasBadge(`<!-- ${html} -->`, origin, id), false);
  assert.equal(hasBadge('```md\n' + md + '\n```', origin, id), false);
  assert.equal(hasBadge(`<script>document.write('${html}')</script>`, origin, id), false);
  assert.equal(hasBadge(md.replaceAll(id, 'other-tool'), origin, id), false);
  assert.equal(hasBadge(html.replace('alt="Listed in ToolIndex"', 'alt=""'), origin, id), false);
  assert.equal(hasBadge(`<img src="${origin}/badges/${id}.svg" alt="Listed in ToolIndex">`, origin, id), false, 'the badge must link to the listing');
});

test('only public HTTPS addresses are fetched', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.1.1', '172.20.0.1', '100.64.0.1', '0.0.0.0']) assert.equal(publicAddress(ip, 4), false, ip);
  for (const ip of ['::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) assert.equal(publicAddress(ip, 6), false, ip);
  assert.equal(publicAddress('93.184.216.34', 4), true);
  for (const bad of ['http://demo.example.com/', 'https://127.0.0.1/', 'https://[::1]/', 'https://demo.example.com:8443/', 'https://a:b@demo.example.com/', 'not a url'])
    assert.throws(() => checkedURL(bad), bad);
});

test('the page must be on the listing\'s own site, the profile website or its repository', () => {
  assert.equal(pageToCheck('https://demo.example.com/', listing).fetch, 'https://demo.example.com/');
  assert.equal(pageToCheck('https://www.demo.example.com/about', listing).fetch, 'https://www.demo.example.com/about');
  assert.equal(pageToCheck('https://blog.demo.example.com/', listing).fetch, 'https://blog.demo.example.com/');
  assert.throws(() => pageToCheck('https://elsewhere.example.net/', listing), /own site/);
  assert.equal(pageToCheck('https://me.example.net/', listing, 'https://me.example.net').fetch, 'https://me.example.net/');
  const gh = {id, repository: 'https://github.com/Owner/Repo'};
  assert.equal(pageToCheck('https://github.com/owner/repo#readme', gh).fetch, 'https://raw.githubusercontent.com/Owner/Repo/HEAD/README.md');
  assert.throws(() => pageToCheck('https://github.com/someone/else', gh), /own site/);
  assert.throws(() => pageToCheck('https://github.com/someone', gh, 'https://github.com/someone'), /own site/, 'a profile on a shared host does not open the whole host');
});

function setup() {
  let clock = Date.parse('2026-12-04T12:00:00Z'), page = md, fail = null;
  const store = new MemoryStore();
  const b = boosts({store, origin, now: () => clock, fetchPage: async () => { if (fail) throw new Error(fail); return page; }});
  return {b, store, owner: {uid: 'u1'}, ctx: {listing, ownerUid: 'u1', profileWebsite: ''},
    tick: ms => { clock += ms; }, setPage: p => { page = p; }, setFail: f => { fail = f; }, now: () => clock};
}

test('a found badge starts one 14-day boost; only the owner can claim', async () => {
  const s = setup();
  await assert.rejects(s.b.claim({uid: 'someone-else'}, id, 'https://demo.example.com/', s.ctx), e => e.status === 403);
  const r = await s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx);
  assert.equal(r.status, 'present');
  assert.equal(Date.parse(r.expiresAt) - Date.parse(r.grantedAt), 14 * DAY);
  assert.equal(boostActive(r, s.now()), true);
  await assert.rejects(s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx), e => e.status === 429, 'checks are rate limited');
  assert.equal((await s.b.activeMap()).has(id), true);
});

test('no badge on the page means no boost yet', async () => {
  const s = setup(); s.setPage('<p>nothing here</p>');
  const r = await s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx);
  assert.equal(r.status, 'absent'); assert.equal(r.grantedAt, undefined); assert.equal(boostActive(r, s.now()), false);
});

test('removing the badge stops the boost; putting it back restores only the time left', async () => {
  const s = setup(), owned = {stillOwned: async () => true};
  const first = await s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx);
  s.tick(3 * DAY); s.setPage('<p>badge gone</p>');
  await s.b.recheckAll(owned);
  assert.equal((await s.b.activeMap()).has(id), false);
  s.tick(DAY); s.setPage(md);
  await s.b.recheckAll(owned);
  const back = await s.b.get(id);
  assert.equal(boostActive(back, s.now()), true);
  assert.equal(back.expiresAt, first.expiresAt, 'the original end date stays');
});

test('a boost never renews after it ends', async () => {
  const s = setup();
  const first = await s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx);
  s.tick(15 * DAY);
  const out = await s.b.recheckAll({stillOwned: async () => true});
  assert.equal(out.checked, 0, 'expired boosts are not checked');
  const again = await s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx);
  assert.equal(again.grantedAt, first.grantedAt); assert.equal(boostActive(again, s.now()), false);
});

test('an unreachable page keeps the boost for at most 48 hours', async () => {
  const s = setup(), owned = {stillOwned: async () => true};
  await s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx);
  s.setFail('The page answered 503.');
  s.tick(DAY); await s.b.recheckAll(owned);
  let row = await s.b.get(id);
  assert.equal(row.status, 'unreachable'); assert.equal(boostActive(row, s.now()), true);
  s.tick(DAY + HOUR); await s.b.recheckAll(owned);
  row = await s.b.get(id);
  assert.equal(boostActive(row, s.now()), false, 'more than 48 hours since the last good check');
});

test('a withdrawn listing or a changed page loses the boost at the daily check', async () => {
  const s = setup();
  await s.b.claim(s.owner, id, 'https://demo.example.com/', s.ctx);
  s.tick(DAY);
  const out = await s.b.recheckAll({stillOwned: async () => false});
  assert.equal(out.removed, 1);
  assert.equal((await s.b.activeMap()).has(id), false);
});

test('generic ToolIndex badge matches only when allowGeneric is true, and post-cutoff claims award emeralds instead of 14-day boosts', async () => {
  const genericMd = `[![Listed in ToolIndex](${origin}/badges/toolindex.svg)](${origin}/)`;
  assert.equal(hasBadge(genericMd, origin, id), false);
  assert.equal(hasBadge(genericMd, origin, id, {allowGeneric: true}), true);

  let clock = Date.parse('2026-12-14T12:00:00Z');
  const store = new MemoryStore();
  let rewarded = 0;
  const b = boosts({
    store,
    origin,
    now: () => clock,
    fetchPage: async () => md,
    onBadgeReward: async () => { rewarded++; return {awarded: true, amount: 30}; }
  });
  const ctx = {listing, ownerUid: 'u1', profileWebsite: ''};

  // Pre-cutoff claim gets grandfathered 14-day boost (and keeps working past Dec 16).
  const legacy = await b.claim({uid: 'u1'}, id, 'https://demo.example.com/', ctx);
  assert.ok(legacy.grantedAt);
  assert.equal(rewarded, 0);
  clock = Date.parse('2026-12-17T12:00:00Z');
  await b.recheckAll({stillOwned: async () => true});
  assert.equal((await b.activeMap()).has(id), true);

  // Post-cutoff claim awards +30 emeralds once and does NOT activate an automatic boost.
  const id2 = 'new-tool-postcutoff';
  const r2 = await b.claim({uid: 'u2'}, id2, 'https://demo.example.com/', {listing: {...listing, id: id2}, ownerUid: 'u2', profileWebsite: ''});
  // Wait: page returns md for `id`, not `id2` -> absent!
  assert.equal(r2.status, 'absent');

  const store2 = new MemoryStore();
  let postRewards = 0;
  const b2 = boosts({
    store: store2,
    origin,
    now: () => clock,
    fetchPage: async () => `[![Listed in ToolIndex](${origin}/badges/${id2}.svg)](${origin}/tools/${id2}/)`,
    onBadgeReward: async () => { postRewards++; return {awarded: true, amount: 30}; }
  });
  // Precheck on draft sets badgePresent without paying emeralds yet.
  const pre = await b2.precheck({uid: 'u2'}, id2, 'https://demo.example.com/', {listing: {...listing, id: id2}, ownerUid: 'u2', profileWebsite: ''});
  assert.equal(pre.badgePresent, true);
  assert.equal(pre.emeraldsClaimed, undefined);
  assert.equal(postRewards, 0);

  // Claim after publish pays +30 emeralds and creates no automatic 14-day boost.
  const post = await b2.claim({uid: 'u2'}, id2, 'https://demo.example.com/', {listing: {...listing, id: id2}, ownerUid: 'u2', profileWebsite: '', bypassCooldown: true});
  assert.equal(post.emeraldsClaimed, true);
  assert.equal(post.emeraldsAwarded, 30);
  assert.equal(post.grantedAt, undefined);
  assert.equal(boostActive(post, clock), false);
  assert.equal((await b2.activeMap()).has(id2), false);
  assert.equal(postRewards, 1);

  // Clean HTML/Markdown backlink satisfies pre-submission backlink helper without triggering emerald badge payout.
  const backlinkHtml = '<p>Find it on <a href="https://toolindex.org/">ToolIndex</a>.</p>';
  assert.equal(hasBacklink(backlinkHtml, origin), true);
  assert.equal(hasBacklink('<!-- <a href="https://toolindex.org/">ToolIndex</a> -->', origin), false);
  assert.equal(hasBadge(backlinkHtml, origin, id2, {allowGeneric: true}), false);
  assert.equal(hasBadge(backlinkHtml, origin, id2, {allowGeneric: true, allowBacklink: true}), true);
});
