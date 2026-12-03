import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../store.js';
import { domain } from '../domain.js';
import { weekOf, nextWeek } from '../economy.js';

const origin = 'https://toolindex.org';
const user = uid => ({uid, email: uid + '@example.test', email_verified: true});
const makers = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map(user);
const fans = ['f1', 'f2', 'f3'].map(user);
const admin = {...user('admin'), admin: true};
const tool = n => ({name: 'Tool ' + n, summary: 'A focused example for agents.', type: 'CLI', category: 'Coding', repository: 'https://example.org/docs', version: '1.0', license: 'MIT', installation: 'Install the complete package.', manualSetup: '', pricing: '', imageUrl: '', imageAlt: '', imageSource: ''});
const prof = h => ({handle: h, displayName: h, bio: '', website: '', avatar: '', discoverable: true});
const good = n => `Review number ${n}: I connected this to my agent to convert a folder of CSV exports into charts. Setup took five minutes, the install steps matched the docs, and the output was correct for every file.`;
const DAY = 86400000;

async function setup() {
  let clock = Date.parse('2026-12-02T10:00:00Z'); // Wednesday of 2026-W49
  const store = new MemoryStore();
  const api = domain(store, {listings: []}, origin, {moderate: async () => ({verdict: 'allow', reason: '', by: 'test'}), now: () => clock});
  const tools = {};
  for (const u of [...makers, ...fans]) await api.saveProfile(u, prof(u.uid + '-x'));
  for (const u of makers) {
    const d = await api.saveTool(u, tool(u.uid)); await api.submit(u, d.id, d.revision);
    await api.review(admin, d.id, d.revision, 'publish', 'Reviewed package scope'); tools[u.uid] = d.id;
  }
  // Each maker reviews five tools of other makers, and the reviews are accepted a day later.
  for (const [i, u] of makers.entries()) for (let k = 1; k <= 5; k++) await api.writeReview(u, tools[makers[(i + k) % makers.length].uid], good(k));
  clock += DAY + 1000;
  for (const u of makers) await api.refreshStanding(u.uid);
  return {store, api, tools, clock: () => clock, tick: ms => { clock += ms; }};
}

test('entering costs five fresh reviews and only works for your own approved tool', async () => {
  const {api, store, tools} = await setup();
  await assert.rejects(api.workshop.enter(makers[0], tools.m2), /approved tool you own/);
  await assert.rejects(api.workshop.enter(fans[0], tools.m1), /approved tool you own/);
  const r = await api.workshop.enter(makers[0], tools.m1);
  assert.equal(r.week, '2026-W50');
  await assert.rejects(api.workshop.enter(makers[0], tools.m1), /already entered/);
  const used = (await store.list('reviews')).filter(x => x.uid === 'm1' && x.usedFor === '2026-W50');
  assert.equal(used.length, 5);
  const s = await api.workshop.status(makers[0]);
  assert.equal(s.me.entered, tools.m1); assert.equal(s.me.reviewsAvailable, 0); assert.equal(s.nextEntries, 1);
});

test('a week with too few entries rolls them over; a full week runs, scores and pays once', async () => {
  const {api, store, tools, tick} = await setup();
  for (const u of makers.slice(0, 4)) await api.workshop.enter(u, tools[u.uid]);
  tick(5 * DAY); // Monday of W50, only 4 entries
  await api.workshop.advance();
  assert.equal((await store.get('competitions', '2026-W50')).status, 'skipped');
  assert.equal((await store.list('competitionEntries')).filter(e => e.week === '2026-W51').length, 4);
  await api.workshop.enter(makers[4], tools.m5);
  await api.workshop.enter(makers[5], tools.m6);
  tick(7 * DAY); // Monday of W51, 6 entries
  await api.workshop.advance();
  assert.equal((await store.get('competitions', '2026-W51')).status, 'running');
  // Signed-in visits count once per person per day, never the maker's own.
  assert.equal(await api.workshop.visit(fans[0], tools.m6), true);
  assert.equal(await api.workshop.visit(fans[0], tools.m6), false);
  assert.equal(await api.workshop.visit(makers[5], tools.m6), false);
  await api.workshop.visit(fans[1], tools.m6);
  await api.workshop.visit(fans[0], tools.m2);
  const row = await store.get('userStats', 'f2'); await store.atomic(async tx => tx.set('userStats', 'f2', {...row, emeralds: 100}));
  await api.giveAward(fans[1], tools.m2, 'hammer'); // 5 × 3 = 15 points
  const board = (await api.workshop.status()).leaderboard;
  assert.equal(board.some(b => 'uid' in b), false, 'no account ids in public standings');
  assert.deepEqual(board.slice(0, 2).map(b => [b.toolId, b.score]), [[tools.m2, 16], [tools.m6, 2]]);
  const before = (await api.wallet(makers[1])).balance;
  tick(7 * DAY); // W52: W51 is final
  await api.workshop.advance(); await api.workshop.advance();
  const final = await store.get('competitions', '2026-W51');
  assert.equal(final.status, 'final'); assert.equal(final.standings[0].toolId, tools.m2);
  assert.equal((await api.wallet(makers[1])).balance >= before + 300, true);
  const m2 = await store.get('userStats', 'm2');
  assert.equal(m2.wins, 1); assert.equal(m2.podiums, 1); assert.equal(m2.competitionsEntered, 1);
  assert.equal((await store.list('emeraldLedger')).filter(e => e.reason.startsWith('Workshop')).length, 6);
  assert.deepEqual((await api.community(tools.m2)).ribbon, {week: '2026-W51', place: 1});
  const w = await api.workshop.winners();
  assert.equal(w.week, '2026-W51');
  assert.deepEqual(w.standings.map(r => r.place), [1, 2, 3]);
  assert.equal(w.standings[0].toolId, tools.m2);
  assert.ok(w.standings.every(r => !('uid' in r)), 'no account ids in public winners');
});
test('no winners before any week has finished', async () => {
  const {api} = await setup();
  assert.equal(await api.workshop.winners(), null);
});

test('week numbering used by the workshop', () => {
  assert.equal(nextWeek(weekOf(new Date('2026-12-02T10:00:00Z'))), '2026-W50');
});
