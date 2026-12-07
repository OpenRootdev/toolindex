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
const REQUEST_TIMEOUT = 20000;

export class CliError extends Error {
  // `notRun`: the server certainly did not carry out the requested change.
  constructor(message, code = 1, details = undefined, notRun = false) { super(message); this.code = code; this.details = details; this.notRun = notRun; }
}

const SIGN_IN_AGAIN = 'Run: toolindex login';
const INTERRUPTED = 'The last renewal of your sign-in may have reached ToolIndex without an answer, so the saved sign-in can no longer be used safely. ' + SIGN_IN_AGAIN;

// Turns a tool error into a short message; invalid input exits with code 2 like other usage errors.
// Only rejections that happen before anything changes (invalid input, a missing permission) count as
// certainly not carried out; any other tool error leaves the outcome unknown.
function toolError(message) {
  const text = String(message || 'Request failed');
  const invalid = /^MCP error -32602: Input validation error: Invalid arguments for tool \w+: /;
  if (invalid.test(text)) return new CliError(text.replace(invalid, 'Invalid fields: '), 2, undefined, true);
  if (text.startsWith('Invalid fields: ')) return new CliError(text, 2, undefined, true);
  if (text.startsWith('Permission required: ')) return new CliError(text, 1, undefined, true);
  return new CliError(text.replace(/^MCP error -?\d+: /, ''), 1);
}

export function normalizeServer(value) {
  let u;
  try { u = new URL(value || DEFAULT_SERVER); } catch { throw new CliError('Invalid server URL: ' + value, 2); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) throw new CliError('The server must use HTTPS (plain HTTP only on localhost).', 2);
  if (u.username || u.password) throw new CliError('The server URL must not contain credentials.', 2);
  return u.origin;
}

// ---------- private storage ----------

