// Stats, achievements, titles and crown emblems for creator profiles.
// Everything here is computed on the server from published data; users cannot set it.

// Counters that later features (reviews, awards, the workshop competition) increment in userStats.
export const COUNTERS = ['reviews', 'helpfulVotes', 'awardsReceived', 'awardsGiven', 'competitionsEntered', 'podiums', 'wins'];

export const STAT_LABELS = {
  toolsPublished: 'Tools published', toolVisits: 'Visits to your tools', contributions: 'Contributions to ToolIndex',
  reviews: 'Reviews written', helpfulVotes: 'Helpful votes received', awardsReceived: 'Awards received',
  awardsGiven: 'Awards given', competitionsEntered: 'Workshop weeks entered', podiums: 'Podium finishes', wins: 'Workshop wins'
};

export const ACHIEVEMENTS = [
  {id: 'first-launch', name: 'First Launch', description: 'Publish your first tool.', title: 'Toolsmith', test: s => s.toolsPublished >= 1},
  {id: 'workshop-regular', name: 'Workshop Regular', description: 'Publish 3 tools.', title: 'Artisan', test: s => s.toolsPublished >= 3},
  {id: 'crowd-puller', name: 'Crowd Puller', description: 'Reach 500 visits across your tools.', title: 'Crowd Puller', test: s => s.toolVisits >= 500},
  {id: 'contributor', name: 'Contributor', description: 'Get a pull request merged into ToolIndex on GitHub.', title: 'Contributor', test: s => s.contributions >= 1},
  {id: 'critic', name: 'Critic', description: 'Write 5 accepted reviews of other people\'s tools.', title: 'Critic', test: s => s.reviews >= 5},
  {id: 'trusted-voice', name: 'Trusted Voice', description: 'Receive 25 helpful votes on your reviews.', title: 'Trusted Voice', test: s => s.helpfulVotes >= 25},
  {id: 'patron', name: 'Patron', description: 'Give 10 awards.', title: 'Patron', test: s => s.awardsGiven >= 10},
  {id: 'podium', name: 'Podium', description: 'Finish in the top 3 of a workshop week.', title: 'Medalist', test: s => s.podiums >= 1},
  {id: 'champion', name: 'Champion', description: 'Win a workshop week.', title: 'Champion', test: s => s.wins >= 1},
  {id: 'founding-member', name: 'Founding Member', description: 'Join ToolIndex before 2027.', title: 'Founding Member', test: (s, p) => !p.createdAt || p.createdAt < '2027-01-01'}
];

// Same wide crown for every tier; only the material changes. Highest matching tier wins.
export const TIERS = [
  {id: 'copper', name: 'Copper', light: '#eaa36d', base: '#c06a32', dark: '#7a3a14', gem: '#f6c79a', test: s => s.toolsPublished >= 1 || s.contributions >= 1},
  {id: 'iron', name: 'Iron', light: '#9aa0a6', base: '#62676d', dark: '#2f3236', gem: '#dfe6ec', test: s => s.toolsPublished >= 3 || s.reviews >= 10},
  {id: 'silver', name: 'Silver', light: '#f4f6f8', base: '#bcc3cb', dark: '#78818b', gem: '#ffffff', test: s => s.toolVisits >= 1000 || s.helpfulVotes >= 25},
  {id: 'gold', name: 'Gold', light: '#ffe07a', base: '#e6a817', dark: '#94620a', gem: '#ff9f1c', test: s => s.podiums >= 1 || s.awardsReceived >= 10},
  {id: 'emerald', name: 'Emerald', light: '#5cf09a', base: '#14a352', dark: '#075a2c', gem: '#b8ffd2', test: s => s.wins >= 1 || s.awardsReceived >= 50},
  {id: 'obsidian', name: 'Obsidian', light: '#45454d', base: '#1b1b1f', dark: '#000000', gem: '#00ff00', test: (s, p, row) => row?.grantedTier === 'obsidian'}
];

export function evaluate(stats, profile = {}, row = {}) {
  const unlocked = ACHIEVEMENTS.filter(a => a.test(stats, profile, row)).map(a => a.id);
  const tier = [...TIERS].reverse().find(t => t.test(stats, profile, row))?.id || '';
  return {unlocked, tier, titles: ACHIEVEMENTS.filter(a => unlocked.includes(a.id)).map(a => a.title)};
}

const CROWN = 'M4 19 L2 7 L8.5 12 L13.5 4.5 L19 11 L25 2 L31 11 L36.5 4.5 L41.5 12 L48 7 L46 19 Z';
const TIPS = [[2, 7], [13.5, 4.5], [25, 2], [36.5, 4.5], [48, 7]];
// Inline SVG built only from the fixed tier table above, never from user input.
export function emblem(tierId, {contributor = false, size = 16} = {}) {
  const t = TIERS.find(x => x.id === tierId); if (!t) return '';
  const id = 'crown-' + t.id, rim = contributor ? '#00c853' : t.dark;
  const glow = t.id === 'obsidian' ? `<path d="${CROWN}" fill="none" stroke="#00ff00" stroke-width="2.4" opacity=".45"/>` : '';
  return `<svg class="emblem emblem-${t.id}${contributor ? ' emblem-contributor' : ''}" role="img" aria-label="${t.name} crown${contributor ? ', ToolIndex contributor' : ''}" viewBox="0 0 50 21" width="${Math.round(size * 50 / 21)}" height="${size}"><title>${t.name} crown${contributor ? ' · Contributor' : ''}</title><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.light}"/><stop offset=".55" stop-color="${t.base}"/><stop offset="1" stop-color="${t.dark}"/></linearGradient></defs>${glow}<path d="${CROWN}" fill="url(#${id})" stroke="${rim}" stroke-width="${contributor ? 1.6 : 1.1}" stroke-linejoin="round"/>${TIPS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.9" fill="url(#${id})" stroke="${rim}" stroke-width="${contributor ? 1.3 : .9}"/>`).join('')}<rect x="4.6" y="15" width="40.8" height="3.2" fill="${t.dark}" opacity=".35"/><path d="M25 6.2 L27.4 9.4 L25 12.6 L22.6 9.4 Z" fill="${t.gem}" stroke="${t.dark}" stroke-width=".6"/></svg>`;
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

export const githubOwner = url => { try { const u = new URL(url); return u.hostname === 'github.com' ? u.pathname.split('/')[1]?.toLowerCase() || '' : ''; } catch { return ''; } };
