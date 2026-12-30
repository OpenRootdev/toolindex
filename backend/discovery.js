// Fast, zero-dependency discovery engine for ToolIndex agents (CLI, MCP, REST API).
// Provides shorthand alias resolution, multi-token relevance ranking, facets/topics extraction,
// compact JSON projections, field allowlists, and ultra-low-token TSV/plain-text serialization.
import { normalizeLanguage, languageSlug, normalizeLanguageFilterList } from './languages.js';

export const TYPE_ALIASES = new Map([
  ['skill', 'Skill'], ['skills', 'Skill'], ['agent skill', 'Skill'], ['agent skills', 'Skill'], ['agent-skill', 'Skill'],
  ['mcp', 'MCP server'], ['mcp server', 'MCP server'], ['mcp servers', 'MCP server'], ['mcp-server', 'MCP server'], ['mcp_server', 'MCP server'], ['model context protocol', 'MCP server'],
  ['cli', 'CLI'], ['clis', 'CLI'], ['command line', 'CLI'], ['command-line', 'CLI'], ['terminal', 'CLI'], ['shell', 'CLI'],
  ['api', 'API'], ['apis', 'API'], ['rest', 'API'], ['sdk', 'API'],
  ['lib', 'Library'], ['library', 'Library'], ['libraries', 'Library'], ['package', 'Library'], ['packages', 'Library'],
  ['plugin', 'Plugin'], ['plugins', 'Plugin'], ['plug-in', 'Plugin'], ['plug-ins', 'Plugin'], ['extension', 'Plugin'], ['extensions', 'Plugin'], ['addon', 'Plugin'], ['addons', 'Plugin'], ['add-on', 'Plugin'], ['add-ons', 'Plugin'],
  ['workflow', 'Workflow'], ['workflows', 'Workflow'], ['automation', 'Workflow'],
  ['harness', 'Harness'], ['harnesses', 'Harness'],
  ['other', 'Other']
]);

export const CATEGORY_ALIASES = new Map([
  ['creative', 'Creative'], ['design', 'Creative'], ['art', 'Creative'], ['media', 'Creative'], ['video', 'Creative'], ['audio', 'Creative'], ['image', 'Creative'],
  ['3d', '3D & Blender'], ['blender', '3D & Blender'], ['3d & blender', '3D & Blender'], ['3d and blender', '3D & Blender'], ['3d-blender', '3D & Blender'], ['3d_blender', '3D & Blender'], ['cad', '3D & Blender'],
  ['coding', 'Coding'], ['code', 'Coding'], ['dev', 'Coding'], ['development', 'Coding'], ['programming', 'Coding'], ['developer', 'Coding'],
  ['research', 'Research'], ['search', 'Research'], ['web', 'Research'], ['docs', 'Research'], ['knowledge', 'Research'],
  ['data', 'Data'], ['db', 'Data'], ['database', 'Data'], ['sql', 'Data'], ['analytics', 'Data'], ['etl', 'Data'],
  ['ops', 'Operations'], ['operations', 'Operations'], ['devops', 'Operations'], ['infra', 'Operations'], ['infrastructure', 'Operations'], ['cloud', 'Operations'], ['security', 'Operations'], ['deploy', 'Operations'],
  ['other', 'Other']
]);

export const SORT_OPTIONS = ['relevance', 'popular', 'recent', 'name', 'id'];

export const ALLOWED_FIELDS = new Set([
  'id', 'name', 'type', 'category', 'language', 'open_source', 'summary', 'url', 'md_url',
  'repo', 'license', 'version', 'awarded', 'visits', 'reviewed', 'author', 'commands'
]);

const SHORT_TECH_TOPICS = new Set(['3d', 'db', 'go', 'js', 'ml', 'os', 'pg', 'pr', 'qa', 'qr', 'sh', 'ts', 'ui', 'ux', 'vm', 'ws', 'ci', 'cd']);

