// Canonical coding language normalization, alias resolution, and 32x32 pixel icon lookup.

export const SUGGESTED_LANGUAGES = [
  'Rust', 'Python', 'TypeScript', 'JavaScript', 'Go', 'C++', 'C', 'Assembly', 'Blood', 'Zig', 'Shell'
];

const KNOWN_LANGUAGES = [
  {slug: 'rust', name: 'Rust', icon: 'rust', aliases: ['rust', 'rs', 'rustlang']},
  {slug: 'cpp', name: 'C++', icon: 'cpp', aliases: ['c++', 'cpp', 'cxx', 'cplusplus', 'c plus plus']},
  {slug: 'c', name: 'C', icon: 'c', aliases: ['c', 'clang', 'c99', 'c11', 'c17', 'c23']},
  {slug: 'assembly', name: 'Assembly', icon: 'assembly', aliases: ['assembly', 'asm', 'x86', 'x86_64', 'x86-64', 'arm64', 'aarch64', 'nasm', 'masm', 'gas']},
  {slug: 'blood', name: 'Blood', icon: 'blood', aliases: ['blood', 'blood-lang', 'bloodlang']},
  {slug: 'python', name: 'Python', icon: 'python', aliases: ['python', 'py', 'python3']},
  {slug: 'typescript', name: 'TypeScript', icon: 'typescript', aliases: ['typescript', 'ts']},
  {slug: 'javascript', name: 'JavaScript', icon: 'javascript', aliases: ['javascript', 'js', 'node', 'nodejs', 'node.js', 'ecmascript']},
  {slug: 'go', name: 'Go', icon: 'go', aliases: ['go', 'golang']},
  {slug: 'zig', name: 'Zig', icon: 'zig', aliases: ['zig', 'ziglang']},
  {slug: 'shell', name: 'Shell', icon: 'shell', aliases: ['shell', 'bash', 'sh', 'zsh', 'fish', 'powershell', 'pwsh']}
];

const BY_ALIAS = new Map();
const BY_SLUG = new Map();
for (const entry of KNOWN_LANGUAGES) {
  BY_SLUG.set(entry.slug, entry);
  for (const a of entry.aliases) BY_ALIAS.set(a, entry);
}

const VALID_CUSTOM_RE = /^[A-Za-z0-9][A-Za-z0-9_+.#/ -]{0,39}$/;

/** Normalize a user-supplied coding language label, or return '' when blank/invalid. */
export function normalizeLanguage(raw) {
  const s = String(raw ?? '');
  if (/[\r\n\t]/.test(s)) return '';
  const cleaned = s.replace(/ +/g, ' ').trim();
  if (!cleaned) return '';
  const hit = BY_ALIAS.get(cleaned.toLowerCase());
  if (hit) return hit.name;
  return VALID_CUSTOM_RE.test(cleaned) ? cleaned : '';
}

/** Return URL-safe slug for filtering (?language=<slug>). */
export function languageSlug(raw) {
  const norm = normalizeLanguage(raw);
  if (!norm) return '';
  const lc = norm.toLowerCase();
  const hit = BY_ALIAS.get(lc);
  if (hit) return hit.slug;
  if (lc === 'c#') return 'csharp';
  if (lc === 'f#') return 'fsharp';
  return lc.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || '';
}

/** Return canonical display name, filter slug, and asset URL for a listing language. */
export function languageMeta(raw) {
  const name = normalizeLanguage(raw);
  if (!name) return null;
  const hit = BY_ALIAS.get(name.toLowerCase());
  const slug = hit ? hit.slug : languageSlug(name);
  const icon = hit ? hit.icon : 'code';
  return {name, slug, iconUrl: `/assets/languages/${icon}.png`};
}

/** Parse a comma-separated query filter string into unique canonical language slugs. */
export function normalizeLanguageFilterList(raw) {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  const out = [];
  const seen = new Set();
  for (const part of items) {
    const cleaned = String(part || '').trim().toLowerCase();
    if (!cleaned || cleaned === 'all') continue;
    const hit = BY_ALIAS.get(cleaned) || BY_SLUG.get(cleaned);
    const slug = hit ? hit.slug : languageSlug(part);
    if (slug && !seen.has(slug)) { seen.add(slug); out.push(slug); }
  }
  return out;
}
