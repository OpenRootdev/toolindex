// ToolIndex CLI client: OAuth sign-in (loopback redirect + PKCE) and calls to the ToolIndex MCP endpoint.
// No dependencies. The CLI is an ordinary public OAuth client of https://toolindex.org, so it gets exactly
// the same scopes and checks as any MCP client: it can save, submit and withdraw your own listings, never approve them.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_SERVER = 'https://toolindex.org';
export const SCOPES = ['tools:read', 'tools:write', 'profile:write'];
const REDIRECT_PATH = '/callback';
const REQUEST_TIMEOUT = 20000;   // every request gives up well before a lock counts as stale
const LOCK_STALE_AFTER = 60000;

export class CliError extends Error {
  constructor(message, code = 1, details = undefined) { super(message); this.code = code; this.details = details; }
}

const SIGN_IN_AGAIN = 'Run: toolindex login';
const INTERRUPTED = 'The last renewal of your sign-in was interrupted, so the saved sign-in can no longer be used safely. ' + SIGN_IN_AGAIN;

// Turns a tool error into a short message; invalid input exits with code 2 like other usage errors.
function toolError(message) {
  const text = String(message || 'Request failed');
  const invalid = /^MCP error -32602: Input validation error: Invalid arguments for tool \w+: /;
  if (invalid.test(text)) return new CliError(text.replace(invalid, 'Invalid fields: '), 2);
  if (text.startsWith('Invalid fields: ')) return new CliError(text, 2);
  return new CliError(text.replace(/^MCP error -?\d+: /, ''));
}

export function normalizeServer(value) {
  let u;
  try { u = new URL(value || DEFAULT_SERVER); } catch { throw new CliError('Invalid server URL: ' + value, 2); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) throw new CliError('The server must use HTTPS (plain HTTP only on localhost).', 2);
  if (u.username || u.password) throw new CliError('The server URL must not contain credentials.', 2);
  return u.origin;
}

// ---------- config file ----------

