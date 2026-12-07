import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { MemoryStore } from '../store.js';
import { domain } from '../domain.js';
import { mailer, approvalMessage } from '../mailer.js';
import { createApp } from '../server.js';

const origin = 'https://toolindex.example';
const alice = {uid: 'alice', email: 'alice@example.test', email_verified: true, admin: false};
const admin = {uid: 'admin', email: 'reviewer@example.test', email_verified: true, admin: true};
const profile = {handle: 'alice-tools', displayName: 'Alice', bio: '', website: '', avatar: '', discoverable: true};
const tool = {name: 'Example tool', summary: 'A focused example for agents.', type: 'CLI', category: 'Coding', repository: 'https://example.org/docs', version: '1.0', license: 'MIT', installation: 'Install the complete package.'};
const env = {MAIL_TENANT_ID: 'tenant', MAIL_CLIENT_ID: 'client', MAIL_CLIENT_SECRET: 'secret', MAIL_SENDER: 'hello@toolindex.example'};

async function publishedTool(store) {
  const api = domain(store, {listings: []}, origin);
  await api.saveProfile(alice, profile);
  const d = await api.saveTool(alice, tool); await api.submit(alice, d.id, d.revision);
  await api.review(admin, d.id, d.revision, 'publish', 'Reviewed package scope');
  return d;
}
function fakeGraph({failSend = false} = {}) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    if (url.includes('/oauth2/v2.0/token')) return {ok: true, json: async () => ({access_token: 'token', expires_in: 3600})};
    if (failSend) return {ok: false, status: 503};
    sent.push({url, message: JSON.parse(init.body).message}); return {ok: true};
  };
  return {sent, fetchImpl};
}
const auth = {getUser: async uid => uid === 'alice' ? {uid, email: alice.email, emailVerified: true} : {uid, email: '', emailVerified: false}};

