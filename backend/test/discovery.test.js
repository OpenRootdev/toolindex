import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { MemoryStore } from '../store.js';
import { createApp } from '../server.js';
import { run } from '../../cli/lib/commands.js';

const origin = 'https://toolindex.org';
const alice = {uid: 'alice', email: 'alice@example.test', email_verified: true};
const admin = {uid: 'admin', email: 'reviewer@example.test', email_verified: true, admin: true};

const SAMPLE_CATALOG = {
  listings: [
    {
      id: 'pg-mcp',
      name: 'Postgres MCP',
      summary: 'Query PostgreSQL databases safely from any AI agent.',
      type: 'MCP server',
      category: 'Data',
      open_source: true,
      version: '1.2.0',
      license: 'MIT',
      repository: 'https://github.com/example/pg-mcp',
      distribution: {url: 'https://www.npmjs.com/package/pg-mcp', scope: 'npm'},
      url: 'https://toolindex.org/tools/pg-mcp/',
      installation: [
        {title: 'Run via npx', body: 'Start the MCP server.', command: 'npx -y pg-mcp --dsn $PG_URL'}
      ],
      manual_setup: ['Set PG_URL in environment'],
      notes: ['Pricing: Free and open source', 'Read-only mode supported'],
      review: {status: 'Reviewed', reviewed_at: '2026-12-10', evidence: 'Checked package', url: 'https://github.com/example/pg-mcp', built_with_harneloop: false}
    },
    {
      id: 'blender-kit',
      name: 'Blender Scene CLI',
      summary: 'Automate Blender 3D meshes and renders from a terminal.',
      type: 'CLI',
      category: '3D & Blender',
      open_source: true,
      version: '0.9.1',
      license: 'Apache-2.0',
      repository: 'https://github.com/example/blender-kit',
      distribution: {url: 'https://github.com/example/blender-kit', scope: 'github'},
      url: 'https://toolindex.org/tools/blender-kit/',
      installation: [
        {title: 'Install', body: 'Install with pipx.', command: 'pipx install blender-kit'}
      ],
      manual_setup: [],
      notes: ['Requires Blender 4.2+'],
      media: [{url: 'https://example.org/demo.gif', alt: 'Blender render demo'}],
      review: {status: 'Reviewed', reviewed_at: '2026-12-20', evidence: 'Checked CLI', url: 'https://github.com/example/blender-kit', built_with_harneloop: false}
    },
    {
      id: 'cloud-ops-api',
      name: 'Cloud Ops Monitor',
      summary: 'Hosted PostgreSQL and Kubernetes incident responder.',
      type: 'API',
      category: 'Operations',
      open_source: false,
      version: '2.0',
      license: 'Commercial',
      repository: 'https://example.org/cloud-ops',
      distribution: {url: 'https://example.org/cloud-ops', scope: 'hosted'},
      url: 'https://toolindex.org/tools/cloud-ops-api/',
      installation: [
        {title: 'Connect API', body: 'Generate an API key in dashboard.', url: 'https://example.org/cloud-ops/keys', label: 'Dashboard'}
      ],
      manual_setup: ['Create an account and API key'],
      notes: ['Pricing: Free tier, then $29/mo'],
      review: {status: 'Reviewed', reviewed_at: '2026-12-15', evidence: 'Checked docs', url: 'https://example.org/cloud-ops', built_with_harneloop: false}
    }
  ]
};

async function setup(t) {
  const users = {alice, admin};
  const auth = {
    getUser: async uid => ({...users[uid], emailVerified: users[uid]?.email_verified}),
    verifySessionCookie: async token => { if (!users[token]) throw Error('bad'); return users[token]; },
    verifyIdToken: async () => alice,
    createSessionCookie: async () => 'alice'
  };
  const store = new MemoryStore();
  const appObj = await createApp({store, auth, catalog: SAMPLE_CATALOG, admins: admin.email, origin, contributors: async () => new Map()});
  const server = appObj.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return {base, ...appObj, store};
}

function capture() {
  let out = '', err = '';
  return {stdout: {write: s => out += s}, stderr: {write: s => err += s}, text: () => ({out, err})};
}

