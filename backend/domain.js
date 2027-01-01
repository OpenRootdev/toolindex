import { randomUUID, createHash } from 'node:crypto';
import { z } from 'zod';
import { COUNTERS, ACHIEVEMENTS, ACHIEVEMENT_BADGES, PROFILE_AWARDS, NAME_BADGE_IDS, TRACKS, TIERS, SPECIAL_TITLES, RENAMED_TITLES, evaluate, computeXp, githubOwner, renameKeys, standingEmblem, unlockedNameBadges, profileMilestones } from './standing.js';
import { isUploaded, processImage, mediaKey } from './media.js';
import { economy, ledgerId, EARN, AWARDS, weekOf } from './economy.js';
import { reviewsModule, moderationQueue, decide } from './reviews.js';
import { workshopModule } from './workshop.js';
import { feedModule } from './feed.js';
import { cosmeticsModule, normalizeCosmetics, PROFILE_FRAMES } from './cosmetics.js';
import { listingBoostsModule, BOOST_PLANS } from './listingBoosts.js';
import { boosts, boostView, pageToCheck, BADGE_CUTOFF_ISO, BADGE_CUTOFF_MS } from './boosts.js';
import { computeAwardedMap, AWARDED_CRITERIA } from './awarded.js';
import { searchCatalog, compactTool, projectFields, parseFieldList, compactToolDetail, extractFacets } from './discovery.js';
import { normalizeLanguage } from './languages.js';
import { changelogModule } from './changelog.js';

export const SUBMISSION_PREREQ_CUTOFF_ISO = BADGE_CUTOFF_ISO;
export { AWARDED_CRITERIA };

export const TYPES = ['Skill', 'MCP server', 'CLI', 'API', 'Library', 'Plugin', 'Workflow', 'Harness', 'Other'];
export const CATEGORIES = ['Creative', '3D & Blender', 'Coding', 'Research', 'Data', 'Operations', 'Other'];
export class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }
export const digest = value => createHash('sha256').update(value).digest('hex');
export const plain = (max, min = 0) => z.string().trim().min(min).max(max).refine(v => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v), 'Unsupported control character');
export const webURL = z.string().max(2048).url().refine(s => {
  const u = new URL(s); return u.protocol === 'https:' && !u.username && !u.password;
}, 'Use a public HTTPS URL without credentials');
const optionalURL = z.union([z.literal(''), webURL]).default('');
const socialNormalizer = (label, transform) => z.string().trim().max(200).transform((raw, ctx) => {
  if (!raw) return '';
  const out = transform(raw);
  if (!out) { ctx.addIssue({code: 'custom', message: `Use a valid ${label} link or handle`}); return z.NEVER; }
  return out;
}).default('');
const xURL = socialNormalizer('X (Twitter)', raw => {
  const handle = /^@?([A-Za-z0-9_]{1,15})$/.exec(raw)?.[1];
  if (handle) return `https://x.com/${handle}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (!['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(u.hostname.toLowerCase())) return '';
    const seg = u.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
    return /^[A-Za-z0-9_]{1,15}$/.test(seg) ? `https://x.com/${seg}` : '';
  } catch { return ''; }
});
const githubProfileURL = socialNormalizer('GitHub', raw => {
  const login = /^@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)$/.exec(raw)?.[1];
  if (login) return `https://github.com/${login}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (!['github.com', 'www.github.com'].includes(u.hostname.toLowerCase())) return '';
    const seg = u.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
    return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(seg) ? `https://github.com/${seg}` : '';
  } catch { return ''; }
});
const linkedinURL = socialNormalizer('LinkedIn', raw => {
  const bare = /^(?:(in|company)\/)?([A-Za-z0-9%._-]{2,100})$/.exec(raw);
  if (bare && !raw.includes('://')) return `https://www.linkedin.com/${bare[1] || 'in'}/${bare[2]}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (!['linkedin.com', 'www.linkedin.com'].includes(u.hostname.toLowerCase())) return '';
    const m = /^\/(in|company)\/([A-Za-z0-9%._-]{2,100})\/?$/.exec(u.pathname);
    return m ? `https://www.linkedin.com/${m[1]}/${m[2]}` : '';
  } catch { return ''; }
});
export const profileSchema = z.object({
  handle: z.string().regex(/^[a-z][a-z0-9-]{2,31}$/).refine(v => !['admin','api','account','toolindex','support','moderation','oauth','tools'].includes(v), 'Reserved handle'),
  displayName: plain(80, 1), bio: plain(1000).default(''), website: optionalURL,
  x: xURL, githubUrl: githubProfileURL, linkedin: linkedinURL,
  avatar: optionalURL, discoverable: z.boolean().default(true),
  title: z.string().max(40).default(''), showEmblem: z.boolean().default(true),
  equippedBadge: z.string().max(40).refine(v => !v || NAME_BADGE_IDS.has(v), 'Unknown badge').default('')
}).strict();
// For edits that send only some fields (the MCP update_profile tool): no defaults, so an omitted field
// keeps its stored value instead of being reset (for example a private profile becoming public).
export const profilePatchSchema = z.object(Object.fromEntries(Object.entries(profileSchema.shape)
  .map(([k, v]) => [k, (v instanceof z.ZodDefault ? v.unwrap() : v).optional()]))).strict();
export const toolSchema = z.object({
  name: plain(100, 2), summary: plain(300, 10), type: z.enum(TYPES), category: z.enum(CATEGORIES),
  language: z.string().max(40).refine(v => !String(v).trim() || Boolean(normalizeLanguage(v)), 'Language must be 1-40 simple characters (e.g. Rust, Python, TypeScript, C++, Assembly, Blood)').optional(),
  repository: webURL, version: plain(80, 1), license: plain(250, 1),
  // Whether the code that does the work is public under an open-source licence. Left out means not stated.
  openSource: z.boolean().optional(),
  installation: plain(8000, 10), manualSetup: plain(4000).default(''), pricing: plain(1000).default(''),
  imageUrl: optionalURL, imageAlt: plain(150).default(''), imageSource: optionalURL,
  showHeaderLogo: z.boolean().optional(),
  imageTransparent: z.boolean().optional(),
  mediaLayout: z.enum(['grid', 'carousel']).optional(),
  media: z.array(z.object({url: webURL, alt: plain(200, 3)}).strict()).max(6).default([])
}).strict().superRefine((v, ctx) => {
  // Images uploaded to ToolIndex come from the author, so they need no separate source link.
  if (v.imageUrl && (!v.imageAlt || (!v.imageSource && !isUploaded(v.imageUrl)))) ctx.addIssue({code: 'custom', message: 'Images need alt text and a source URL'});
});

export const nowISO = () => new Date().toISOString();
export function verified(user) { if (!user.email_verified) throw new Problem(403, 'Verify your email before publishing a profile or submitting a tool.'); }
export async function quota(tx, key, maximum) {
  const id = digest(key + ':' + nowISO().slice(0, 10));
  const row = await tx.get('quotas', id) || {count: 0};
  if (row.count >= maximum) throw new Problem(429, 'Daily limit reached. Please try tomorrow.');
  return () => tx.set('quotas', id, {count: row.count + 1, expiresAt: Date.now() + 172800000, purgeAt: new Date(Date.now() + 172800000)});
}

