// Stats, achievements, titles, unified long-run Builder XP and 3D rank shield emblems for creator profiles.
// Everything here is computed on the server from published data; users cannot set it.

export const COUNTERS = [
  'reviews', 'helpfulVotes', 'awardsReceived', 'awardWeightReceived', 'awardsGiven',
  'competitionsEntered', 'podiums', 'wins', 'feedPosts', 'feedLikes', 'longestStreak'
];

export const STAT_LABELS = {
  builderXp: 'Builder XP',
  toolsPublished: 'Tools published', toolVisits: 'Visits to your tools', contributions: 'Contributions to ToolIndex',
  reviews: 'Reviews written', helpfulVotes: 'Helpful votes received', feedPosts: 'Feed posts shared',
  feedLikes: 'Feed likes received', awardsReceived: 'Awards received', awardsGiven: 'Awards given',
  competitionsEntered: 'Workshop weeks entered', podiums: 'Podium finishes', wins: 'Workshop wins',
  longestStreak: 'Longest daily streak'
};

// Achievements come in tracks. Each level of a track awards +25 emeralds, Builder XP (+50 / +100 / +200 by level), and its title.
export const LEVEL_XP = [50, 100, 200, 300];
export const xpForLevel = level => LEVEL_XP[Math.max(0, Math.min(LEVEL_XP.length - 1, (level || 1) - 1))];

export const TRACKS = [
  {id: 'stargazer', name: 'Stargazer', stat: 'starred', starter: true, cta: {label: 'Star ToolIndex on GitHub', href: 'https://github.com/OpenRootdev/toolindex'}, levels: [
    {name: 'Stargazer', at: 1, emeralds: 40, test: s => s.starred >= 1, description: 'Star OpenRootdev/toolindex on GitHub and connect your GitHub account below so ToolIndex can verify your star.'}]},
  {id: 'tools', name: 'Builder', stat: 'toolsPublished', cta: {label: 'Submit a tool', href: '/account/#new-submission'}, levels: [
    {name: 'Toolsmith', at: 1, description: 'Publish your first tool.'},
    {name: 'Orchestrator', at: 3, description: 'Publish 3 tools.'},
    {name: 'The Gauntlet', at: 10, description: 'Publish 10 tools.', special: true}]},
  {id: 'reviews', name: 'Reviewer', stat: 'reviews', cta: {label: 'Browse tools to review', href: '/'}, levels: [
    {name: 'Explorer', at: 1, description: 'Write an accepted review of someone else\'s tool.'},
    {name: 'Critic', at: 5, description: 'Write 5 accepted reviews.'},
    {name: 'Beta Tester', at: 25, description: 'Write 25 accepted reviews.'}]},
  {id: 'streak', name: 'Daily Streak', stat: 'longestStreak', cta: null, levels: [
    {name: 'Spark', at: 3, description: 'Visit ToolIndex 3 days in a row.'},
    {name: 'Regular', at: 7, description: 'Keep a 7-day visit streak.'},
    {name: 'Unstoppable', at: 30, description: 'Keep a 30-day visit streak.'}]},
  {id: 'community', name: 'Community Voice', stat: 'feedLikes', cta: {label: 'Post in Feed', href: '/feed/'}, levels: [
    {name: 'Signal', at: 1, stat: 'feedPosts', description: 'Share your first live post in the Feed.'},
    {name: 'Field Reporter', at: 10, description: 'Receive 10 likes on your Feed posts.'},
    {name: 'Town Square', at: 50, description: 'Receive 50 likes on your Feed posts.'}]},
  {id: 'visits', name: 'Audience', stat: 'toolVisits', cta: null, levels: [
    {name: 'Creator', at: 100, description: 'Reach 100 visits across your tools.'},
    {name: 'Superstar', at: 1000, description: 'Reach 1,000 visits across your tools.'}]},
  {id: 'helpful', name: 'Helpful', stat: 'helpfulVotes', cta: null, levels: [
    {name: 'Good Advice', at: 5, description: 'Receive 5 helpful votes on your reviews.'},
    {name: 'Trusted Voice', at: 25, description: 'Receive 25 helpful votes on your reviews.'}]},
  {id: 'patron', name: 'Patron', stat: 'awardsGiven', cta: {label: 'Explore tools', href: '/'}, levels: [
    {name: 'Supporter', at: 3, description: 'Give 3 awards.'},
    {name: 'Patron', at: 10, description: 'Give 10 awards.'}]},
  {id: 'workshop', name: 'Workshop', stat: 'podiums', cta: {label: 'Open Workshop', href: '/workshop/'}, levels: [
    {name: 'Medalist', at: 1, test: s => s.podiums >= 1, description: 'Finish in the top 3 of a workshop week.'},
    {name: 'Champion', at: 1, stat: 'wins', test: s => s.wins >= 1, description: 'Win a workshop week.'}]},
  {id: 'contributor', name: 'Contributor', stat: 'contributions', cta: {label: 'Open GitHub', href: 'https://github.com/OpenRootdev/toolindex'}, levels: [
    {name: 'Contributor', at: 1, test: s => s.contributions >= 1, description: 'Get a pull request merged into ToolIndex on GitHub.'}]},
  {id: 'acclaim', name: 'Acclaim', stat: 'awardWeightReceived', cta: {label: 'Browse tools', href: '/'}, levels: [
    {name: 'Noticed',    at: 5,   emeralds: 25,  description: 'Receive 5 weighted award points across your listings from the community.'},
    {name: 'Acclaimed',  at: 25,  emeralds: 40,  description: 'Reach 25 weighted award points across your listings.'},
    {name: 'Revered',    at: 75,  emeralds: 60,  description: 'Reach 75 weighted award points across your listings.'},
    {name: 'Chosen One', at: 200, emeralds: 120, special: true, badge: 'chosen-one', frame: 'img-chosen', profileAward: 'chosen-one',
     description: 'Reach 200 weighted award points across your listings (rare awards like Emerald Crown +15 and Forge Anvil +10 carry higher weight). Unlocks the Chosen One 3D badge, profile trophy and Ancient Greek Hands border.'}]},
  {id: 'founding', name: 'Founding Member', stat: null, cta: null, levels: [
    {name: 'Founding Member', at: 1, test: (s, p) => !p.createdAt || p.createdAt < '2027-01-01', description: 'Join ToolIndex before 2027.'}]}
];

