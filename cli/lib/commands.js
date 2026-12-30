// Command-line front end for the ToolIndex client. `run` takes argv and returns an exit code,
// so it can be tested without spawning a process.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { createClient, CliError, openBrowser } from './client.js';

export const VERSION = '0.3.0';
export const TYPES = ['Skill', 'MCP server', 'CLI', 'API', 'Library', 'Plugin', 'Workflow', 'Harness', 'Other'];
export const CATEGORIES = ['Creative', '3D & Blender', 'Coding', 'Research', 'Data', 'Operations', 'Other'];
// Fields of a website submission (the backend's toolSchema), and the flag for each.
export const TOOL_FIELDS = {name: 'name', summary: 'summary', type: 'type', category: 'category', language: 'language', repository: 'repository',
  version: 'version', license: 'license', installation: 'installation', 'manual-setup': 'manualSetup', pricing: 'pricing',
  'image-url': 'imageUrl', 'image-alt': 'imageAlt', 'image-source': 'imageSource'};
const TOOL_KEYS = [...Object.values(TOOL_FIELDS), 'openSource', 'media'];
const PROFILE_KEYS = ['handle', 'displayName', 'bio', 'website', 'avatar', 'discoverable', 'title', 'showEmblem'];

export const TEMPLATE = {
  name: 'My tool',
  summary: 'One or two sentences: the job it does for an agent or a person.',
  type: 'CLI',
  category: 'Coding',
  language: 'TypeScript',
  repository: 'https://github.com/you/my-tool',
  version: '1.0.0',
  license: 'MIT',
  openSource: true,
  installation: 'npm install -g my-tool\nThen run: my-tool --help',
  manualSetup: 'None',
  pricing: 'Free',
  imageUrl: '', imageAlt: '', imageSource: '',
  media: []
};

const HELP = `toolindex ${VERSION}: discover, submit and manage ToolIndex tools from a terminal.

Usage: toolindex <command> [options]

Discover (no sign-in needed, low-token agent output)
  facets                      List counts by type, category, open source and top topics
  search [words] [filters]    Search & filter published tools (single fast server query)
                              --type <mcp,cli,skill,...>  --category <coding,data,3d,ops,...>
                              --language <rust,python,cpp,...>
                              --topic <word>  --open-source | --closed-source  --awarded
                              --has-media  --since <YYYY-MM-DD>  --days <n>
                              --sort <relevance|popular|recent|name>
                              --limit <1-100>  --after <id>  --fields <id,name,summary,url,...>
                              --tsv (minimal tokens)  --json [--compact]  --full
  show <id> [--json] [--full] Show install commands, setup, pricing, license and review date

Account
  login [--no-browser]        Sign in through your browser (OAuth, no tokens to copy)
  logout [--force]            Revoke this computer's sign-in and forget it
                              (--force forgets it even if ToolIndex can't be reached)
  whoami                      Show who you are signed in as
  profile                     Show your creator profile
  profile set [fields]        Create or edit it: --handle --name --bio --website
                              --avatar --title --public|--private, or --file profile.json

Listings
  template                    Print an example listing JSON to fill in
  new [fields] [--submit]     Save a new private draft (alias: draft)
  edit <id> [fields] [--submit]
                              Change a draft or listing you own; saved as a new draft
  submit <id>                 Request human review of the latest saved revision
  list                        Your drafts, pending and published listings (alias: status)
  status <id>                 One listing, with review feedback
  withdraw <id> [--yes]       Withdraw a listing and remove it from the public site

Listing fields (or --file listing.json, "-" for stdin; flags override the file)
  --name --summary --type --category --language --repository --version --license
  --open-source | --closed-source   Whether the code that does the work is open source
  --installation --manual-setup --pricing --image-url --image-alt --image-source
  Types: ${TYPES.join(', ')}
  Categories: ${CATEGORIES.join(', ')}

Options
  --json                      Machine-readable JSON output for agents
  --compact                   Minified single-line JSON (with --json)
  --tsv                       Tab-separated minimal-token rows (for search)
  --server <url>              ToolIndex server (default https://toolindex.org, or TOOLINDEX_URL)
  -h, --help                  Show this help
  -V                          Print the CLI version

Only a human reviewer can publish a listing. The CLI cannot approve anything.
Docs: https://toolindex.org/developers/#cli`;

