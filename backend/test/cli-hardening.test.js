// Failure cases for the ToolIndex CLI: redirects, token-file privacy, concurrent sign-ins,
// sign-in changes mid-command, stale locks, lost refresh answers, failed sign-out,
// the loopback callback, broken MCP answers and a failed submit after a saved draft.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { withLock } from '../../cli/lib/client.js';
import { fixture, origin, listing } from './cli-fixture.js';

const readConfig = env => JSON.parse(fs.readFileSync(env.TOOLINDEX_CONFIG, 'utf8'));
const record = env => readConfig(env).servers[env.TOOLINDEX_URL];
function setRecord(env, changes) {
  const c = readConfig(env); Object.assign(c.servers[env.TOOLINDEX_URL], changes);
  fs.writeFileSync(env.TOOLINDEX_CONFIG, JSON.stringify(c), {mode: 0o600});
}
const isRefresh = (url, opts) => String(url).endsWith('/token') && String(opts?.body || '').includes('grant_type=refresh_token');
const liveGrants = async store => (await store.list('oauthGrants', {limit: 50})).filter(g => !g.revoked).length;

async function signedIn(t) {
  const f = await fixture(t);
  assert.equal((await f.cli(['login'])).code, 0);
  assert.equal((await f.cli(['profile', 'set', '--handle', 'alice-cli', '--name', 'Alice'])).code, 0);
  return f;
}

test('redirects are never followed: tokens and drafts are not resent elsewhere', async t => {
  const {env, cli} = await signedIn(t);
  const seen = [];
  const fetchImpl = (url, opts = {}) => {
    seen.push(String(url)); assert.equal(opts.redirect, 'manual');
    if (isRefresh(url, opts) || String(url).endsWith('/mcp')) return Promise.resolve(new Response(null, {status: 307, headers: {location: 'https://evil.example/steal'}}));
    return fetch(url, opts);
  };
  let r = await cli(['list'], {fetchImpl});
  assert.notEqual(r.code, 0); assert.match(r.stderr, /unexpected redirect/);
  setRecord(env, {expiresAt: Date.now() - 1000});
  r = await cli(['list'], {fetchImpl});
  assert.equal(r.code, 3);
  assert.ok(!seen.some(u => u.includes('evil.example')));
});

test('login only opens ToolIndex’s own consent page', async t => {
  const {base, cli} = await fixture(t);
  for (const location of ['https://evil.example/authorize/consent/?request=x', base + '/account/?request=x', '/authorize/consent/?request=x&next=https://evil.example']) {
    let opened = false;
    const fetchImpl = (url, opts = {}) => String(url).includes('/authorize?')
      ? Promise.resolve(new Response(null, {status: 302, headers: {location}}))
      : fetch(url, opts);
    const r = await cli(['login'], {fetchImpl, browser: () => { opened = true; }});
    assert.equal(r.code, 1, location); assert.match(r.stderr, /unexpected sign-in page/); assert.equal(opened, false);
  }
});