test('REST discovery: /api/public/facets, filtered/compact/TSV /api/public/tools, and compact /api/public/tools/:id', async t => {
  const {base, api} = await setup(t);
  await api.recordVisit('blender-kit');
  await api.recordVisit('blender-kit');
  await api.recordVisit('pg-mcp');

  // 1. Facets JSON & text
  const facetsRes = await fetch(base + '/api/public/facets');
  assert.equal(facetsRes.status, 200);
  const facets = await facetsRes.json();
  assert.equal(facets.total, 3);
  assert.equal(facets.open_source.yes, 2);
  assert.equal(facets.open_source.no, 1);
  assert.equal(facets.types['MCP server'], 1);
  assert.equal(facets.categories['3D & Blender'], 1);
  assert.ok(facets.top_topics.some(x => x.topic === 'postgresql' && x.count === 2));

  const facetsTxt = await (await fetch(base + '/api/public/facets?format=text')).text();
  assert.match(facetsTxt, /ToolIndex: 3 tools/);
  assert.match(facetsTxt, /Types:.*MCP server \(1\)/);

  // 2. Shorthand filtering, multi-word search, sort, compact projection
  const mcpSearch = await (await fetch(base + '/api/public/tools?q=postgresql+agent&type=mcp&category=data&open_source=yes&view=compact')).json();
  assert.equal(mcpSearch.total, 1);
  assert.equal(mcpSearch.tools[0].id, 'pg-mcp');
  assert.equal(mcpSearch.tools[0].repo, 'https://github.com/example/pg-mcp');
  assert.equal('installation' in mcpSearch.tools[0], false, 'compact view omits verbose installation payload');

  // 3. Field allowlist projection
  const projected = await (await fetch(base + '/api/public/tools?category=3d&fields=id,name,commands')).json();
  assert.equal(projected.total, 1);
  assert.deepEqual(projected.tools[0], {id: 'blender-kit', name: 'Blender Scene CLI', commands: ['pipx install blender-kit']});

  // 4. TSV output (minimal tokens)
  const tsvRes = await fetch(base + '/api/public/tools?sort=popular&format=tsv&limit=2');
  assert.equal(tsvRes.status, 200);
  assert.match(tsvRes.headers.get('content-type'), /text\/tab-separated-values/);
  assert.equal(tsvRes.headers.get('x-total-count'), '3');
  assert.equal(tsvRes.headers.get('x-next-cursor'), 'pg-mcp');
  const lines = (await tsvRes.text()).trim().split('\n');
  assert.equal(lines.length, 3); // header + 2 rows
  assert.match(lines[0], /^id\tname\ttype\tcategory\toss\tsummary\turl$/);
  assert.ok(lines[1].startsWith('blender-kit\t'));
  assert.ok(lines[2].startsWith('pg-mcp\t'));

  // 5. has_media & open_source=no filters
  const mediaOnly = await (await fetch(base + '/api/public/tools?has_media=yes&view=compact')).json();
  assert.deepEqual(mediaOnly.tools.map(x => x.id), ['blender-kit']);
  const closedOnly = await (await fetch(base + '/api/public/tools?open_source=no&view=compact')).json();
  assert.deepEqual(closedOnly.tools.map(x => x.id), ['cloud-ops-api']);

  // 6. Compact single-tool detail (JSON & text)
  const detail = await (await fetch(base + '/api/public/tools/pg-mcp?view=compact')).json();
  assert.equal(detail.id, 'pg-mcp');
  assert.deepEqual(detail.commands, ['npx -y pg-mcp --dsn $PG_URL']);
  assert.equal(detail.pricing, 'Free and open source');
  assert.equal(detail.reviewed_at, '2026-12-10');

  const detailTxt = await (await fetch(base + '/api/public/tools/pg-mcp?format=text')).text();
  assert.match(detailTxt, /Postgres MCP \(pg-mcp\)/);
  assert.match(detailTxt, /npx -y pg-mcp --dsn \$PG_URL/);
});

test('MCP discovery tools: list_facets, compact/TSV search_tools, and get_tool', async t => {
  const {base} = await setup(t);
  const keyRes = await fetch(base + '/api/me/api-keys', {
    method: 'POST',
    headers: {Origin: origin, Cookie: '__session=alice', 'Content-Type': 'application/json'},
    body: JSON.stringify({name: 'Discovery agent', scopes: ['tools:read']})
  });
  assert.equal(keyRes.status, 201);
  const {key} = await keyRes.json();

  const mcp = async (method, params = {}) => {
    const r = await fetch(base + '/mcp', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream'},
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})
    });
    assert.equal(r.status, 200);
    return r.json();
  };

  const listed = await mcp('tools/list');
  const names = listed.result.tools.map(x => x.name);
  assert.ok(names.includes('list_facets'));
  assert.ok(names.includes('search_tools'));
  assert.ok(names.includes('get_tool'));

  const fRes = await mcp('tools/call', {name: 'list_facets', arguments: {}});
  const fData = JSON.parse(fRes.result.content[0].text);
  assert.equal(fData.total, 3);

  const sRes = await mcp('tools/call', {name: 'search_tools', arguments: {query: 'postgresql', type: 'mcp', format: 'tsv'}});
  const tsvText = sRes.result.content[0].text;
  assert.match(tsvText, /^id\tname\ttype\tcategory\toss\tsummary\turl\npg-mcp\t/);
  assert.match(tsvText, /# total=1/);

  const gRes = await mcp('tools/call', {name: 'get_tool', arguments: {id: 'pg-mcp'}});
  const gData = JSON.parse(gRes.result.content[0].text);
  assert.equal(gData.id, 'pg-mcp');
  assert.deepEqual(gData.commands, ['npx -y pg-mcp --dsn $PG_URL']);
});

