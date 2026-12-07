// Failure cases for the ToolIndex CLI: redirects, token-file privacy, concurrent sign-ins, sign-in changes
// mid-command, the lock across separate processes, lost or failed renewals, sign-out, the loopback callback,
// broken MCP answers and a failed submit after a saved draft.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { windowsForeign, windowsTrustees } from '../../cli/lib/client.js';
import { fixture, origin, listing } from './cli-fixture.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientModule = pathToFileURL(path.resolve(here, '../../cli/lib/client.js')).href;
const bin = path.resolve(here, '../../cli/bin/toolindex.js');
const readConfig = env => JSON.parse(fs.readFileSync(env.TOOLINDEX_CONFIG, 'utf8'));
const record = env => readConfig(env).servers[env.TOOLINDEX_URL];
// Edits the saved record the way another CLI process would (through a fresh file, renamed into place).
function setRecord(env, changes) {
  const c = readConfig(env); Object.assign(c.servers[env.TOOLINDEX_URL], changes);
  const tmp = env.TOOLINDEX_CONFIG + '.test.tmp'; fs.writeFileSync(tmp, JSON.stringify(c), {mode: 0o600}); fs.renameSync(tmp, env.TOOLINDEX_CONFIG);
}
const isRefresh = (url, opts) => String(url).endsWith('/token') && String(opts?.body || '').includes('grant_type=refresh_token');
const isTool = (url, opts, name) => String(url).endsWith('/mcp') && String(opts?.body || '').includes('"name":"' + name + '"');
const liveGrants = async store => (await store.list('oauthGrants', {limit: 50})).filter(g => !g.revoked).length;
// Runs a separate Node process without blocking this one (the test server runs in this process).
const runNode = (args, env = process.env) => new Promise(resolve => {
  const p = spawn(process.execPath, args, {env, windowsHide: true});
  let out = '', err = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
  p.on('close', code => resolve({code, out, err}));
});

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

