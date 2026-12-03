// Low-poly art for the builder jewel. A fixed triangle mesh with a height at each point; each triangle is
// shaded from its slope under one light, plus a small fixed variation, so it reads as cut metal.
// Everything here is computed once from constants, never from user input.

const LIGHT = (() => { const v = [-0.45, -0.75, 0.85], n = Math.hypot(...v); return v.map(x => x / n); })();

// Brightness 0..1 of a triangle given three [x, y, z] points (x right, y down, z toward the viewer).
export function facetLight(a, b, c, jitter = 0) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (n[2] < 0) n = n.map(x => -x);
  const len = Math.hypot(...n) || 1;
  const d = (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / len;
  return Math.min(1, Math.max(0, (d - 0.35) / 0.65 + jitter));
}

const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const toHex = rgb => '#' + rgb.map(x => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => toHex(hex(a).map((x, i) => x + (hex(b)[i] - x) * t));
// Dark to base to light, by brightness.
export const ramp = (dark, base, light, t) => t < 0.5 ? mix(dark, base, t / 0.5) : mix(base, light, (t - 0.5) / 0.5);
// A fixed pseudo-random sequence, so the art is the same on every render.
export const seeded = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// Left half of the jewel, traced from the reference drawing (x 0..50, y 0..32). Mirrored at x = 50.
const P = {
  A: [50, 11.2, 1], B: [45.6, 9.2, 1.5], C: [43.6, 5.4, 1.2], D: [44.4, 1.2, 0], E: [38.4, 4.8, 0.4], F: [36.8, 10.4, 0.6],
  G: [27.2, 9.6, 0.4], H: [19, 7, 0.3], T: [7.6, 0.6, 0], I: [14.4, 9.6, 0], J: [21.6, 15.6, 0], K: [32, 21, 0], L: [38.8, 20.8, 0],
  M: [46.8, 23.4, 0], N: [50, 30.6, 0],
  DT: [50, 12, 3.4], DL: [46, 16.4, 3.4], DB: [50, 21.4, 3.4],
  P1: [41.6, 6.6, 2.6], P2: [41.2, 14, 3.6], P3: [33.6, 15.4, 3], P4: [24.6, 12.6, 2.2], P5: [15.2, 5.8, 1], P6: [44.6, 20.4, 2.6], P7: [47.6, 25.6, 1.6]
};
// The traced drawing was too wide; the wings are pulled in toward the centre.
const SQUEEZE = 0.7;
for (const p of Object.values(P)) p[0] = 50 + (p[0] - 50) * SQUEEZE;
const TRIS = ['D C P1', 'D P1 E', 'C B P1', 'A B DT', 'B DL DT', 'B P1 DL', 'P1 P2 DL', 'E F P1', 'F P2 P1', 'F P3 P2', 'F G P3', 'G P4 P3',
  'G H P4', 'H P5 P4', 'H T P5', 'T I P5', 'I P4 P5', 'I J P4', 'J P3 P4', 'J K P3', 'K L P3', 'L P2 P3', 'L P6 P2', 'P2 P6 DL',
  'L M P6', 'M P7 P6', 'P6 P7 DB', 'P6 DB DL', 'M N P7', 'P7 N DB'].map(t => t.split(' '));
const OUTLINE = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'T', 'I', 'J', 'K', 'L', 'M', 'N'];
const flip = p => [100 - p[0], p[1], p[2]];
const r = n => Math.round(n * 10) / 10;
const pts = ps => ps.map(p => r(p[0]) + ' ' + r(p[1])).join('L');

// The mesh, with a brightness and a horizontal position (for multi-colour materials) per triangle.
const rand = seeded(7);
export const JEWEL_MESH = TRIS.flatMap(names => {
  const left = names.map(n => P[n]), jitter = (rand() - 0.5) * 0.18;
  return [left, left.map(flip)].map(tri => ({d: 'M' + pts(tri) + 'Z', light: facetLight(...tri, jitter), x: (tri.reduce((s, p) => s + p[0], 0) / 3 - 19.4) / 61.2}));
});
export const JEWEL_OUTLINE = 'M' + pts(OUTLINE.map(n => P[n])) + 'L' + pts(OUTLINE.slice(0, -1).reverse().map(n => flip(P[n]))) + 'Z';
// The centre gem: four facets of a diamond.
export const JEWEL_GEM = [['DT', 'DL'], ['DL', 'DB']].flatMap(([a, b], i) => {
  const c = [50, 16.6, 4.4], tri = [P[a], P[b], c];
  return [tri, tri.map(flip)].map((t, j) => ({d: 'M' + pts(t) + 'Z', light: [0.95, 0.55, 0.7, 0.3][i * 2 + j]}));
});
export const JEWEL_VIEWBOX = '19.4 -0.4 61.2 32';
