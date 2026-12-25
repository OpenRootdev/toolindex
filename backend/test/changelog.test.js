import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { MemoryStore } from '../store.js';
import { createApp } from '../server.js';
import { codeboxHtml, creatorByline } from '../render.js';

const origin = 'https://toolindex.org';
const alice = {uid: 'alice', email: 'alice@example.test', email_verified: true};
const bob = {uid: 'bob', email: 'bob@example.test', email_verified: true};
const admin = {uid: 'admin', email: 'reviewer@example.test', email_verified: true, admin: true};

const CATALOG = {
  listings: [
    {
      id: 'pr-tool',
      name: 'PR Tool',
      summary: 'A GitHub PR managed tool with static changelog entries.',
      type: 'CLI',
      category: 'Coding',
      open_source: true,
      version: '1.0.0',
      license: 'MIT',
      repository: 'https://github.com/alicegh/pr-tool',
      distribution: {url: 'https://github.com/alicegh/pr-tool', scope: 'github'},
      url: 'https://toolindex.org/tools/pr-tool/',
      installation: [{title: 'Install', body: 'Run in shell.', command: 'npx pr-tool'}],
      manual_setup: [],
      notes: [],
      changelog: [
        {date: '2026-12-10', type: 'new', version: 'v1.0.0', title: 'Initial PR release', body: 'Shipped the first CLI release via GitHub PR.'}
      ],
      review: {status: 'Reviewed', reviewed_at: '2026-12-10', evidence: 'Checked', url: 'https://github.com/alicegh/pr-tool', built_with_harneloop: false}
    }
  ]
};

async function setup(t) {
  const users = {alice, bob, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: users[uid]?.email_verified}),
    verifySessionCookie: async token => { if (!users[token]) throw Error('bad'); return users[token]; },
    verifyIdToken: async () => alice,
    createSessionCookie: async () => 'alice'
  };
  const store = new MemoryStore();
  const appObj = await createApp({
    store, auth, catalog: CATALOG, admins: admin.email, origin,
    platformChangelog: [
      {id: 'plat-1', date: '2026-12-24', at: '2026-12-24T19:15:00.000Z', type: 'improved', version: 'Platform', title: 'ToolIndex platform update', body: 'Platform changelog entries now flow into the Feed.', url: 'https://github.com/OpenRootdev/toolindex/blob/main/CHANGELOG.md'}
    ],
    contributors: async () => new Map(),
    moderate: async () => ({verdict: 'allow', reason: '', by: 'test'})
  });
  const server = appObj.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (url, {method = 'GET', body, user = 'alice'} = {}) => fetch(base + url, {
    method,
    headers: {
      Origin: origin,
      ...(user ? {Cookie: '__session=' + user} : {}),
      ...(body ? {'Content-Type': 'application/json'} : {})
    },
    ...(body ? {body: JSON.stringify(body)} : {})
  });
  await appObj.api.saveProfile(alice, {handle: 'alice', displayName: 'Alice', bio: 'Maker', website: '', avatar: '', discoverable: true});
  await appObj.api.linkGithub(alice, {id: '101', login: 'alicegh'});
  await appObj.api.saveProfile(bob, {handle: 'bob', displayName: 'Bob', bio: 'User', website: '', avatar: '', discoverable: true});
  return {base, call, ...appObj};
}