test('tokens are kept in a private folder and file, checked before use', async t => {
  const {env, dir, cli} = await signedIn(t);
  const folder = path.dirname(env.TOOLINDEX_CONFIG);
  if (process.platform === 'win32') {
    const me = spawnSync(path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {encoding: 'utf8'}).stdout.trim().split(',').pop().replace(/"/g, '');
    for (const target of [folder, env.TOOLINDEX_CONFIG]) {
      assert.deepEqual(windowsForeign(target), [], target);
      assert.ok(windowsTrustees(target).includes(me), target);
    }
    // A folder you chose that other accounts can open is refused, not changed.
    const shared = path.join(dir, 'shared'); fs.mkdirSync(shared);
    spawnSync(path.join(process.env.SystemRoot, 'System32', 'icacls.exe'), [shared, '/grant', '*S-1-5-32-545:(OI)(CI)R']);
    const r = await cli(['login'], {env: {...env, TOOLINDEX_CONFIG: path.join(shared, 'config.json')}});
    assert.equal(r.code, 1); assert.match(r.stderr, /other Windows accounts have access/);
  } else {
    assert.equal(fs.statSync(folder).mode & 0o777, 0o700);
    assert.equal(fs.statSync(env.TOOLINDEX_CONFIG).mode & 0o777, 0o600);
    fs.chmodSync(env.TOOLINDEX_CONFIG, 0o644);
    let r = await cli(['list']); assert.equal(r.code, 1); assert.match(r.stderr, /other users can read it/);
    fs.chmodSync(env.TOOLINDEX_CONFIG, 0o600);
    const real = env.TOOLINDEX_CONFIG + '.real'; fs.renameSync(env.TOOLINDEX_CONFIG, real); fs.symlinkSync(real, env.TOOLINDEX_CONFIG);
    r = await cli(['list']); assert.equal(r.code, 1); assert.match(r.stderr, /symbolic link/);
    fs.rmSync(env.TOOLINDEX_CONFIG); fs.renameSync(real, env.TOOLINDEX_CONFIG);
    fs.chmodSync(folder, 0o777);
    r = await cli(['list']); assert.equal(r.code, 1); assert.match(r.stderr, /other users can write/);
    fs.chmodSync(folder, 0o700);
  }
  // No temporary files are left behind.
  assert.deepEqual(fs.readdirSync(folder).filter(f => f.endsWith('.tmp')), []);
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
  const {env, cli, dir} = await signedIn(t);
  setRecord(env, {accessToken: 'x'.repeat(43)});
  let refreshed = false;
  const fetchImpl = async (url, opts = {}) => {
    if (isRefresh(url, opts)) refreshed = true;
    const res = await fetch(url, opts);
    // Someone signs in as another account in another terminal while this command waits.
    if (String(url).endsWith('/mcp') && res.status === 401) setRecord(env, {generation: 'another-sign-in'});
    return res;
  };
  const file = path.join(dir, 'l.json'); fs.writeFileSync(file, JSON.stringify(listing));
  const r = await cli(['new', '--file', file, '--json'], {fetchImpl});
  assert.equal(r.code, 3); assert.match(r.json().error, /another terminal/);
  assert.equal(refreshed, false);
});

test('a command with several requests stays with the sign-in it started with', async t => {
  const {env, cli} = await signedIn(t);
  let wrote = false;
  const fetchImpl = async (url, opts = {}) => {
    if (isTool(url, opts, 'update_profile')) wrote = true;
    const res = await fetch(url, opts);
    if (isTool(url, opts, 'get_my_profile')) setRecord(env, {generation: 'another-sign-in'});
    return res;
  };
  const r = await cli(['profile', 'set', '--bio', 'Changed'], {fetchImpl});
  assert.equal(r.code, 3); assert.match(r.stderr, /another terminal/);
  assert.equal(wrote, false);
});

// The lock is tested with separate Node processes, since one process cannot interleave file calls.
function lockWorker(dir) {
  const file = path.join(dir, 'worker.mjs');
  fs.writeFileSync(file, `import fs from 'node:fs';
import { withLock } from ${JSON.stringify(clientModule)};
const [target, log, waitFor] = process.argv.slice(2);
try {
  await withLock(target, async () => {
    fs.appendFileSync(log, 'S ' + process.pid + '\\n');
    await new Promise(r => setTimeout(r, 40));
    fs.appendFileSync(log, 'E ' + process.pid + '\\n');
  }, {waitFor: Number(waitFor)});
} catch (e) { console.error(e.message); process.exit(5); }
`);
  return file;
}
function assertSerial(log, count) {
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(lines.length, count * 2);
  for (let i = 0; i < lines.length; i += 2) {
    const [s, e] = [lines[i].split(' '), lines[i + 1].split(' ')];
    assert.equal(s[0], 'S'); assert.equal(e[0], 'E'); assert.equal(s[1], e[1], 'held by one process at a time:\n' + lines.join('\n'));
  }
}

test('the lock lets one process in at a time, across separate processes', async t => {
  const {dir} = await fixture(t);
  const worker = lockWorker(dir), target = path.join(dir, 'locked.json'), log = path.join(dir, 'log.txt');
  const results = await Promise.all(Array.from({length: 6}, () => runNode([worker, target, log, '20000'])));
  for (const r of results) assert.equal(r.code, 0, r.err);
  assertSerial(log, 6);
  assert.ok(!fs.existsSync(target + '.lock'));
});

test('a lock left by a process that died is taken over; a live holder’s lock is not', async t => {
  const {dir} = await fixture(t);
  const worker = lockWorker(dir), target = path.join(dir, 'locked.json'), log = path.join(dir, 'log.txt');
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  fs.writeFileSync(target + '.lock', JSON.stringify({pid: dead, host: os.hostname(), nonce: 'old', at: Date.now() - 60000}));
  const results = await Promise.all(Array.from({length: 4}, () => runNode([worker, target, log, '20000'])));
  for (const r of results) assert.equal(r.code, 0, r.err);
  assertSerial(log, 4);
  // This test process is alive: even an old lock it holds is respected until the waiter gives up.
  fs.writeFileSync(target + '.lock', JSON.stringify({pid: process.pid, host: os.hostname(), nonce: 'mine', at: Date.now() - 60000}));
  const blocked = await runNode([worker, target, log, '700']);
  assert.equal(blocked.code, 5); assert.match(blocked.err, /Another toolindex command is holding/);
  assert.ok(fs.existsSync(target + '.lock'));
});

test('separate CLI processes share one renewal and keep the connection', async t => {
  const {store, env} = await signedIn(t);
  setRecord(env, {expiresAt: Date.now() - 1000});
  const results = await Promise.all(Array.from({length: 4}, () => runNode([bin, 'list', '--json'], {...process.env, ...env})));
  for (const r of results) assert.equal(r.code, 0, r.out + r.err);
  assert.equal(await liveGrants(store), 1);
  assert.ok(!record(env).renewalInterrupted);
});

test('a lost renewal answer never leads to reusing the spent refresh token', async t => {
  const {store, env, cli} = await signedIn(t);
  setRecord(env, {expiresAt: Date.now() - 1000});
  let refreshes = 0;
  const lose = async (url, opts = {}) => {
    if (isRefresh(url, opts)) { refreshes++; await fetch(url, opts); throw new TypeError('fetch failed', {cause: {code: 'ECONNRESET'}}); }
    return fetch(url, opts);
  };
  let r = await cli(['list'], {fetchImpl: lose});
  assert.equal(r.code, 3); assert.match(r.stderr, /can no longer be used safely/);
  r = await cli(['list'], {fetchImpl: lose});
  assert.equal(r.code, 3); assert.match(r.stderr, /can no longer be used safely/);
  assert.equal(refreshes, 1);
  // The rotated grant was never reused, so the server did not revoke it for reuse.
  assert.equal(await liveGrants(store), 1);
  // Signing in again revokes that dangling connection.
  assert.equal((await cli(['login'])).code, 0);
  assert.equal(await liveGrants(store), 1);
  assert.equal((await cli(['list'])).code, 0);
});

test('a renewal that never left this computer keeps the sign-in', async t => {
  const {env, cli} = await signedIn(t);
  setRecord(env, {expiresAt: Date.now() - 1000});
  const offline = (url, opts = {}) => isRefresh(url, opts) ? Promise.reject(new TypeError('fetch failed', {cause: {code: 'ECONNREFUSED'}})) : fetch(url, opts);
  const r = await cli(['list'], {fetchImpl: offline});
  assert.equal(r.code, 1); assert.match(r.stderr, /Cannot reach ToolIndex \(ECONNREFUSED\)/);
  assert.ok(!record(env).renewalInterrupted);
  assert.equal((await cli(['list'])).code, 0);
});

test('only certain answers clear the renewal marker', async t => {
  const {env, cli} = await signedIn(t);
  const answer = response => (url, opts = {}) => isRefresh(url, opts) ? Promise.resolve(response()) : fetch(url, opts);
  // A rate limit is answered before the token is looked at: the sign-in is kept.
  setRecord(env, {expiresAt: Date.now() - 1000});
  let r = await cli(['list'], {fetchImpl: answer(() => Response.json({error: 'too_many_requests'}, {status: 429}))});
  assert.equal(r.code, 1); assert.match(r.stderr, /sign-in is kept/); assert.ok(!record(env).renewalInterrupted);
  // A server error may come after the rotation: the marker stays.
  r = await cli(['list'], {fetchImpl: answer(() => Response.json({error: 'server_error'}, {status: 500}))});
  assert.equal(r.code, 3); assert.equal(record(env).renewalInterrupted, true);
});

test('an answer without a new refresh token does not clear the renewal marker', async t => {
  const {env, cli} = await signedIn(t);
  setRecord(env, {expiresAt: Date.now() - 1000});
  const old = record(env).refreshToken;
  const accessOnly = async (url, opts = {}) => {
    if (!isRefresh(url, opts)) return fetch(url, opts);
    const body = await (await fetch(url, opts)).json(); delete body.refresh_token;
    return Response.json(body);
  };
  assert.equal((await cli(['list'], {fetchImpl: accessOnly})).code, 0);
  assert.equal(record(env).renewalInterrupted, true); assert.equal(record(env).refreshToken, old);
  setRecord(env, {expiresAt: Date.now() - 1000});
  const r = await cli(['list']); assert.equal(r.code, 3); assert.match(r.stderr, /toolindex login/);
});

test('logout keeps the sign-in when ToolIndex cannot be reached, unless --force', async t => {
  const {store, env, cli} = await signedIn(t);
  const down = (url, opts = {}) => String(url).endsWith('/revoke') ? Promise.reject(new TypeError('fetch failed')) : fetch(url, opts);
  let r = await cli(['logout', '--json'], {fetchImpl: down});
  assert.equal(r.code, 1); assert.match(r.json().error, /kept/);
  assert.ok(record(env).refreshToken);
  assert.equal((await cli(['list'])).code, 0);
  r = await cli(['logout', '--force'], {fetchImpl: down});
  assert.equal(r.code, 0); assert.match(r.stdout, /on this computer only/);
  assert.ok(!record(env).refreshToken);
  assert.equal(await liveGrants(store), 1);
  r = await cli(['logout']); assert.equal(r.code, 0); assert.match(r.stdout, /not signed in/);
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

test('a tool answer for another listing, revision or state is not taken as success', async t => {
  const {cli, dir} = await signedIn(t);
  const file = path.join(dir, 'l.json'); fs.writeFileSync(file, JSON.stringify(listing));
  const rewrite = (name, change) => async (url, opts = {}) => {
    const res = await fetch(url, opts);
    if (!isTool(url, opts, name)) return res;
    const body = await res.json(); const value = JSON.parse(body.result.content[0].text);
    body.result.content[0].text = JSON.stringify({...value, ...change});
    return Response.json(body);
  };
  for (const change of [{status: 'draft'}, {id: 'someone-else-1'}, {revision: 7}]) {
    const draft = (await cli(['new', '--file', file, '--json'])).json();
    const r = await cli(['submit', draft.id], {fetchImpl: rewrite('submit_tool_for_review', change)});
    assert.equal(r.code, 1, JSON.stringify(change)); assert.match(r.stderr, /unexpected answer/);
  }
});

test('new --submit says whether the review request went through when it fails', async t => {
  const {base, cli, dir} = await signedIn(t);
  const file = path.join(dir, 'l.json'); fs.writeFileSync(file, JSON.stringify(listing));
  const failSubmit = status => (url, opts = {}) => isTool(url, opts, 'submit_tool_for_review')
    ? Promise.resolve(new Response('Busy', {status})) : fetch(url, opts);
  // A 503 may come from anywhere on the way: the outcome is unknown.
  let r = await cli(['new', '--file', file, '--submit', '--json'], {fetchImpl: failSubmit(503)});
  assert.equal(r.code, 1);
  let e = r.json(); assert.equal(e.saved, true); assert.equal(e.submitted, 'unknown'); assert.equal(e.revision, 1);
  assert.equal(e.retry, `toolindex submit ${e.id} --revision 1 --server ${base}`); assert.equal(e.check, `toolindex status ${e.id} --server ${base}`);
  r = await cli(['new', '--file', file, '--submit'], {fetchImpl: failSubmit(503)});
  assert.match(r.stderr, /unknown whether the review request went through.*toolindex status .* --server /);
  // A rate limit is answered before the tool runs: certainly not submitted.
  r = await cli(['new', '--file', file, '--submit', '--json'], {fetchImpl: failSubmit(429)});
  e = r.json(); assert.equal(e.submitted, false); assert.match(e.error, /was not accepted/);
  r = await cli(['submit', e.id, '--revision', '1', '--json']); assert.equal(r.code, 0); assert.equal(r.json().status, 'submitted');
});