export const ACHIEVEMENTS = TRACKS.flatMap(t => t.levels.map((l, i) => ({
  id: `${t.id}-${i + 1}`, track: t.id, trackName: t.name, level: i + 1, levels: t.levels.length, name: l.name, title: l.name,
  xp: xpForLevel(i + 1), emeralds: l.emeralds ?? 25, stat: l.stat ?? t.stat, at: l.at ?? 1,
  badge: l.badge || '', frame: l.frame || '', profileAward: l.profileAward || '',
  description: l.description, special: Boolean(l.special), test: l.test || (s => (s[l.stat ?? t.stat] || 0) >= l.at)})));

const ACH_BY_ID = new Map(ACHIEVEMENTS.map(a => [a.id, a]));
export function achievementXp(unlocked = []) {
  const list = Array.isArray(unlocked) ? unlocked : Object.keys(unlocked || {});
  let total = 0;
  for (const id of new Set(list)) total += ACH_BY_ID.get(id)?.xp || 0;
  return total;
}

// Achievement ids used before levels existed, so nobody earns or is paid twice.
export const RENAMED = {'first-launch': 'tools-1', 'workshop-regular': 'tools-2', 'crowd-puller': 'visits-1', 'critic': 'reviews-2',
  'trusted-voice': 'helpful-2', 'patron': 'patron-2', 'podium': 'workshop-1', 'champion': 'workshop-2', 'contributor': 'contributor-1', 'founding-member': 'founding-1'};
export const RENAMED_TITLES = {'Artisan': 'Orchestrator', 'Crowd Puller': 'Creator'};
export const renameKeys = map => Object.fromEntries(Object.entries(map || {}).map(([k, v]) => [RENAMED[k] || k, v]));
export const SPECIAL_TITLES = new Set(ACHIEVEMENTS.filter(a => a.special).map(a => a.title));

