import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.js';
import { MemoryStore } from '../store.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('site layout ships CSP-clean Accessibility hooks and scripts', () => {
  const layout = readFileSync(path.join(root, 'site/layout.html'), 'utf8');
  assert.match(layout, /<script src="@@BASE@@a11y-init\.js"><\/script>/);
  assert.match(layout, /<script src="@@BASE@@a11y\.js" defer><\/script>/);
  assert.match(layout, /id="a11y-trigger"/);
  assert.match(layout, /href="@@BASE@@about\/#accessibility"/);
  const a11yJs = readFileSync(path.join(root, 'site/a11y.js'), 'utf8');
  assert.ok(!a11yJs.includes('.style.'), 'a11y.js must not write inline styles (strict CSP)');
  assert.match(a11yJs, /toolindex:a11y:v1/);
  const initJs = readFileSync(path.join(root, 'site/a11y-init.js'), 'utf8');
  assert.ok(!initJs.includes('.style.'), 'a11y-init.js must not write inline styles (strict CSP)');
});

test('HTTP /workshop/ shows automatic Weekly Workshop starting 2027-W01 and hides live mid-week scores', async t => {
  let clock = Date.parse('2026-12-30T20:00:00Z');
  const store = new MemoryStore();
  const auth = {
    getUser: async () => { throw new Error('no'); },
    verifySessionCookie: async () => { throw new Error('no'); },
    verifyIdToken: async () => { throw new Error('no'); },
    createSessionCookie: async () => { throw new Error('no'); }
  };
  const staticTool = {
    schema_version: 1, id: 'demo-cli', name: 'Demo CLI', summary: 'Example CLI tool.',
    type: 'CLI', category: 'Coding', repository: 'https://github.com/example/demo-cli',
    version: '1.0.0', license: 'MIT',
    distribution: { kind: 'package', url: 'https://github.com/example/demo-cli', label: 'GitHub', scope: 'CLI', repository_has_extra_material: false },
    installation: [{ title: 'Install', body: 'Run npm i demo-cli' }],
    manual_setup: [], notes: [],
    review: { status: 'setup-reviewed', reviewed_at: '2026-12-20', evidence: 'Checked.', url: 'https://github.com/example/demo-cli', built_with_harneloop: false }
  };
  const { app } = await createApp({
    store, auth, origin: 'https://toolindex.org',
    catalog: { listings: [staticTool] },
    contributors: async () => new Map(),
    now: () => clock
  });
  const srv = app.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  t.after(() => new Promise(resolve => srv.close(resolve)));
  const base = 'http://127.0.0.1:' + srv.address().port;

  // Before Monday 2027-W01
  const htmlBefore = await (await fetch(base + '/workshop/')).text();
  assert.match(htmlBefore, /id="a11y-trigger"/);
  assert.match(htmlBefore, /Automatic All-Catalog Field/);
  assert.match(htmlBefore, /2027-01-04/);
  assert.match(htmlBefore, /Auto-entered/);

  // On Monday 2027-W01
  clock = Date.parse('2027-01-04T02:00:00Z');
  const htmlRunning = await (await fetch(base + '/workshop/')).text();
  assert.match(htmlRunning, /Running · Automatic/);
  assert.match(htmlRunning, /Live point totals stay hidden/);
  const apiJson = await (await fetch(base + '/api/workshop')).json();
  assert.equal(apiJson.current, '2027-W01');
  assert.equal(apiJson.running, true);
  assert.equal(apiJson.autoMode, true);
  assert.equal(apiJson.scoresHidden, true);
  assert.deepEqual(apiJson.leaderboard, []);
});
