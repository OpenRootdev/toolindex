import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import sharp from 'sharp';
import { MemoryStore } from '../store.js';
import { domain } from '../domain.js';
import { createApp } from '../server.js';
import { processImage, sniff, memoryMedia, MEDIA_BASE } from '../media.js';

const origin = 'https://toolindex.org';
const alice = {uid: 'alice', email: 'alice@example.test', email_verified: true};
const carol = {uid: 'carol', email: 'carol@example.test', email_verified: false};
const solid = (width, height) => sharp({create: {width, height, channels: 3, background: '#4f24d6'}});
const exifJpeg = () => solid(64, 48).withMetadata({orientation: 6}).withExif({IFD0: {Copyright: 'secret-camera-owner'}}).jpeg().toBuffer();
// Three 32x32 frames stacked vertically, saved as one animated GIF.
const animatedGif = async () => sharp(Buffer.concat(['#ff0000', '#00ff00', '#0000ff'].map(c => Buffer.alloc(32 * 32 * 3, Buffer.from(c.slice(1), 'hex')))),
  {raw: {width: 32, height: 96, channels: 3, pageHeight: 32}}).gif({delay: [100, 100, 100], loop: 0}).toBuffer();

test('images are checked by their bytes, decoded and stripped of metadata', async () => {
  const jpeg = await exifJpeg();
  assert.ok((await sharp(jpeg).metadata()).exif);
  const out = await processImage(jpeg, 'avatar');
  assert.equal(out.type, 'image/jpeg');
  assert.equal((await sharp(out.bytes).metadata()).exif, undefined);
  assert.equal(out.bytes.includes(Buffer.from('secret-camera-owner')), false);
  // Orientation 6 turns the 64x48 photo upright to 48x64.
  assert.deepEqual([out.width, out.height], [48, 64]);

  const big = await solid(3000, 1000).png().toBuffer();
  const scaled = await processImage(big, 'avatar');
  assert.deepEqual([scaled.width, scaled.height], [512, 171]);

  const gif = await processImage(await animatedGif(), 'media');
  assert.equal(gif.type, 'image/gif');
  assert.equal(gif.frames, 3);
  assert.equal((await sharp(gif.bytes, {animated: true}).metadata()).pages, 3);
});

test('non-images, SVG, mismatched and oversized files are refused', async () => {
  await assert.rejects(processImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), 'avatar'), {status: 415});
  await assert.rejects(processImage(Buffer.from('#!/bin/sh\necho not an image, renamed to .png\n'), 'avatar'), {status: 415});
  const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
  assert.equal(sniff(fakePng), 'png');
  await assert.rejects(processImage(fakePng, 'avatar'), {status: 415});
  await assert.rejects(processImage(Buffer.alloc(2 * 1024 * 1024 + 1, 1), 'avatar'), {status: 413});
  await assert.rejects(processImage(await solid(8, 8).png().toBuffer(), 'banner'), {status: 400});
  await assert.rejects(processImage(Buffer.alloc(0), 'avatar'), {status: 400});
});

test('uploaded logos need no separate source link, other image links still do', async () => {
  const store = new MemoryStore(), api = domain(store, {listings: []}, origin, {media: memoryMedia()});
  await api.saveProfile(alice, {handle: 'alice-tools', displayName: 'Alice', discoverable: true});
  const tool = {name: 'Example tool', summary: 'A focused example for agents.', type: 'CLI', category: 'Coding', repository: 'https://example.org/docs', version: '1.0', license: 'MIT', installation: 'Install the complete package.', imageAlt: 'Logo'};
  await api.saveTool(alice, {...tool, imageUrl: MEDIA_BASE + 'a'.repeat(64) + '.png'});
  await assert.rejects(api.saveTool(alice, {...tool, imageUrl: 'https://example.org/logo.png'}), /source URL/);
});