function defaultConfigDir(env) {
  const base = process.platform === 'win32'
    ? (env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'))
    : (env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'));
  return path.join(base, 'toolindex');
}

export function configPath(env = process.env) {
  return env.TOOLINDEX_CONFIG ? path.resolve(env.TOOLINDEX_CONFIG) : path.join(defaultConfigDir(env), 'config.json');
}

// Windows programs are run from System32 by absolute path, never looked up through PATH or the working folder.
export function system32(exe) {
  const file = path.join(process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows', 'System32', exe);
  if (!fs.existsSync(file)) throw new CliError('Cannot find ' + file + '.');
  return file;
}
const runSystem = (exe, args) => spawnSync(system32(exe), args, {encoding: 'utf8', windowsHide: true, shell: false});

// Any Windows SID string: S-1-<authority>-<subauthorities>, for example S-1-5-21-... for local and domain
// accounts and S-1-12-1-... for Microsoft Entra ID accounts.
export const isWindowsSid = s => /^S-1-\d+(-\d+)+$/.test(s);
let windowsSid;
function currentWindowsSid() {
  if (!windowsSid) {
    const r = runSystem('whoami.exe', ['/user', '/fo', 'csv', '/nh']);
    const sid = (r.stdout || '').trim().split(',').pop().replace(/"/g, '');
    if (r.status !== 0 || !isWindowsSid(sid)) throw new CliError('Cannot tell which Windows account is running the CLI.');
    windowsSid = sid;
  }
  return windowsSid;
}

// Who an ACL grants access to, read as SIDs from icacls' SDDL output (the same in every Windows language).
// Deny entries and inherit-only entries grant nothing on the object itself, so they are skipped.
export function windowsTrustees(target) {
  const out = path.join(os.tmpdir(), 'toolindex-acl-' + process.pid + '-' + randomBytes(6).toString('hex') + '.txt');
  try {
    const r = runSystem('icacls.exe', [target, '/save', out]);
    if (r.status !== 0) throw new CliError('Cannot read the permissions of ' + target + '.');
    return sddlTrustees(fs.readFileSync(out).toString('utf16le').replace(/^\uFEFF/, '').split(/\r?\n/)[1] || '');
  } finally { fs.rmSync(out, {force: true}); }
}
// The trustees an SDDL string's DACL allows on the object itself.
export function sddlTrustees(sddl) {
  // A plain scan, no backtracking: "D:" and its flags, then the "(...)" entries that follow it.
  const aces = [];
  let i = sddl.indexOf('D:');
  if (i < 0) return aces;
  i = sddl.indexOf('(', i);
  while (i >= 0 && sddl[i] === '(') {
    const end = sddl.indexOf(')', i);
    if (end < 0) break;
    aces.push(sddl.slice(i + 1, end).split(';'));
    i = end + 1;
  }
  return aces.filter(([type, flags = '']) => (type === 'A' || type === 'OA') && !flags.includes('IO')).map(f => f[5]);
}
// Besides you: the operating system, administrators (who can take any file anyway), and app-container
// SIDs, which never grant another account access on their own.
const TRUSTED = new Set(['SY', 'S-1-5-18', 'BA', 'S-1-5-32-544', 'AC', 'S-1-15-2-1']);
const foreignOn = target => windowsTrustees(target).filter(t => t !== currentWindowsSid() && !TRUSTED.has(t) && !/^S-1-15-[23]-/.test(t));
export const windowsForeign = target => foreignOn(target);
const windowsPrivate = target => windowsTrustees(target).includes(currentWindowsSid()) && foreignOn(target).length === 0;
const SDDL_SIDS = {WD: 'S-1-1-0', AU: 'S-1-5-11', BU: 'S-1-5-32-545', IU: 'S-1-5-4', NU: 'S-1-5-2', AN: 'S-1-5-7', PU: 'S-1-5-32-547', CO: 'S-1-3-0', OW: 'S-1-3-4', BG: 'S-1-5-32-546', RD: 'S-1-5-32-555'};

// Gives a folder full control for your account only (plus the trusted entries above), inherited by every
// file created in it, so files are private from the moment they exist.
function makeWindowsPrivate(dir) {
  runSystem('icacls.exe', [dir, '/inheritance:r', '/grant:r', '*' + currentWindowsSid() + ':(OI)(CI)F']);
  for (const t of foreignOn(dir)) runSystem('icacls.exe', [dir, '/remove:g', '*' + (SDDL_SIDS[t] || t)]);
  const left = foreignOn(dir);
  if (left.length || !windowsPrivate(dir)) throw new CliError('Could not make ' + dir + ' private to your Windows account' + (left.length ? ' (still open to ' + left.join(', ') + ')' : '') + '. Point TOOLINDEX_CONFIG to a folder in your user profile.');
}

// The folder must be private before any token is written: on Windows only your account may have access
// (files created in it inherit that), on macOS and Linux it must be yours and not writable by others.
// A folder the CLI creates, or its default folder, is made private; a folder you chose is only checked.
// (macOS extended ACLs are not checked: Node cannot read them without dependencies.)
// `verified` belongs to one client, so each command checks again (Windows checks are slow, so not on every read).
function preparePrivateDir(dir, {create, mayFix, verified}) {
  if (verified.has(dir)) return true;
  let existed = fs.existsSync(dir);
  if (!existed) { if (!create) return false; fs.mkdirSync(dir, {recursive: true, mode: 0o700}); }
  if (process.platform === 'win32') {
    if (!windowsPrivate(dir)) {
      if (existed && !mayFix) throw new CliError(`Refusing to keep tokens in ${dir}: other Windows accounts have access to it. Point TOOLINDEX_CONFIG to a new folder; the CLI creates it privately.`);
      makeWindowsPrivate(dir);
    }
  } else {
    const st = fs.statSync(dir), uid = process.getuid?.();
    if (uid !== undefined && st.uid !== uid) throw new CliError(`Refusing to use ${dir}: it is not owned by you.`);
    if (st.mode & 0o022) {
      if (existed && !mayFix) throw new CliError(`Refusing to use ${dir}: other users can write to it. Fix it with: chmod 700 "${dir}"`);
      fs.chmodSync(dir, 0o700);
    }
  }
  verified.add(dir);
  return true;
}

function checkFile(file, verified) {
  let st;
  try { st = fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (st.isSymbolicLink()) throw new CliError(`Refusing to use ${file}: it is a symbolic link.`);
  if (!st.isFile()) throw new CliError(`Refusing to use ${file}: it is not a regular file.`);
  if (process.platform === 'win32') {
    if (!verified.has(file) && !windowsPrivate(file)) throw new CliError(`Refusing to use ${file}: other Windows accounts can read it. Delete it and run toolindex login again.`);
    verified.add(file);
    return;
  }
  const uid = process.getuid?.();
  if (uid !== undefined && st.uid !== uid) throw new CliError(`Refusing to use ${file}: it is not owned by you.`);
  if (st.mode & 0o077) throw new CliError(`Refusing to use ${file}: other users can read it. Fix it with: chmod 600 "${file}"`);
}

// Flushes the folder so the rename survives a crash. Filesystems that cannot flush a folder say so with
// one of these codes; any other error is reported, so nothing is sent on top of an unsaved change.
const SYNC_UNSUPPORTED = new Set(['EINVAL', 'ENOTSUP', 'EOPNOTSUPP', 'EISDIR']);
export function syncDir(dir, {open = fs.openSync, fsync = fs.fsyncSync, close = fs.closeSync} = {}) {
  let d;
  try { d = open(dir, 'r'); fsync(d); }
  catch (e) { if (!SYNC_UNSUPPORTED.has(e.code)) throw new CliError('Cannot save ' + dir + ': ' + e.message); }
  finally { if (d !== undefined) try { close(d); } catch {} }
}

// On Windows a rename over a file fails for a moment while another process (another toolindex command,
// or a virus scanner) has it open, so it is retried briefly.
function renameInto(from, to) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; }
    catch (e) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || i >= 20) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 + i * 10);
    }
  }
}

