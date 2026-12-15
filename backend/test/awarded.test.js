import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryStore } from '../store.js';
import { computeAwardedMap, AWARDED_CRITERIA } from '../awarded.js';
import { createApp } from '../server.js';

const origin = 'https://toolindex.org';
const listings = [
  { id: 'alpha', name: 'Alpha Tool', summary: 'First tool', type: 'CLI', category: 'Coding', repository: 'https://github.com/a/alpha' },
  { id: 'beta', name: 'Beta Tool', summary: 'Second tool', type: 'MCP server', category: 'Research', repository: 'https://github.com/b/beta' },
  { id: 'gamma', name: 'Gamma Tool', summary: 'Third tool', type: 'Skill', category: 'Data', repository: 'https://github.com/c/gamma' }
];

test('computeAwardedMap enforces strict criteria (1st place Workshop OR >=20 weight from >=3 distinct givers)', () => {
  // Starts empty when no tool meets the bar.
  const empty = computeAwardedMap({
    listings,
    awardsRows: [
      { toolId: 'alpha', kind: 'anvil', giverUid: 'u1', receiverUid: 'owner-a', createdAt: '2026-12-10T00:00:00Z' },
      { toolId: 'alpha', kind: 'crown', giverUid: 'u2', receiverUid: 'owner-a', createdAt: '2026-12-11T00:00:00Z' }, // 23 pts, only 2 givers -> not enough
      { toolId: 'beta', kind: 'hammer', giverUid: 'u1', receiverUid: 'owner-b', createdAt: '2026-12-10T00:00:00Z' },
      { toolId: 'beta', kind: 'hammer', giverUid: 'u2', receiverUid: 'owner-b', createdAt: '2026-12-11T00:00:00Z' },
      { toolId: 'beta', kind: 'hammer', giverUid: 'u3', receiverUid: 'owner-b', createdAt: '2026-12-12T00:00:00Z' } // 3 givers, only 9 weight -> not enough
    ],
    competitionRows: [
      { _key: '2026-W50', status: 'final', finalAt: '2026-12-14T00:00:00Z', standings: [{ toolId: 'beta', place: 2, score: 50 }] } // 2nd place doesn't qualify
    ]
  });
  assert.equal(empty.list.length, 0);

  // Self-awards are ignored, while Workshop #1 and 20+ weight from 3+ givers qualify cleanly.
  const ranked = computeAwardedMap({
    listings,
    awardsRows: [
      { toolId: 'alpha', kind: 'anvil', giverUid: 'u1', receiverUid: 'owner-a', createdAt: '2026-12-10T00:00:00Z' },
      { toolId: 'alpha', kind: 'crown', giverUid: 'u2', receiverUid: 'owner-a', createdAt: '2026-12-11T00:00:00Z' },
      { toolId: 'alpha', kind: 'crown', giverUid: 'owner-a', receiverUid: 'owner-a', createdAt: '2026-12-12T00:00:00Z' }, // ignored self-award
      { toolId: 'beta', kind: 'anvil', giverUid: 'u1', receiverUid: 'owner-b', createdAt: '2026-12-10T00:00:00Z' }, // 8
      { toolId: 'beta', kind: 'gear', giverUid: 'u2', receiverUid: 'owner-b', createdAt: '2026-12-11T00:00:00Z' },  // 5
      { toolId: 'beta', kind: 'rocket', giverUid: 'u3', receiverUid: 'owner-b', createdAt: '2026-12-12T00:00:00Z' }, // 4
      { toolId: 'beta', kind: 'hammer', giverUid: 'u3', receiverUid: 'owner-b', createdAt: '2026-12-13T00:00:00Z' }  // 3 -> total 20, 3 distinct givers
    ],
    competitionRows: [
      { _key: '2026-W51', status: 'final', finalAt: '2026-12-14T00:00:00Z', standings: [{ toolId: 'gamma', place: 1, score: 80 }] }
    ]
  });
  assert.equal(ranked.list.length, 2);
  assert.equal(ranked.list[0].id, 'gamma');
  assert.equal(ranked.list[0].rank, 1);
  assert.match(ranked.list[0].reason, /1st place in Workshop 2026-W51/);
  assert.equal(ranked.list[1].id, 'beta');
  assert.equal(ranked.list[1].rank, 2);
  assert.equal(ranked.list[1].awardWeight, 20);
  assert.equal(ranked.list[1].distinctGivers, 3);
  assert.equal(AWARDED_CRITERIA.minWeight, 20);
  assert.equal(AWARDED_CRITERIA.minGivers, 3);
  assert.equal(AWARDED_CRITERIA.workshopPlace, 1);
});