test('CLI discovery: facets, filtered search (--tsv, --json --compact, --fields), and show <id> need no login', async t => {
  const {base} = await setup(t);

  // facets
  const f1 = capture();
  assert.equal(await run(['facets', '--server', base], f1), 0);
  assert.match(f1.text().out, /ToolIndex: 3 tools/);

  // search with --tsv & shorthand filters
  const s1 = capture();
  assert.equal(await run(['search', 'postgresql', '--type', 'mcp', '--open-source', '--tsv', '--server', base], s1), 0);
  assert.match(s1.text().out, /^id\tname\ttype\tcategory\toss\tsummary\turl\npg-mcp\t/);

  // search with --category 3d --json --compact --fields
  const s2 = capture();
  assert.equal(await run(['search', '--category', '3d', '--fields', 'id,name', '--json', '--compact', '--server', base], s2), 0);
  const rawCompact = s2.text().out.trim();
  assert.ok(!rawCompact.includes('\n'), '--compact --json emits single-line minified JSON');
  const parsed = JSON.parse(rawCompact);
  assert.deepEqual(parsed.tools, [{id: 'blender-kit', name: 'Blender Scene CLI'}]);

  // show <id>
  const g1 = capture();
  assert.equal(await run(['show', 'pg-mcp', '--server', base], g1), 0);
  assert.match(g1.text().out, /Postgres MCP \(pg-mcp\)/);
  assert.match(g1.text().out, /npx -y pg-mcp --dsn \$PG_URL/);

  // show missing id exits 4
  const g404 = capture();
  assert.equal(await run(['show', 'does-not-exist', '--server', base], g404), 4);
  assert.match(g404.text().err, /No published tool/);

  // conflicting flags exit 2
  const bad = capture();
  assert.equal(await run(['search', '--open-source', '--closed-source', '--server', base], bad), 2);
});

test('OpenAEO & scraper readiness: time filters (since/days), SSR filtered /, Accept:text/markdown, Link headers, and top-of-llms.txt discovery', async t => {
  const {base, api} = await setup(t);
  await api.recordVisit('blender-kit');
  await api.recordVisit('blender-kit');

  // 1. Time filters via API (since & days)
  const sinceRes = await (await fetch(base + '/api/public/tools?since=2026-12-15&view=compact')).json();
  assert.deepEqual(sinceRes.tools.map(x => x.id), ['blender-kit', 'cloud-ops-api']);
  assert.equal(sinceRes.tools[0].reviewed, '2026-12-20');

  // 2. Time filters via CLI (--since)
  const cliSince = capture();
  assert.equal(await run(['search', '--since', '2026-12-18', '--tsv', '--server', base], cliSince), 0);
  assert.match(cliSince.text().out, /blender-kit\t/);
  assert.doesNotMatch(cliSince.text().out, /pg-mcp\t/);

  // 3. Filtered /index.md and Accept: text/markdown content negotiation
  const mdDirect = await fetch(base + '/index.md?type=mcp&category=data&sort=popular');
  assert.equal(mdDirect.status, 200);
  assert.match(mdDirect.headers.get('content-type'), /text\/markdown/);
  assert.match(mdDirect.headers.get('link') || '', /rel="describedby"/);
  const mdText = await mdDirect.text();
  assert.match(mdText, /Postgres MCP/);
  assert.doesNotMatch(mdText, /Blender Scene CLI/);

  const mdNegotiated = await fetch(base + '/?category=3d&sort=popular', {headers: {Accept: 'text/markdown'}});
  assert.equal(mdNegotiated.status, 200);
  assert.match(mdNegotiated.headers.get('content-type'), /text\/markdown/);
  assert.equal(mdNegotiated.headers.get('vary'), 'Accept');
  const negText = await mdNegotiated.text();
  assert.match(negText, /Blender Scene CLI/);
  assert.doesNotMatch(negText, /Postgres MCP/);

  // 4. SSR filtered HTML on / returns ONLY matching cards & Link headers
  const htmlFiltered = await fetch(base + '/?type=mcp&category=data&sort=popular');
  assert.equal(htmlFiltered.status, 200);
  assert.match(htmlFiltered.headers.get('link') || '', /rel="alternate"; type="text\/markdown"/);
  const htmlBody = await htmlFiltered.text();
  assert.match(htmlBody, /data-ssr-filtered="1"/);
  assert.match(htmlBody, /content="noindex,follow"/);

  // 5. /llms.txt places low-token discovery & scraper guide near the top (before Directory)
  const llms = await (await fetch(base + '/llms.txt')).text();
  const discIdx = llms.indexOf('## Low-token agent discovery');
  const dirIdx = llms.indexOf('## Directory');
  assert.ok(discIdx > 0 && dirIdx > discIdx, 'discovery section appears before Directory in /llms.txt');
});

