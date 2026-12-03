// The weekly workshop competition. Weeks run Monday 00:00 to Sunday 23:59 UTC.
// Nothing runs on a schedule: each request moves the weeks forward if needed, and every step is
// written so that running it twice changes nothing (fixed ids, status checks inside transactions).
import { createHash } from 'node:crypto';
import { AWARDS, weekOf, nextWeek, weekStart, ledgerStep, nowISO } from './economy.js';

const hash = v => createHash('sha256').update(String(v)).digest('hex').slice(0, 16);
const fail = (status, message) => Object.assign(new Error(message), {status});
export const MIN_FIELD = 5, REVIEWS_PER_ENTRY = 5, AWARD_POINTS = 5;
export const PRIZES = [300, 150, 75], FINISHER_PRIZE = 20;
// Account ids never leave the server.
const publicRow = ({uid, ...row}) => row;
const previousWeek = week => weekOf(new Date(weekStart(week).getTime() - 86400000));

export function workshopModule(store, {ownerOf, profileOf, toolExists, refreshStanding, baseIds = [], now = () => Date.now()}) {
  const entryId = (week, uid) => week + '--' + hash(uid);
  const entriesFor = async week => (await store.list('competitionEntries', {filters: [['week', week]], limit: 1000})).map(({_key, ...e}) => ({id: _key, ...e}));

  // Score = unique signed-in visitors (one per account per day) + 5 points per award, weighted Nail 1, Hammer 3, Anvil 8.
  async function standings(week) {
    const [entries, visits, awards] = await Promise.all([entriesFor(week),
      store.list('uniqueVisits', {filters: [['week', week]], limit: 100000}), store.list('awards', {filters: [['week', week]], limit: 10000})]);
    return entries.map(e => {
      const visitors = visits.filter(v => v.toolId === e.toolId).length;
      const awardPoints = awards.filter(a => a.toolId === e.toolId && a.giverUid !== e.uid).reduce((n, a) => n + AWARD_POINTS * (AWARDS[a.kind]?.weight || 0), 0);
      return {toolId: e.toolId, uid: e.uid, handle: e.handle, visitors, awardPoints, score: visitors + awardPoints, enteredAt: e.createdAt};
    }).sort((a, b) => b.score - a.score || b.awardPoints - a.awardPoints || a.enteredAt.localeCompare(b.enteredAt));
  }

  // Starts the current week if it has enough entries, rolls them over if not, and settles the week before.
  async function advance() {
    const current = weekOf(new Date(now()));
    // Settle every finished week still marked running, even after weeks without any requests.
    for (const row of await store.list('competitions', {filters: [['status', 'running']], limit: 50})) if (row._key < current) await finalize(row._key);
    if (!await store.get('competitions', current)) {
      const entries = await entriesFor(current);
      if (entries.length >= MIN_FIELD) await store.atomic(async tx => { if (!await tx.get('competitions', current)) tx.set('competitions', current, {status: 'running', entries: entries.length, startedAt: nowISO()}); });
      else {
        const next = nextWeek(current);
        await store.atomic(async tx => {
          if (await tx.get('competitions', current)) return;
          const moved = [];
          for (const e of entries) moved.push([e, await tx.get('competitionEntries', entryId(next, e.uid))]);
          for (const [e, taken] of moved) {
            tx.delete('competitionEntries', e.id);
            if (!taken) { const {id, ...rest} = e; tx.set('competitionEntries', entryId(next, e.uid), {...rest, week: next, rolledFrom: current}); }
          }
          tx.set('competitions', current, {status: 'skipped', entries: entries.length, rolledTo: next, decidedAt: nowISO()});
        });
      }
    }
  }

  async function finalize(week) {
    const table = await standings(week);
    const paid = await store.atomic(async tx => {
      const row = await tx.get('competitions', week);
      if (row?.status !== 'running') return null;
      const steps = [];
      for (const [i, s] of table.entries()) {
        const prize = PRIZES[i] ?? FINISHER_PRIZE;
        steps.push([s, i, await ledgerStep(tx, s.uid, 'workshop-' + week, prize, i < 3 ? `Workshop ${week}: place ${i + 1}` : `Workshop ${week}: finisher`, s.toolId)]);
      }
      for (const [, i, step] of steps) if (step && !step.short) step.write({
        competitionsEntered: (step.row.competitionsEntered || 0) + 1,
        podiums: (step.row.podiums || 0) + (i < 3 ? 1 : 0), wins: (step.row.wins || 0) + (i === 0 ? 1 : 0)});
      tx.set('competitions', week, {...row, status: 'final', finalAt: nowISO(), standings: table.map((s, i) => ({...s, place: i + 1, prize: PRIZES[i] ?? FINISHER_PRIZE}))});
      return table.map(s => s.uid);
    });
    for (const uid of paid || []) await refreshStanding(uid);
  }

  async function freshReviews(uid) {
    const since = now() - 7 * 86400000;
    return (await store.list('reviews', {filters: [['uid', uid]], limit: 1000}))
      .filter(r => r.accepted && r.status === 'live' && !r.usedFor && Date.parse(r.createdAt) >= since).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  let checked = 0;
  const tick = async () => { if (now() - checked > 60000) { checked = now(); await advance(); } };

  return {
    advance, standings, tick,
    // Entering costs 5 accepted reviews of other people's tools from the last 7 days. Each review counts for one entry only.
    async status(user) {
      await tick();
      const current = weekOf(new Date(now())), next = nextWeek(current), last = previousWeek(current);
      const [currentRow, lastRow, nextEntries, currentEntries] = await Promise.all([store.get('competitions', current), store.get('competitions', last), entriesFor(next), entriesFor(current)]);
      let me = null;
      if (user) {
        const profile = await profileOf(user.uid);
        const reviews = await freshReviews(user.uid);
        const owned = [];
        for (const e of [...(await store.list('publicTools', {limit: 1000})).map(({_key}) => _key), ...baseIds])
          if (await ownerOf(e) === user.uid) owned.push(e);
        me = {profile: Boolean(profile), reviewsAvailable: reviews.length, reviewsNeeded: REVIEWS_PER_ENTRY, tools: owned,
          entered: nextEntries.find(e => e.uid === user.uid)?.toolId || '', running: currentEntries.find(e => e.uid === user.uid)?.toolId || ''};
      }
      return {current, next, startsAt: weekStart(next).toISOString(), endsAt: new Date(weekStart(next).getTime() - 1000).toISOString(),
        running: currentRow?.status === 'running', leaderboard: currentRow?.status === 'running' ? (await standings(current)).map(publicRow) : [],
        nextEntries: nextEntries.length, minField: MIN_FIELD, last: lastRow?.status === 'final' ? {week: last, standings: lastRow.standings.map(publicRow)} : null, me};
    },
    async enter(user, toolId) {
      if (!user.email_verified || !await profileOf(user.uid)) throw fail(412, 'Create your profile before entering.');
      if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
      if (await ownerOf(toolId) !== user.uid) throw fail(403, 'You can only enter an approved tool you own.');
      await tick();
      const week = nextWeek(weekOf(new Date(now()))), profile = await profileOf(user.uid);
      if (await store.get('competitionEntries', entryId(week, user.uid))) throw fail(409, 'You already entered a tool for ' + week + '.');
      const candidates = (await freshReviews(user.uid)).slice(0, REVIEWS_PER_ENTRY);
      if (candidates.length < REVIEWS_PER_ENTRY) throw fail(403, `Entering needs ${REVIEWS_PER_ENTRY} accepted reviews of other people's tools from the last 7 days. You have ${candidates.length}.`);
      return store.atomic(async tx => {
        const id = entryId(week, user.uid);
        const [taken, ...rows] = [await tx.get('competitionEntries', id), ...await Promise.all(candidates.map(r => tx.get('reviews', r._key)))];
        if (taken) throw fail(409, 'You already entered a tool for ' + week + '.');
        if (rows.some(r => !r || r.usedFor || !r.accepted)) throw fail(409, 'Your reviews changed. Try again.');
        candidates.forEach((r, i) => tx.set('reviews', r._key, {...rows[i], usedFor: week}));
        tx.set('competitionEntries', id, {week, toolId, uid: user.uid, handle: profile.handle, reviews: candidates.map(r => r._key), createdAt: nowISO()});
        return {week, toolId};
      });
    },
    // A signed-in visit to a tool that is competing this week, one per account per day, never the owner's own.
    async visit(user, toolId) {
      if (!user) return false;
      const week = weekOf(new Date(now())), row = await store.get('competitions', week);
      if (row?.status !== 'running') return false;
      const entry = (await entriesFor(week)).find(e => e.toolId === toolId);
      if (!entry || entry.uid === user.uid) return false;
      const day = new Date(now()).toISOString().slice(0, 10), id = `${week}--${toolId}--${hash(day + ':' + user.uid)}`;
      return store.atomic(async tx => { if (await tx.get('uniqueVisits', id)) return false; tx.set('uniqueVisits', id, {week, toolId, day}); return true; });
    },
    // The top 3 of the most recent finished week, for the homepage.
    async winners() {
      await tick();
      const finished = await store.list('competitions', {filters: [['status', 'final']], limit: 500});
      const row = finished.sort((a, b) => b._key.localeCompare(a._key))[0];
      return row ? {week: row._key, standings: row.standings.filter(s => s.place <= 3).map(publicRow)} : null;
    },
    // The winner of last week keeps a ribbon on their listing for the following 7 days.
    async ribbon(toolId) {
      const last = previousWeek(weekOf(new Date(now()))), row = await store.get('competitions', last);
      const s = row?.status === 'final' ? row.standings.find(x => x.toolId === toolId && x.place <= 3) : null;
      return s ? {week: last, place: s.place} : null;
    }
  };
}
