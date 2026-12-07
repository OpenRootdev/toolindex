// ToolIndex CLI client: OAuth sign-in (loopback redirect + PKCE) and calls to the ToolIndex MCP endpoint.
// No dependencies. The CLI is an ordinary public OAuth client of https://toolindex.org, so it gets exactly
// the same scopes and checks as any MCP client: it can save, submit and withdraw your own listings, never approve them.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_SERVER = 'https://toolindex.org';
export const SCOPES = ['tools:read', 'tools:write', 'profile:write'];
const REDIRECT_PATH = '/callback';

export class CliError extends Error {
  constructor(message, code = 1) { super(message); this.code = code; }
}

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
  if (env.TOOLINDEX_CONFIG) return env.TOOLINDEX_CONFIG;
  const base = process.platform === 'win32'
    ? (env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'))
    : (env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'));
  return path.join(base, 'toolindex', 'config.json');
}

export function readConfig(file) {
  try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); return c && typeof c === 'object' && c.servers ? c : {servers: {}}; }
  catch (e) { if (e.code === 'ENOENT') return {servers: {}}; throw new CliError('Cannot read ' + file + ': ' + e.message); }
}

// Writes to a temporary file with owner-only permissions, then renames it over the old one.
export function writeConfig(file, config) {
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  const tmp = file + '.' + process.pid + '.' + randomBytes(4).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2) + '\n', {mode: 0o600});
  try { fs.chmodSync(tmp, 0o600); } catch {}
  fs.renameSync(tmp, file);
}

// A simple lock file so two CLI processes never refresh the same token at once
// (a reused refresh token revokes the whole grant on the server).
async function withLock(file, fn) {
  const lock = file + '.lock';
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  const start = Date.now();
  for (;;) {
    try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); break; }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 30000) { fs.rmSync(lock, {force: true}); continue; } } catch {}
      if (Date.now() - start > 20000) throw new CliError('Another toolindex command is holding ' + lock + '. Try again, or delete that file if no other command is running.');
      await new Promise(r => setTimeout(r, 100 + Math.random() * 150));
    }
  }
  try { return await fn(); } finally { fs.rmSync(lock, {force: true}); }
}

// ---------- OAuth ----------

const b64url = buf => buf.toString('base64url');

async function readJSON(res) {
  const text = await res.text();
  try { return text ? JSON.parse(text) : {}; } catch { return {error: 'invalid_response', error_description: text.slice(0, 200)}; }
}

export function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { const child = spawn(cmd, args, {stdio: 'ignore', detached: true}); child.on('error', () => {}); child.unref(); } catch {}
}