test('approval email goes once to the verified submitter, from the configured mailbox', async () => {
  const store = new MemoryStore(); await publishedTool(store);
  const graph = fakeGraph(), m = mailer({store, auth, env, fetchImpl: graph.fetchImpl, log: {error() {}}});
  assert.deepEqual(await m.flush(), {sent: 1});
  assert.deepEqual(await m.flush(), {sent: 0});
  assert.equal(graph.sent.length, 1);
  assert.ok(graph.sent[0].url.endsWith('/users/hello%40toolindex.example/sendMail'));
  assert.equal(graph.sent[0].message.toRecipients[0].emailAddress.address, alice.email);
  assert.match(graph.sent[0].message.subject, /Example tool/);
  assert.match(graph.sent[0].message.body.content, /https:\/\/toolindex\.example\/tools\//);
  const [row] = await store.list('mailOutbox'); assert.equal(row.status, 'sent'); assert.ok(!JSON.stringify(row).includes(alice.email));
});

test('mail stays queued when not configured or when sending fails', async () => {
  const store = new MemoryStore(); await publishedTool(store);
  assert.equal((await mailer({store, auth, env: {}}).flush()).skipped, 'not configured');
  const m = mailer({store, auth, env, fetchImpl: fakeGraph({failSend: true}).fetchImpl, log: {error() {}}});
  await m.flush();
  const [row] = await store.list('mailOutbox'); assert.equal(row.status, 'pending'); assert.equal(row.attempts, 1);
});

test('approval text has no placeholders or em dashes', () => {
  for (const update of [false, true]) {
    const {subject, body} = approvalMessage({name: 'Tool', url: 'https://toolindex.org/tools/tool/', author: 'alice', update});
    assert.ok(!/[—\[\]]/.test(subject + body));
  }
});

test('review queue endpoint only answers the one automation service account', async t => {
  const store = new MemoryStore(); const api = domain(store, {listings: []}, origin);
  await api.saveProfile(alice, profile); const d = await api.saveTool(alice, tool); await api.submit(alice, d.id, d.revision);
  const tokens = {good: {email: 'digest@project.iam.gserviceaccount.com', email_verified: true}, other: {email: 'someone@example.test', email_verified: true}};
  const {app} = await createApp({store, auth: {}, origin, catalog: {listings: []}, automationAccount: 'digest@project.iam.gserviceaccount.com',
    verifyAutomation: async token => { if (!tokens[token]) throw Error('bad'); return tokens[token]; }});
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => new Promise(r => server.close(r)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/automation/review-queue';
  for (const token of [null, 'bad', 'other']) assert.equal((await fetch(url, token ? {headers: {Authorization: 'Bearer ' + token}} : {})).status, 401);
  const res = await fetch(url, {headers: {Authorization: 'Bearer good'}}); assert.equal(res.status, 200);
  const body = await res.json(); assert.equal(body.submissions.length, 1); assert.equal(body.submissions[0].id, d.id);
  assert.ok(!JSON.stringify(body).includes('alice@') && !body.submissions[0].ownerUid);
  assert.match(res.headers.get('cache-control'), /no-store/); assert.match(res.headers.get('x-robots-tag'), /noindex/);
});

test('review decision endpoint only answers the reviewer service account and records it as automation', async t => {
  const store = new MemoryStore(); const api = domain(store, {listings: []}, origin);
  await api.saveProfile(alice, profile);
  const a = await api.saveTool(alice, tool); await api.submit(alice, a.id, a.revision);
  const b = await api.saveTool(alice, {...tool, name: 'Second example tool'}); await api.submit(alice, b.id, b.revision);
  const tokens = {reviewer: {email: 'reviewer@project.iam.gserviceaccount.com', email_verified: true},
    digest: {email: 'digest@project.iam.gserviceaccount.com', email_verified: true}, other: {email: 'someone@example.test', email_verified: true}};
  const {app} = await createApp({store, auth: {}, origin, catalog: {listings: []}, mail: {flush: async () => {}},
    automationAccount: 'digest@project.iam.gserviceaccount.com', reviewerAccount: 'reviewer@project.iam.gserviceaccount.com',
    verifyAutomation: async token => { if (!tokens[token]) throw Error('bad'); return tokens[token]; }});
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => new Promise(r => server.close(r)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (id, token, body) => fetch(base + '/api/automation/review/' + id, {method: 'POST',
    headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: JSON.stringify(body)});
  const good = {revision: a.revision, decision: 'publish', evidence: 'Checked the source and setup.'};
  for (const token of [null, 'bad', 'other', 'digest']) assert.equal((await post(a.id, token, good)).status, 401);
  // the reviewer account cannot read the digest's queue route either
  assert.equal((await fetch(base + '/api/automation/review-queue', {headers: {Authorization: 'Bearer reviewer'}})).status, 401);
  // a stale revision changes nothing
  assert.equal((await post(a.id, 'reviewer', {...good, revision: a.revision + 1})).status, 409);
  assert.equal((await store.get('submissions', a.id)).status, 'submitted');
  const res = await post(a.id, 'reviewer', good); assert.equal(res.status, 200);
  const row = await res.json(); assert.equal(row.status, 'published'); assert.ok(!row.ownerUid);
  assert.ok(await store.get('publicTools', a.id));
  const events = await store.list('reviewEvents', {limit: 10});
  assert.equal(events.length, 1); assert.equal(events[0].reviewerUid, 'automation:toolindex-reviewer');
  const rej = await post(b.id, 'reviewer', {revision: b.revision, decision: 'reject', evidence: 'Resells another company models.'});
  assert.equal(rej.status, 200); assert.equal((await store.get('submissions', b.id)).status, 'rejected');
  assert.ok(!(await store.get('publicTools', b.id)));
});

test('the reviewer account can fix fields of a waiting submission; it stays in the queue as a new revision', async t => {
  const store = new MemoryStore(); const api = domain(store, {listings: []}, origin);
  await api.saveProfile(alice, profile);
  const a = await api.saveTool(alice, {...tool, repository: 'https://example.org/docs?utm_source=toolindex'}); await api.submit(alice, a.id, a.revision);
  const draft = await api.saveTool(alice, {...tool, name: 'Draft only tool'});
  const tokens = {reviewer: {email: 'reviewer@project.iam.gserviceaccount.com', email_verified: true},
    digest: {email: 'digest@project.iam.gserviceaccount.com', email_verified: true}};
  const {app} = await createApp({store, auth: {}, origin, catalog: {listings: []}, mail: {flush: async () => {}},
    automationAccount: 'digest@project.iam.gserviceaccount.com', reviewerAccount: 'reviewer@project.iam.gserviceaccount.com',
    verifyAutomation: async token => { if (!tokens[token]) throw Error('bad'); return tokens[token]; }});
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => new Promise(r => server.close(r)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const edit = (id, token, body) => fetch(base + '/api/automation/review/' + id + '/edit', {method: 'POST',
    headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: JSON.stringify(body)});
  const fix = {revision: a.revision, changes: {repository: 'https://example.org/docs', openSource: true}, note: 'Removed the tracking parameter.'};
  for (const token of [null, 'bad', 'digest']) assert.equal((await edit(a.id, token, fix)).status, 401);
  assert.equal((await edit(a.id, 'reviewer', {...fix, revision: a.revision + 1})).status, 409);
  assert.equal((await edit(draft.id, 'reviewer', {...fix, revision: draft.revision})).status, 409);
  assert.equal((await edit(a.id, 'reviewer', {...fix, changes: {owner: 'me'}})).status, 400);
  assert.equal((await edit(a.id, 'reviewer', {...fix, changes: {repository: 'http://insecure.example/'}})).status, 400);
  assert.equal((await edit(a.id, 'reviewer', {...fix, note: ''})).status, 400);
  assert.equal((await store.get('submissions', a.id)).revision, a.revision);
  const res = await edit(a.id, 'reviewer', fix); assert.equal(res.status, 200);
  const row = await res.json(); assert.ok(!row.ownerUid);
  assert.equal(row.status, 'submitted'); assert.equal(row.revision, a.revision + 1);
  assert.equal(row.data.repository, 'https://example.org/docs'); assert.equal(row.data.openSource, true); assert.equal(row.data.name, tool.name);
  assert.match(row.reviewNote, /A reviewer edited repository, openSource: Removed the tracking parameter/);
  assert.equal((await store.get('submissionRevisions', a.id + '-r' + row.revision)).editedBy, 'automation:toolindex-reviewer');
  const [event] = await store.list('reviewEvents', {limit: 10}); assert.equal(event.decision, 'edit'); assert.deepEqual(event.fields, ['repository', 'openSource']);
  assert.ok(!(await store.get('publicTools', a.id)));
  // The edited revision is the one a reviewer approves next.
  assert.equal((await api.queue())[0].revision, row.revision);
});