export function configPath(env = process.env) {
  if (env.TOOLINDEX_CONFIG) return path.resolve(env.TOOLINDEX_CONFIG);
  const base = process.platform === 'win32'
    ? (env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'))
    : (env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'));
  return path.join(base, 'toolindex', 'config.json');
}

// On macOS and Linux the token file must be a regular file you own, readable by nobody else,
// in a folder nobody else can write to. (Windows uses ACLs instead: see restrictAcl.)
export function checkPrivate(file) {
  if (process.platform === 'win32') return;
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const dir = path.dirname(file);
  let d;
  try { d = fs.statSync(dir); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (uid !== null && d.uid !== uid && d.uid !== 0) throw new CliError(`Refusing to use ${dir}: it is not owned by you.`);
  if (d.mode & 0o022) throw new CliError(`Refusing to use ${dir}: other users can write to it. Fix it with: chmod 700 "${dir}"`);
  let st;
  try { st = fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (st.isSymbolicLink()) throw new CliError(`Refusing to use ${file}: it is a symbolic link.`);
  if (!st.isFile()) throw new CliError(`Refusing to use ${file}: it is not a regular file.`);
  if (uid !== null && st.uid !== uid) throw new CliError(`Refusing to use ${file}: it is not owned by you.`);
  if (st.mode & 0o077) throw new CliError(`Refusing to use ${file}: other users can read it. Fix it with: chmod 600 "${file}"`);
}

// On Windows the Unix file mode does nothing, so give the file an explicit ACL: no inherited
// entries, full control for the current user only.
function restrictAcl(file) {
  const user = os.userInfo().username;
  const domain = process.env.USERDOMAIN;
  for (const who of domain ? [domain + '\\' + user, user] : [user]) {
    const r = spawnSync('icacls', [file, '/inheritance:r', '/grant:r', who + ':F'], {stdio: 'ignore', windowsHide: true});
    if (r.status === 0) return;
  }
  throw new CliError('Could not make ' + file + ' private to your Windows account (icacls failed). Nothing was saved.');
}

export function readConfig(file) {
  checkPrivate(file);
  try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); return c && typeof c === 'object' && c.servers ? c : {servers: {}}; }
  catch (e) { if (e.code === 'ENOENT') return {servers: {}}; throw new CliError('Cannot read ' + file + ': ' + e.message); }
}

// Writes a new, exclusively created private file, then renames it over the old one.
export function writeConfig(file, config) {
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  checkPrivate(file);
  const tmp = file + '.' + process.pid + '.' + randomBytes(6).toString('hex') + '.tmp';
  let fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    if (process.platform === 'win32') restrictAcl(tmp);
    else fs.fchmodSync(fd, 0o600);
    fs.writeFileSync(fd, JSON.stringify(config, null, 2) + '\n');
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = null;
    fs.renameSync(tmp, file);
  } catch (e) {
    if (fd !== null) try { fs.closeSync(fd); } catch {}
    fs.rmSync(tmp, {force: true});
    throw e;
  }
}

// A lock file so two CLI processes never refresh, sign in or sign out at the same moment
// (a reused refresh token revokes the whole grant on the server). The lock holds a nonce:
// it is created atomically with its content, released only by its owner, and a stale lock
// is taken over by renaming it first, so two waiters can never both remove it.
export async function withLock(file, fn, {staleAfter = LOCK_STALE_AFTER, waitFor = 30000} = {}) {
  const lock = file + '.lock';
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  const nonce = randomBytes(12).toString('hex');
  const mine = lock + '.' + nonce;
  const readLock = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
  const create = () => {
    fs.writeFileSync(mine, JSON.stringify({pid: process.pid, nonce, at: Date.now()}), {flag: 'wx', mode: 0o600});
    try { fs.linkSync(mine, lock); }
    catch (e) {
      if (e.code === 'EEXIST') throw e;
      // No hard links on this file system: fall back to an exclusive create.
      fs.writeFileSync(lock, fs.readFileSync(mine), {flag: 'wx', mode: 0o600});
    } finally { fs.rmSync(mine, {force: true}); }
  };
  const start = Date.now();
  for (;;) {
    try { create(); break; }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const held = readLock(lock);
      let age = held?.at ? Date.now() - held.at : null;
      if (age === null) { try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { continue; } }
      if (age > staleAfter) {
        const grave = lock + '.stale.' + nonce;
        try { fs.renameSync(lock, grave); } catch { continue; }
        const taken = readLock(grave);
        // If the lock was replaced between reading and renaming, it is someone's live lock: put it back.
        if (held && taken?.nonce !== held.nonce) { try { fs.linkSync(grave, lock); } catch {} }
        fs.rmSync(grave, {force: true});
        continue;
      }
      if (Date.now() - start > waitFor) throw new CliError('Another toolindex command is holding ' + lock + '. Try again, or delete that file if no other command is running.');
      await new Promise(r => setTimeout(r, 50 + Math.random() * 150));
    }
  }
  try { return await fn(); }
  finally { if (readLock(lock)?.nonce === nonce) fs.rmSync(lock, {force: true}); }
}

// ---------- OAuth ----------

const b64url = buf => buf.toString('base64url');
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isRow = v => isObject(v) && typeof v.id === 'string' && Number.isInteger(v.revision) && typeof v.status === 'string';
// What each tool must return; anything else is treated as a broken response, never as success.
const RESULT_SHAPES = {
  get_my_profile: v => v === null || (isObject(v) && typeof v.handle === 'string'),
  update_profile: v => isObject(v) && typeof v.handle === 'string',
  list_my_submissions: v => Array.isArray(v) && v.every(isRow),
  save_tool_draft: isRow, update_tool_draft: isRow, submit_tool_for_review: isRow, withdraw_tool: isRow,
  search_tools: v => isObject(v) && Array.isArray(v.tools)
};

async function readJSON(res) {
  const text = await res.text();
  try { return text ? JSON.parse(text) : {}; } catch { return {error: 'invalid_response', error_description: text.slice(0, 200), notJSON: true}; }
}

export function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { const child = spawn(cmd, args, {stdio: 'ignore', detached: true}); child.on('error', () => {}); child.unref(); } catch {}
}

const newGeneration = () => randomBytes(12).toString('hex');

