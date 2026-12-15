// Strict Hall of Fame evaluation for the Awarded distinction.
// A published listing qualifies if it won 1st place in any finished Weekly Workshop
// OR reached >= 20 total pixel award weight from >= 3 distinct community givers.
import { AWARDS } from './economy.js';

export const AWARDED_CRITERIA = Object.freeze({
  minWeight: 20,
  minGivers: 3,
  workshopPlace: 1
});

export function computeAwardedMap({ awardsRows = [], competitionRows = [], listings = [] } = {}) {
  const byId = new Map(listings.map(e => [e.id, e]));
  const stats = new Map();
  const ensure = id => {
    let row = stats.get(id);
    if (!row) {
      row = { awardWeight: 0, awardCount: 0, givers: new Set(), counts: {}, wins: [], latestAt: '' };
      stats.set(id, row);
    }
    return row;
  };

  for (const r of awardsRows) {
    if (!r || !byId.has(r.toolId) || !Object.hasOwn(AWARDS, r.kind)) continue;
    if (r.giverUid && r.receiverUid && r.giverUid === r.receiverUid) continue;
    const row = ensure(r.toolId);
    row.awardWeight += AWARDS[r.kind].weight;
    row.awardCount += 1;
    const giverKey = r.giverUid || (r.giverHandle ? 'handle:' + r.giverHandle : '');
    if (giverKey) row.givers.add(giverKey);
    row.counts[r.kind] = (row.counts[r.kind] || 0) + 1;
    if (r.createdAt && r.createdAt > row.latestAt) row.latestAt = r.createdAt;
  }

  for (const comp of competitionRows) {
    if (!comp || comp.status !== 'final' || !Array.isArray(comp.standings)) continue;
    const week = comp._key || comp.week || '';
    for (const s of comp.standings) {
      if (!s || s.place !== AWARDED_CRITERIA.workshopPlace || !byId.has(s.toolId)) continue;
      const row = ensure(s.toolId);
      row.wins.push({ week, score: Number(s.score || 0), finalAt: comp.finalAt || '' });
    }
  }

  const qualified = [];
  for (const [id, s] of stats) {
    const tool = byId.get(id);
    if (!tool) continue;
    const distinctGivers = s.givers.size;
    const workshopQualified = s.wins.length > 0;
    const communityQualified = s.awardWeight >= AWARDED_CRITERIA.minWeight && distinctGivers >= AWARDED_CRITERIA.minGivers;
    if (!workshopQualified && !communityQualified) continue;

    const wins = [...s.wins].sort((a, b) => String(b.week).localeCompare(String(a.week)));
    let reason = '';
    if (workshopQualified) {
      reason = wins.length === 1
        ? `1st place in Workshop ${wins[0].week}`
        : `${wins.length}x Workshop 1st place (${wins.map(w => w.week).join(', ')})`;
      if (communityQualified) reason += ` + ${s.awardWeight} award weight from ${distinctGivers} givers`;
      else if (s.awardWeight > 0) reason += ` · ${s.awardWeight} award weight`;
    } else {
      reason = `${s.awardWeight} award weight from ${distinctGivers} givers (${s.awardCount} awards)`;
    }

    const score = wins.length * 10000 + s.awardWeight * 100 + distinctGivers * 10 + s.awardCount;
    qualified.push({
      id,
      name: tool.name,
      summary: tool.summary,
      type: tool.type || 'Harness',
      category: tool.category,
      repository: tool.repository,
      url: tool.url || `/tools/${id}/`,
      author: tool.author || '',
      image: tool.image || null,
      wins,
      awardWeight: s.awardWeight,
      distinctGivers,
      awardCount: s.awardCount,
      counts: s.counts,
      reason,
      score,
      unlockedAt: wins[0]?.finalAt || s.latestAt || '',
      tool
    });
  }

  qualified.sort((a, b) =>
    (b.wins.length - a.wins.length)
    || (b.awardWeight - a.awardWeight)
    || (b.distinctGivers - a.distinctGivers)
    || (b.awardCount - a.awardCount)
    || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
    || a.id.localeCompare(b.id)
  );

  const list = qualified.map((item, i) => ({ rank: i + 1, ...item }));
  return { list, map: new Map(list.map(item => [item.id, item])) };
}