test('Changelog CRUD, GitHub PR merge, Feed inclusion, and owner self-commenting', async t => {
  const {call} = await setup(t);

  // Non-owner cannot post changelog
  const denied = await call('/api/tools/pr-tool/changelog', {
    method: 'POST', user: 'bob',
    body: {title: 'Unauthorized', body: 'Should not be allowed to post here.', type: 'new'}
  });
  assert.equal(denied.status, 403);

  // Owner posts a live changelog update
  const createdRes = await call('/api/tools/pr-tool/changelog', {
    method: 'POST', user: 'alice',
    body: {title: 'Dark mode is live', body: 'Added dark mode and faster startup.', type: 'new', version: 'v1.1.0', date: '2026-12-24'}
  });
  assert.equal(createdRes.status, 201);
  const created = await createdRes.json();
  assert.equal(created.title, 'Dark mode is live');
  assert.equal(created.version, 'v1.1.0');

  // Merged list has live entry first, then PR entry
  const listRes = await call('/api/tools/pr-tool/changelog', {user: null});
  const list = await listRes.json();
  assert.equal(list.entries.length, 2);
  assert.equal(list.entries[0].id, created.id);
  assert.equal(list.entries[1].source, 'github');

  // Cannot edit GitHub PR entry via web API
  const prEdit = await call('/api/tools/pr-tool/changelog/' + list.entries[1].id, {
    method: 'PUT', user: 'alice',
    body: {title: 'Changed', body: 'Trying to edit static PR entry.', type: 'fixed'}
  });
  assert.equal(prEdit.status, 409);

  // Owner edits their live entry
  const editRes = await call('/api/tools/pr-tool/changelog/' + created.id, {
    method: 'PUT', user: 'alice',
    body: {title: 'Dark mode & themes live', body: 'Updated description with full theme details.', type: 'improved', version: 'v1.1.1', date: '2026-12-24'}
  });
  assert.equal(editRes.status, 200);
  assert.equal((await editRes.json()).type, 'improved');

  // Changelog appears in /api/feed
  const feed = await (await call('/api/feed', {user: null})).json();
  assert.ok(feed.changelogs.some(c => c.id === created.id && c.toolId === 'pr-tool' && c.type === 'improved'));
  assert.ok(feed.changelogs.some(c => c.source === 'github' && c.toolId === 'pr-tool'));
  assert.ok(feed.changelogs.some(c => c.isPlatform === true && c.source === 'platform' && c.title === 'ToolIndex platform update'));

  // Public platform changelog endpoint returns platform entries
  const platRes = await (await call('/api/changelog', {user: null})).json();
  assert.equal(platRes.entries.length, 1);
  assert.equal(platRes.entries[0].isPlatform, true);

  // Public github-claimed check returns true for linked alicegh, false for unclaimed handles, 400 for invalid login
  const claimedYes = await (await call('/api/public/github-claimed/AliceGH', {user: null})).json();
  assert.equal(claimedYes.claimed, true);
  const claimedNo = await (await call('/api/public/github-claimed/unclaimed-dev', {user: null})).json();
  assert.equal(claimedNo.claimed, false);
  const claimedBad = await call('/api/public/github-claimed/bad_login', {user: null});
  assert.equal(claimedBad.status, 400);

  // Owner CAN comment under their own tool (marked isMaker: true)
  const comRes = await call('/api/feed/tool/pr-tool/comments', {
    method: 'POST', user: 'alice',
    body: {text: 'Happy to answer any setup questions right here!'}
  });
  assert.equal(comRes.status, 200);
  const community = await (await call('/api/tools/pr-tool/community', {user: 'alice'})).json();
  assert.equal(community.comments.length, 1);
  assert.equal(community.comments[0].isMaker, true);
  assert.equal(community.changelog.length, 2);

  // Admin viewing someone else's listing is NOT treated as me.owner (can still review/award, no "+ New entry" button)
  const adminCommunity = await (await call('/api/tools/pr-tool/community', {user: 'admin'})).json();
  assert.equal(adminCommunity.me.owner, false);

  // Owner deletes their live entry
  const delRes = await call('/api/tools/pr-tool/changelog/' + created.id, {method: 'DELETE', user: 'alice'});
  assert.equal(delRes.status, 200);
  const afterDel = await (await call('/api/tools/pr-tool/changelog', {user: null})).json();
  assert.equal(afterDel.entries.length, 1);
});

test('codeboxHtml separates Terminal ($ prompt) vs Code blocks with inline icon copy button', () => {
  const term = codeboxHtml('npx toolindex facets', 't1', 'Copy cmd', {kind: 'terminal'});
  assert.match(term, /class="codebox is-terminal"/);
  assert.match(term, /<span class="codebox-kind">Terminal<\/span>/);
  assert.doesNotMatch(term, /codebox-prompt/);
  assert.match(term, /copy-icon-btn/);

  const code = codeboxHtml('{"a": 1}', 'c1', 'Copy json', {kind: 'code', language: 'json'});
  assert.match(code, /class="codebox is-code"/);
  assert.match(code, /JSON/);
  assert.match(code, /copy-icon-btn/);

  const withAv = creatorByline({handle: 'kris', displayName: 'Ker102', avatar: 'https://example.test/av.png', standing: {tier: 'gold'}}, 'kris');
  assert.match(withAv, /aside-creator-av/);
  assert.match(withAv, /https:\/\/example\.test\/av\.png/);
  const noAv = creatorByline({handle: 'kris', displayName: 'Ker102', avatar: '', standing: {}}, 'kris');
  assert.doesNotMatch(noAv, /aside-creator-av/);
});