// Shared long-run Builder XP metric across all genuine ToolIndex activity + unlocked achievement XP.
// Publishing 1 tool (+150 XP + 50 XP Toolsmith achievement) immediately earns Copper; Gauntlet (25,000 XP) is a long-run journey.
// Repo commit XP is capped at 5 contributions (+500 XP max) so maintainers with hundreds of commits stay on the same scale as builders.
export const CONTRIBUTION_XP_CAP = 5;
export function computeXp(s = {}, unlocked = []) {
  const awardsXp = s.awardWeightReceived ? s.awardWeightReceived * 18 : (s.awardsReceived || 0) * 40;
  return (s.toolsPublished || 0) * 150
    + Math.floor((s.toolVisits || 0) / 10)
    + Math.min(s.contributions || 0, CONTRIBUTION_XP_CAP) * 100
    + (s.reviews || 0) * 25
    + (s.helpfulVotes || 0) * 10
    + (s.feedPosts || 0) * 15
    + (s.feedLikes || 0) * 5
    + awardsXp
    + (s.competitionsEntered || 0) * 50
    + (s.podiums || 0) * 250
    + (s.wins || 0) * 500
    + (s.longestStreak || 0) * 8
    + achievementXp(unlocked);
}

// 7 evolving 3D faceted rank shields powered by long-run Builder XP (+ maintainer Obsidian tier).
export const TIERS = [
  {id: 'copper',   name: 'Copper',   xp: 150,   img: '/assets/badges/copper.png',   shine: '',          frame: 'copper-rivets', lore: 'Forged pentagon copper shield with a single smithing hammer. Marks your first real contribution to the directory.'},
  {id: 'silver',   name: 'Silver',   xp: 600,   img: '/assets/badges/silver.png',   shine: '',          frame: 'iron-brackets', lore: 'Polished silver shield bearing two crossed hammers. Earned by active builders, reviewers and community regulars.'},
  {id: 'gold',     name: 'Gold',     xp: 1800,  img: '/assets/badges/gold.png',     shine: 'gold',      frame: 'img-brass',     lore: 'Winged gold shield crowned over a war-hammer with a sweeping gold sheen. Recognises sustained craft across ToolIndex.'},
  {id: 'forge',    name: 'Forge',    xp: 4500,  img: '/assets/badges/forge.png',    shine: 'ember',     frame: 'img-forge',     lore: 'Heated stone forge-oven arch with a hooded smith working hot iron on the anvil. Carries a glowing ember sheen.'},
  {id: 'crystal',  name: 'Crystal',  xp: 10000, img: '/assets/badges/crystal.png',  shine: 'crystal',   frame: 'img-crystal',   lore: 'Faceted white-and-sapphire crystal crest held aloft by the hooded smith. Awarded at 10,000 Builder XP.'},
  {id: 'emerald',  name: 'Emerald',  xp: 15000, img: '/assets/badges/emerald.png',  shine: 'gold',      frame: 'img-vines',     lore: 'Spiked emerald crest with the master smith holding crossed hammers. Reserved for veteran pillars of the community.'},
  {id: 'gauntlet', name: 'Gauntlet', xp: 25000, img: '/assets/badges/gauntlet.png', shine: 'prismatic', frame: 'img-gauntlet',  lore: 'Prismatic winged crest with the crowned smith resting calmly on an inverted hammer. The pinnacle long-run Builder rank.'},
  {id: 'obsidian', name: 'Obsidian', xp: null,  img: '/assets/badges/gauntlet.png', shine: 'prismatic', frame: 'img-gauntlet',  lore: 'Maintainer distinction.'}
];

export const ACHIEVEMENT_BADGES = [
  {id: 'chosen-one', name: 'Chosen One', ach: 'acclaim-4', img: '/assets/badges/chosen-one.png', shine: 'prismatic',
   lore: 'Stone hands lifting the crowned golden hammer with a prismatic violet sheen. Unlocked by reaching 200 weighted award points.'}
];
export const NAME_BADGE_IDS = new Set(['rank', 'none', ...ACHIEVEMENT_BADGES.map(b => b.id)]);

export const PROFILE_AWARDS = [
  {id: 'profile-crystal',    name: 'Crystal Milestone',    img: '/assets/awards/profile-crystal.png',    shine: 'crystal',   tier: 'crystal',
   desc: 'Reached 10,000 Builder XP (Crystal Rank)'},
  {id: 'profile-chosen-one', name: 'Chosen One Milestone', img: '/assets/awards/profile-chosen-one.png', shine: 'prismatic', ach: 'acclaim-4',
   desc: 'Earned the Chosen One title (200+ weighted award points)'}
];