export function createClient({server, env = process.env, fetchImpl: rawFetch = fetch} = {}) {
  // Every request gives up well before a stale lock (30 s) could be taken over by another process.
  const fetchImpl = (url, options = {}) => rawFetch(url, {signal: AbortSignal.timeout(20000), ...options});
  const base = normalizeServer(server || env.TOOLINDEX_URL);
  const file = configPath(env);
  const entry = () => readConfig(file).servers[base] || {};
  const update = changes => {
    const config = readConfig(file);
    const next = {...(config.servers[base] || {}), ...changes};
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    config.servers[base] = next; writeConfig(file, config); return next;
  };

  // The resource the tokens are bound to, as the server advertises it.
  async function resource() {
    const res = await fetchImpl(base + '/.well-known/oauth-protected-resource/mcp');
    if (!res.ok) throw new CliError('Cannot reach ' + base + ' (HTTP ' + res.status + ').');
    const body = await readJSON(res);
    if (typeof body.resource !== 'string') throw new CliError('The server did not describe its MCP resource.');
    return body.resource;
  }

  async function register() {
    const res = await fetchImpl(base + '/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
      client_name: 'ToolIndex CLI', redirect_uris: ['http://127.0.0.1' + REDIRECT_PATH], token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPES.join(' ')
    })});
    const body = await readJSON(res);
    if (!res.ok || !body.client_id) throw new CliError('Could not register the CLI with ' + base + ': ' + (body.error_description || body.error || res.status));
    update({clientId: body.client_id}); return body.client_id;
  }

  // Signs in through the browser: a one-time listener on 127.0.0.1 receives the authorization code.
  async function login({browser = openBrowser, onUrl = () => {}, timeoutMs = 300000, scopes = SCOPES} = {}) {
    const res0 = await resource();
    const verifier = b64url(randomBytes(32)), challenge = b64url(createHash('sha256').update(verifier).digest());
    const state = b64url(randomBytes(16));
    let finish;
    const result = new Promise((resolve, reject) => { finish = {resolve, reject}; });
    result.catch(() => {});
    const listener = createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== REDIRECT_PATH) { res.writeHead(404).end(); return; }
      const page = (title, text) => { res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}); res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui;margin:3rem"><h1>${title}</h1><p>${text}</p></body>`); };
      if (u.searchParams.get('state') !== state) { page('Sign-in failed', 'This response does not match the sign-in you started. Run toolindex login again.'); return; }
      if (u.searchParams.get('error')) { page('Access not granted', 'You can close this tab.'); finish.reject(new CliError('Sign-in was cancelled: ' + u.searchParams.get('error'))); return; }
      const code = u.searchParams.get('code');
      if (!code) { page('Sign-in failed', 'No authorization code was returned.'); finish.reject(new CliError('No authorization code was returned.')); return; }
      page('ToolIndex CLI is signed in', 'You can close this tab and return to your terminal.');
      finish.resolve(code);
    });
    await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
    const redirectUri = 'http://127.0.0.1:' + listener.address().port + REDIRECT_PATH;
    const timer = setTimeout(() => finish.reject(new CliError('Sign-in timed out. Run toolindex login again.')), timeoutMs);
    try {
      let clientId = entry().clientId || await register(), consentUrl;
      for (let attempt = 0; attempt < 2; attempt++) {
        const params = new URLSearchParams({client_id: clientId, redirect_uri: redirectUri, response_type: 'code', code_challenge: challenge,
          code_challenge_method: 'S256', scope: scopes.join(' '), resource: res0, state});
        const r = await fetchImpl(base + '/authorize?' + params, {redirect: 'manual'});
        if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { consentUrl = new URL(r.headers.get('location'), base).href; break; }
        const body = await readJSON(r);
        if (attempt === 0 && (body.error === 'invalid_client' || /client/i.test(body.error_description || ''))) { clientId = await register(); continue; }
        throw new CliError('The server refused the sign-in request: ' + (body.error_description || body.error || r.status));
      }
      if (new URL(consentUrl).origin !== base) throw new CliError('Unexpected sign-in page: ' + consentUrl);
      onUrl(consentUrl);
      await browser(consentUrl);
      const code = await result;
      const t = await fetchImpl(base + '/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({grant_type: 'authorization_code', client_id: clientId, code, code_verifier: verifier, redirect_uri: redirectUri, resource: res0})});
      const tokens = await readJSON(t);
      if (!t.ok || !tokens.access_token) throw new CliError('Sign-in failed: ' + (tokens.error_description || tokens.error || t.status));
      const previous = await withLock(file, async () => { const old = entry(); save(tokens, res0); return old; });
      // Signing in again replaces this computer's earlier connection, so revoke it rather than leave it live.
      if (previous.refreshToken && previous.clientId) await revoke(previous.clientId, previous.refreshToken);
      return {server: base, scope: tokens.scope};
    } finally { clearTimeout(timer); listener.close(); listener.closeAllConnections?.(); }
  }

  function save(tokens, res0) {
    return update({accessToken: tokens.access_token, refreshToken: tokens.refresh_token || entry().refreshToken,
      expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000, scope: tokens.scope, resource: res0 || entry().resource});
  }

  // Refreshes under the lock, after re-reading the file: another process may already have refreshed.
  async function refresh(staleAccessToken) {
    return withLock(file, async () => {
      const e = entry();
      if (!e.refreshToken || !e.clientId) throw new CliError('Not signed in. Run: toolindex login', 3);
      if (e.accessToken && e.accessToken !== staleAccessToken && e.expiresAt - 60000 > Date.now()) return e.accessToken;
      const res = await fetchImpl(base + '/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({grant_type: 'refresh_token', client_id: e.clientId, refresh_token: e.refreshToken, ...(e.resource ? {resource: e.resource} : {})})});
      const tokens = await readJSON(res);
      if (!res.ok || !tokens.access_token) {
        // Forget the sign-in only when the server says it is no longer valid; keep it on rate limits or outages.
        if (['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(tokens.error)) {
          update({accessToken: undefined, refreshToken: undefined, expiresAt: undefined});
          throw new CliError('Your sign-in has expired or was revoked. Run: toolindex login', 3);
        }
        throw new CliError('Could not renew your sign-in (HTTP ' + res.status + '). Please try again shortly.');
      }
      return save(tokens).accessToken;
    });
  }

  async function accessToken() {
    const e = entry();
    if (!e.accessToken && !e.refreshToken) throw new CliError('Not signed in. Run: toolindex login', 3);
    if (e.accessToken && e.expiresAt - 60000 > Date.now()) return e.accessToken;
    return refresh(e.accessToken);
  }

  let rpcId = 0;
  // Calls one ToolIndex MCP tool and returns its parsed JSON result.
  async function call(name, args = {}) {
    let token = await accessToken();
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(base + '/mcp', {method: 'POST', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream'},
        body: JSON.stringify({jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: {name, arguments: args}})});
      if (res.status === 401 && attempt === 0) { token = await refresh(token); continue; }
      if (res.status === 401) throw new CliError('Your sign-in was not accepted. Run: toolindex login', 3);
      if (res.status === 429) throw new CliError('Too many requests. Please wait a minute and try again.');
      const body = await readJSON(res);
      if (!res.ok) throw new CliError('ToolIndex returned HTTP ' + res.status + ': ' + (body.error?.message || body.message || body.error || ''));
      if (body.error) throw toolError(body.error.message);
      const text = body.result?.content?.find(c => c.type === 'text')?.text ?? '';
      if (body.result?.isError) throw toolError(text);
      try { return text ? JSON.parse(text) : null; } catch { return text; }
    }
  }

  async function revoke(clientId, token) {
    try {
      const res = await fetchImpl(base + '/revoke', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({client_id: clientId, token})});
      return res.ok;
    } catch { return false; }
  }

  async function logout() {
    const e = entry();
    const revoked = Boolean(e.clientId && (e.refreshToken || e.accessToken)) && await revoke(e.clientId, e.refreshToken || e.accessToken);
    await withLock(file, async () => update({accessToken: undefined, refreshToken: undefined, expiresAt: undefined, scope: undefined}));
    return {server: base, revoked, signedIn: Boolean(e.accessToken || e.refreshToken)};
  }

  return {server: base, configFile: file, login, logout, call, entry};
}