test('search synonyms: addon, plugin and extension match each other across search and type filter', async () => {
  const { searchCatalog } = await import('../discovery.js');
  const listings = [
    {id: 'mesh-addon', name: 'Mesh Helper', summary: 'A Blender addon for UV unwrapping.', type: 'Other', category: '3D & Blender'},
    {id: 'lint-plugin', name: 'Lint Guard', summary: 'Fast static analyzer for CI.', type: 'Plugin', category: 'Coding'},
    {id: 'tab-ext', name: 'Tab Keeper', summary: 'Browser extension for grouping tabs.', type: 'Other', category: 'Operations'},
    {id: 'plain-cli', name: 'Plain CLI', summary: 'Terminal timer.', type: 'CLI', category: 'Operations'}
  ];
  for (const q of ['addon', 'add-on', 'addons', 'plugin', 'plug-in', 'plugins', 'extension', 'extensions']) {
    const ids = searchCatalog(listings, {query: q, limit: 10}).items.map(e => e.id).sort();
    assert.deepEqual(ids, ['lint-plugin', 'mesh-addon', 'tab-ext'], `query "${q}" should match addon, plugin, and extension`);
  }
  // Combined query: "blender plugin" finds the Blender addon
  const combo = searchCatalog(listings, {query: 'blender plugin', limit: 10}).items.map(e => e.id);
  assert.deepEqual(combo, ['mesh-addon']);
  // Type filter aliases: addon / extension / plugin all map to Plugin type
  for (const t of ['addon', 'add-on', 'plugin', 'extension']) {
    const ids = searchCatalog(listings, {type: t, limit: 10}).items.map(e => e.id);
    assert.deepEqual(ids, ['lint-plugin'], `type="${t}" should map to Plugin`);
  }
});

test('parseSinceMs ignores impossible calendar dates and accepts valid dates', async () => {
  const { parseSinceMs } = await import('../discovery.js');
  const utc = value => Date.parse(value + 'T00:00:00Z');
  assert.equal(parseSinceMs({since: '2026-02-31'}), 0);
  assert.equal(parseSinceMs({since: '2026-04-31'}), 0);
  assert.equal(parseSinceMs({since: '2026-02-29'}), 0);
  assert.equal(parseSinceMs({since: '2024-02-29'}), utc('2024-02-29'));
  assert.equal(parseSinceMs({since: '2026-02-28'}), utc('2026-02-28'));
  assert.equal(parseSinceMs({since: '2026-02-31', days: 10, nowMs: utc('2026-03-20')}), utc('2026-03-10'));
});

test('coding language filter, alias matching, facets, and compact/TSV projection', async () => {
  const { searchCatalog, extractFacets, formatFacetsText, compactTool, formatToolsTsv } = await import('../discovery.js');
  const listings = [
    {id: 'ferrite', name: 'Ferrite', summary: 'Fast index in Rust.', type: 'MCP server', category: 'Coding', language: 'Rust', open_source: true},
    {id: 'sigprobe', name: 'SigProbe', summary: 'ELF analyzer in x86 assembly.', type: 'CLI', category: 'Operations', language: 'asm', open_source: true},
    {id: 'crimson', name: 'Crimson', summary: 'Effects helper.', type: 'Library', category: 'Coding', language: 'Blood', open_source: false}
  ];
  assert.deepEqual(searchCatalog(listings, {language: 'rs'}).items.map(x => x.id), ['ferrite']);
  assert.deepEqual(searchCatalog(listings, {language: 'assembly,blood'}).items.map(x => x.id).sort(), ['crimson', 'sigprobe']);
  const facets = extractFacets(listings);
  assert.deepEqual(facets.languages, {Assembly: 1, Blood: 1, Rust: 1});
  assert.match(formatFacetsText(facets), /Languages: Assembly \(1\), Blood \(1\), Rust \(1\)/);
  assert.equal(compactTool(listings[1]).language, 'Assembly');
  const tsv = formatToolsTsv([listings[1]], {fields: ['id', 'language']});
  assert.equal(tsv, 'id\tlanguage\nsigprobe\tAssembly\n');
});