const TIER_RANK_ORDER = {obsidian: 8, gauntlet: 7, emerald: 6, crystal: 5, forge: 4, gold: 3, silver: 2, copper: 1};
export function unlockedNameBadges({tier = '', achievements = {}} = {}) {
  const achMap = renameKeys(achievements);
  const out = [];
  if (tier) {
    const t = TIERS.find(x => x.id === tier);
    if (t) out.push({id: 'rank', name: `${t.name} shield`, img: t.img, shine: t.shine || '', kind: 'rank', tierId: t.id});
  }
  for (const b of ACHIEVEMENT_BADGES) {
    if (achMap[b.ach]) out.push({id: b.id, name: b.name, img: b.img, shine: b.shine || '', kind: 'achievement', ach: b.ach});
  }
  return out;
}
export function profileMilestones({tier = '', achievements = {}} = {}) {
  const achMap = renameKeys(achievements);
  const rank = TIER_RANK_ORDER[tier] || 0;
  return PROFILE_AWARDS.filter(m =>
    (m.tier && rank >= (TIER_RANK_ORDER[m.tier] || 99)) || (m.ach && Boolean(achMap[m.ach]))
  ).map(({id, name, img, shine, desc}) => ({id, name, img, shine, desc}));
}

export function evaluate(stats, profile = {}, row = {}) {
  const unlocked = ACHIEVEMENTS.filter(a => a.test(stats, profile, row)).map(a => a.id);
  const allUnlocked = [...new Set([...unlocked, ...Object.keys(renameKeys(row?.achievements))])];
  const xp = computeXp(stats, allUnlocked);
  const tier = [...TIERS].reverse().find(t => (t.xp !== null ? xp >= t.xp : row?.grantedTier === t.id))?.id || '';
  const ladder = TIERS.filter(t => t.xp !== null);
  const nextTier = ladder.find(t => xp < t.xp) || null;
  return {unlocked, xp, tier, nextTier: nextTier ? {id: nextTier.id, name: nextTier.name, xp: nextTier.xp} : null,
    titles: ACHIEVEMENTS.filter(a => unlocked.includes(a.id)).map(a => a.title)};
}

// 3D faceted rank shield emblem markup (static local PNGs + CSS alpha-masked shine; zero inline styles for CSP).
export function emblem(badgeOrTierId, {contributor = false, size = 24} = {}) {
  const ach = ACHIEVEMENT_BADGES.find(x => x.id === badgeOrTierId);
  const t = ach || TIERS.find(x => x.id === badgeOrTierId); if (!t) return '';
  const baseLabel = ach ? `${t.name} badge` : `${t.name} rank shield`;
  const label = `${baseLabel}${contributor ? ', ToolIndex contributor' : ''}`;
  const sizeCls = size >= 32 ? ' emblem-lg' : size <= 20 ? ' emblem-sm' : '';
  const shineCls = t.shine ? ` shine-wrap shine-${t.shine}` : '';
  const mask = t.shine ? `<i class="shine-mask mask-badge-${t.id}" aria-hidden="true"></i>` : '';
  const achCls = ach ? ' emblem-ach' : '';
  return `<span class="emblem${achCls} emblem-${t.id}${contributor ? ' emblem-contributor' : ''}${sizeCls}${shineCls}" title="${label}" aria-label="${label}"><img src="${t.img}" alt="" width="${size}" height="${size}" loading="lazy">${mask}</span>`;
}
export function standingEmblem(standing = {}, opts = {}) {
  const contributor = Boolean(standing?.contributor);
  if (standing?.badge && standing.badge !== 'rank' && standing.badge !== 'none') {
    return emblem(standing.badge, {...opts, contributor});
  }
  if (!standing?.tier) return '';
  return emblem(standing.tier, {...opts, contributor});
}