test('the token file is private to its owner', async t => {
  const {env, cli} = await signedIn(t);
  if (process.platform === 'win32') {
    const acl = spawnSync('icacls', [env.TOOLINDEX_CONFIG], {encoding: 'utf8'}).stdout;
    assert.ok(!/\(I\)/.test(acl), 'no inherited ACL entries:\n' + acl);
    assert.equal(acl.split('\n').filter(l => /:\(/.test(l)).length, 1, 'only one account has access:\n' + acl);
  } else {
    assert.equal(fs.statSync(env.TOOLINDEX_CONFIG).mode & 0o777, 0o600);
    fs.chmodSync(env.TOOLINDEX_CONFIG, 0o644);
    let r = await cli(['list']); assert.equal(r.code, 1); assert.match(r.stderr, /other users can read it/);
    fs.chmodSync(env.TOOLINDEX_CONFIG, 0o600);
    const real = env.TOOLINDEX_CONFIG + '.real'; fs.renameSync(env.TOOLINDEX_CONFIG, real); fs.symlinkSync(real, env.TOOLINDEX_CONFIG);
    r = await cli(['list']); assert.equal(r.code, 1); assert.match(r.stderr, /symbolic link/);
  }
  // No temporary files are left behind.
  assert.deepEqual(fs.readdirSync(path.dirname(env.TOOLINDEX_CONFIG)).filter(f => f.endsWith('.tmp')), []);
});

test('concurrent first sign-ins never pair tokens with another sign-in’s client', async t => {
  const {store, env, cli} = await fixture(t);
  const [a, b] = await Promise.all([cli(['login']), cli(['login'])]);
  assert.equal(a.code, 0, a.stderr); assert.equal(b.code, 0, b.stderr);
  // The saved tokens work, also for a refresh, which checks the client id.
  setRecord(env, {expiresAt: Date.now() - 1000});
  assert.equal((await cli(['list'])).code, 0);
  assert.equal(await liveGrants(store), 1);
});

test('a command never retries as a different sign-in', async t => {
  const {env, cli} = await signedIn(t);
  setRecord(env, {accessToken: 'x'.repeat(43)});
  let refreshed = false;
  const fetchImpl = async (url, opts = {}) => {
    if (isRefresh(url, opts)) refreshed = true;
    const res = await fetch(url, opts);
    // Someone signs in as another account in another terminal while this command waits.
    if (String(url).endsWith('/mcp') && res.status === 401) setRecord(env, {generation: 'another-sign-in'});
    return res;
  };
  const r = await cli(['new', '--file', '-', '--json'], {fetchImpl, stdin: undefined, ...stdinJSON(listing)});
  assert.equal(r.code, 3); assert.match(r.json().error, /another terminal/);
  assert.equal(refreshed, false);
});

// Feeds JSON through `--file -` by pointing the command at a temporary file descriptor.
function stdinJSON(value) {
  const file = path.join(fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'ti-stdin-')), 'in.json');
  fs.writeFileSync(file, JSON.stringify(value));
  return {stdin: {fd: fs.openSync(file, 'r')}};
}

test('a stale lock is taken over by exactly one waiter at a time', async t => {
  const {dir} = await fixture(t);
  const file = path.join(dir, 'lock-test.json');
  fs.writeFileSync(file + '.lock', JSON.stringify({pid: 1, nonce: 'old', at: Date.now() - 120000}));
  let holders = 0, most = 0;
  await Promise.all([1, 2, 3, 4, 5].map(() => withLock(file, async () => {
    holders++; most = Math.max(most, holders);
    await new Promise(r => setTimeout(r, 30));
    holders--;
  })));
  assert.equal(most, 1);
  assert.ok(!fs.existsSync(file + '.lock'));
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.includes('.lock')), []);
});

test('a stale lock does not stop parallel commands from sharing one refresh', async t => {
  const {store, env, cli} = await signedIn(t);
  fs.writeFileSync(env.TOOLINDEX_CONFIG + '.lock', JSON.stringify({pid: 1, nonce: 'old', at: Date.now() - 120000}));
  setRecord(env, {expiresAt: Date.now() - 1000});
  const results = await Promise.all([1, 2, 3].map(() => cli(['list', '--json'])));
  for (const r of results) assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(await liveGrants(store), 1);
});

test('a lost refresh answer never leads to reusing the spent refresh token', async t => {
  const {store, env, cli} = await signedIn(t);
  setRecord(env, {expiresAt: Date.now() - 1000});
  let refreshes = 0;
  const lose = async (url, opts = {}) => {
    if (isRefresh(url, opts)) { refreshes++; await fetch(url, opts); throw new TypeError('fetch failed: timeout'); }
    return fetch(url, opts);
  };
  let r = await cli(['list'], {fetchImpl: lose});
  assert.equal(r.code, 3); assert.match(r.stderr, /interrupted/);
  r = await cli(['list'], {fetchImpl: lose});
  assert.equal(r.code, 3); assert.match(r.stderr, /interrupted/);
  assert.equal(refreshes, 1);
  // The rotated grant was never reused, so the server did not revoke it for reuse.
  assert.equal(await liveGrants(store), 1);
  // Signing in again revokes that dangling connection.
  assert.equal((await cli(['login'])).code, 0);
  assert.equal(await liveGrants(store), 1);
  assert.equal((await cli(['list'])).code, 0);
});

