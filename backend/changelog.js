// Per-listing Changelog: merges GitHub PR `changelog` entries from data/listings/*.json
// with live creator-posted entries stored in Firestore (`toolChangelogs`).
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { guardrails, maskSwears } from './moderation.js';

const fail = (status, message) => Object.assign(new Error(message), {status});

export const CHANGE_TYPES = [
  {id: 'new', label: 'New'},
  {id: 'improved', label: 'Improved'},
  {id: 'fixed', label: 'Fixed'},
  {id: 'breaking', label: 'Breaking'},
  {id: 'announcement', label: 'Announcement'}
];
const TYPE_IDS = CHANGE_TYPES.map(t => t.id);

const entrySchema = z.object({
  title: z.string().trim().min(3, 'Give a title of at least 3 characters.').max(120, 'Keep the title under 120 characters.'),
  body: z.string().trim().min(10, 'Write at least 10 characters describing what changed.').max(4000, 'Keep update details under 4,000 characters.'),
  type: z.enum(TYPE_IDS).default('new'),
  version: z.string().trim().max(40, 'Keep version under 40 characters.').default(''),
  date: z.string().trim().regex(/^(?:|\d{4}-\d{2}-\d{2})$/, 'Use YYYY-MM-DD date format.').default('')
}).strict();

const normalizeDate = (raw, nowMs) => {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return new Date(nowMs).toISOString().slice(0, 10);
};

const normStaticEntries = (tool) => {
  if (!Array.isArray(tool?.changelog)) return [];
  return tool.changelog.map((c, idx) => ({
    id: `ghpr--${tool.id}--${idx}`,
    toolId: tool.id,
    title: String(c.title || '').trim(),
    body: String(c.body || '').trim(),
    type: TYPE_IDS.includes(c.type) ? c.type : 'new',
    version: String(c.version || '').trim(),
    date: String(c.date || '').slice(0, 10),
    createdAt: (String(c.date || '').slice(0, 10) || '1970-01-01') + 'T12:00:00.000Z',
    source: 'github',
    editable: false
  })).filter(c => c.title && c.body);
};

const sortNewest = (a, b) =>
  String(b.date || '').localeCompare(String(a.date || ''))
  || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  || String(a.id || '').localeCompare(String(b.id || ''));

const PLATFORM_CHANGELOG_URL = 'https://github.com/OpenRootdev/toolindex/blob/main/CHANGELOG.md';
const normPlatformEntries = (rows) => {
  if (!Array.isArray(rows)) return [];
  return rows.map((c, idx) => {
    const date = String(c.date || '').slice(0, 10);
    const at = typeof c.at === 'string' && c.at ? c.at : ((date || '1970-01-01') + 'T12:00:00.000Z');
    return {
      id: 'platform--' + String(c.id || idx),
      isPlatform: true,
      toolId: '',
      toolName: 'ToolIndex',
      toolType: 'Platform',
      toolCategory: '',
      toolImage: null,
      title: String(c.title || '').trim(),
      body: String(c.body || '').trim(),
      type: TYPE_IDS.includes(c.type) ? c.type : 'new',
      version: String(c.version || '').trim(),
      date,
      at,
      url: typeof c.url === 'string' && /^https:\/\//i.test(c.url) ? c.url : PLATFORM_CHANGELOG_URL,
      handle: '',
      displayName: 'ToolIndex',
      avatar: '',
      standing: {},
      source: 'platform'
    };
  }).filter(c => c.title && c.body);
};