export function createClient({server, env = process.env, fetchImpl: rawFetch = fetch} = {}) {
  const base = normalizeServer(server || env.TOOLINDEX_URL);
  // Redirects are never followed: a 307/308 would resend tokens, codes or private drafts to wherever it points.
  async function send(url, options = {}, {allowRedirect = false} = {}) {
    const res = await rawFetch(url, {signal: AbortSignal.timeout(REQUEST_TIMEOUT), ...options, redirect: 'manual'});
    if (!allowRedirect && (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)))
      throw new CliError('ToolIndex answered ' + new URL(url).pathname + ' with an unexpected redirect. Nothing was sent onward.');
    return res;
  }
  const file = configPath(env);
  const entry = () => readConfig(file).servers[base] || {};
  const update = changes => {
    const config = readConfig(file);
    const next = {...(config.servers[base] || {}), ...changes};
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    config.servers[base] = next; writeConfig(file, config); return next;
  };
  const SIGNED_OUT = {accessToken: undefined, refreshToken: undefined, expiresAt: undefined, scope: undefined, generation: undefined, renewalInterrupted: undefined};
  const windowsCustomPath = process.platform === 'win32' && env.TOOLINDEX_CONFIG &&
    !path.resolve(env.TOOLINDEX_CONFIG).toLowerCase().startsWith(os.homedir().toLowerCase() + path.sep);

  // The resource the tokens are bound to, as the server advertises it.
  async function resource() {
    const res = await send(base + '/.well-known/oauth-protected-resource/mcp');
    if (!res.ok) throw new CliError('Cannot reach ' + base + ' (HTTP ' + res.status + ').');
    const body = await readJSON(res);
    if (typeof body.resource !== 'string') throw new CliError('The server did not describe its MCP resource.');
    return body.resource;
  }

  // Registers the CLI as a public client. The id is kept only in memory until a sign-in succeeds.
  async function register() {
    const res = await send(base + '/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
      client_name: 'ToolIndex CLI', redirect_uris: ['http://127.0.0.1' + REDIRECT_PATH], token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPES.join(' ')
    })});
    const body = await readJSON(res);
    if (!res.ok || typeof body.client_id !== 'string') throw new CliError('Could not register the CLI with ' + base + ': ' + (body.error_description || body.error || res.status));
    return body.client_id;
  }

  // Signs in through the browser: a one-time listener on 127.0.0.1 receives the authorization code.
  async function login({browser = openBrowser, onUrl = () => {}, onWarning = () => {}, timeoutMs = 300000, scopes = SCOPES} = {}) {
    if (windowsCustomPath) onWarning('TOOLINDEX_CONFIG points outside your user profile. The token file gets an ACL for your account only, but check who can manage that folder.');
    checkPrivate(file);
    const res0 = await resource();
    const verifier = b64url(randomBytes(32)), challenge = b64url(createHash('sha256').update(verifier).digest());
    const state = b64url(randomBytes(16));
    let finish, settled = false;
    const result = new Promise((resolve, reject) => { finish = {resolve, reject}; });
    result.catch(() => {});
    const listener = createServer((req, res) => {
      const page = (status, title, text) => { res.writeHead(status, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}); res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui;margin:3rem"><h1>${title}</h1><p>${text}</p></body>`); };
      let u;
      try { u = new URL(req.url, 'http://127.0.0.1'); } catch { page(400, 'Bad request', 'This address is not valid.'); return; }
      if (u.pathname !== REDIRECT_PATH) { res.writeHead(404).end(); return; }
      if (settled) { page(410, 'Already answered', 'Return to your terminal.'); return; }
      if (u.searchParams.get('state') !== state) { page(400, 'Sign-in failed', 'This response does not match the sign-in you started. Run toolindex login again.'); return; }
      settled = true;
      page(200, 'Return to your terminal', 'The ToolIndex CLI received your answer. Your terminal shows whether the sign-in finished. You can close this tab.');
      listener.close();
      if (u.searchParams.get('error')) finish.reject(new CliError('Sign-in was cancelled: ' + u.searchParams.get('error')));
      else if (!u.searchParams.get('code')) finish.reject(new CliError('No authorization code was returned.'));
      else finish.resolve(u.searchParams.get('code'));
    });
    await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
    const redirectUri = 'http://127.0.0.1:' + listener.address().port + REDIRECT_PATH;
    const timer = setTimeout(() => finish.reject(new CliError('Sign-in timed out. Run toolindex login again.')), timeoutMs);
    try {
      let clientId = entry().clientId || await register(), consentUrl;
      for (let attempt = 0; attempt < 2; attempt++) {
        const params = new URLSearchParams({client_id: clientId, redirect_uri: redirectUri, response_type: 'code', code_challenge: challenge,
          code_challenge_method: 'S256', scope: scopes.join(' '), resource: res0, state});
        const r = await send(base + '/authorize?' + params, {}, {allowRedirect: true});
        if (r.status >= 300 && r.status < 400) { consentUrl = r.headers.get('location'); break; }
        const body = await readJSON(r);
        if (attempt === 0 && (body.error === 'invalid_client' || /client/i.test(body.error_description || ''))) { clientId = await register(); continue; }
        throw new CliError('The server refused the sign-in request: ' + (body.error_description || body.error || r.status));
      }
      // Only ever open ToolIndex's own consent page.
      let target;
      try { target = new URL(consentUrl, base); } catch { target = null; }
      if (!target || target.origin !== base || target.pathname !== '/authorize/consent/' || [...target.searchParams.keys()].join() !== 'request' || target.hash)
        throw new CliError('The server sent an unexpected sign-in page. Not opening it.');
      onUrl(target.href);
      await browser(target.href);
      const code = await result;
      const t = await send(base + '/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({grant_type: 'authorization_code', client_id: clientId, code, code_verifier: verifier, redirect_uri: redirectUri, resource: res0})});
      const tokens = await readJSON(t);
      if (!t.ok || typeof tokens.access_token !== 'string') throw new CliError('Sign-in failed: ' + (tokens.error_description || tokens.error || t.status));
      // The client id and its tokens are written together, as one new sign-in.
      const previous = await withLock(file, async () => {
        const old = entry();
        update({...SIGNED_OUT, clientId, resource: res0, generation: newGeneration(), ...tokenFields(tokens)});
        return old;
      });
      // Signing in again replaces this computer's earlier connection, so revoke it rather than leave it live.
      if (previous.refreshToken && previous.clientId) await revoke(previous.clientId, previous.refreshToken);
      return {server: base, scope: tokens.scope};
    } finally { clearTimeout(timer); listener.close(); listener.closeAllConnections?.(); }
  }

  const tokenFields = tokens => ({accessToken: tokens.access_token, ...(tokens.refresh_token ? {refreshToken: tokens.refresh_token} : {}),
    expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000, scope: tokens.scope});

  function usable(e) {
    if (!e.accessToken && !e.refreshToken) throw new CliError('Not signed in. ' + SIGN_IN_AGAIN, 3);
    if (e.renewalInterrupted) throw new CliError(INTERRUPTED, 3);
  }

  // Refreshes under the lock, after re-reading the file. It only continues the sign-in this command
  // started with (`generation`): if you signed in or out elsewhere meanwhile, it stops.
  async function refresh(staleAccessToken, generation) {
    return withLock(file, async () => {
      const e = entry();
      if (e.generation !== generation) throw new CliError('You signed in or out in another terminal while this command ran. Nothing was retried; run the command again.', 3);
      usable(e);
      if (!e.refreshToken || !e.clientId) throw new CliError('Not signed in. ' + SIGN_IN_AGAIN, 3);
      if (e.accessToken && e.accessToken !== staleAccessToken && e.expiresAt - 60000 > Date.now()) return e.accessToken;
      // Mark the renewal first: if the answer is lost after the server rotated the token,
      // the old refresh token must never be sent again.
      update({renewalInterrupted: true});
      let res, tokens;
      try {
        res = await send(base + '/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
          body: new URLSearchParams({grant_type: 'refresh_token', client_id: e.clientId, refresh_token: e.refreshToken, ...(e.resource ? {resource: e.resource} : {})})});
        tokens = await readJSON(res);
      } catch { throw new CliError(INTERRUPTED, 3); }
      if (res.ok && typeof tokens.access_token === 'string') return update({renewalInterrupted: undefined, ...tokenFields(tokens)}).accessToken;
      if (['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(tokens.error)) {
        update({accessToken: undefined, refreshToken: undefined, expiresAt: undefined, renewalInterrupted: undefined});
        throw new CliError('Your sign-in has expired or was revoked. ' + SIGN_IN_AGAIN, 3);
      }
      // An OAuth error answer means the server did not rotate the token: keep the sign-in.
      if (!tokens.notJSON && typeof tokens.error === 'string') {
        update({renewalInterrupted: undefined});
        throw new CliError('Could not renew your sign-in (HTTP ' + res.status + '). Please try again shortly.');
      }
      throw new CliError(INTERRUPTED, 3);
    });
  }

  // The renewal marker is only checked under the lock (in refresh): outside it, another command
  // may be renewing right now. A still-valid access token is safe to use either way.
  async function accessToken() {
    const e = entry();
    if (!e.accessToken && !e.refreshToken) throw new CliError('Not signed in. ' + SIGN_IN_AGAIN, 3);
    if (e.accessToken && e.expiresAt - 60000 > Date.now()) return {token: e.accessToken, generation: e.generation};
    return {token: await refresh(e.accessToken, e.generation), generation: e.generation};
  }

  let rpcId = 0;
  // Calls one ToolIndex MCP tool and returns its parsed, checked JSON result.
  async function call(name, args = {}) {
    let {token, generation} = await accessToken();
    for (let attempt = 0; ; attempt++) {
      const id = ++rpcId;
      const res = await send(base + '/mcp', {method: 'POST', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream'},
        body: JSON.stringify({jsonrpc: '2.0', id, method: 'tools/call', params: {name, arguments: args}})});
      // A 401 is answered before any tool runs, so retrying once with a renewed token is safe.
      if (res.status === 401 && attempt === 0) { token = await refresh(token, generation); continue; }
      if (res.status === 401) throw new CliError('Your sign-in was not accepted. ' + SIGN_IN_AGAIN, 3);
      if (res.status === 429) throw new CliError('Too many requests. Please wait a minute and try again.');
      const body = await readJSON(res);
      if (!res.ok) throw new CliError('ToolIndex returned HTTP ' + res.status + ': ' + (body.error?.message || body.message || body.error || ''));
      const broken = () => new CliError('ToolIndex sent an unexpected answer to ' + name + '. Nothing is known to have changed; check with: toolindex list');
      if (!isObject(body) || body.jsonrpc !== '2.0' || body.id !== id || ('result' in body) === ('error' in body)) throw broken();
      if (body.error) throw toolError(body.error.message);
      if (!isObject(body.result) || !Array.isArray(body.result.content)) throw broken();
      const text = body.result.content.find(c => c?.type === 'text')?.text;
      if (body.result.isError) throw toolError(text);
      if (typeof text !== 'string') throw broken();
      let value;
      try { value = JSON.parse(text); } catch { throw broken(); }
      if (!(RESULT_SHAPES[name] || (v => v !== undefined))(value)) throw broken();
      return value;
    }
  }

  // True only when the server confirmed the revocation.
  async function revoke(clientId, token) {
    try {
      const res = await send(base + '/revoke', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({client_id: clientId, token})});
      return res.status === 200;
    } catch { return false; }
  }

  // Revokes and forgets the sign-in under the lock, so a newer sign-in saved meanwhile is never erased.
  // If the server cannot confirm, the sign-in is kept (so the command can be retried) unless `force`.
  async function logout({force = false} = {}) {
    return withLock(file, async () => {
      const e = entry();
      if (!e.accessToken && !e.refreshToken) return {server: base, signedIn: false, revoked: false};
      const revoked = Boolean(e.clientId) && await revoke(e.clientId, e.refreshToken || e.accessToken);
      if (!revoked && !force) throw new CliError('Could not reach ToolIndex to revoke this sign-in, so it is kept here. Try again later, or run "toolindex logout --force" to forget it on this computer and then remove "ToolIndex CLI" under Connections in your account.');
      update(SIGNED_OUT);
      return {server: base, signedIn: true, revoked};
    });
  }

  return {server: base, configFile: file, login, logout, call, entry};
}
