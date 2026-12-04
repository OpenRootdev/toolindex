// Stats, achievements, titles and builder jewel emblems for creator profiles.
import { JEWEL_MESH, JEWEL_OUTLINE, JEWEL_GEM, JEWEL_VIEWBOX, ramp, mix } from './facets.js';
// Everything here is computed on the server from published data; users cannot set it.

// Counters that later features (reviews, awards, the workshop competition) increment in userStats.
export const COUNTERS = ['reviews', 'helpfulVotes', 'awardsReceived', 'awardsGiven', 'competitionsEntered', 'podiums', 'wins'];

export const STAT_LABELS = {
  toolsPublished: 'Tools published', toolVisits: 'Visits to your tools', contributions: 'Contributions to ToolIndex',
  reviews: 'Reviews written', helpfulVotes: 'Helpful votes received', awardsReceived: 'Awards received',
  awardsGiven: 'Awards given', competitionsEntered: 'Workshop weeks entered', podiums: 'Podium finishes', wins: 'Workshop wins'
};

// Achievements come in tracks. Each level of a track is its own achievement with its own title,
// and a track shows how many levels it has. A special level gets a gradient title.
export const TRACKS = [
  {id: 'tools', name: 'Builder', stat: 'toolsPublished', levels: [
    {name: 'Toolsmith', at: 1, description: 'Publish your first tool.'},
    {name: 'Orchestrator', at: 3, description: 'Publish 3 tools.'},
    {name: 'The Gauntlet', at: 10, description: 'Publish 10 tools. Also earns the Gauntlet builder jewel.', special: true}]},
  {id: 'reviews', name: 'Reviewer', stat: 'reviews', levels: [
    {name: 'Explorer', at: 1, description: 'Write an accepted review of someone else\'s tool.'},
    {name: 'Critic', at: 5, description: 'Write 5 accepted reviews.'},
    {name: 'Beta Tester', at: 25, description: 'Write 25 accepted reviews.'}]},
  {id: 'visits', name: 'Audience', stat: 'toolVisits', levels: [
    {name: 'Creator', at: 100, description: 'Reach 100 visits across your tools.'},
    {name: 'Superstar', at: 1000, description: 'Reach 1,000 visits across your tools.'}]},
  {id: 'helpful', name: 'Helpful', stat: 'helpfulVotes', levels: [
    {name: 'Good Advice', at: 5, description: 'Receive 5 helpful votes on your reviews.'},
    {name: 'Trusted Voice', at: 25, description: 'Receive 25 helpful votes on your reviews.'}]},
  {id: 'patron', name: 'Patron', stat: 'awardsGiven', levels: [
    {name: 'Supporter', at: 3, description: 'Give 3 awards.'},
    {name: 'Patron', at: 10, description: 'Give 10 awards.'}]},
  {id: 'workshop', name: 'Workshop', levels: [
    {name: 'Medalist', test: s => s.podiums >= 1, description: 'Finish in the top 3 of a workshop week.'},
    {name: 'Champion', test: s => s.wins >= 1, description: 'Win a workshop week.'}]},
  {id: 'contributor', name: 'Contributor', levels: [
    {name: 'Contributor', test: s => s.contributions >= 1, description: 'Get a pull request merged into ToolIndex on GitHub.'}]},
  {id: 'stargazer', name: 'Stargazer', levels: [
    {name: 'Stargazer', test: s => s.starred >= 1, description: 'Star the ToolIndex repository (OpenRootdev/toolindex) on GitHub from your linked GitHub account.'}]},
  {id: 'founding', name: 'Founding Member', levels: [
    {name: 'Founding Member', test: (s, p) => !p.createdAt || p.createdAt < '2027-01-01', description: 'Join ToolIndex before 2027.'}]}
];
export const ACHIEVEMENTS = TRACKS.flatMap(t => t.levels.map((l, i) => ({
  id: `${t.id}-${i + 1}`, track: t.id, trackName: t.name, level: i + 1, levels: t.levels.length, name: l.name, title: l.name,
  description: l.description, special: Boolean(l.special), test: l.test || (s => (s[t.stat] || 0) >= l.at)})));
// Achievement ids used before levels existed, so nobody earns or is paid twice.
export const RENAMED = {'first-launch': 'tools-1', 'workshop-regular': 'tools-2', 'crowd-puller': 'visits-1', 'critic': 'reviews-2',
  'trusted-voice': 'helpful-2', 'patron': 'patron-2', 'podium': 'workshop-1', 'champion': 'workshop-2', 'contributor': 'contributor-1', 'founding-member': 'founding-1'};
// Titles chosen before levels existed, carried over to the level that replaced them.
export const RENAMED_TITLES = {'Artisan': 'Orchestrator', 'Crowd Puller': 'Creator'};
export const renameKeys = map => Object.fromEntries(Object.entries(map || {}).map(([k, v]) => [RENAMED[k] || k, v]));
export const SPECIAL_TITLES = new Set(ACHIEVEMENTS.filter(a => a.special).map(a => a.title));