test('HTTP upload: same-origin, signed in, verified, stored once under its hash, with a daily cap', async t => {
  const media = memoryMedia(), users = {alice, carol};
  const auth = {getUser: async uid => ({...users[uid], emailVerified: users[uid]?.email_verified}), verifySessionCookie: async token => { if (!users[token]) throw Error('bad'); return users[token]; }};
  const store = new MemoryStore();
  const {app} = await createApp({store, auth, origin, media, contributors: async () => new Map()});
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => new Promise(r => server.close(r)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const png = await solid(20, 20).png().toBuffer();
  const send = (body, {user = 'alice', kind = 'avatar', headers = {}} = {}) => fetch(base + '/api/me/uploads/' + kind, {method: 'POST', body,
    headers: {Origin: origin, Cookie: '__session=' + user, 'Content-Type': 'image/png', ...headers}});

  assert.equal((await send(png, {headers: {Origin: 'https://evil.example'}})).status, 403);
  assert.equal((await send(png, {user: 'nobody'})).status, 401);
  assert.equal((await send(png, {user: 'carol'})).status, 403);
  const first = await send(png); assert.equal(first.status, 200);
  const {url, type, width} = await first.json();
  assert.match(url, /^https:\/\/storage\.googleapis\.com\/[a-z0-9-]+\/[0-9a-f]{64}\.png$/);
  assert.equal(type, 'image/png'); assert.equal(width, 20);
  assert.equal((await (await send(png)).json()).url, url);
  assert.equal(media.objects.size, 1);
  const refused = await send(Buffer.from('not an image at all'), {headers: {'Content-Type': 'image/png'}});
  assert.equal(refused.status, 415); assert.match((await refused.json()).error, /PNG, JPG, WebP or GIF/);
  assert.equal((await send(Buffer.alloc(10 * 1024 * 1024, 1))).status, 413);
  for (let i = 0; i < 37; i++) await send(png);
  assert.equal((await send(png)).status, 429);
});

test('logo transparency detection, optional detail header logo, carousel layout and listing boost emerald copy', async () => {
  const transparentPng = await sharp({create: {width: 32, height: 32, channels: 4, background: {r: 0, g: 0, b: 0, alpha: 0}}})
    .composite([{input: await sharp({create: {width: 12, height: 12, channels: 4, background: {r: 20, g: 160, b: 80, alpha: 255}}}).png().toBuffer(), left: 10, top: 10}])
    .png().toBuffer();
  const opaquePng = await solid(32, 32).png().toBuffer();

  assert.equal((await processImage(transparentPng, 'logo')).transparent, true);
  assert.equal((await processImage(opaquePng, 'logo')).transparent, false);

  const {detail} = await import('../render.js');
  const baseTool = {
    id: 'demo-tool', name: 'Demo Tool', summary: 'Clean tool summary.', category: 'Coding', type: 'MCP server',
    repository: 'https://example.org/demo', version: '1.0', license: 'MIT',
    installation: [{title: 'Install', body: 'Run npx demo'}], manual_setup: [], pricing: 'Free',
    author: 'alice-tools', review: {reviewed_at: '2026-12-17', evidence: 'Checked'},
    image: {url: MEDIA_BASE + 'a'.repeat(64) + '.png', alt: 'Logo', source: MEDIA_BASE + 'a'.repeat(64) + '.png', transparent: true},
    media: [{url: 'https://example.org/1.gif', alt: 'First'}, {url: 'https://example.org/2.gif', alt: 'Second'}],
    media_layout: 'carousel'
  };

  const carouselHtml = detail(baseTool, origin, {handle: 'alice-tools', displayName: 'Alice'});
  assert.ok(carouselHtml.includes('detail-title-logo is-boxless'));
  assert.ok(carouselHtml.includes('data-media-carousel'));
  assert.ok(carouselHtml.includes('1 / 2'));
  assert.ok(carouselHtml.includes('/assets/emerald.svg'));
  assert.ok(carouselHtml.includes('7-day listing boost'));
  assert.ok(!carouselHtml.includes('7-day Workshop boost'));

  const noHeaderHtml = detail({...baseTool, image: {...baseTool.image, in_header: false, transparent: false}, media_layout: 'grid'}, origin, {handle: 'alice-tools', displayName: 'Alice'});
  assert.ok(!noHeaderHtml.includes('detail-title-row'));
  assert.ok(noHeaderHtml.includes('media-grid'));
});