test('an outage answer from the token endpoint keeps the sign-in', async t => {
  const {env, cli} = await signedIn(t);
  setRecord(env, {expiresAt: Date.now() - 1000});
  const busy = (url, opts = {}) => isRefresh(url, opts)
    ? Promise.resolve(Response.json({error: 'server_error', error_description: 'Internal Server Error'}, {status: 500}))
    : fetch(url, opts);
  let r = await cli(['list'], {fetchImpl: busy});
  assert.equal(r.code, 1); assert.match(r.stderr, /try again/);
  assert.ok(!record(env).renewalInterrupted);
  r = await cli(['list']); assert.equal(r.code, 0, r.stderr);
});

test('logout keeps the sign-in when revocation fails, unless --force', async t => {
  const {store, env, cli} = await signedIn(t);
  const down = (url, opts = {}) => String(url).endsWith('/revoke') ? Promise.reject(new TypeError('fetch failed')) : fetch(url, opts);
  let r = await cli(['logout', '--json'], {fetchImpl: down});
  assert.equal(r.code, 1); assert.match(r.json().error, /kept/);
  assert.ok(record(env).refreshToken);
  assert.equal((await cli(['list'])).code, 0);
  r = await cli(['logout', '--force', '--json'], {fetchImpl: down});
  assert.equal(r.code, 0); assert.equal(r.json().revoked, false);
  assert.ok(!record(env).refreshToken);
  assert.equal(await liveGrants(store), 1);
});

test('the loopback callback rejects bad requests and answers only once', async t => {
  const {base, cli} = await fixture(t);
  const r = await cli(['login'], {browser: async url => {
    const res = await fetch(base + '/api/account/consent/' + new URL(url).searchParams.get('request'), {method: 'POST', headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'}, body: JSON.stringify({allow: true})});
    const redirect = new URL((await res.json()).redirect);
    // A malformed request line does not crash the CLI.
    const raw = await new Promise((resolve, reject) => {
      const s = net.connect(Number(redirect.port), '127.0.0.1', () => s.end('GET //%zz HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n'));
      let data = ''; s.on('data', d => data += d); s.on('end', () => resolve(data)); s.on('error', reject);
    });
    assert.match(raw, /^HTTP\/1\.1 400/);
    const page = await (await fetch(redirect)).text();
    assert.match(page, /Return to your terminal/); assert.doesNotMatch(page, /signed in/i);
    const again = await fetch(redirect).then(x => x.status, () => 'closed');
    assert.ok(again === 410 || again === 'closed');
  }});
  assert.equal(r.code, 0, r.stderr);
});

test('an unexpected MCP answer is an error, never success', async t => {
  const {cli} = await signedIn(t);
  for (const body of [{}, {jsonrpc: '2.0', id: 999, result: {content: [{type: 'text', text: 'null'}]}}, {jsonrpc: '2.0', id: 1, result: {content: [{type: 'text', text: '{"handle":1}'}]}}]) {
    const fetchImpl = (url, opts = {}) => String(url).endsWith('/mcp') ? Promise.resolve(Response.json(body)) : fetch(url, opts);
    const r = await cli(['whoami'], {fetchImpl});
    assert.equal(r.code, 1, JSON.stringify(body)); assert.match(r.stderr, /unexpected answer/);
  }
});

test('new --submit reports the saved draft when only the review request fails', async t => {
  const {cli, dir} = await signedIn(t);
  const file = path.join(dir, 'l.json'); fs.writeFileSync(file, JSON.stringify(listing));
  const failSubmit = (url, opts = {}) => String(url).endsWith('/mcp') && String(opts.body).includes('submit_tool_for_review')
    ? Promise.resolve(new Response('Service Unavailable', {status: 503})) : fetch(url, opts);
  let r = await cli(['new', '--file', file, '--submit', '--json'], {fetchImpl: failSubmit});
  assert.equal(r.code, 1);
  const e = r.json(); assert.equal(e.saved, true); assert.equal(e.submitted, false); assert.equal(e.revision, 1); assert.ok(e.id);
  r = await cli(['new', '--file', file, '--submit'], {fetchImpl: failSubmit});
  assert.match(r.stderr, /Saved draft .* \(revision 1\), but requesting review failed.*toolindex submit/);
  r = await cli(['submit', e.id, '--json']); assert.equal(r.code, 0); assert.equal(r.json().status, 'submitted');
});