function storage(env) {
  const file = configPath(env), dir = path.dirname(file);
  const mayFix = !env.TOOLINDEX_CONFIG || dir === defaultConfigDir(env);
  const verified = new Set();
  const prepare = create => preparePrivateDir(dir, {create, mayFix, verified});
  const read = () => {
    if (!prepare(false)) return {servers: {}};
    checkFile(file, verified);
    try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); return c && typeof c === 'object' && c.servers ? c : {servers: {}}; }
    catch (e) { if (e.code === 'ENOENT') return {servers: {}}; throw new CliError('Cannot read ' + file + ': ' + e.message); }
  };
  // Writes a new, exclusively created file in the private folder, flushes it, renames it into place
  // and (where the system allows) flushes the folder, so a crash keeps either the old or the new file.
  const write = config => {
    prepare(true);
    checkFile(file, verified);
    const tmp = file + '.' + process.pid + '.' + randomBytes(6).toString('hex') + '.tmp';
    let fd = fs.openSync(tmp, 'wx', 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(config, null, 2) + '\n');
      fs.fsyncSync(fd);
      fs.closeSync(fd); fd = null;
      renameInto(tmp, file);
    } catch (e) {
      if (fd !== null) try { fs.closeSync(fd); } catch {}
      fs.rmSync(tmp, {force: true});
      throw e;
    }
    if (process.platform !== 'win32') syncDir(dir);
    verified.add(file);
  };
  return {file, dir, read, write, prepare};
}

// ---------- lock ----------

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EAGAIN', 'EACCES']);

// A lock file created exclusively, holding its owner's pid, host and start time. It is never removed by
// another process: deciding that its owner is gone can race with a new owner. If a command crashed and
// left it behind, the wait ends after `waitFor` with a message naming the file to delete.
export async function withLock(file, fn, {waitFor = 30000} = {}) {
  const lock = file + '.lock';
  const mine = JSON.stringify({pid: process.pid, host: os.hostname(), nonce: randomBytes(12).toString('hex'), at: Date.now()});
  const deadline = Date.now() + waitFor;
  let delay = 25, lastError = null;
  for (;;) {
    try { fs.writeFileSync(lock, mine, {flag: 'wx', mode: 0o600}); break; }
    catch (e) {
      if (e.code === 'EEXIST') lastError = null;
      else if (RETRYABLE.has(e.code)) lastError = e;
      else throw new CliError('Cannot create the lock file ' + lock + ': ' + e.message);
    }
    if (Date.now() > deadline) throw new CliError(lastError ? `Cannot create the lock file ${lock}: ${lastError.message}` : lockedMessage(lock));
    await new Promise(r => setTimeout(r, delay + Math.random() * delay));
    delay = Math.min(delay * 2, 400);
  }
  try { return await fn(); }
  finally { try { if (fs.readFileSync(lock, 'utf8') === mine) fs.unlinkSync(lock); } catch {} }
}