export function changelogModule(store, {profileOf, ownerOf, toolExists, catalog, quota, platformEntries = [], now = () => Date.now()}) {
  async function assertOwner(user, toolId) {
    if (!user.email_verified) throw fail(403, 'Verify your email before posting updates.');
    if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
    const [profile, ownerUid] = await Promise.all([profileOf(user.uid), ownerOf(toolId)]);
    if (!profile) throw fail(412, 'Create your profile before posting changelog updates.');
    if (ownerUid !== user.uid && !user.admin) throw fail(403, 'Only the listing owner can post or edit changelog entries.');
    return profile;
  }

  function validateInput(input, nowMs) {
    const parsed = entrySchema.parse(input || {});
    const title = maskSwears(parsed.title.replace(/[\r\n]+/g, ' '));
    const body = maskSwears(parsed.body.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n'));
    const bad = guardrails(title + '\n' + body, {maxLinks: 5});
    if (bad) throw fail(422, bad);
    const date = normalizeDate(parsed.date, nowMs);
    return {title, body, type: parsed.type, version: parsed.version, date};
  }

  return {
    CHANGE_TYPES,
    platform() {
      return normPlatformEntries(platformEntries).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')) || sortNewest(a, b));
    },
    async forTool(toolId, user = null) {
      const [cat, liveRows] = await Promise.all([
        catalog(),
        store.list('toolChangelogs', {filters: [['toolId', toolId]], limit: 100})
      ]);
      const tool = cat.listings.find(e => e.id === toolId);
      const staticItems = normStaticEntries(tool);
      const liveItems = liveRows.map(({_key, uid, ...r}) => ({
        id: _key,
        toolId: r.toolId,
        title: r.title,
        body: r.body,
        type: TYPE_IDS.includes(r.type) ? r.type : 'new',
        version: r.version || '',
        date: r.date || (r.createdAt || '').slice(0, 10),
        createdAt: r.createdAt || '',
        updatedAt: r.updatedAt || '',
        handle: r.handle || '',
        source: 'web',
        editable: Boolean(user && uid === user.uid)
      }));
      return [...liveItems, ...staticItems].sort(sortNewest);
    },

    async create(user, toolId, input) {
      const profile = await assertOwner(user, toolId);
      const nowMs = now();
      const data = validateInput(input, nowMs);
      const id = toolId + '--' + String(nowMs).padStart(13, '0') + '-' + randomUUID().slice(0, 6);
      const at = new Date(nowMs).toISOString();
      await store.atomic(async tx => {
        const bump = await quota(tx, 'changelog:' + user.uid, 10);
        tx.set('toolChangelogs', id, {
          toolId, uid: user.uid, handle: profile.handle,
          ...data, createdAt: at, updatedAt: at
        });
        bump();
      });
      return {id, toolId, handle: profile.handle, ...data, createdAt: at, updatedAt: at, source: 'web', editable: true};
    },

    async update(user, toolId, entryId, input) {
      await assertOwner(user, toolId);
      if (String(entryId).startsWith('ghpr--')) {
        throw fail(409, 'This changelog entry is managed in data/listings/' + toolId + '.json — edit it via a GitHub pull request.');
      }
      const nowMs = now();
      const data = validateInput(input, nowMs);
      const at = new Date(nowMs).toISOString();
      return store.atomic(async tx => {
        const existing = await tx.get('toolChangelogs', entryId);
        if (!existing || existing.toolId !== toolId) throw fail(404, 'Changelog entry not found.');
        const updated = {...existing, ...data, updatedAt: at};
        tx.set('toolChangelogs', entryId, updated);
        const {uid, ...pub} = updated;
        return {id: entryId, ...pub, source: 'web', editable: true};
      });
    },

    async remove(user, toolId, entryId) {
      await assertOwner(user, toolId);
      if (String(entryId).startsWith('ghpr--')) {
        throw fail(409, 'This changelog entry is managed in data/listings/' + toolId + '.json — remove it via a GitHub pull request.');
      }
      await store.atomic(async tx => {
        const existing = await tx.get('toolChangelogs', entryId);
        if (!existing || existing.toolId !== toolId) throw fail(404, 'Changelog entry not found.');
        tx.delete('toolChangelogs', entryId);
      });
      return {ok: true, id: entryId};
    },

    async recent({limit = 40} = {}) {
      const [cat, liveRows, profiles] = await Promise.all([
        catalog(),
        store.list('toolChangelogs', {limit: 200}),
        store.list('publicProfiles', {limit: 1000})
      ]);
      const byTool = new Map(cat.listings.map(e => [e.id, e]));
      const byHandle = new Map(profiles.map(p => [p._key || p.handle, p]));
      const normImg = img => img?.url ? {url: img.url.startsWith('assets/logos/') ? '/' + img.url : img.url, alt: img.alt || ''} : null;
      const items = [];
      for (const {_key, uid, ...r} of liveRows) {
        const tool = byTool.get(r.toolId);
        if (!tool) continue;
        const p = r.handle ? byHandle.get(r.handle) : null;
        items.push({
          id: _key, toolId: r.toolId, toolName: tool.name, toolType: tool.type || '', toolCategory: tool.category || '',
          toolImage: normImg(tool.image),
          title: r.title, body: r.body, type: TYPE_IDS.includes(r.type) ? r.type : 'new', version: r.version || '',
          date: r.date || (r.createdAt || '').slice(0, 10),
          at: r.createdAt || ((r.date || '') + 'T12:00:00.000Z'),
          handle: p ? p.handle : '', displayName: p?.displayName || tool.name, avatar: p?.avatar || '', standing: p?.standing || {},
          source: 'web'
        });
      }
      for (const tool of cat.listings) {
        for (const c of normStaticEntries(tool)) {
          const p = tool.author ? byHandle.get(tool.author) : null;
          items.push({
            id: c.id, toolId: tool.id, toolName: tool.name, toolType: tool.type || '', toolCategory: tool.category || '',
            toolImage: normImg(tool.image),
            title: c.title, body: c.body, type: c.type, version: c.version,
            date: c.date, at: c.createdAt,
            handle: p ? p.handle : '', displayName: p?.displayName || tool.name, avatar: p?.avatar || '', standing: p?.standing || {},
            source: 'github'
          });
        }
      }
      for (const p of normPlatformEntries(platformEntries)) items.push(p);
      return items.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')) || sortNewest(a, b)).slice(0, limit);
    }
  };
}
