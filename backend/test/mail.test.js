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
