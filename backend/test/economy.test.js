import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../store.js';
import { domain } from '../domain.js';
import { weekOf, weekStart, nextWeek, EARN } from '../economy.js';

const origin = 'https://toolindex.org';
const alice = {uid: 'alice', email: 'alice@example.test', email_verified: true};
const bob = {uid: 'bob', email: 'bob@example.test', email_verified: true};
const carol = {uid: 'carol', email: 'carol@example.test', email_verified: true};
const admin = {uid: 'admin', email: 'reviewer@example.test', email_verified: true, admin: true};
const tool = {name: 'Example tool', summary: 'A focused example for agents.', type: 'CLI', category: 'Coding', repository: 'https://example.org/docs', version: '1.0', license: 'MIT', installation: 'Install the complete package.', manualSetup: '', pricing: '', imageUrl: '', imageAlt: '', imageSource: ''};
const base = {listings: [{id: 'alice-repo', name: 'Repo tool', summary: 'From GitHub', type: 'CLI', category: 'Coding', repository: 'https://github.com/AliceGH/repo-tool'}]};
const prof = h => ({handle: h, displayName: h, bio: '', website: '', avatar: '', discoverable: true});

async function setup() {
  const store = new MemoryStore(), api = domain(store, base, origin, {
    now: () => Date.parse('2026-12-20T12:00:00Z'),
    fetchPage: async () => '[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)'
  });
  await api.saveProfile(alice, prof('alice-tools')); await api.saveProfile(bob, prof('bob-tools'));
  const d = await api.saveTool(alice, tool); await api.submit(alice, d.id, d.revision);
  await api.review(admin, d.id, d.revision, 'publish', 'Reviewed package scope');
  return {store, api, toolId: d.id};
}
const give = async (store, uid, n) => { const row = await store.get('userStats', uid) || {}; await store.atomic(async tx => tx.set('userStats', uid, {...row, emeralds: n})); };

test('weeks follow ISO numbering in UTC', () => {
  assert.equal(weekOf(new Date('2026-12-04T12:00:00Z')), '2026-W49');
  assert.equal(weekOf(new Date('2027-01-01T00:00:00Z')), '2026-W53');
  assert.equal(weekStart('2026-W49').toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(nextWeek('2026-W53'), '2027-W01');
});

test('approval, achievements and daily visits each pay once', async () => {
  const {api, store, toolId} = await setup();
  const w = await api.wallet(alice);
  // 50 for the approved tool, 25 each for First Launch and Founding Member.
  assert.equal(w.balance, EARN.approved + 2 * EARN.achievement);
  await api.refreshStanding('alice'); await api.refreshStanding('alice');
  assert.equal((await api.wallet(alice)).balance, w.balance);
  assert.equal(await api.dailyVisit(alice), true);
  assert.equal(await api.dailyVisit(alice), false);
  assert.equal((await api.wallet(alice)).balance, w.balance + EARN.daily);
  assert.equal(await api.dailyVisit(carol), false, 'no profile, no bonus');
  // A re-approval of the same tool does not pay again.
  const row = await store.get('submissions', toolId);
  const d = await api.saveTool(alice, tool, toolId, row.revision); await api.submit(alice, toolId, d.revision);
  await api.review(admin, toolId, d.revision, 'publish', 'Reviewed again');
  assert.equal((await api.wallet(alice)).balance, w.balance + EARN.daily);
});

test('awards cost emeralds, never go to your own tool and are limited to one per tool per week', async () => {
  const {api, store, toolId} = await setup();
  await assert.rejects(api.giveAward(alice, toolId, 'nail'), /own tool/);
  await assert.rejects(api.giveAward(bob, toolId, 'gold'), /Unknown award/);
  await assert.rejects(api.giveAward(bob, toolId, 'anvil'), /costs 200 emeralds/);
  const before = (await api.wallet(bob)).balance;
  const r = await api.giveAward(bob, toolId, 'nail');
  assert.equal(r.balance, before - 10);
  await assert.rejects(api.giveAward(bob, toolId, 'hammer'), /already gave/);
  const c = await api.community(toolId, bob);
  assert.equal(c.awards.counts.nail, 1);
  assert.equal(c.me.awardedThisWeek, 'nail');
  assert.equal((await store.get('userStats', 'bob')).awardsGiven, 1);
  assert.equal((await store.get('userStats', 'alice')).awardsReceived, 1);
  assert.equal((await api.community(toolId, alice)).me.owner, true);
  assert.equal((await api.community(toolId)).me.signedIn, false);  assert.deepEqual((await api.awardTotals())[toolId], {nail: 1});
  const givers = await api.awardGivers(toolId, 'nail');
  assert.deepEqual(givers.map(g => [g.handle, g.displayName]), [['bob-tools', 'bob-tools']]);
  assert.deepEqual(await api.awardGivers(toolId, 'hammer'), []);
  await assert.rejects(api.awardGivers(toolId, 'gold'), /Unknown award/);
});

test('two awards racing for the same balance cannot overspend', async () => {
  const {api, store, toolId} = await setup();
  await api.saveProfile(carol, prof('carol-tools'));
  const second = await api.saveTool(carol, {...tool, name: 'Second tool'}); await api.submit(carol, second.id, second.revision);
  await api.review(admin, second.id, second.revision, 'publish', 'Reviewed package scope');
  await give(store, 'bob', 60);
  const results = await Promise.allSettled([api.giveAward(bob, toolId, 'hammer'), api.giveAward(bob, second.id, 'hammer')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await api.wallet(bob)).balance, 10);
  const ledger = (await api.wallet(bob)).entries;
  assert.equal(ledger.filter(e => e.amount === -50).length, 1);
});

test('an Anvil names its giver only through a public profile, and repo listings pay their linked owner', async () => {
  const {api, store} = await setup();
  await api.linkGithub(alice, {id: 42, login: 'AliceGH'});
  assert.equal(await api.ownerOf('alice-repo'), 'alice');
  await api.saveProfile(bob, {...prof('bob-tools'), discoverable: false});
  await give(store, 'bob', 500);
  await api.giveAward(bob, 'alice-repo', 'anvil');
  const c = await api.community('alice-repo');
  assert.deepEqual(c.awards.anvils, [{handle: '', displayName: 'A ToolIndex member'}]);
  assert.deepEqual((await api.awardGivers('alice-repo', 'anvil')).map(g => [g.handle, g.displayName]), [['', 'A ToolIndex member']]);
  assert.equal((await store.get('userStats', 'alice')).awardsReceived, 1);
  await api.unlinkGithub(alice);
  assert.equal(await api.ownerOf('alice-repo'), null);
});