test('HTTP: /awarded/, /api/awarded, Browse filter, /tools/:id/, /sitemap.xml and /llms.txt', async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'ti-awarded-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  const staticTool = {
    schema_version: 1,
    id: 'static-demo',
    name: 'Static Demo',
    summary: 'A helpful static catalog tool.',
    type: 'CLI',
    category: 'Coding',
    repository: 'https://github.com/openroot/static-demo',
    version: '1.0.0',
    license: 'MIT',
    distribution: { kind: 'package', url: 'https://github.com/openroot/static-demo', label: 'GitHub', scope: 'CLI', repository_has_extra_material: false },
    installation: [{ title: 'Install', body: 'Run npm install' }],
    manual_setup: [],
    notes: [],
    review: { status: 'setup-reviewed', reviewed_at: '2026-12-10', evidence: 'Checked.', url: 'https://github.com/openroot/static-demo', built_with_harneloop: false }
  };

  mkdirSync(join(tmp, 'tools', 'static-demo'), { recursive: true });
  writeFileSync(join(tmp, 'index.html'), '<div id="categories"><button type="button" aria-pressed="true" disabled>All</button></div><p id="count">1 tools shown</p><div id="listings"><article class="listing" data-tool-id="static-demo" data-type="CLI" data-category="Coding" data-search="Static Demo CLI Coding"><div class="listing-body"><h2><a href="/tools/static-demo/">Static Demo</a></h2><div class="labels"><span class="label">CLI</span><span class="label category">Coding</span></div></div></article></div><p id="empty" hidden></p>');
  writeFileSync(join(tmp, 'tools', 'static-demo', 'index.html'), '<h1 id="harness-title">Static Demo</h1><div class="labels"><span class="label category">Coding</span></div><script type="application/ld+json">{"@graph":[{"@type":"CreativeWork","name":"Static Demo"}]}</script>');
  writeFileSync(join(tmp, 'tools', 'static-demo', 'index.md'), '# Static Demo\n\nType: CLI\nCategory: Coding\nSource: https://github.com/openroot/static-demo\n');
  writeFileSync(join(tmp, 'llms.txt'), '# ToolIndex\n\n## Directory\n\n## Tool installation and access guides\n- [Static Demo](https://toolindex.org/tools/static-demo/index.md): A helpful static catalog tool.\n');
  writeFileSync(join(tmp, 'llms-full.txt'), '# ToolIndex\n\nAll listings.\n');
  writeFileSync(join(tmp, 'catalog.json'), JSON.stringify({ listings: [staticTool] }));

  const store = new MemoryStore();
  const users = {
    g1: { uid: 'g1', email: 'g1@test.example', email_verified: true },
    g2: { uid: 'g2', email: 'g2@test.example', email_verified: true },
    g3: { uid: 'g3', email: 'g3@test.example', email_verified: true }
  };
  const auth = {
    getUser: async uid => users[uid],
    verifySessionCookie: async tok => { if (!users[tok]) throw new Error('bad'); return users[tok]; },
    verifyIdToken: async () => { throw new Error('unused'); },
    createSessionCookie: async () => 'g1'
  };
  const layout = '<!doctype html><html><head>@@METADATA@@</head><body data-page="@@PAGE@@"><main>@@CONTENT@@</main></body></html>';
  const f = await createApp({
    store,
    auth,
    origin,
    publicDir: tmp,
    layout,
    catalog: { listings: [staticTool] },
    contributors: async () => new Map(),
    fetchPage: async () => '[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)'
  });
  const srv = f.app.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  t.after(() => new Promise(resolve => srv.close(resolve)));
  const base = 'http://127.0.0.1:' + srv.address().port;

  // Initially 0 Awarded listings.
  const a0 = await (await fetch(base + '/api/awarded')).json();
  assert.equal(a0.total, 0);
  const page0 = await (await fetch(base + '/awarded/')).text();
  assert.match(page0, /0 Awarded tools yet/);
  const sm = await (await fetch(base + '/sitemap.xml')).text();
  assert.match(sm, /<url><loc>https:\/\/toolindex\.org\/<\/loc><\/url><url><loc>https:\/\/toolindex\.org\/awarded\/<\/loc><\/url>/);

  // Give awards from 3 distinct givers totaling >= 20 weight.
  await store.atomic(async tx => {
    for (const [uid, bal, kinds] of [['g1', 500, ['anvil']], ['g2', 500, ['gear']], ['g3', 500, ['rocket', 'hammer']]]) {
      tx.set('profiles', uid, { handle: uid + '-user', displayName: uid.toUpperCase(), bio: '', website: '', avatar: '', discoverable: true });
      tx.set('handles', uid + '-user', { uid });
      tx.set('userStats', uid, { emeralds: bal });
      if (uid === 'g3') {
        // Simulate 2 separate weeks so g3 can give rocket (4) + hammer (3) without weekly duplicate block.
        tx.set('awards', '2026-W50-static-demo-' + uid, { toolId: 'static-demo', kind: kinds[0], week: '2026-W50', giverUid: uid, giverHandle: uid + '-user', receiverUid: '', createdAt: '2026-12-07T00:00:00Z' });
        tx.set('awards', '2026-W51-static-demo-' + uid, { toolId: 'static-demo', kind: kinds[1], week: '2026-W51', giverUid: uid, giverHandle: uid + '-user', receiverUid: '', createdAt: '2026-12-14T00:00:00Z' });
      } else {
        tx.set('awards', '2026-W51-static-demo-' + uid, { toolId: 'static-demo', kind: kinds[0], week: '2026-W51', giverUid: uid, giverHandle: uid + '-user', receiverUid: '', createdAt: '2026-12-14T00:00:00Z' });
      }
    }
  });
  await f.api.awardedData({ fresh: true });

  const a1 = await (await fetch(base + '/api/awarded')).json();
  assert.equal(a1.total, 1);
  assert.equal(a1.awarded[0].id, 'static-demo');
  assert.equal(a1.awarded[0].rank, 1);

  const page1 = await (await fetch(base + '/awarded/')).text();
  assert.match(page1, /Static Demo/);
  assert.match(page1, /20 award weight from 3 givers/);
  assert.match(page1, /"@type":"ItemList","itemListElement":\[\{"@type":"ListItem","position":1,"name":"Static Demo"/);

  const md1 = await (await fetch(base + '/awarded/index.md')).text();
  assert.match(md1, /#1 \[Static Demo\]/);

  const home = await (await fetch(base + '/')).text();
  assert.match(home, /data-category="Awarded"/);
  assert.match(home, /data-awarded="true"/);
  assert.match(home, /data-category="Coding"/); // keeps original category!
  assert.match(home, /class="label label-awarded">Awarded<\/span>/);

  const detail = await (await fetch(base + '/tools/static-demo/')).text();
  assert.match(detail, /label-awarded">Awarded<\/span>/);
  assert.match(detail, /"award":"ToolIndex Awarded Hall of Fame"/);

  const detailMd = await (await fetch(base + '/tools/static-demo/index.md')).text();
  assert.match(detailMd, /Distinction: Awarded #1/);

  const llms = await (await fetch(base + '/llms.txt')).text();
  const awIdx = llms.indexOf('## Awarded tools (Hall of Fame)');
  const guidesIdx = llms.indexOf('## Tool installation and access guides');
  assert.ok(awIdx > 0 && awIdx < guidesIdx);
  assert.match(llms.slice(awIdx, guidesIdx), /#1 \[Static Demo\]/);
});