function lockedMessage(lock) {
  let holder = '';
  try {
    const info = JSON.parse(fs.readFileSync(lock, 'utf8'));
    if (Number.isInteger(info.pid)) holder = ` (process ${info.pid}${info.host ? ' on ' + info.host : ''}, since ${new Date(info.at).toISOString()})`;
  } catch {}
  return `Another toolindex command is holding ${lock}${holder}. Wait for it to finish. If no other toolindex command is running, delete that file and try again.`;
}

// ---------- OAuth and MCP ----------

const b64url = buf => buf.toString('base64url');
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isProfile = v => isObject(v) && typeof v.handle === 'string' && typeof v.displayName === 'string' && typeof v.discoverable === 'boolean';
const isRow = v => isObject(v) && typeof v.id === 'string' && Number.isInteger(v.revision) && typeof v.status === 'string' && isObject(v.data);
// What each tool must return for the request that was sent; anything else is a broken answer, never success.
const RESULT_CHECKS = {
  get_my_profile: v => v === null || isProfile(v),
  update_profile: (v, a) => isProfile(v) && ['handle', 'discoverable'].every(k => a[k] === undefined || v[k] === a[k]),
  list_my_submissions: v => Array.isArray(v) && v.every(isRow),
  save_tool_draft: v => isRow(v) && v.status === 'draft' && v.revision === 1,
  update_tool_draft: (v, a) => isRow(v) && v.id === a.id && v.revision === a.revision + 1 && v.status === 'draft',
  submit_tool_for_review: (v, a) => isRow(v) && v.id === a.id && v.revision === a.revision && v.status === 'submitted',
  withdraw_tool: (v, a) => isRow(v) && v.id === a.id && v.status === 'withdrawn',
  search_tools: v => isObject(v) && Array.isArray(v.tools)
};

// Errors where the request certainly never reached the server.
const NOT_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EAI_NONAME', 'EHOSTUNREACH', 'ENETUNREACH', 'EADDRNOTAVAIL', 'UND_ERR_CONNECT_TIMEOUT',
  'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'ERR_TLS_CERT_ALTNAME_INVALID']);
const neverSent = e => NOT_SENT.has(e?.cause?.code || e?.code);

async function readJSON(res) {
  const text = await res.text();
  try { return text ? JSON.parse(text) : {}; } catch { return {error: 'invalid_response', error_description: text.slice(0, 200), notJSON: true}; }
}