const TOPIC_STOP = new Set([
  'about', 'across', 'adds', 'after', 'agent', 'agents', 'ai', 'all', 'also', 'and', 'any', 'app', 'apps', 'are',
  'based', 'both', 'build', 'built', 'can', 'check', 'checks', 'clean', 'cli', 'code', 'coding', 'command',
  'commands', 'compare', 'connect', 'control', 'core', 'create', 'custom', 'data', 'default', 'dev', 'developer',
  'developers', 'direct', 'directory', 'docs', 'each', 'easy', 'fast', 'file', 'files', 'find', 'for',
  'free', 'from', 'full', 'get', 'give', 'given', 'harness', 'has', 'have', 'help', 'helps', 'here',
  'host', 'hosted', 'how', 'http', 'https', 'include', 'includes', 'including', 'index', 'info',
  'input', 'install', 'installation', 'into', 'its', 'just', 'keep', 'key', 'keys', 'let', 'lets',
  'library', 'light', 'like', 'line', 'link', 'links', 'list', 'listed', 'listing', 'local', 'locally',
  'make', 'makes', 'manage', 'manual', 'many', 'may', 'mcp', 'mit', 'mode', 'model', 'models', 'more',
  'most', 'multi', 'need', 'needed', 'new', 'next', 'node', 'none', 'not', 'notes', 'now', 'one',
  'only', 'open', 'optional', 'other', 'our', 'out', 'output', 'over', 'own', 'package', 'page',
  'pages', 'per', 'platform', 'plugin', 'project', 'projects', 'protocol', 'public', 'query', 'quick',
  'read', 'ready', 'real', 'repo', 'repository', 'request', 'requires', 'research', 'results', 'return',
  'returns', 'review', 'reviewed', 'run', 'running', 'runs', 'same', 'save', 'scope', 'script',
  'scripts', 'see', 'send', 'server', 'servers', 'service', 'services', 'set', 'setup', 'share',
  'shared', 'shell', 'short', 'show', 'simple', 'single', 'site', 'skill', 'skills', 'small', 'some',
  'source', 'start', 'step', 'steps', 'still', 'support', 'supports', 'system', 'take', 'task', 'tasks',
  'terms', 'test', 'text', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they',
  'this', 'through', 'time', 'token', 'tokens', 'tool', 'toolindex', 'tools', 'top', 'turn', 'two',
  'type', 'under', 'update', 'url', 'use', 'used', 'user', 'users', 'uses', 'using', 'via', 'view',
  'want', 'way', 'web', 'well', 'what', 'when', 'where', 'which', 'while', 'who', 'will', 'with',
  'without', 'work', 'workflow', 'workflows', 'working', 'works', 'write', 'you', 'your', 'zero',
  'finds', 'gets', 'gives', 'keeps', 'shows', 'turns', 'uses', 'runs', 'sets', 'real-time', 'built-in', 'self-hosted',
  'before', 'plus', 'call', 'live', 'account', 'accounts', 'every', 'first', 'without'
]);