const fieldOptions = Object.fromEntries(Object.keys(TOOL_FIELDS).map(k => [k, {type: 'string'}]));
const OPTIONS = {
  json: {type: 'boolean'}, compact: {type: 'boolean'}, full: {type: 'boolean'}, tsv: {type: 'boolean'},
  server: {type: 'string'}, help: {type: 'boolean', short: 'h'}, V: {type: 'boolean', short: 'V'},
  'no-browser': {type: 'boolean'}, file: {type: 'string', short: 'f'}, submit: {type: 'boolean'}, yes: {type: 'boolean', short: 'y'}, force: {type: 'boolean'},
  limit: {type: 'string'}, after: {type: 'string'}, revision: {type: 'string'},
  topic: {type: 'string'}, sort: {type: 'string'}, fields: {type: 'string'}, since: {type: 'string'}, days: {type: 'string'},
  awarded: {type: 'boolean'}, 'has-media': {type: 'boolean'},
  handle: {type: 'string'}, bio: {type: 'string'}, website: {type: 'string'}, avatar: {type: 'string'}, title: {type: 'string'},
  public: {type: 'boolean'}, private: {type: 'boolean'}, 'open-source': {type: 'boolean'}, 'closed-source': {type: 'boolean'},
  ...fieldOptions
};

function readInput(file, stdin) {
  let text;
  try { text = file === '-' ? fs.readFileSync(stdin?.fd ?? 0, 'utf8') : fs.readFileSync(file, 'utf8'); }
  catch (e) { throw new CliError('Cannot read ' + file + ': ' + e.message, 2); }
  try { return JSON.parse(text); } catch (e) { throw new CliError(file + ' is not valid JSON: ' + e.message, 2); }
}

function pick(object, keys) { return Object.fromEntries(keys.filter(k => object?.[k] !== undefined).map(k => [k, object[k]])); }

function matchEnum(value, list, label) {
  const hit = list.find(v => v.toLowerCase() === String(value).trim().toLowerCase());
  if (!hit) throw new CliError(`Unknown ${label} "${value}". Use one of: ${list.join(', ')}`, 2);
  return hit;
}

// Listing fields from --file and flags. Unknown keys are refused here with a clear hint.
export function toolInput(values, stdin) {
  let data = {};
  if (values.file) {
    const raw = readInput(values.file, stdin);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new CliError('The listing file must hold one JSON object.', 2);
    if ('schema_version' in raw || 'distribution' in raw) throw new CliError('That looks like a GitHub pull-request listing (data/listings/*.json). The CLI uses the website format instead: run "toolindex template" to see it.', 2);
    const unknown = Object.keys(raw).filter(k => !TOOL_KEYS.includes(k));
    if (unknown.length) throw new CliError('Unknown fields in ' + values.file + ': ' + unknown.join(', ') + '. Allowed: ' + TOOL_KEYS.join(', '), 2);
    data = raw;
  }
  for (const [flag, key] of Object.entries(TOOL_FIELDS)) if (values[flag] !== undefined) data[key] = values[flag];
  if (data.installation !== undefined && Array.isArray(data.installation)) data.installation = data.installation.join('\n');
  if (values['open-source'] && values['closed-source']) throw new CliError('Choose --open-source or --closed-source, not both.', 2);
  if (values['open-source']) data.openSource = true;
  if (values['closed-source']) data.openSource = false;
  if (data.openSource !== undefined && typeof data.openSource !== 'boolean') throw new CliError('openSource must be true or false.', 2);
  if (data.type !== undefined) data.type = matchEnum(data.type, TYPES, 'type');
  if (data.category !== undefined) data.category = matchEnum(data.category, CATEGORIES, 'category');
  return data;
}