// Reads merged pull request authors and Co-authored-by trailers from the ToolIndex repository.
export function githubContributors({fetchImpl = fetch, repo = 'OpenRootdev/toolindex', token = process.env.GITHUB_TOKEN, ttl = 6 * 3600000} = {}) {
  let cache = {at: 0, counts: new Map()};
  const get = async url => {
    const r = await fetchImpl(url, {headers: {Accept: 'application/vnd.github+json', 'User-Agent': 'ToolIndex', ...(token ? {Authorization: 'Bearer ' + token} : {})}});
    if (!r.ok) throw new Error('GitHub ' + r.status);
    return r.json();
  };
  return async () => {
    if (Date.now() - cache.at < ttl) return cache.counts;
    try {
      const counts = new Map(), add = (login, n = 1) => { const k = String(login).toLowerCase(); if (!k.endsWith('[bot]')) counts.set(k, (counts.get(k) || 0) + n); };
      for (const c of await get(`https://api.github.com/repos/${repo}/contributors?per_page=100`)) if (c.type === 'User') add(c.login, c.contributions);
      for (const commit of await get(`https://api.github.com/repos/${repo}/commits?per_page=100`))
        for (const m of String(commit.commit?.message || '').matchAll(/^Co-authored-by:.*<(?:\d+\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com>/gmi)) add(m[1]);
      cache = {at: Date.now(), counts};
    } catch (e) { console.error('Contributor lookup failed', e.message); cache.at = Date.now() - ttl + 600000; }
    return cache.counts;
  };
}

export function githubStarred({fetchImpl = fetch, repo = 'OpenRootdev/toolindex', token = process.env.GITHUB_TOKEN, ttl = 10 * 60000, negativeTtl = 30000, maxPages = 100} = {}) {
  const wanted = repo.toLowerCase(), userCache = new Map();
  let repoCache = {at: 0, logins: new Set()}, pendingRepo = null;
  const headers = () => ({Accept: 'application/vnd.github+json', 'User-Agent': 'ToolIndex', ...(token ? {Authorization: 'Bearer ' + token} : {})});
  const nextUrl = r => {
    const u = /<([^>]+)>;\s*rel="next"/.exec(r.headers?.get?.('link') || '')?.[1] || '';
    return u.startsWith('https://api.github.com/') ? u : '';
  };
  const loadRepoStargazers = async () => {
    const logins = new Set();
    // Query the repository's own stargazer list (requires auth on GitHub API) so private profiles match.
    let url = `https://api.github.com/repos/${repo}/stargazers?per_page=100`;
    for (let page = 0; url && page < maxPages; page++) {
      const r = await fetchImpl(url, {headers: headers()});
      if (!r.ok) { const err = new Error('GitHub ' + r.status); err.status = r.status; throw err; }
      for (const x of await r.json()) {
        const name = String(x?.login || '').trim().toLowerCase();
        if (name) logins.add(name);
      }
      url = nextUrl(r);
    }
    repoCache = {at: Date.now(), logins};
    return logins;
  };
  const checkUserStarred = async key => {
    const hit = userCache.get(key);
    const hitAge = hit ? Date.now() - hit.at : Infinity;
    if (hit && hit.starred && hitAge < ttl) return true;
    if (hit && !hit.starred && hitAge < Math.min(ttl, negativeTtl)) return false;
    let url = `https://api.github.com/users/${key}/starred?per_page=100`, starred = false;
    for (let page = 0; url && page < maxPages && !starred; page++) {
      const r = await fetchImpl(url, {headers: headers()});
      if (!r.ok) throw new Error('GitHub ' + r.status);
      starred = (await r.json()).some(x => String(x?.full_name || '').toLowerCase() === wanted);
      url = nextUrl(r);
    }
    userCache.set(key, {at: Date.now(), starred});
    if (userCache.size > 5000) userCache.delete(userCache.keys().next().value);
    return starred;
  };
  return async login => {
    const key = String(login || '').toLowerCase();
    if (!/^[a-z0-9-]{1,39}$/.test(key)) return false;
    if (token) {
      const age = Date.now() - repoCache.at;
      if (repoCache.at && age < ttl && repoCache.logins.has(key)) return true;
      if (repoCache.at && age < Math.min(ttl, negativeTtl)) return false;
      try {
        if (!pendingRepo) pendingRepo = loadRepoStargazers().finally(() => { pendingRepo = null; });
        return (await pendingRepo).has(key);
      } catch (e) {
        if (e?.status !== 401 && e?.status !== 403) { console.error('Star lookup failed', e.message); return false; }
      }
    }
    try { return await checkUserStarred(key); }
    catch (e) { console.error('Star lookup failed', e.message); return false; }
  };
}

// GitHub orgs whose listings belong to a specific maintainer account on ToolIndex.
export const GITHUB_OWNER_ALIASES = {openrootdev: 'ker102'};
export const canonicalGithubOwner = login => {
  const key = String(login || '').trim().toLowerCase();
  return GITHUB_OWNER_ALIASES[key] || key;
};
export const githubOwner = url => { try { const u = new URL(url); return u.hostname === 'github.com' ? canonicalGithubOwner(u.pathname.split('/')[1] || '') : ''; } catch { return ''; } };