// Same builder jewel for every tier; only the material changes. Highest matching tier wins.
// The Gauntlet jewel is a special multi-colour material for makers who reach The Gauntlet.
export const TIERS = [
  {id: 'copper', name: 'Copper', light: '#eaa36d', base: '#c06a32', dark: '#7a3a14', gem: '#f6c79a', test: s => s.toolsPublished >= 1 || s.contributions >= 1},
  {id: 'iron', name: 'Iron', light: '#9aa0a6', base: '#62676d', dark: '#2f3236', gem: '#dfe6ec', test: s => s.toolsPublished >= 3 || s.reviews >= 10},
  {id: 'silver', name: 'Silver', light: '#f4f6f8', base: '#bcc3cb', dark: '#78818b', gem: '#ffffff', test: s => s.toolVisits >= 1000 || s.helpfulVotes >= 25},
  {id: 'gold', name: 'Gold', light: '#ffe07a', base: '#e6a817', dark: '#94620a', gem: '#ff9f1c', test: s => s.podiums >= 1 || s.awardsReceived >= 10},
  {id: 'emerald', name: 'Emerald', light: '#5cf09a', base: '#14a352', dark: '#075a2c', gem: '#b8ffd2', test: s => s.wins >= 1 || s.awardsReceived >= 50},
  {id: 'gauntlet', name: 'Gauntlet', light: '#ffd36e', base: '#c03cff', dark: '#3a1477', gem: '#7ff6ff', stops: ['#ffd36e', '#ff5fa2', '#c03cff', '#3fb8ff'], test: s => s.toolsPublished >= 10},
  {id: 'obsidian', name: 'Obsidian', light: '#45454d', base: '#1b1b1f', dark: '#000000', gem: '#00ff00', test: (s, p, row) => row?.grantedTier === 'obsidian'}
];

export function evaluate(stats, profile = {}, row = {}) {
  const unlocked = ACHIEVEMENTS.filter(a => a.test(stats, profile, row)).map(a => a.id);
  const tier = [...TIERS].reverse().find(t => t.test(stats, profile, row))?.id || '';
  return {unlocked, tier, titles: ACHIEVEMENTS.filter(a => unlocked.includes(a.id)).map(a => a.title)};
}

// The builder jewel: two horns around a notch, swept wings and a small point under the centre, cut into
// flat facets (see facets.js). Inline SVG built only from the fixed tier table, never from user input.
export function emblem(tierId, {contributor = false, size = 16} = {}) {
  const t = TIERS.find(x => x.id === tierId); if (!t) return '';
  const label = `${t.name} builder jewel${contributor ? ', ToolIndex contributor' : ''}`, [, , w, h] = JEWEL_VIEWBOX.split(' ').map(Number);
  // Multi-colour materials take their hue from the position across the jewel, then the facet's light.
  const colour = f => t.stops ? (() => { const at = f.x * (t.stops.length - 1), i = Math.min(t.stops.length - 2, Math.floor(at));
    return ramp('#1a0a33', mix(t.stops[i], t.stops[i + 1], at - i), '#ffffff', 0.18 + f.light * 0.62); })() : ramp(t.dark, t.base, t.light, f.light);
  const facets = JEWEL_MESH.map(f => { const c = colour(f); return `<path d="${f.d}" fill="${c}" stroke="${c}" stroke-width=".25" stroke-linejoin="round"/>`; }).join('');
  const gem = JEWEL_GEM.map(f => `<path d="${f.d}" fill="${ramp(mix(t.gem, '#000000', .45), t.gem, '#ffffff', f.light)}"/>`).join('');
  const rim = contributor ? '#00c853' : mix(t.dark, '#000000', .35);
  const glow = t.id === 'obsidian' ? `<path d="${JEWEL_OUTLINE}" fill="none" stroke="#00ff00" stroke-width="3" opacity=".4"/>` : '';
  return `<svg class="emblem emblem-${t.id}${contributor ? ' emblem-contributor' : ''}" role="img" aria-label="${label}" viewBox="${JEWEL_VIEWBOX}" width="${Math.round(size * w / h)}" height="${size}"><title>${label}</title>${glow}<path d="${JEWEL_OUTLINE}" fill="${t.base}"/>${facets}${gem}<path d="${JEWEL_OUTLINE}" fill="none" stroke="${rim}" stroke-width="${contributor ? 1.8 : 1.2}" stroke-linejoin="round"/></svg>`;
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

// Checks whether one GitHub user has starred the ToolIndex repository, from that user's public list of starred
// repositories (newest stars first). GitHub's list of a repository's stargazers needs a token; this list does not.
// Results are cached for a few minutes per person. If GitHub cannot be reached the answer is "not yet", so a
// failed lookup never awards anything and the next check tries again.
export function githubStarred({fetchImpl = fetch, repo = 'OpenRootdev/toolindex', token = process.env.GITHUB_TOKEN, ttl = 10 * 60000, maxPages = 5} = {}) {
  const cache = new Map(), wanted = repo.toLowerCase();
  return async login => {
    const key = String(login || '').toLowerCase();
    if (!/^[a-z0-9-]{1,39}$/.test(key)) return false;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttl) return hit.starred;
    try {
      let url = `https://api.github.com/users/${key}/starred?per_page=100`, starred = false;
      for (let page = 0; url && page < maxPages && !starred; page++) {
        const r = await fetchImpl(url, {headers: {Accept: 'application/vnd.github+json', 'User-Agent': 'ToolIndex', ...(token ? {Authorization: 'Bearer ' + token} : {})}});
        if (!r.ok) throw new Error('GitHub ' + r.status);
        starred = (await r.json()).some(x => String(x?.full_name || '').toLowerCase() === wanted);
        url = /<([^>]+)>;\s*rel="next"/.exec(r.headers?.get?.('link') || '')?.[1] || '';
        if (url && !url.startsWith('https://api.github.com/')) url = '';
      }
      cache.set(key, {at: Date.now(), starred});
      if (cache.size > 5000) cache.delete(cache.keys().next().value);
      return starred;
    } catch (e) { console.error('Star lookup failed', e.message); return false; }
  };
}

export const githubOwner = url => { try { const u = new URL(url); return u.hostname === 'github.com' ? u.pathname.split('/')[1]?.toLowerCase() || '' : ''; } catch { return ''; } };