const holdAll = async () => ({verdict: 'hold', reason: 'Waiting for a moderator to look at it.', by: 'none'});
export function domain(store, baseCatalog, origin, {contributors = async () => new Map(), starred = async () => false, fetchPage, media = null, moderate = holdAll, platformChangelog = [], now} = {}) {
  const publicProfile = (p, standing = {}) => ({handle: p.handle, displayName: p.displayName, bio: p.bio, website: p.website,
    ...(p.x ? {x: p.x} : {}), ...(p.githubUrl ? {githubUrl: p.githubUrl} : {}), ...(p.linkedin ? {linkedin: p.linkedin} : {}),
    avatar: p.avatar, url: origin + '/people/' + p.handle + '/', ...(p.github ? {github: p.github.login} : {}), standing,
    cosmetics: normalizeCosmetics(p.cosmetics, {isListing: false})});
  // Convert any published catalog listing (including GitHub PR entries) into editable Web UI form fields.
  const listingToFormData = e => {
    const absUrl = u => {
      const s = String(u || '').trim();
      if (!s) return '';
      if (/^https:\/\//i.test(s)) return s;
      if (s.startsWith('/')) return origin + s;
      if (s.startsWith('assets/')) return origin + '/' + s;
      return '';
    };
    const installText = Array.isArray(e.installation)
      ? e.installation.map(s => {
          const parts = [];
          if (s.title && e.installation.length > 1) parts.push(String(s.title).trim());
          if (s.body) parts.push(String(s.body).trim());
          if (s.command) parts.push(String(s.command).trim());
          return parts.filter(Boolean).join('\n');
        }).filter(Boolean).join('\n\n')
      : String(e.installation || '');
    const manualText = Array.isArray(e.manual_setup)
      ? e.manual_setup.filter(x => x && x !== 'None declared.').join('\n')
      : String(e.manual_setup || '');
    const imgUrl = absUrl(e.image?.url);
    return {
      name: String(e.name || '').slice(0, 100),
      summary: String(e.summary || '').slice(0, 300),
      type: TYPES.includes(e.type) ? e.type : 'Other',
      category: CATEGORIES.includes(e.category) ? e.category : 'Other',
      language: normalizeLanguage(e.language) || '',
      repository: String(e.repository || ''),
      version: String(e.version || '1.0.0').slice(0, 80),
      license: String(e.license || 'Check source repository').slice(0, 250),
      openSource: e.open_source === true,
      installation: (installText || 'See source repository for setup instructions.').slice(0, 8000),
      manualSetup: manualText.slice(0, 4000),
      pricing: String(e.pricing || '').slice(0, 1000),
      imageUrl: imgUrl,
      imageAlt: imgUrl ? String(e.image?.alt || e.name || '').slice(0, 150) : '',
      imageSource: imgUrl ? (absUrl(e.image?.source) || String(e.repository || '')) : '',
      showHeaderLogo: e.image?.in_header !== false,
      imageTransparent: e.image?.transparent === true,
      mediaLayout: e.media_layout === 'carousel' ? 'carousel' : 'grid',
      media: Array.isArray(e.media) ? e.media.map(m => ({url: absUrl(m.url), alt: String(m.alt || e.name || 'Preview').slice(0, 200)})).filter(m => m.url).slice(0, 6) : []
    };
  };
  // Tools a person owns: community listings they submitted, plus repo listings hosted under their linked GitHub account.
  // Deduplicated by id so approved web updates to a GitHub PR listing never double-count.
  const ownedTools = async p => {
    const login = p.github?.login?.toLowerCase();
    const byId = new Map();
    if (login) {
      for (const e of baseCatalog.listings) {
        if (githubOwner(e.repository) === login) byId.set(e.id, e);
      }
    }
    for (const {_key, ...e} of await store.list('publicTools')) {
      if (e.author === p.handle || (login && githubOwner(e.repository) === login)) byId.set(e.id, e);
    }
    return [...byId.values()];
  };
  const resolveSlot = (p, achievements = {}) => {
    const achMap = renameKeys(achievements);
    if (p.showEmblem === false || p.equippedBadge === 'none') return 'none';
    const raw = p.equippedBadge || '';
    if (raw && raw !== 'rank' && ACHIEVEMENT_BADGES.some(b => b.id === raw && achMap[b.ach])) return raw;
    return 'rank';
  };
  const standingOf = (p, tier, titles, stats, achievements = {}) => {
    const chosen = RENAMED_TITLES[p.title] || p.title, title = titles.includes(chosen) ? chosen : '';
    const slot = resolveSlot(p, achievements);
    const hidden = slot === 'none';
    const validBadge = slot !== 'rank' && slot !== 'none' ? slot : '';
    return {
      tier: hidden ? '' : tier,
      ...(validBadge ? {badge: validBadge} : {}),
      title,
      special: SPECIAL_TITLES.has(title),
      contributor: stats.contributions > 0,
      milestones: profileMilestones({tier, achievements})
    };
  };
  async function refreshStanding(uid) {
    const p = await store.get('profiles', uid); if (!p) return null;
    await reviews.settleFor(uid);
    const row = await store.get('userStats', uid) || {};
    // Only ask GitHub about the star until the achievement is earned; after that it stays earned.
    const hasStar = renameKeys(row.achievements)['stargazer-1'] ? true : p.github ? starred(p.github.login) : false;
    const [tools, visits, counts, star] = await Promise.all([ownedTools(p), store.list('toolVisits'), contributors(), hasStar]);
    const visitMap = Object.fromEntries(visits.map(v => [v._key, v.count || 0]));
    const stats = {...Object.fromEntries(COUNTERS.map(k => [k, row[k] || 0])), toolsPublished: tools.length,
      toolVisits: tools.reduce((n, e) => n + (visitMap[e.id] || 0), 0), contributions: p.github ? counts.get(p.github.login.toLowerCase()) || 0 : 0,
      starred: star ? 1 : 0};
    const {unlocked, tier, xp, nextTier} = evaluate(stats, p, row);
    stats.builderXp = xp;
    const found = {};
    for (const id of unlocked) found[id] = nowISO();
    const {achievements, newlyUnlocked} = await store.atomic(async tx => {
      const current = await tx.get('userStats', uid) || {};
      // Achievements, once earned, stay earned with their first date, and so do their titles.
      const achievements = {...found, ...renameKeys(current.achievements)};
      // Each achievement pays emeralds once. The paid list lives in the same document, so this cannot pay twice.
      const paid = renameKeys(current.achievementsPaid);
      let emeralds = current.emeralds || 0;
      const newlyUnlocked = [];
      for (const id of Object.keys(achievements).filter(id => !paid[id])) {
        const ach = ACHIEVEMENTS.find(a => a.id === id);
        const reward = ach?.emeralds ?? EARN.achievement;
        emeralds += reward; paid[id] = nowISO();
        tx.set('emeraldLedger', ledgerId(uid, 'ach-' + id), {uid, amount: reward, reason: 'Achievement: ' + (ach?.name || id), ref: id, balance: emeralds, createdAt: nowISO()});
        newlyUnlocked.push({id, name: ach?.name || id, trackName: ach?.trackName || '', emeralds: reward, xp: ach?.xp || 50});
      }
      const titles = ACHIEVEMENTS.filter(a => achievements[a.id]).map(a => a.title);
      const standing = standingOf(p, tier, titles, stats, achievements);
      tx.set('userStats', uid, {...current, stats, achievements, achievementsPaid: paid, emeralds, tier, xp, refreshedAt: nowISO()});
      if (p.discoverable) tx.set('publicProfiles', p.handle, publicProfile(p, standing));
      if (p.github) tx.set('githubLogins', p.github.login.toLowerCase(), {uid});
      return {achievements, newlyUnlocked};
    });
    const titles = ACHIEVEMENTS.filter(a => achievements[a.id]).map(a => a.title);
    const standing = standingOf(p, tier, titles, stats, achievements);
    return {stats, achievements, tier, xp, nextTier, titles, standing, tools, newlyUnlocked};
  }
  // The account that owns a listing: the submitter of a community listing, or whoever linked the GitHub owner of a repo listing.
  async function ownerOf(toolId) {
    const base = baseCatalog.listings.find(e => e.id === toolId);
    if (base) { const login = githubOwner(base.repository); return login ? (await store.get('githubLogins', login))?.uid || null : null; }
    const e = await store.get('publicTools', toolId);
    return e ? (await store.get('handles', e.author))?.uid || null : null;
  }
  // Each track with its levels in order, numeric progress (current / target), and rich reward metadata for inspection.
  const tracksOf = (earned, stats = {}) => TRACKS.map(t => {
    const levels = ACHIEVEMENTS.filter(a => a.track === t.id).map(a => {
      const badgeMeta = a.badge ? ACHIEVEMENT_BADGES.find(b => b.id === a.badge) || null : null;
      const frameMeta = a.frame && PROFILE_FRAMES[a.frame] ? {id: a.frame, name: PROFILE_FRAMES[a.frame].name, desc: PROFILE_FRAMES[a.frame].desc} : null;
      const awardMeta = a.profileAward ? PROFILE_AWARDS.find(m => m.id === 'profile-' + a.profileAward || m.id === a.profileAward) || null : null;
      const statKey = a.stat ?? t.stat;
      const levelCurrent = statKey ? (stats[statKey] || 0) : (earned[a.id] ? 1 : 0);
      return {
        id: a.id, name: a.name, description: a.description, special: a.special, at: a.at, xp: a.xp, emeralds: a.emeralds,
        stat: statKey, current: levelCurrent, unlockedAt: earned[a.id] || null,
        ...(badgeMeta ? {badgeMeta: {id: badgeMeta.id, name: badgeMeta.name, img: badgeMeta.img, shine: badgeMeta.shine || '', lore: badgeMeta.lore || ''}} : {}),
        ...(frameMeta ? {frameMeta} : {}),
        ...(awardMeta ? {awardMeta: {id: awardMeta.id, name: awardMeta.name, img: awardMeta.img, shine: awardMeta.shine || '', desc: awardMeta.desc || ''}} : {})
      };
    });
    const reached = levels.filter(l => l.unlockedAt).length;
    const nextLvl = levels[reached] || levels.at(-1);
    const current = nextLvl ? nextLvl.current : 0;
    const target = nextLvl?.at || 1;
    return {id: t.id, name: t.name, starter: Boolean(t.starter), levels, reached, current, target, cta: t.cta || null};
  });
  const toolExists = async id => typeof id === 'string' && (baseCatalog.listings.some(e => e.id === id) || Boolean(await store.get('publicTools', id)));
  const profileOf = uid => store.get('profiles', uid);
  const coins = economy(store, {owner: ownerOf, toolExists, refreshStanding, profileOf, ...(now ? {now} : {})});
  const workshop = workshopModule(store, {ownerOf, profileOf, toolExists, allToolIds: async () => (await api.catalog()).listings.map(e => e.id), refreshStanding: uid => refreshStanding(uid), baseIds: baseCatalog.listings.map(e => e.id), ...(now ? {now} : {})});
  const currentMs = () => now ? now() : Date.now();
  const changelog = changelogModule(store, {profileOf, ownerOf, toolExists, catalog: () => api.catalog(), quota, platformEntries: platformChangelog, now: currentMs});
  const feed = feedModule(store, {profileOf, ownerOf, toolExists, moderate, quota, catalog: () => api.catalog(), changelog, refreshStanding: uid => refreshStanding(uid), ...(now ? {now} : {})});
  const reviews = reviewsModule(store, {ownerOf, profileOf, toolExists, moderate, quota, refreshStanding, ...(now ? {now} : {})});
  const cosmetics = cosmeticsModule(store, {profileOf, ownerOf, toolExists});
  const listingBoosts = listingBoostsModule(store, {ownerOf, profileOf, toolExists, ...(now ? {now} : {})});
  let awardedCache = null;
  const publicAwardedMeta = row => ({
    rank: row.rank,
    reason: row.reason,
    awardWeight: row.awardWeight,
    distinctGivers: row.distinctGivers,
    awardCount: row.awardCount,
    wins: row.wins.map(w => ({week: w.week, score: w.score}))
  });
  async function awardedData({fresh = false} = {}) {
    const t = currentMs();
    if (!fresh && awardedCache && t - awardedCache.at < 60000) return awardedCache.value;
    await workshop.tick().catch(() => {});
    const [cat, awardsRows, competitionRows] = await Promise.all([
      api.catalog(),
      store.list('awards', {limit: 10000}),
      store.list('competitions', {filters: [['status', 'final']], limit: 500})
    ]);
    const value = computeAwardedMap({awardsRows, competitionRows, listings: cat.listings});
    awardedCache = {at: currentMs(), value};
    return value;
  }
  const badge = boosts({
    store,
    origin,
    ...(fetchPage ? {fetchPage} : {}),
    ...(now ? {now} : {}),
    onBadgeReward: async ({ownerUid, toolId, name}) => {
      const awarded = await coins.earn(ownerUid, 'badge-' + toolId, EARN.badge, 'Verified ToolIndex badge: ' + (name || toolId), toolId);
      if (awarded) await refreshStanding(ownerUid);
      return {awarded, amount: awarded ? EARN.badge : 0};
    }
  });
  const badgeSnippets = id => ({
    snippet: `[![Listed in ToolIndex](${origin}/badges/${id}.svg)](${origin}/tools/${id}/)`,
    snippetLight: `[![Listed in ToolIndex](${origin}/badges/${id}-light.svg)](${origin}/tools/${id}/)`,
    html: `<a href="${origin}/tools/${id}/"><img src="${origin}/badges/${id}.svg" alt="Listed in ToolIndex" width="218" height="28"></a>`,
    htmlLight: `<a href="${origin}/tools/${id}/"><img src="${origin}/badges/${id}-light.svg" alt="Listed in ToolIndex" width="218" height="28"></a>`,
    genericSnippet: `[![Listed in ToolIndex](${origin}/badges/toolindex.svg)](${origin}/)`,
    genericSnippetLight: `[![Listed in ToolIndex](${origin}/badges/toolindex-light.svg)](${origin}/)`,
    genericHtml: `<a href="${origin}/"><img src="${origin}/badges/toolindex.svg" alt="Listed in ToolIndex" width="218" height="28"></a>`,
    genericHtmlLight: `<a href="${origin}/"><img src="${origin}/badges/toolindex-light.svg" alt="Listed in ToolIndex" width="218" height="28"></a>`
  });
  const resolveBadgeTarget = async (user, id) => {
    const [pub, sub] = await Promise.all([store.get('publicTools', id), store.get('submissions', id)]);
    const base = baseCatalog.listings.find(e => e.id === id);
    if (pub || base) {
      const listing = pub || base;
      const ownerUid = pub ? (sub?.ownerUid || await ownerOf(id)) : await ownerOf(id);
      if (!ownerUid || ownerUid !== user.uid) throw new Problem(404, 'Published listing not found');
      return {listing, ownerUid, published: true};
    }
    if (!sub || sub.ownerUid !== user.uid) throw new Problem(404, 'Published listing not found');
    return {listing: sub.data, ownerUid: sub.ownerUid, published: false};
  };
  const hasStarredRepo = async user => {
    const [p, statRow] = await Promise.all([store.get('profiles', user.uid), store.get('userStats', user.uid)]);
    let hasStar = Boolean(renameKeys(statRow?.achievements)['stargazer-1']);
    if (!hasStar && p?.github?.login) {
      hasStar = Boolean(await starred(p.github.login).catch(() => false));
      if (hasStar) await refreshStanding(user.uid).catch(() => {});
    }
    return {profile: p, githubLinked: Boolean(p?.github?.login), githubStarred: hasStar};
  };
  const verifySubmissionPrerequisite = async (user, id, listingData, badgePageUrl = '') => {
    if (currentMs() < BADGE_CUTOFF_MS) {
      return {method: 'pre-cutoff', summary: 'Submitted before December 16, 2026 UTC prerequisite cutoff', checkedAt: nowISO()};
    }
    const star = await hasStarredRepo(user);
    if (star.githubStarred) {
      const login = star.profile?.github?.login || '';
      return {
        method: 'github-star',
        summary: 'GitHub star on OpenRootdev/toolindex' + (login ? ` (@${login})` : ''),
        ...(login ? {githubLogin: login} : {}),
        checkedAt: nowISO()
      };
    }
    const site = star.profile?.website || '';
    const saved = await badge.get(id);
    if (!badgePageUrl && saved?.ownerUid === user.uid && saved?.badgePresent === true) {
      try {
        if (pageToCheck(saved.pageUrl, listingData, site).fetch === saved.fetchUrl) {
          const kind = saved.matchKind || 'badge';
          const where = saved.pageUrl || saved.fetchUrl;
          return {
            method: kind,
            summary: `${kind === 'backlink' ? 'Backlink to toolindex.org' : 'Listed in ToolIndex badge'} on ${where}`,
            pageUrl: saved.pageUrl || '',
            fetchUrl: saved.fetchUrl || '',
            checkedAt: saved.lastCheckedAt || nowISO()
          };
        }
      } catch {}
    }
    const candidates = badgePageUrl
      ? [String(badgePageUrl)]
      : [listingData.repository, ...(site ? [site] : [])];
    let lastErr = null;
    for (const url of candidates) {
      try {
        const checked = await badge.precheck(user, id, url, {listing: listingData, ownerUid: user.uid, profileWebsite: site, bypassCooldown: true, recordOnAbsent: false, allowBacklink: true});
        if (checked?.badgePresent === true) {
          const kind = checked.matchKind || 'badge';
          const where = checked.pageUrl || checked.fetchUrl || url;
          return {
            method: kind,
            summary: `${kind === 'backlink' ? 'Backlink to toolindex.org' : 'Listed in ToolIndex badge'} on ${where}`,
            pageUrl: checked.pageUrl || String(url),
            fetchUrl: checked.fetchUrl || '',
            checkedAt: checked.lastCheckedAt || checked.lastAttemptAt || nowISO()
          };
        }
      } catch (err) {
        lastErr = err;
        if (badgePageUrl) throw err;
      }
    }
    if (lastErr && badgePageUrl) throw lastErr;
    throw new Problem(412, 'Starting December 16, 2026 UTC, submissions require either starring OpenRootdev/toolindex on GitHub (linked in Your account) or adding the Listed in ToolIndex badge on your repository README or website.');
  };
  const api = {
    badge, refreshStanding, ownerOf, toolExists, feed, cosmetics, listingBoosts, ownedTools,
    async resolvePrerequisite(row) {
      if (row?.prerequisite?.method) return row.prerequisite;
      const subMs = Date.parse(row?.submittedAt || '') || 0;
      if (subMs > 0 && subMs < BADGE_CUTOFF_MS) {
        return {method: 'pre-cutoff', summary: 'Submitted before December 16, 2026 UTC prerequisite cutoff', derived: true};
      }
      const saved = row?.id ? await badge.get(row.id) : null;
      if (saved?.badgePresent === true) {
        const kind = saved.matchKind || 'badge';
        const where = saved.pageUrl || saved.fetchUrl;
        return {
          method: kind,
          summary: `${kind === 'backlink' ? 'Backlink to toolindex.org' : 'Listed in ToolIndex badge'} on ${where}`,
          pageUrl: saved.pageUrl || '',
          fetchUrl: saved.fetchUrl || '',
          checkedAt: saved.lastCheckedAt || '',
          derived: true
        };
      }
      if (row?.ownerUid) {
        const star = await hasStarredRepo({uid: row.ownerUid});
        const login = star.profile?.github?.login || '';
        if (star.githubStarred) {
          return {
            method: 'github-star',
            summary: 'GitHub star on OpenRootdev/toolindex' + (login ? ` (@${login})` : ''),
            ...(login ? {githubLogin: login} : {}),
            derived: true
          };
        }
        if (login) {
          return {method: 'unknown', summary: `GitHub linked (@${login}); prerequisite proof not recorded on submission`, githubLogin: login, derived: true};
        }
      }
      return {method: 'unknown', summary: 'Prerequisite proof not recorded on submission', derived: true};
    },
    async submissionPrereqStatus(user) {
      const s = await hasStarredRepo(user);
      const t = currentMs();
      return {
        cutoffAt: BADGE_CUTOFF_ISO,
        enforced: t >= BADGE_CUTOFF_MS,
        githubLinked: s.githubLinked,
        githubStarred: s.githubStarred,
        badgeEmeraldReward: EARN.badge,
        weeklyBoostMinBid: BOOST_PLANS['7d'].minBid
      };
    },
    async getBadgeForOwner(user, id) {
      await resolveBadgeTarget(user, id);
      const t = currentMs();
      return {
        badge: boostView(await badge.get(id), t),
        ...badgeSnippets(id),
        emeraldsReward: EARN.badge,
        cutoffAt: BADGE_CUTOFF_ISO,
        enforced: t >= BADGE_CUTOFF_MS
      };
    },
    async claimBadge(user, id, pageUrl) {
      const target = await resolveBadgeTarget(user, id);
      const profile = await store.get('profiles', user.uid);
      const old = await badge.get(id);
      const bypassCooldown = Boolean(target.published && old && !old.grantedAt && !old.emeraldsClaimed);
      const row = target.published
        ? await badge.claim(user, id, pageUrl, {listing: target.listing, ownerUid: target.ownerUid, profileWebsite: profile?.website || '', bypassCooldown})
        : await badge.precheck(user, id, pageUrl, {listing: target.listing, ownerUid: target.ownerUid, profileWebsite: profile?.website || ''});
      const t = currentMs();
      const walletRow = target.published && row?.emeraldsEarnedNow ? await store.get('userStats', user.uid) : null;
      return {
        badge: boostView(row, t),
        precheck: !target.published,
        emeraldsEarned: row?.emeraldsEarnedNow || 0,
        ...(walletRow ? {balance: walletRow.emeralds || 0} : {}),
        ...badgeSnippets(id)
      };
    },
    // Daily: check linked GitHub accounts that do not have the Stargazer achievement yet, so a star counts even
    // if its owner never opens ToolIndex again. At most `limit` accounts a run, to stay inside GitHub's rate limit.
    async awardStargazers({limit = 40} = {}) {
      let checked = 0, awarded = 0;
      for (const {uid} of await store.list('githubLogins')) {
        if (!uid || checked >= limit) continue;
        if (renameKeys((await store.get('userStats', uid))?.achievements)['stargazer-1']) continue;
        checked++;
        if ((await refreshStanding(uid))?.achievements?.['stargazer-1']) awarded++;
      }
      return {checked, awarded};
    },
    workshop,
    changelog,
    writeReview: reviews.write, voteReview: reviews.vote, report: reviews.report,
    moderationQueue: () => moderationQueue(store),
    async moderate(reviewer, collection, id, decision) { if (!reviewer.admin) throw new Problem(403, 'Reviewer access required'); return decide(store, collection, id, decision); },
    dailyVisit: coins.dailyVisit, wallet: coins.wallet,
    async giveAward(user, toolId, kind) {
      const res = await coins.giveAward(user, toolId, kind);
      awardedCache = null;
      return res;
    },
    awardsFor: coins.awardsFor, awardTotals: coins.awardTotals,
    awardedData,
    async awardedList({fresh = false} = {}) {
      const {list} = await awardedData({fresh});
      return list.map(({tool, ...row}) => row);
    },
    // Givers of one award kind on a listing, by public profile name. Private profiles show as "A ToolIndex member".
    async awardGivers(toolId, kind) {
      const rows = await coins.awardGivers(toolId, kind);
      return Promise.all(rows.slice(0, 100).map(async r => {
        const p = await store.get('publicProfiles', r.handle);
        return {handle: p ? p.handle : '', displayName: p?.displayName || 'A ToolIndex member', standing: p?.standing || {}, week: r.week, createdAt: r.createdAt};
      }));
    },
    // What a listing page shows below the tool: award counts, Anvil givers, and what the signed-in visitor may do.
    async community(toolId, user) {
      const [{counts, anvils, rows}, awardedInfo, clEntries, toolComments] = await Promise.all([
        coins.awardsFor(toolId),
        awardedData().then(d => d.map.get(toolId) || null).catch(() => null),
        changelog.forTool(toolId, user),
        feed.listingComments(user, toolId).catch(() => [])
      ]);
      const names = await Promise.all(anvils.slice(0, 12).map(async a => {
        const p = await store.get('publicProfiles', a.handle);
        return p ? {handle: p.handle, displayName: p.displayName} : {handle: '', displayName: 'A ToolIndex member'};
      }));
      let me = {signedIn: false};
      if (user) {
        const [owner, wallet, profile] = await Promise.all([ownerOf(toolId), store.get('userStats', user.uid), profileOf(user.uid)]);
        const week = weekOf(now ? new Date(now()) : new Date()), mine = rows.find(r => r.week === week && r.giverUid === user.uid);
        me = {signedIn: true, profile: Boolean(profile), verified: Boolean(user.email_verified), owner: Boolean(owner && owner === user.uid), balance: wallet?.emeralds || 0, awardedThisWeek: mine?.kind || ''};
      }
      return {
        awards: {counts, anvils: names, catalog: Object.entries(AWARDS).map(([id, a]) => ({id, name: a.name, cost: a.cost, label: a.label, shine: a.shine || ''}))},
        reviews: await reviews.forTool(toolId, user),
        comments: toolComments,
        changelog: clEntries,
        ribbon: await workshop.tick().then(() => workshop.ribbon(toolId)),
        awarded: awardedInfo ? publicAwardedMeta(awardedInfo) : null,
        me
      };
    },
    // Stores one checked image and returns its public URL. The caller puts the URL into a profile or listing field.
    async upload(user, kind, bytes) {
      verified(user); if (!media) throw new Problem(503, 'Uploads are not available yet.');
      if (typeof kind !== 'string' || Array.isArray(bytes) || !Buffer.isBuffer(bytes)) throw new Problem(400, 'Choose an image to upload.');
      await store.atomic(async tx => (await quota(tx, 'upload:' + user.uid, 40))());
      const image = await processImage(bytes, kind), key = mediaKey(image.bytes, image.ext);
      const url = await media.put(key, image.bytes, image.type);
      await store.atomic(async tx => tx.set('uploads', key.split('.')[0] + '-' + digest(user.uid).slice(0, 12), {uid: user.uid, kind, key, size: image.bytes.length, createdAt: nowISO()}));
      return {url, type: image.type, width: image.width, height: image.height, frames: image.frames, size: image.bytes.length, transparent: Boolean(image.transparent)};
    },
    async profile(user) { return await store.get('profiles', user.uid) || null; },
    // With `partial`, only the fields given change; the rest are read and merged inside the same transaction,
    // so a concurrent edit is never overwritten with values read earlier.
    async saveProfile(user, input, {partial = false} = {}) {
      verified(user);
      const changes = partial ? profilePatchSchema.parse(input) : null;
      let p = partial ? null : profileSchema.parse(input);
      await store.atomic(async tx => {
        const old = await tx.get('profiles', user.uid);
        if (partial) {
          const kept = old ? Object.fromEntries(Object.keys(profileSchema.shape).filter(k => old[k] !== undefined).map(k => [k, old[k]])) : {};
          p = profileSchema.parse({...kept, ...Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined))});
        }
        const handle = await tx.get('handles', p.handle), shown = await tx.get('publicProfiles', p.handle);
        if (old && old.handle !== p.handle) throw new Problem(409, 'Your profile handle cannot be changed.');
        if (handle && handle.uid !== user.uid) throw new Problem(409, 'That handle is already in use.');
        const kept = {createdAt: old ? old.createdAt || '' : new Date(currentMs()).toISOString(), ...(old?.github ? {github: old.github} : {}), ...(old?.cosmetics ? {cosmetics: old.cosmetics} : {})};
        if (partial) {
          if (changes.equippedBadge === 'none' && changes.showEmblem === undefined) p.showEmblem = false;
          else if (changes.equippedBadge && changes.equippedBadge !== 'none' && changes.showEmblem === undefined) p.showEmblem = true;
          else if (changes.showEmblem === false && changes.equippedBadge === undefined) p.equippedBadge = 'none';
          else if (changes.showEmblem === true && (!p.equippedBadge || p.equippedBadge === 'none')) p.equippedBadge = 'rank';
        } else {
          const badgeChanged = (p.equippedBadge || '') !== (old?.equippedBadge || '');
          if (badgeChanged && p.equippedBadge === 'none') p.showEmblem = false;
          else if (badgeChanged && p.equippedBadge && p.equippedBadge !== 'none') p.showEmblem = true;
          else if (!p.showEmblem) p.equippedBadge = 'none';
          else if (p.equippedBadge === 'none') p.equippedBadge = 'rank';
        }
        tx.set('handles', p.handle, {uid: user.uid}); tx.set('profiles', user.uid, {...p, ...kept, updatedAt: nowISO()});
        if (p.discoverable) tx.set('publicProfiles', p.handle, publicProfile({...p, ...kept}, shown?.standing || {}));
        else tx.delete('publicProfiles', p.handle);
      });
      await refreshStanding(user.uid); return p;
    },
    async myStanding(user) {
      const result = await refreshStanding(user.uid);
      if (!result) return null;
      const [p, statRow, listingStyleMap, activeBoosts, badgeDocs] = await Promise.all([
        store.get('profiles', user.uid), store.get('userStats', user.uid),
        cosmetics.listingMap(), listingBoosts.activeMap(),
        Promise.all(result.tools.map(e => badge.get(e.id).catch(() => null)))
      ]);
      const tNow = currentMs();
      const badgeById = new Map(result.tools.map((e, i) => [e.id, boostView(badgeDocs[i], tNow)]));
      const owned = statRow?.ownedCosmetics || [];
      const equippedBadge = resolveSlot(p, result.achievements);
      const unlockedBadges = unlockedNameBadges({tier: result.tier, achievements: result.achievements});
      const milestones = profileMilestones({tier: result.tier, achievements: result.achievements});
      return {stats: result.stats, tier: result.tier, xp: result.xp, nextTier: result.nextTier,
        newlyUnlocked: result.newlyUnlocked || [],
        tiers: TIERS.filter(t => t.xp !== null).map(t => ({id: t.id, name: t.name, xp: t.xp, img: t.img, shine: t.shine || '', frame: t.frame || '', lore: t.lore || ''})),
        titles: result.titles, title: RENAMED_TITLES[p.title] || p.title || '', showEmblem: p.showEmblem !== false,
        equippedBadge, unlockedBadges, profileMilestones: milestones,
        github: p.github?.login || '', contributor: result.standing.contributor,
        wallet: await coins.wallet(user),
        cosmetics: normalizeCosmetics(p.cosmetics, {isListing: false}),
        cosmeticCatalog: cosmetics.catalog({owned, tier: result.tier, achievements: result.achievements}),
        publishedTools: result.tools.map(e => ({
          id: e.id, name: e.name, summary: e.summary || '', type: e.type || 'CLI', category: e.category || 'Other',
          ...(e.language ? {language: normalizeLanguage(e.language)} : {}),
          ...(typeof e.open_source === 'boolean' ? {open_source: e.open_source} : {}),
          repository: e.repository || '', url: e.url || (origin + '/tools/' + e.id + '/'),
          image: e.image || null,
          source: baseCatalog.listings.some(b => b.id === e.id) ? 'github' : 'web',
          style: listingStyleMap.get(e.id) || normalizeCosmetics({}, {isListing: true}),
          boost: activeBoosts.get(e.id) || null,
          badge: badgeById.get(e.id) || null,
          formData: listingToFormData(e)
        })),
        achievements: ACHIEVEMENTS.map(a => ({id: a.id, name: a.name, description: a.description, title: a.title, special: a.special, unlockedAt: result.achievements[a.id] || null})),
        tracks: tracksOf(result.achievements, result.stats), special: [...SPECIAL_TITLES],
        emblemSvg: standingEmblem(result.standing, {size: 36}),
        profile: {handle: p.handle, displayName: p.displayName, bio: p.bio || '', website: p.website || '', x: p.x || '', githubUrl: p.githubUrl || '', linkedin: p.linkedin || '', avatar: p.avatar || '', discoverable: Boolean(p.discoverable)}};
    },
    // Refresh at most hourly when a public profile is viewed, so visit-based tiers stay current.
    async standingFor(handle) {
      const owner = await store.get('handles', handle); if (!owner) return null;
      const row = await store.get('userStats', owner.uid);
      if (!row?.refreshedAt || Date.now() - Date.parse(row.refreshedAt) > 3600000) return refreshStanding(owner.uid);
      const p = await store.get('profiles', owner.uid);
      return {stats: row.stats, achievements: renameKeys(row.achievements), tools: await ownedTools(p)};
    },
    async linkGithub(user, gh) {
      const id = String(gh.id), login = z.string().regex(/^[A-Za-z0-9-]{1,39}$/).parse(gh.login);
      await store.atomic(async tx => {
        const p = await tx.get('profiles', user.uid);
        if (!p) throw new Problem(412, 'Create your profile first.');
        const taken = await tx.get('githubLinks', id);
        if (taken && taken.uid !== user.uid) throw new Problem(409, 'That GitHub account is linked to another ToolIndex profile.');
        if (p.github && p.github.id !== id) { tx.delete('githubLinks', p.github.id); tx.delete('githubLogins', p.github.login.toLowerCase()); }
        tx.set('githubLinks', id, {uid: user.uid}); tx.set('githubLogins', login.toLowerCase(), {uid: user.uid});
        tx.set('profiles', user.uid, {...p, github: {id, login, linkedAt: nowISO()}});
      });
      return refreshStanding(user.uid);
    },
    async unlinkGithub(user) {
      await store.atomic(async tx => {
        const p = await tx.get('profiles', user.uid);
        if (!p?.github) return;
        tx.delete('githubLinks', p.github.id); tx.delete('githubLogins', p.github.login.toLowerCase());
        const {github, ...rest} = p; tx.set('profiles', user.uid, rest);
      });
      return refreshStanding(user.uid);
    },
    async publishedProfiles(after, limit = 50) {
      return (await store.list('publicProfiles', {after, limit})).map(({_key, ...p}) => p);
    },
    async publishedProfile(handle) { const p = await store.get('publicProfiles', handle); if (!p) throw new Problem(404, 'Profile not found'); return p; },
    async catalog() {
      const rows = (await store.list('publicTools')).map(({_key, ...e}) => e);
      const overrideById = new Map(rows.map(e => [e.id, e]));
      const merged = baseCatalog.listings.map(e => overrideById.get(e.id) || e);
      const baseIds = new Set(baseCatalog.listings.map(e => e.id));
      for (const e of rows) if (!baseIds.has(e.id)) merged.push(e);
      return {...baseCatalog, generated_at: nowISO(), listings: merged, page_limit: 1000};
    },
    async visitCounts() {
      return Object.fromEntries((await store.list('toolVisits')).map(v => [v._key, v.count || 0]));
    },
    async recordVisit(id) {
      return store.atomic(async tx => {
        const published = baseCatalog.listings.some(e => e.id === id) || await tx.get('publicTools', id);
        if (!published) throw new Problem(404, 'Tool not found');
        const previous = await tx.get('toolVisits', id);
        tx.set('toolVisits', id, {count:(previous?.count || 0) + 1});
      });
    },
    async publicPage({
      after, limit = 50, offset = 0, query = '', topic = '', type = '', category = '', language = '',
      openSource, awarded, hasMedia, since = '', days, sort = '', view = 'full', fields = null, rawEntries = false
    } = {}) {
      const [catalog, awardedInfo, visitsMap] = await Promise.all([
        this.catalog(),
        awardedData().catch(() => ({map: new Map()})),
        this.visitCounts().catch(() => ({}))
      ]);
      const result = searchCatalog(catalog.listings, {
        query, topic, type, category, language, openSource, awarded, hasMedia, since, days, nowMs: currentMs(), sort, limit, after, offset,
        awardedMap: awardedInfo.map, visitsMap
      });
      if (rawEntries) {
        return {items: result.items, total: result.total, sort: result.sort, next: result.next, awardedMap: awardedInfo.map, visitsMap};
      }
      const fieldList = parseFieldList(fields);
      const includeDate = Boolean(since || days);
      const tools = result.items.map(e => {
        const aw = awardedInfo.map.get(e.id);
        const visits = Number(visitsMap[e.id]) || 0;
        if (fieldList) return projectFields(e, fieldList, {origin, isAwarded: Boolean(aw), visits});
        if (view === 'compact') return compactTool(e, {origin, isAwarded: Boolean(aw), visits, sort: result.sort, includeDate});
        return aw ? {...e, awarded: publicAwardedMeta(aw)} : e;
      });
      return {tools, total: result.total, sort: result.sort, next: result.next};
    },
    async publicFacets() {
      const [catalog, awardedInfo] = await Promise.all([
        this.catalog(),
        awardedData().catch(() => ({map: new Map()}))
      ]);
      return extractFacets(catalog.listings, {awardedMap: awardedInfo.map});
    },
    async publicToolDetail(id, {compact = false} = {}) {
      const [catalog, awardedInfo, visitsMap] = await Promise.all([
        this.catalog(),
        awardedData().catch(() => ({map: new Map()})),
        this.visitCounts().catch(() => ({}))
      ]);
      const entry = catalog.listings.find(e => e.id === id);
      if (!entry) throw new Problem(404, 'Tool not found');
      const aw = awardedInfo.map.get(entry.id) || null;
      const visits = Number(visitsMap[entry.id]) || 0;
      if (compact) return compactToolDetail(entry, {origin, awarded: aw ? publicAwardedMeta(aw) : null, visits});
      return aw ? {...entry, awarded: publicAwardedMeta(aw)} : entry;
    },
    async mine(user) { return (await store.list('submissions', {filters: [['ownerUid', user.uid]], limit: 100})).map(({_key, ...e}) => e); },
    async saveTool(user, input, id, expectedRevision) {
      verified(user); const data = toolSchema.parse(input);
      const profile = await store.get('profiles', user.uid);
      if (!profile) throw new Problem(409, 'Create your profile first.');
      const key = id || (data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'tool') + '-' + randomUUID().slice(0, 8);
      const baseMatch = id ? baseCatalog.listings.find(e => e.id === id) : null;
      const ownsBase = baseMatch ? (await ownerOf(id)) === user.uid : false;
      return store.atomic(async tx => {
        const row = await tx.get('submissions', key);
        if (id && !row) {
          if (!ownsBase) throw new Problem(404, 'Submission not found');
          if (expectedRevision !== undefined && expectedRevision !== 0) throw new Problem(409, 'This submission changed. Reload before saving.');
        } else if (id && row.ownerUid !== user.uid) {
          throw new Problem(404, 'Submission not found');
        }
        if (row && row.revision !== expectedRevision) throw new Problem(409, 'This submission changed. Reload before saving.');
        // Clients that predate the open-source or header-logo/layout fields leave them out; keep the answer already saved.
        if (data.openSource === undefined && typeof row?.data?.openSource === 'boolean') data.openSource = row.data.openSource;
        if (data.language === undefined && row?.data?.language) data.language = row.data.language;
        else if (typeof data.language === 'string') {
          const normLang = normalizeLanguage(data.language);
          if (normLang) data.language = normLang;
          else delete data.language;
        }
        if (data.showHeaderLogo === undefined && typeof row?.data?.showHeaderLogo === 'boolean') data.showHeaderLogo = row.data.showHeaderLogo;
        if (data.imageTransparent === undefined && typeof row?.data?.imageTransparent === 'boolean') data.imageTransparent = row.data.imageTransparent;
        if (data.mediaLayout === undefined && row?.data?.mediaLayout) data.mediaLayout = row.data.mediaLayout;
        const count = !row ? await quota(tx, 'submissions:' + user.uid, 10) : null;
        const saved = {id: key, ownerUid: user.uid, author: profile.handle, data, revision: (row?.revision || 0) + 1,
          status: 'draft', createdAt: row?.createdAt || nowISO(), updatedAt: nowISO(), reviewNote: '',
          ...(row?.originSource || ownsBase ? {originSource: row?.originSource || 'github'} : {})};
        tx.set('submissions', key, saved);
        tx.set('submissionRevisions', key + '-r' + saved.revision, {...saved});
        count?.(); return saved;
      });
    },
    async submit(user, id, revision, {badgePageUrl = ''} = {}) {
      verified(user);
      const existing = await store.get('submissions', id);
      if (!existing || existing.ownerUid !== user.uid) throw new Problem(404, 'Submission not found');
      if (existing.revision !== revision || !['draft','rejected','needs_revision'].includes(existing.status)) {
        throw new Problem(409, 'Reload this submission before requesting review.');
      }
      const prerequisite = await verifySubmissionPrerequisite(user, id, existing.data, badgePageUrl);
      return store.atomic(async tx => {
        const row = await tx.get('submissions', id);
        if (!row || row.ownerUid !== user.uid) throw new Problem(404, 'Submission not found');
        if (row.revision !== revision || !['draft','rejected','needs_revision'].includes(row.status)) throw new Problem(409, 'Reload this submission before requesting review.');
        row.status = 'submitted'; row.submittedAt = nowISO(); row.prerequisite = prerequisite; tx.set('submissions', id, row); return row;
      });
    },
    async withdraw(user, id) {
      return store.atomic(async tx => {
        const row = await tx.get('submissions', id);
        if (!row || row.ownerUid !== user.uid) throw new Problem(404, 'Submission not found');
        row.status = 'withdrawn'; row.updatedAt = nowISO(); tx.set('submissions', id, row); tx.delete('publicTools', id); return row;
      }).then(async row => { await refreshStanding(user.uid); return row; });
    },
    async submissionsByStatus(status, limit = 100) {
      return (await store.list('submissions', {filters: [['status', status]], limit})).map(({_key, ...e}) => e);
    },
    async queue() { return api.submissionsByStatus('submitted', 100); },
    async submissionForReview(id) {
      const row = await store.get('submissions', id);
      if (!row) return null;
      const {_key, ...rest} = row;
      return rest;
    },
    // A reviewer fixes small issues in a submission that is waiting for review (a typo, a tracking parameter,
    // a missing setup note). Only the fields given change; the result must still pass the submission rules.
    // It becomes a new revision that stays in the queue, and the submitter sees the note.
    async reviewerEdit(reviewer, id, revision, changes, note) {
      if (!reviewer.admin) throw new Problem(403, 'Reviewer access required');
      const message = plain(1000, 5).parse(note);
      if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length) throw new Problem(400, 'Give at least one field to change');
      const unknown = Object.keys(changes).filter(k => !(k in toolSchema.shape));
      if (unknown.length) throw new Problem(400, 'Unknown fields: ' + unknown.join(', '));
      return store.atomic(async tx => {
        const row = await tx.get('submissions', id);
        if (!row || row.status !== 'submitted' || row.revision !== revision) throw new Problem(409, 'This submission is not waiting for review at that revision. Reload the queue.');
        const data = toolSchema.parse({...row.data, ...changes});
        const fields = Object.keys(changes).filter(k => JSON.stringify(data[k]) !== JSON.stringify(row.data[k]));
        if (!fields.length) throw new Problem(400, 'Those values are already saved');
        const at = nowISO(), next = revision + 1;
        Object.assign(row, {data, revision: next, updatedAt: at, reviewNote: 'A reviewer edited ' + fields.join(', ') + ': ' + message});
        tx.set('submissions', id, row);
        tx.set('submissionRevisions', id + '-r' + next, {...row, editedBy: reviewer.uid});
        tx.set('reviewEvents', id + '-r' + next + '-' + randomUUID().slice(0,8), {id, revision: next, reviewerUid: reviewer.uid, decision: 'edit', fields, evidence: message, reviewedAt: at});
        return row;
      });
    },
    // Sends non-rejecting revision feedback and queues an email to the submitter.
    // Accepts submitted listings, plus needs_revision or rejected listings when retrying or converting older rejections.
    async sendRevisionFeedback(reviewer, id, revision, feedback, {allowedStatuses = ['submitted','needs_revision','rejected']} = {}) {
      if (!reviewer.admin) throw new Problem(403, 'Reviewer access required');
      const message = plain(4000, 5).parse(feedback);
      const feedbackHash = digest(message);
      return store.atomic(async tx => {
        const row = await tx.get('submissions', id);
        const prevMail = row?.revisionMailId ? await tx.get('mailOutbox', row.revisionMailId) : null;
        if (!row || !allowedStatuses.includes(row.status) || row.revision !== revision) {
          throw new Problem(409, 'This review is out of date. Reload the queue.');
        }
        if (row.status === 'needs_revision' && prevMail && prevMail.revision === revision && prevMail.feedbackHash === feedbackHash
            && ['sent','pending','sending'].includes(prevMail.status)) {
          return {row, mailOutboxId: row.revisionMailId, deduplicated: true};
        }
        const at = nowISO(), suffix = randomUUID().slice(0, 8), mailOutboxId = id + '-r' + revision + '-revise-' + suffix;
        Object.assign(row, {status: 'needs_revision', reviewNote: message, reviewedAt: at, revisionMailId: mailOutboxId});
        tx.set('submissions', id, row);
        tx.set('reviewEvents', id + '-r' + revision + '-' + suffix, {id, revision, reviewerUid: reviewer.uid, decision: 'revise', evidence: message, reviewedAt: at});
        tx.set('mailOutbox', mailOutboxId, {kind: 'tool-revision', toolId: id, name: row.data.name, author: row.author,
          ownerUid: row.ownerUid, revision, feedback: message, feedbackHash, accountUrl: origin + '/account/', status: 'pending', createdAt: at});
        return {row, mailOutboxId, deduplicated: false};
      });
    },
    async review(reviewer, id, revision, decision, evidence) {
      if (!reviewer.admin) throw new Problem(403, 'Reviewer access required');
      const message = plain(4000, 5).parse(evidence);
      if (!['publish','revise','reject'].includes(decision)) throw new Problem(400, 'Unknown review decision');
      if (decision === 'revise') {
        const {row} = await api.sendRevisionFeedback(reviewer, id, revision, message, {allowedStatuses: ['submitted']});
        return row;
      }
      const isBaseListing = baseCatalog.listings.some(b => b.id === id);
      return store.atomic(async tx => {
        const row = await tx.get('submissions', id);
        if (!row || row.status !== 'submitted' || row.revision !== revision) throw new Problem(409, 'This review is out of date. Reload the queue.');
        const published = decision === 'publish' ? await tx.get('publicTools', id) : null;
        row.status = decision === 'publish' ? 'published' : 'rejected'; row.reviewNote = message; row.reviewedAt = nowISO();
        tx.set('submissions', id, row);
        tx.set('reviewEvents', id + '-r' + revision + '-' + randomUUID().slice(0,8), {id, revision, reviewerUid: reviewer.uid, decision, evidence: message, reviewedAt: row.reviewedAt});
        if (decision === 'publish') tx.set('publicTools', id, {
          id, name: row.data.name, summary: row.data.summary, type: row.data.type, category: row.data.category,
          ...(normalizeLanguage(row.data.language) ? {language: normalizeLanguage(row.data.language)} : {}),
          repository: row.data.repository, version: row.data.version, license: row.data.license,
          ...(typeof row.data.openSource === 'boolean' ? {open_source: row.data.openSource} : {}),
          distribution: {kind: 'focused-repository', url: row.data.repository, label: 'Source or documentation', scope: row.data.installation},
          installation: [{title: 'Installation or connection', body: row.data.installation}],
          manual_setup: [row.data.manualSetup || 'None declared.'], pricing: row.data.pricing,
          author: row.author, url: origin + '/tools/' + id + '/',
          ...(row.data.imageUrl ? {image: {url: row.data.imageUrl, alt: row.data.imageAlt, source: row.data.imageSource || row.data.imageUrl, ...(row.data.showHeaderLogo === false ? {in_header: false} : {}), ...(row.data.imageTransparent === true ? {transparent: true} : {})}} : {}),
          ...(row.data.media?.length ? {media: row.data.media, ...(row.data.mediaLayout ? {media_layout: row.data.mediaLayout} : {})} : {}),
          review: {status: 'setup-reviewed', reviewed_at: nowISO().slice(0,10), evidence: message, built_with_harneloop: false},
          publishedAt: published?.publishedAt || nowISO(), revision
        });
        // Queue an approval email. The address is looked up from Auth at send time, never stored here.
        if (decision === 'publish') tx.set('mailOutbox', id + '-r' + revision, {kind: 'tool-approved', toolId: id, name: row.data.name, author: row.author,
          ownerUid: row.ownerUid, url: origin + '/tools/' + id + '/', update: Boolean(published) || isBaseListing, status: 'pending', createdAt: nowISO()});
        return row;
      }).then(async row => {
        if (row.status === 'published') {
          if (!isBaseListing) await coins.earn(row.ownerUid, 'approved-' + id, EARN.approved, 'Tool approved: ' + row.data.name, id);
          await refreshStanding(row.ownerUid);
        }
        return row;
      });
    }
  };
  return api;
}