function profileInput(values, stdin) {
  let data = {};
  if (values.file) {
    const raw = readInput(values.file, stdin);
    const unknown = Object.keys(raw || {}).filter(k => !PROFILE_KEYS.includes(k));
    if (unknown.length) throw new CliError('Unknown profile fields: ' + unknown.join(', ') + '. Allowed: ' + PROFILE_KEYS.join(', '), 2);
    data = raw;
  }
  if (values.public && values.private) throw new CliError('Choose --public or --private, not both.', 2);
  for (const [flag, key] of [['handle', 'handle'], ['name', 'displayName'], ['bio', 'bio'], ['website', 'website'], ['avatar', 'avatar'], ['title', 'title']])
    if (values[flag] !== undefined) data[key] = values[flag];
  if (values.public) data.discoverable = true;
  if (values.private) data.discoverable = false;
  return data;
}

const STATUS_TEXT = {draft: 'draft (not sent for review)', submitted: 'waiting for review', published: 'published', rejected: 'changes requested', withdrawn: 'withdrawn'};

function describe(row) {
  const lines = [`${row.data?.name || row.id}  (${row.id})`, `  Status:   ${STATUS_TEXT[row.status] || row.status}`, `  Revision: ${row.revision}`];
  if (row.updatedAt) lines.push(`  Updated:  ${row.updatedAt}`);
  if (row.reviewNote) lines.push(`  Review:   ${row.reviewNote}`);
  if (row.status === 'published') lines.push(`  Page:     https://toolindex.org/tools/${row.id}/`);
  return lines.join('\n');
}

function nextStep(row) {
  if (row.status === 'draft') return `Next: toolindex submit ${row.id}`;
  if (row.status === 'rejected') return `Next: change it with toolindex edit ${row.id} ..., then toolindex submit ${row.id}`;
  if (row.status === 'submitted') return 'A reviewer will look at it. Check with: toolindex status ' + row.id;
  return '';
}