const cleanCell = v => String(v ?? '').replace(/[\t\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

export function parseBoolParam(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(s)) return false;
  return undefined;
}

export function normalizeFilterList(raw, aliasMap) {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  const out = [];
  const seen = new Set();
  for (const part of items) {
    const key = String(part || '').trim().toLowerCase();
    if (!key || key === 'all') continue;
    const canonical = aliasMap.get(key) || String(part).trim();
    const lc = canonical.toLowerCase();
    if (!seen.has(lc)) { seen.add(lc); out.push(canonical); }
  }
  return out;
}

export function tokenize(text) {
  if (!text) return [];
  const matches = String(text).toLowerCase().match(/[a-z0-9][a-z0-9+#.-]{0,39}/g) || [];
  const out = [];
  const seen = new Set();
  for (const raw of matches) {
    const tok = raw.replace(/[.-]+$/, '');
    if (!tok) continue;
    if (!seen.has(tok)) {
      seen.add(tok);
      out.push(tok);
      if (out.length >= 12) break;
    }
  }
  return out;
}

export function extractCommands(entry) {
  const cmds = [];
  for (const step of entry.installation || []) {
    if (step?.command && String(step.command).trim()) {
      cmds.push(String(step.command).trim());
    }
  }
  return cmds;
}

function searchableParts(entry, isAwarded) {
  const contents = entry.contents
    ? Object.entries(entry.contents).map(([k, v]) => k + ' ' + (Array.isArray(v) ? v.join(' ') : String(v))).join(' ')
    : '';
  const install = (entry.installation || [])
    .map(s => [s.title, s.body, s.command].filter(Boolean).join(' '))
    .join(' ');
  const notes = (entry.notes || []).join(' ');
  const manual = (entry.manual_setup || []).join(' ');
  return {
    id: String(entry.id || '').toLowerCase(),
    name: String(entry.name || '').toLowerCase(),
    summary: String(entry.summary || '').toLowerCase(),
    meta: [entry.type, entry.category, normalizeLanguage(entry.language), entry.license, entry.author, contents, isAwarded ? 'awarded' : ''].filter(Boolean).join(' ').toLowerCase(),
    body: [entry.repository, entry.distribution?.url, install, manual, notes].filter(Boolean).join(' ').toLowerCase()
  };
}

// Synonym groups for search matching: searching any word in a group also matches listings containing its siblings.
const SEARCH_SYNONYM_GROUPS = [
  {
    triggers: new Set(['addon', 'addons', 'add-on', 'add-ons', 'plugin', 'plugins', 'plug-in', 'plug-ins', 'extension', 'extensions']),
    stems: ['addon', 'add-on', 'plugin', 'plug-in', 'extension']
  }
];
export function expandSearchToken(tok) {
  const lc = String(tok || '').toLowerCase();
  for (const g of SEARCH_SYNONYM_GROUPS) {
    if (g.triggers.has(lc)) return g.stems;
  }
  return [lc];
}

function scoreEntry(parts, tokens, phrase, {isAwarded, visits}) {
  if (!tokens.length) return 0;
  const full = `${parts.id} ${parts.name} ${parts.summary} ${parts.meta} ${parts.body}`;
  const expanded = tokens.map(tok => ({tok, alts: expandSearchToken(tok)}));
  for (const {alts} of expanded) {
    if (!alts.some(a => full.includes(a))) return -1;
  }
  let score = 0;
  if (phrase) {
    if (parts.id === phrase || parts.name === phrase) score += 120;
    else if (parts.name.includes(phrase)) score += 50;
    else if (parts.summary.includes(phrase)) score += 25;
  }
  for (const {tok, alts} of expanded) {
    const exactMatch = full.includes(tok);
    const mult = exactMatch ? 1 : 0.75;
    const matchIn = field => exactMatch ? field.includes(tok) : alts.some(a => field.includes(a));
    if (exactMatch && (parts.id === tok || parts.name === tok)) score += 60;
    else if (matchIn(parts.id) || matchIn(parts.name)) score += 30 * mult;
    if (matchIn(parts.summary)) score += 15 * mult;
    if (matchIn(parts.meta)) score += 10 * mult;
    if (matchIn(parts.body)) score += 4 * mult;
  }
  if (isAwarded) score += 8;
  if (visits > 0) score += Math.min(10, Math.log10(visits + 1) * 3);
  return score;
}

export function compactTool(entry, {origin = 'https://toolindex.org', isAwarded = false, visits = 0, sort = 'id', includeDate = false} = {}) {
  const url = entry.url || `${origin}/tools/${entry.id}/`;
  const lang = normalizeLanguage(entry.language);
  const row = {
    id: entry.id,
    name: entry.name,
    type: entry.type || 'Harness',
    category: entry.category || 'Other',
    ...(lang ? {language: lang} : {}),
    ...(typeof entry.open_source === 'boolean' ? {open_source: entry.open_source} : {}),
    summary: entry.summary || '',
    url,
    ...(entry.repository ? {repo: entry.repository} : {})
  };
  if (isAwarded) row.awarded = true;
  if (sort === 'popular') row.visits = visits || 0;
  if (sort === 'recent' || includeDate) {
    const rev = (entry.publishedAt || entry.review?.reviewed_at || '').slice(0, 10);
    if (rev) row.reviewed = rev;
  }
  return row;
}

export function projectFields(entry, fieldList, {origin = 'https://toolindex.org', isAwarded = false, visits = 0} = {}) {
  const url = entry.url || `${origin}/tools/${entry.id}/`;
  const reviewed = (entry.review?.reviewed_at || entry.publishedAt || '').slice(0, 10);
  const out = {};
  for (const f of fieldList) {
    switch (f) {
      case 'id': out.id = entry.id; break;
      case 'name': out.name = entry.name; break;
      case 'type': out.type = entry.type || 'Harness'; break;
      case 'category': out.category = entry.category || 'Other'; break;
      case 'language': { const l = normalizeLanguage(entry.language); if (l) out.language = l; break; }
      case 'open_source': if (typeof entry.open_source === 'boolean') out.open_source = entry.open_source; break;
      case 'summary': out.summary = entry.summary || ''; break;
      case 'url': out.url = url; break;
      case 'md_url': out.md_url = url.endsWith('/') ? url + 'index.md' : url + '/index.md'; break;
      case 'repo': if (entry.repository) out.repo = entry.repository; break;
      case 'license': if (entry.license) out.license = entry.license; break;
      case 'version': if (entry.version) out.version = entry.version; break;
      case 'awarded': out.awarded = Boolean(isAwarded); break;
      case 'visits': out.visits = visits || 0; break;
      case 'reviewed': if (reviewed) out.reviewed = reviewed; break;
      case 'author': if (entry.author) out.author = entry.author; break;
      case 'commands': out.commands = extractCommands(entry); break;
    }
  }
  return out;
}

export function parseFieldList(raw) {
  if (!raw) return null;
  const parts = Array.isArray(raw) ? raw : String(raw).split(',');
  const out = [];
  const seen = new Set();
  for (const p of parts) {
    const k = String(p || '').trim().toLowerCase().replace(/^oss$/, 'open_source');
    if (ALLOWED_FIELDS.has(k) && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out.length ? out : null;
}

export function formatToolsTsv(entries, {fields = null, origin = 'https://toolindex.org', awardedMap = new Map(), visitsMap = {}} = {}) {
  const cols = fields || ['id', 'name', 'type', 'category', 'open_source', 'summary', 'url'];
  const header = cols.map(c => c === 'open_source' ? 'oss' : c).join('\t');
  const lines = [header];
  for (const entry of entries) {
    const isAwarded = awardedMap.has(entry.id);
    const visits = Number(visitsMap[entry.id]) || 0;
    const proj = projectFields(entry, cols, {origin, isAwarded, visits});
    const cells = cols.map(c => {
      if (c === 'open_source') return typeof proj.open_source === 'boolean' ? (proj.open_source ? 'yes' : 'no') : '-';
      if (c === 'awarded') return proj.awarded ? 'yes' : 'no';
      if (c === 'commands') return cleanCell((proj.commands || []).join(' ; '));
      if (c === 'summary' && !fields) {
        const s = cleanCell(proj.summary);
        return s.length > 140 ? s.slice(0, 137) + '...' : s;
      }
      return cleanCell(proj[c] ?? '');
    });
    lines.push(cells.join('\t'));
  }
  return lines.join('\n') + '\n';
}

export function compactToolDetail(entry, {origin = 'https://toolindex.org', awarded = null, visits = 0} = {}) {
  const url = entry.url || `${origin}/tools/${entry.id}/`;
  const commands = extractCommands(entry);
  const installation = (entry.installation || []).map(s => {
    const step = {title: s.title || '', body: s.body || ''};
    if (s.command) step.command = s.command;
    if (s.url) step.url = s.url;
    return step;
  });
  const pricingNote = (entry.notes || []).find(n => /^pricing:/i.test(String(n || '')));
  const notes = (entry.notes || []).filter(n => n && n !== pricingNote).slice(0, 6);
  const lang = normalizeLanguage(entry.language);
  const out = {
    id: entry.id,
    name: entry.name,
    type: entry.type || 'Harness',
    category: entry.category || 'Other',
    ...(lang ? {language: lang} : {}),
    version: entry.version || '',
    license: entry.license || '',
    ...(typeof entry.open_source === 'boolean' ? {open_source: entry.open_source} : {}),
    summary: entry.summary || '',
    url,
    md_url: url.endsWith('/') ? url + 'index.md' : url + '/index.md',
    ...(entry.repository ? {repo: entry.repository} : {}),
    ...(entry.distribution?.url && entry.distribution.url !== entry.repository ? {distribution: entry.distribution.url} : {}),
    ...(commands.length ? {commands} : {}),
    installation,
    ...(entry.manual_setup?.length ? {manual_setup: entry.manual_setup} : {}),
    ...(pricingNote ? {pricing: pricingNote.replace(/^pricing:\s*/i, '')} : {}),
    ...(notes.length ? {notes} : {}),
    ...(entry.author ? {author: entry.author} : {}),
    ...(entry.review?.reviewed_at ? {reviewed_at: entry.review.reviewed_at} : {}),
    ...(awarded ? {awarded: {rank: awarded.rank, reason: awarded.reason}} : {}),
    ...(visits > 0 ? {visits} : {})
  };
  return out;
}

export function formatToolDetailText(detail) {
  const tags = [detail.type, detail.category, detail.language, detail.version, detail.license];
  if (typeof detail.open_source === 'boolean') tags.push(detail.open_source ? 'open-source' : 'closed-source');
  if (detail.awarded) tags.push(`Awarded #${detail.awarded.rank}`);
  const lines = [
    `${detail.name} (${detail.id}) [${tags.filter(Boolean).join(' | ')}]`,
    detail.summary,
    `URL: ${detail.url}${detail.repo ? ` | Repo: ${detail.repo}` : ''}${detail.reviewed_at ? ` | Reviewed: ${detail.reviewed_at}` : ''}`
  ];
  if (detail.commands?.length) {
    lines.push('Commands:');
    for (const c of detail.commands) lines.push('  ' + c.replace(/\r?\n/g, '\n  '));
  }
  if (detail.installation?.length) {
    lines.push('Install:');
    for (const s of detail.installation) {
      const head = s.title ? `${s.title}: ` : '';
      lines.push(`- ${head}${cleanCell(s.body)}${s.url ? ` (${s.url})` : ''}`);
    }
  }
  if (detail.manual_setup?.length) {
    lines.push('Manual setup: ' + detail.manual_setup.map(cleanCell).join('; '));
  }
  if (detail.pricing) lines.push('Pricing: ' + cleanCell(detail.pricing));
  if (detail.notes?.length) lines.push('Notes: ' + detail.notes.map(cleanCell).join('; '));
  return lines.join('\n') + '\n';
}

export function extractFacets(listings, {awardedMap = new Map()} = {}) {
  const types = new Map();
  const categories = new Map();
  const languages = new Map();
  const topicCounts = new Map();
  let ossYes = 0, ossNo = 0;

  for (const e of listings) {
    const t = e.type || 'Harness';
    const c = e.category || 'Other';
    const l = normalizeLanguage(e.language);
    types.set(t, (types.get(t) || 0) + 1);
    categories.set(c, (categories.get(c) || 0) + 1);
    if (l) languages.set(l, (languages.get(l) || 0) + 1);
    if (e.open_source === true) ossYes++;
    else if (e.open_source === false) ossNo++;

    const seenInDoc = new Set();
    const text = [e.id, e.name, e.summary, e.contents ? Object.values(e.contents).flat().join(' ') : ''].join(' ').toLowerCase();
    const words = text.match(/[a-z][a-z0-9+#-]{1,24}|3d/g) || [];
    for (const raw of words) {
      const w = raw.replace(/-+$/g, '');
      if ((w.length < 3 && !SHORT_TECH_TOPICS.has(w)) || TOPIC_STOP.has(w) || /^\d+$/.test(w)) continue;
      if (!seenInDoc.has(w)) {
        seenInDoc.add(w);
        topicCounts.set(w, (topicCounts.get(w) || 0) + 1);
      }
    }
  }

  const sortMap = m => Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
  const topTopics = [...topicCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 30)
    .map(([topic, count]) => ({topic, count}));

  return {
    total: listings.length,
    open_source: {yes: ossYes, no: ossNo},
    awarded: awardedMap.size,
    types: sortMap(types),
    categories: sortMap(categories),
    languages: sortMap(languages),
    top_topics: topTopics,
    sorts: ['relevance', 'popular', 'recent', 'name'],
    shorthands: {
      types: {mcp: 'MCP server', cli: 'CLI', skill: 'Skill', api: 'API', lib: 'Library', plugin: 'Plugin', workflow: 'Workflow', harness: 'Harness'},
      categories: {'3d': '3D & Blender', coding: 'Coding', research: 'Research', data: 'Data', ops: 'Operations', creative: 'Creative'}
    }
  };
}

export function formatFacetsText(facets) {
  const fmtPairs = obj => Object.entries(obj).map(([k, v]) => `${k} (${v})`).join(', ');
  const langLine = facets.languages && Object.keys(facets.languages).length ? [`Languages: ${fmtPairs(facets.languages)}`] : [];
  const topics = (facets.top_topics || []).slice(0, 20).map(t => `${t.topic}:${t.count}`).join(', ');
  return [
    `ToolIndex: ${facets.total} tools (open-source: ${facets.open_source.yes}, closed: ${facets.open_source.no}, awarded: ${facets.awarded})`,
    `Types: ${fmtPairs(facets.types)}`,
    `Categories: ${fmtPairs(facets.categories)}`,
    ...langLine,
    ...(topics ? [`Topics: ${topics}`] : []),
    `Sorts: ${(facets.sorts || []).join(', ')}`
  ].join('\n') + '\n';
}

export function formatCatalogMarkdown(entries, {total = entries.length, sort = 'id', filters = {}, origin = 'https://toolindex.org', awardedMap = new Map(), visitsMap = {}} = {}) {
  const active = Object.entries(filters).filter(([, v]) => v !== undefined && v !== '' && v !== null).map(([k, v]) => `${k}=${v}`);
  const lines = [
    '# ToolIndex',
    '',
    '> Open directory of tools AI agents can use: skills, MCP servers, CLIs, APIs, libraries, plugins, workflows and harnesses.',
    '',
    `Showing ${entries.length} of ${total} matching tools (sort: ${sort}${active.length ? '; filters: ' + active.join(', ') : ''}).`,
    `Facets API: ${origin}/api/public/facets | Compact TSV API: ${origin}/api/public/tools?view=compact&format=tsv | Agent guide: ${origin}/developers/index.md`,
    ''
  ];
  if (!entries.length) {
    lines.push('No published tools match these filters.');
    return lines.join('\n') + '\n';
  }
  for (const e of entries) {
    const url = e.url || `${origin}/tools/${e.id}/`;
    const mdUrl = url.endsWith('/') ? url + 'index.md' : url + '/index.md';
    const rev = (e.review?.reviewed_at || e.publishedAt || '').slice(0, 10);
    const meta = [
      e.type || 'Harness',
      e.category || 'Other',
      normalizeLanguage(e.language),
      typeof e.open_source === 'boolean' ? (e.open_source ? 'open-source' : 'closed-source') : '',
      awardedMap.has(e.id) ? 'Awarded' : '',
      sort === 'popular' && visitsMap[e.id] ? `${visitsMap[e.id]} visits` : '',
      rev ? `reviewed ${rev}` : ''
    ].filter(Boolean).join(' · ');
    lines.push(`- **[${cleanCell(e.name)}](${mdUrl})** (${meta}): ${cleanCell(e.summary)}${e.repository ? ` | [Source](${e.repository})` : ''}`);
  }
  return lines.join('\n') + '\n';
}

export function parseSinceMs({since = '', days, nowMs = Date.now()} = {}) {
  let cutoff = 0;
  const text = String(since).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (match) {
    const [, year, month, day] = match;
    const ms = Date.parse(`${year}-${month}-${day}T00:00:00Z`);
    if (Number.isFinite(ms)) {
      const date = new Date(ms);
      if (date.getUTCFullYear() === Number(year) &&
          date.getUTCMonth() + 1 === Number(month) &&
          date.getUTCDate() === Number(day)) {
        cutoff = Math.max(cutoff, ms);
      }
    }
  }
  const d = Number(days);
  if (Number.isFinite(d) && d > 0 && d <= 3650) {
    cutoff = Math.max(cutoff, nowMs - d * 86400000);
  }
  return cutoff;
}

export function searchCatalog(listings, {
  query = '',
  topic = '',
  type = '',
  category = '',
  language = '',
  openSource,
  awarded,
  hasMedia,
  since = '',
  days,
  nowMs = Date.now(),
  sort = '',
  limit = 20,
  after = '',
  offset = 0,
  awardedMap = new Map(),
  visitsMap = {}
} = {}) {
  const typeList = normalizeFilterList(type, TYPE_ALIASES).map(s => s.toLowerCase());
  const catList = normalizeFilterList(category, CATEGORY_ALIASES).map(s => s.toLowerCase());
  const langList = normalizeLanguageFilterList(language);
  const openBool = parseBoolParam(openSource);
  const awardedBool = parseBoolParam(awarded);
  const mediaBool = parseBoolParam(hasMedia);
  const sinceMs = parseSinceMs({since, days, nowMs});

  const combinedQuery = [query, topic].filter(Boolean).join(' ').trim();
  const tokens = tokenize(combinedQuery);
  const phrase = combinedQuery.toLowerCase();

  const hasFilters = Boolean(
    tokens.length || typeList.length || catList.length || langList.length || sinceMs > 0 ||
    openBool !== undefined || awardedBool !== undefined || mediaBool !== undefined
  );
  const sortMode = SORT_OPTIONS.includes(sort)
    ? sort
    : (tokens.length ? 'relevance' : (sinceMs > 0 ? 'recent' : (hasFilters ? 'popular' : 'id')));

  const dateOf = e => Date.parse(e.publishedAt || e.review?.reviewed_at || '') || 0;
  const matched = [];
  for (const e of listings) {
    if (typeList.length && !typeList.includes(String(e.type || 'Harness').toLowerCase())) continue;
    if (catList.length && !catList.includes(String(e.category || 'Other').toLowerCase())) continue;
    if (langList.length && !langList.includes(languageSlug(e.language))) continue;
    if (openBool !== undefined && e.open_source !== openBool) continue;
    const isAwarded = awardedMap.has(e.id);
    if (awardedBool !== undefined && isAwarded !== awardedBool) continue;
    const toolHasMedia = Boolean((e.media && e.media.length) || e.image?.url);
    if (mediaBool !== undefined && toolHasMedia !== mediaBool) continue;
    if (sinceMs > 0 && dateOf(e) < sinceMs) continue;

    const visits = Number(visitsMap[e.id]) || 0;
    let score = 0;
    if (tokens.length) {
      const parts = searchableParts(e, isAwarded);
      score = scoreEntry(parts, tokens, phrase, {isAwarded, visits});
      if (score < 0) continue;
    }
    matched.push({entry: e, score, visits, isAwarded});
  }

  matched.sort((a, b) => {
    if (sortMode === 'relevance') {
      return (b.score - a.score) || (b.visits - a.visits) || a.entry.id.localeCompare(b.entry.id);
    }
    if (sortMode === 'popular') {
      return (b.visits - a.visits) || ((b.isAwarded ? 1 : 0) - (a.isAwarded ? 1 : 0)) || a.entry.id.localeCompare(b.entry.id);
    }
    if (sortMode === 'recent') {
      return (dateOf(b.entry) - dateOf(a.entry)) || (b.visits - a.visits) || a.entry.id.localeCompare(b.entry.id);
    }
    if (sortMode === 'name') {
      return String(a.entry.name || '').localeCompare(String(b.entry.name || ''), 'en', {sensitivity: 'base'}) || a.entry.id.localeCompare(b.entry.id);
    }
    return a.entry.id.localeCompare(b.entry.id);
  });

  const total = matched.length;
  let start = 0;
  if (after) {
    if (sortMode === 'id') {
      const idx = matched.findIndex(m => m.entry.id > after);
      start = idx === -1 ? matched.length : idx;
    } else {
      const idx = matched.findIndex(m => m.entry.id === after);
      start = idx === -1 ? 0 : idx + 1;
    }
  } else if (offset > 0) {
    start = Math.min(matched.length, offset);
  }

  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const slice = matched.slice(start, start + safeLimit);
  const hasMore = start + slice.length < matched.length;
  const next = hasMore && slice.length ? slice.at(-1).entry.id : null;

  return {
    items: slice.map(m => m.entry),
    total,
    sort: sortMode,
    next
  };
}
