// Draws site/assets/emerald.svg: a tall hexagonal emerald cut into low-poly facets, after the reference art.
// Run: node scripts/emerald.mjs
import { writeFileSync } from 'node:fs';
import { facetLight, ramp, seeded } from '../backend/facets.js';

const rand = seeded(11), j = s => (rand() - 0.5) * s;
// Rows of points from top to bottom. The outer columns are the gem's edges (low); inner points rise toward the middle.
const W = 20, H = 34, top = 6.5, bottom = 27.5;
const rowYs = [top, 11.5, 16.5, 22, bottom];
const rows = [[[10, 0.4, 0]],
  ...rowYs.map((y, r) => [2, 6, 10, 14, 18].map((x, c) => c === 0 || c === 4 ? [x, y, 0] : [x + j(2.2), y + (r === 0 || r === 4 ? 0 : j(2.6)), 3.2 - Math.abs(x - 10) * 0.22 + j(1.4)])),
  [[10, H - 0.4, 0]]];
const tris = [];
// Fans at the two points, strips between the middle rows with alternating diagonals.
for (let c = 0; c < 4; c++) tris.push([rows[0][0], rows[1][c], rows[1][c + 1]], [rows[6][0], rows[5][c + 1], rows[5][c]]);
for (let r = 1; r < 5; r++) for (let c = 0; c < 4; c++) {
  const a = rows[r][c], b = rows[r][c + 1], d = rows[r + 1][c], e = rows[r + 1][c + 1];
  if ((r + c) % 2) tris.push([a, b, e], [a, e, d]); else tris.push([a, b, d], [b, e, d]);
}
const r1 = n => Math.round(n * 100) / 100;
const path = t => 'M' + t.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L') + 'Z';
const facets = tris.map(t => { const c = ramp('#04521c', '#12c84a', '#b4ffcb', facetLight(...t, j(0.22))); return `<path d="${path(t)}" fill="${c}" stroke="${c}" stroke-width=".12" stroke-linejoin="round"/>`; }).join('');
const outline = `M10 0.4L18 ${top}V${bottom}L10 ${H - 0.4}L2 ${bottom}V${top}Z`;
const sparkle = (x, y, s) => `<path d="M${x} ${y - s}L${x + s * .28} ${y - s * .28}L${x + s} ${y}L${x + s * .28} ${y + s * .28}L${x} ${y + s}L${x - s * .28} ${y + s * .28}L${x - s} ${y}L${x - s * .28} ${y - s * .28}Z" fill="#fff"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Emerald"><path d="${outline}" fill="#12c84a"/>${facets}<path d="${outline}" fill="none" stroke="#04431f" stroke-width=".7" stroke-linejoin="round"/>${sparkle(6.2, 9.2, 1.8)}${sparkle(14.6, 24.4, 1)}</svg>\n`;
writeFileSync(new URL('../site/assets/emerald.svg', import.meta.url), svg);
console.log('emerald.svg', svg.length, 'bytes,', tris.length, 'facets');