export function openBrowser(url) {
  try {
    const [cmd, args] = process.platform === 'win32' ? [system32('rundll32.exe'), ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin' ? ['/usr/bin/open', [url]] : ['xdg-open', [url]];
    const child = spawn(cmd, args, {stdio: 'ignore', detached: true, shell: false}); child.on('error', () => {}); child.unref();
  } catch {}
}

const newGeneration = () => randomBytes(12).toString('hex');

export function createClient({server, env = process.env, fetchImpl: rawFetch = fetch} = {}) {
  const base = normalizeServer(server || env.TOOLINDEX_URL);
  const store = storage(env), file = store.file;
  // Redirects are never followed: a 307/308 would resend tokens, codes or private drafts to wherever it points.
  async function send(url, options = {}, {allowRedirect = false} = {}) {
    const res = await rawFetch(url, {signal: AbortSignal.timeout(REQUEST_TIMEOUT), ...options, redirect: 'manual'});
    if (!allowRedirect && (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)))
      throw new CliError('ToolIndex answered ' + new URL(url).pathname + ' with an unexpected redirect. Nothing was sent onward.');
    return res;
  }
  const entry = () => store.read().servers[base] || {};
  // The lock lives next to the tokens, in the same private folder.
  const locked = fn => { store.prepare(true); return withLock(file, fn); };
  const update = changes => {
    const config = store.read();
    const next = {...(config.servers[base] || {}), ...changes};
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    config.servers[base] = next; store.write(config); return next;
  };
  const SIGNED_OUT = {accessToken: undefined, refreshToken: undefined, expiresAt: undefined, scope: undefined, generation: undefined, renewalInterrupted: undefined};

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
  async function login({browser = openBrowser, onUrl = () => {}, timeoutMs = 300000, scopes = SCOPES} = {}) {
    // Check (or prepare) the private folder before anything is fetched.
    store.prepare(true);
    entry();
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
      if (!t.ok || typeof tokens.access_token !== 'string' || typeof tokens.refresh_token !== 'string') throw new CliError('Sign-in failed: ' + (tokens.error_description || tokens.error || t.status));
      // The client id and its tokens are written together, as one new sign-in.
      const generation = newGeneration();
      const previous = await locked(async () => {
        const old = entry();
        update({...SIGNED_OUT, clientId, resource: res0, generation, ...tokenFields(tokens)});
        return old;
      });
      // Later calls on this client use the new sign-in.
      pinned = generation;
      // Signing in again replaces this computer's earlier connection, so revoke it rather than leave it live.
      const outcome = {server: base, scope: tokens.scope};
      if ((previous.refreshToken || previous.accessToken) && !(previous.clientId && await revoke(previous.clientId, previous.refreshToken || previous.accessToken)))
        outcome.warning = `Your earlier sign-in on this computer could not be revoked and may still be active. Remove the older "ToolIndex CLI" entry under Connections at ${base}/account/.`;
      return outcome;
    } finally { clearTimeout(timer); listener.close(); listener.closeAllConnections?.(); }
  }

  const tokenFields = tokens => ({accessToken: tokens.access_token, refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000, scope: tokens.scope});

  // One command works with one sign-in: the first request pins it, and every later request
  // (and any renewal) stops if you signed in or out elsewhere in the meantime. login() and logout()
  // on this client move the pin to their result, so a library caller can keep using the client.
  let pinned = null;
  const changed = () => new CliError('You signed in or out in another terminal while this command ran. Nothing more was sent; run the command again.', 3, undefined, true);

  // Refreshes under the lock, after re-reading the file.
  async function refresh(staleAccessToken) {
    return locked(async () => {
      const e = entry();
      if (e.generation !== pinned) throw changed();
      if (!e.refreshToken || !e.clientId) throw new CliError('Not signed in. ' + SIGN_IN_AGAIN, 3, undefined, true);
      if (e.renewalInterrupted) throw new CliError(INTERRUPTED, 3, undefined, true);
      if (e.accessToken && e.accessToken !== staleAccessToken && e.expiresAt - 60000 > Date.now()) return e.accessToken;
      // Mark the renewal before sending: if ToolIndex rotated the token but the answer is lost,
      // the old refresh token must never be sent again.
      update({renewalInterrupted: true});
      let res;
      try {
        res = await send(base + '/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
          body: new URLSearchParams({grant_type: 'refresh_token', client_id: e.clientId, refresh_token: e.refreshToken, ...(e.resource ? {resource: e.resource} : {})})});
      } catch (err) {
        if (neverSent(err)) {
          update({renewalInterrupted: undefined});
          throw new CliError('Cannot reach ToolIndex (' + (err.cause?.code || err.code) + '). Your sign-in is kept; try again when you are online.', 1, undefined, true);
        }
        throw new CliError(INTERRUPTED, 3, undefined, true);
      }
      let tokens;
      try { tokens = JSON.parse(await res.text()); } catch { throw new CliError(INTERRUPTED, 3, undefined, true); }
      if (!isObject(tokens)) throw new CliError(INTERRUPTED, 3, undefined, true);
      const filled = v => typeof v === 'string' && v.length > 0;
      // Only a complete pair with a new refresh token proves the rotation finished.
      if (res.ok && filled(tokens.access_token) && filled(tokens.refresh_token) && tokens.refresh_token !== e.refreshToken)
        return update({renewalInterrupted: undefined, ...tokenFields(tokens)}).accessToken;
      // An access token alone can be used, but the marker stays: whether the refresh token rotated is unknown.
      if (res.ok && filled(tokens.access_token))
        return update({accessToken: tokens.access_token, expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000}).accessToken;
      // OAuth error answers count only with the status RFC 6749 gives them; a 5xx proves nothing.
      const oauthError = res.status === 400 || res.status === 401;
      if (oauthError && ['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(tokens.error)) {
        update({accessToken: undefined, refreshToken: undefined, expiresAt: undefined, renewalInterrupted: undefined});
        throw new CliError('Your sign-in has expired or was revoked. ' + SIGN_IN_AGAIN, 3, undefined, true);
      }
      // Rate limits and request errors are answered before the token is looked at: nothing rotated.
      if (res.status === 429 || (res.status === 400 && ['invalid_request', 'unsupported_grant_type', 'invalid_scope'].includes(tokens.error))) {
        update({renewalInterrupted: undefined});
        throw new CliError('Could not renew your sign-in (HTTP ' + res.status + '). Your sign-in is kept; please try again shortly.', 1, undefined, true);
      }
      throw new CliError(INTERRUPTED, 3, undefined, true);
    });
  }

  async function accessToken() {
    const e = entry();
    if (pinned === null) pinned = e.generation;
    else if (e.generation !== pinned) throw changed();
    if (!e.accessToken && !e.refreshToken) throw new CliError('Not signed in. ' + SIGN_IN_AGAIN, 3, undefined, true);
    if (e.accessToken && e.expiresAt - 60000 > Date.now()) return e.accessToken;
    return refresh(e.accessToken);
  }

  let rpcId = 0;
  // Calls one ToolIndex MCP tool and returns its parsed, checked JSON result.
  async function call(name, args = {}) {
    let token = await accessToken();
    for (let attempt = 0; ; attempt++) {
      const id = ++rpcId;
      const res = await send(base + '/mcp', {method: 'POST', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream'},
        body: JSON.stringify({jsonrpc: '2.0', id, method: 'tools/call', params: {name, arguments: args}})});
      // A 401 or 429 is answered before any tool runs, so retrying once with a renewed token is safe.
      if (res.status === 401 && attempt === 0) { token = await refresh(token); continue; }
      if (res.status === 401) throw new CliError('Your sign-in was not accepted. ' + SIGN_IN_AGAIN, 3, undefined, true);
      if (res.status === 429) throw new CliError('Too many requests. Please wait a minute and try again.', 1, undefined, true);
      const body = await readJSON(res);
      if (!res.ok) throw new CliError('ToolIndex returned HTTP ' + res.status + ': ' + (body.error?.message || body.message || body.error || ''));
      const broken = () => new CliError('ToolIndex sent an unexpected answer to ' + name + '. Check what happened with: toolindex list');
      if (!isObject(body) || body.jsonrpc !== '2.0' || body.id !== id || ('result' in body) === ('error' in body)) throw broken();
      if (body.error) throw toolError(body.error.message);
      if (!isObject(body.result) || !Array.isArray(body.result.content)) throw broken();
      const text = body.result.content.find(c => c?.type === 'text')?.text;
      if (body.result.isError) throw toolError(text);
      if (typeof text !== 'string') throw broken();
      let value;
      try { value = JSON.parse(text); } catch { throw broken(); }
      if (!(RESULT_CHECKS[name] || (v => v !== undefined))(value, args)) throw broken();
      return value;
    }
  }

  // True when the server answered the revocation request. (Per RFC 7009 it answers 200 for unknown tokens too.)
  async function revoke(clientId, token) {
    try {
      const res = await send(base + '/revoke', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({client_id: clientId, token})});
      return res.status === 200;
    } catch { return false; }
  }

  // Revokes and forgets the sign-in under the lock, so a newer sign-in saved meanwhile is never erased.
  // If the server does not confirm, the sign-in is kept (so the command can be retried) unless `force`.
  async function logout({force = false} = {}) {
    return locked(async () => {
      const e = entry();
      if (!e.accessToken && !e.refreshToken) return {server: base, signedIn: false, wasSignedIn: false, serverConfirmed: false};
      const serverConfirmed = Boolean(e.clientId) && await revoke(e.clientId, e.refreshToken || e.accessToken);
      if (!serverConfirmed && !force) throw new CliError('Could not reach ToolIndex to sign out, so this sign-in is kept here. Try again later, or run "toolindex logout --force" to forget it on this computer and then remove "ToolIndex CLI" under Connections in your account.');
      update(SIGNED_OUT);
      pinned = undefined;
      return {server: base, signedIn: false, wasSignedIn: true, serverConfirmed};
    });
  }

  return {server: base, configFile: file, login, logout, call, entry};
}