export async function run(argv, io = {}) {
  const out = io.stdout || process.stdout, err = io.stderr || process.stderr;
  const env = io.env || process.env;
  let values = {}, positionals = [];
  const jsonWanted = argv.includes('--json');
  // `--version` is also a listing field (after `new` or `edit`); before any command it prints the CLI version.
  if (['--version', '-v', 'version'].includes(argv[0])) { out.write(VERSION + '\n'); return 0; }
  try {
    ({values, positionals} = parseArgs({args: argv, options: OPTIONS, allowPositionals: true, strict: true}));
  } catch (e) {
    return fail(new CliError(e.message.replace(/\. To specify.*$/s, '') + '. See: toolindex --help', 2));
  }
  const json = Boolean(values.json);
  const stringifyJson = value => values.compact ? JSON.stringify(value) : JSON.stringify(value, null, 2);
  const print = (value, human) => out.write((json ? stringifyJson(value) : human) + '\n');
  const note = text => { if (!json && text) out.write(text + '\n'); };
  function fail(e) {
    const code = e instanceof CliError ? e.code : 1;
    const message = e instanceof CliError ? e.message : (e?.cause?.code === 'ECONNREFUSED' || e?.name === 'TypeError' ? 'Network error: ' + (e.cause?.message || e.message) : e?.message || String(e));
    const details = e instanceof CliError && e.details ? e.details : {};
    if (jsonWanted) out.write(JSON.stringify({error: message, code, ...details}) + '\n'); else err.write('toolindex: ' + message + '\n');
    return code;
  }

  const [command = '', ...rest] = positionals;
  if (values.V) { out.write(VERSION + '\n'); return 0; }
  if (values.help || !command || command === 'help') { out.write(HELP + '\n'); return command || values.help ? 0 : 2; }

  try {
    const client = (io.createClient || createClient)({server: values.server, env, ...(io.fetchImpl ? {fetchImpl: io.fetchImpl} : {})});
    const findMine = async id => {
      if (!id) throw new CliError('Give the listing id. See: toolindex list', 2);
      const row = (await client.call('list_my_submissions')).find(r => r.id === id);
      if (!row) throw new CliError('No listing with id "' + id + '" in your account. See: toolindex list', 4);
      return row;
    };
    // After `new --submit` or `edit --submit` the draft is already saved. If the review request then fails,
    // say whether it certainly did not go through or whether that is unknown, and give exact next commands.
    const submitSaved = async row => {
      try { return await client.call('submit_tool_for_review', {id: row.id, revision: row.revision}); }
      catch (e) {
        const reason = e instanceof CliError ? e.message : e?.message || String(e);
        const known = e instanceof CliError && e.notRun;
        const on = ' --server ' + client.server;
        const retry = `toolindex submit ${row.id} --revision ${row.revision}${on}`, check = `toolindex status ${row.id}${on}`;
        const message = known
          ? `Saved draft ${row.id} (revision ${row.revision}), but the review request was not accepted: ${reason} Retry with: ${retry}`
          : `Saved draft ${row.id} (revision ${row.revision}), but it is unknown whether the review request went through: ${reason} Check with: ${check}. If it is still a draft, run: ${retry}`;
        throw new CliError(message, known ? e.code : 1,
          {saved: true, submitted: known ? false : 'unknown', id: row.id, revision: row.revision, server: client.server, retry, check});
      }
    };
    const submitRow = row => client.call('submit_tool_for_review', {id: row.id, revision: row.revision});

    switch (command) {
      case 'login': {
        err.write('Opening your browser to sign in to ' + client.server + ' ...\n');
        const result = await client.login({
          browser: io.browser || (values['no-browser'] ? () => {} : openBrowser),
          onUrl: url => err.write('If the browser does not open, visit:\n  ' + url + '\nWaiting for you to allow access ...\n')
        });
        if (result.warning) err.write('Warning: ' + result.warning + '\n');
        print({signedIn: true, ...result}, 'Signed in to ' + result.server + '. Your sign-in is saved in ' + client.configFile);
        return 0;
      }
      case 'logout': {
        const result = await client.logout({force: Boolean(values.force)});
        print(result, result.wasSignedIn ? 'Signed out of ' + result.server + (result.serverConfirmed ? '.' : ' on this computer only. ToolIndex did not confirm it: remove "ToolIndex CLI" under Connections in your account.') : 'You were not signed in to ' + result.server + '.');
        return 0;
      }
      case 'whoami': {
        const profile = await client.call('get_my_profile');
        print({server: client.server, profile}, profile
          ? `Signed in to ${client.server} as @${profile.handle} (${profile.displayName})${profile.discoverable ? '' : ', private profile'}`
          : `Signed in to ${client.server}. You have no creator profile yet; create one with:\n  toolindex profile set --handle your-name --name "Your Name"`);
        return 0;
      }
      case 'profile': {
        const sub = rest[0] || 'show';
        if (sub === 'show') {
          const p = await client.call('get_my_profile');
          print(p, p ? [`@${p.handle}  ${p.displayName}`, p.bio && '  ' + p.bio, p.website && '  ' + p.website, `  ${p.discoverable ? 'Public' : 'Private'} profile`].filter(Boolean).join('\n') : 'No profile yet. Create one with: toolindex profile set --handle your-name --name "Your Name"');
          return 0;
        }
        if (sub !== 'set') throw new CliError('Use "toolindex profile" or "toolindex profile set ...".', 2);
        const changes = profileInput(values, io.stdin);
        if (!Object.keys(changes).length) throw new CliError('Nothing to change. Give --handle, --name, --bio, --website, --avatar, --title, --public/--private or --file.', 2);
        // Only the fields given are sent; ToolIndex keeps the others as they are saved at that moment.
        const p = await client.call('update_profile', changes);
        print(p, 'Profile saved: @' + p.handle + (p.discoverable ? ' (public)' : ' (private)'));
        return 0;
      }
      case 'template': {
        out.write(JSON.stringify(TEMPLATE, null, 2) + '\n');
        return 0;
      }
      case 'new': case 'draft': {
        const data = toolInput(values, io.stdin);
        const missing = ['name', 'summary', 'type', 'category', 'repository', 'version', 'license', 'installation'].filter(k => data[k] === undefined);
        if (missing.length) throw new CliError('Missing fields: ' + missing.join(', ') + '. Use flags or --file (see: toolindex template).', 2);
        if (data.openSource === undefined) throw new CliError('Say whether the tool is open source: add --open-source or --closed-source (or openSource in --file).', 2);
        let row = await client.call('save_tool_draft', data);
        if (values.submit) row = await submitSaved(row);
        print(row, 'Saved ' + describe(row) + '\n' + nextStep(row));
        return 0;
      }
      case 'edit': {
        const row = await findMine(rest[0]);
        const changes = toolInput(values, io.stdin);
        if (!Object.keys(changes).length) throw new CliError('Nothing to change. Give field flags or --file.', 2);
        let saved = await client.call('update_tool_draft', {id: row.id, revision: row.revision, data: {...pick(row.data, TOOL_KEYS), ...changes}});
        if (values.submit) saved = await submitSaved(saved);
        print(saved, 'Saved ' + describe(saved) + (row.status === 'published' && saved.status !== 'published' ? '\nThe published version stays online until a reviewer approves this one.' : '') + '\n' + nextStep(saved));
        return 0;
      }
      case 'submit': {
        const row = await findMine(rest[0]);
        if (values.revision && Number(values.revision) !== row.revision) throw new CliError(`Revision ${values.revision} is not the latest (${row.revision}). Check with: toolindex status ${row.id}`, 2);
        if (row.status === 'submitted') { print(row, 'Already waiting for review:\n' + describe(row)); return 0; }
        const done = await submitRow(row);
        print(done, 'Sent for review:\n' + describe(done) + '\nOnly a human reviewer can publish it.');
        return 0;
      }
      case 'list': case 'status': {
        if (command === 'status' && rest[0]) { const row = await findMine(rest[0]); print(row, describe(row) + '\n' + nextStep(row)); return 0; }
        const rows = (await client.call('list_my_submissions')).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
        print(rows, rows.length ? rows.map(r => `${(STATUS_TEXT[r.status] || r.status).padEnd(28)} r${String(r.revision).padEnd(4)} ${r.id}  ${r.data?.name || ''}${r.reviewNote ? '\n' + ' '.repeat(34) + 'Review: ' + r.reviewNote : ''}`).join('\n') : 'No listings yet. Start one with: toolindex template > listing.json, then toolindex new --file listing.json');
        return 0;
      }
      case 'withdraw': {
        const row = await findMine(rest[0]);
        if (!values.yes) {
          const tty = io.isTTY ?? (process.stdin.isTTY && process.stdout.isTTY);
          if (!tty) throw new CliError('Withdrawing removes the public listing. Run it again with --yes to confirm.', 2);
          const rl = createInterface({input: process.stdin, output: process.stderr});
          const answer = await rl.question(`Withdraw "${row.data?.name}" (${row.id})${row.status === 'published' ? ' and remove it from the public site' : ''}? Type the id to confirm: `);
          rl.close();
          if (answer.trim() !== row.id) throw new CliError('Not withdrawn.', 1);
        }
        const done = await client.call('withdraw_tool', {id: row.id});
        print(done, 'Withdrawn: ' + row.id);
        return 0;
      }
      case 'facets': {
        const fetchImpl = io.fetchImpl || fetch;
        const params = new URLSearchParams();
        if (!json) params.set('format', 'text');
        const qs = params.toString();
        const res = await fetchImpl(client.server + '/api/public/facets' + (qs ? '?' + qs : ''));
        if (!res.ok) throw new CliError('Facets request failed: HTTP ' + res.status);
        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        if (!json && !ctype.includes('json')) {
          const text = await res.text();
          out.write(text.endsWith('\n') ? text : text + '\n');
          return 0;
        }
        const body = await res.json();
        const fmtPairs = obj => Object.entries(obj || {}).map(([k, v]) => `${k} (${v})`).join(', ');
        const langs = body.languages && Object.keys(body.languages).length ? [`Languages: ${fmtPairs(body.languages)}`] : [];
        const topics = (body.top_topics || []).slice(0, 20).map(t => `${t.topic}:${t.count}`).join(', ');
        const human = [
          `ToolIndex: ${body.total ?? 0} tools (open-source: ${body.open_source?.yes ?? 0}, closed: ${body.open_source?.no ?? 0}, awarded: ${body.awarded ?? 0})`,
          `Types: ${fmtPairs(body.types)}`,
          `Categories: ${fmtPairs(body.categories)}`,
          ...langs,
          ...(topics ? [`Topics: ${topics}`] : []),
          `Sorts: ${(body.sorts || ['relevance', 'popular', 'recent', 'name']).join(', ')}`
        ].join('\n');
        print(body, human);
        return 0;
      }
      case 'show': case 'get': case 'info': {
        const id = rest[0];
        if (!id) throw new CliError('Give a tool id. Find ids with: toolindex search <words>', 2);
        const fetchImpl = io.fetchImpl || fetch;
        const params = new URLSearchParams();
        if (json) params.set('view', values.full ? 'full' : 'compact');
        else params.set('format', 'text');
        const res = await fetchImpl(client.server + '/api/public/tools/' + encodeURIComponent(id) + '?' + params);
        if (res.status === 404) throw new CliError('No published tool with id "' + id + '".', 4);
        if (!res.ok) throw new CliError('Lookup failed: HTTP ' + res.status);
        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        if (!json && !ctype.includes('json')) {
          const text = await res.text();
          out.write(text.endsWith('\n') ? text : text + '\n');
          return 0;
        }
        const d = await res.json();
        const human = [
          `${d.name} (${d.id}) [${[d.type, d.category, d.language, d.version, d.license].filter(Boolean).join(' | ')}]`,
          d.summary,
          `URL: ${d.url || client.server + '/tools/' + d.id + '/'}${d.repo || d.repository ? ' | Repo: ' + (d.repo || d.repository) : ''}`
        ].filter(Boolean).join('\n');
        print(d, human);
        return 0;
      }
      case 'search': {
        if (values['open-source'] && values['closed-source']) throw new CliError('Choose --open-source or --closed-source, not both.', 2);
        if (values.sort && !['relevance', 'popular', 'recent', 'name', 'id'].includes(values.sort)) {
          throw new CliError('Unknown --sort "' + values.sort + '". Use: relevance, popular, recent, name, id', 2);
        }
        const limit = Math.min(Math.max(parseInt(values.limit || '20', 10) || 20, 1), 100);
        const query = rest.join(' ');
        const fetchImpl = io.fetchImpl || fetch;
        const params = new URLSearchParams({limit: String(limit)});
        if (query) params.set('q', query);
        if (values.topic) params.set('topic', values.topic);
        if (values.type) params.set('type', values.type);
        if (values.category) params.set('category', values.category);
        if (values.language) params.set('language', values.language);
        if (values['open-source']) params.set('open_source', 'yes');
        if (values['closed-source']) params.set('open_source', 'no');
        if (values.awarded) params.set('awarded', 'yes');
        if (values['has-media']) params.set('has_media', 'yes');
        if (values.since) params.set('since', values.since);
        if (values.days) params.set('days', values.days);
        if (values.sort) params.set('sort', values.sort);
        if (values.after) params.set('after', values.after);
        if (values.fields) params.set('fields', values.fields);
        if (values.tsv && !json) {
          params.set('format', 'tsv');
          const res = await fetchImpl(client.server + '/api/public/tools?' + params);
          if (!res.ok) throw new CliError('Search failed: HTTP ' + res.status);
          const text = await res.text();
          out.write(text.endsWith('\n') ? text : text + '\n');
          return 0;
        }
        params.set('view', values.full ? 'full' : 'compact');
        const res = await fetchImpl(client.server + '/api/public/tools?' + params);
        if (!res.ok) throw new CliError('Search failed: HTTP ' + res.status);
        const body = await res.json();
        const tools = body.tools || [];
        const fmtLine = t => {
          const meta = [t.type, t.category, t.language, typeof t.open_source === 'boolean' ? (t.open_source ? 'OSS' : 'closed') : '', t.awarded ? 'Awarded' : ''].filter(Boolean).join(' · ');
          const title = [t.id, t.name].filter(Boolean).join(' | ');
          const head = [title, meta ? '[' + meta + ']' : ''].filter(Boolean).join(' ');
          const line = [head, t.summary].filter(Boolean).join(' — ');
          if (line) return line;
          return Object.values(t).filter(v => v !== null && v !== undefined && v !== '' && typeof v !== 'object').join(' | ');
        };
        const footer = body.total !== undefined ? `\n# showing ${tools.length} of ${body.total}${body.next ? ` (next: --after ${body.next})` : ''}` : '';
        print(body, tools.length ? tools.map(fmtLine).join('\n') + footer : 'No published tools match.');
        return 0;
      }
      default:
        throw new CliError('Unknown command "' + command + '". See: toolindex --help', 2);
    }
  } catch (e) { return fail(e); }
}
