// The weekly workshop competition. Weeks run Monday 00:00 to Sunday 23:59 UTC.
// Nothing runs on a schedule: each request moves the weeks forward if needed, and every step is
// written so that running it twice changes nothing (fixed ids, status checks inside transactions).
import { createHash } from 'node:crypto';
import { AWARDS, weekOf, nextWeek, weekStart, ledgerStep, nowISO } from './economy.js';

const hash = v => createHash('sha256').update(String(v)).digest('hex').slice(0, 16);
const fail = (status, message) => Object.assign(new Error(message), {status});
export const AUTO_START_WEEK = '2027-W01';
export const MIN_FIELD = 5, REVIEWS_PER_ENTRY = 5, AWARD_POINTS = 5;
export const PRIZES = [300, 150, 75], FINISHER_PRIZE = 20;
const isAutoWeek = week => String(week || '') >= AUTO_START_WEEK;
// Account ids never leave the server; auto-mode weeks also omit raw per-listing point counts publicly.
const publicRow = ({uid, ...row}, {hideScores = false} = {}) =>
  hideScores ? {place: row.place, toolId: row.toolId, handle: row.handle, ...(row.prize !== undefined ? {prize: row.prize} : {})} : row;
const previousWeek = week => weekOf(new Date(weekStart(week).getTime() - 86400000));

export function workshopModule(store, {ownerOf, profileOf, toolExists, allToolIds, refreshStanding, baseIds = [], now = () => Date.now()}) {
  const entryId = (week, uid) => week + '--' + hash(uid);
  const entriesFor = async week => (await store.list('competitionEntries', {filters: [['week', week]], limit: 1000})).map(({_key, ...e}) => ({id: _key, ...e}));
  const getAllToolIds = async () => {
    if (allToolIds) return [...new Set(await allToolIds())];
    const pub = (await store.list('publicTools', {limit: 2000})).map(({_key}) => _key);
    return [...new Set([...pub, ...baseIds])];
  };

  // Score = unique signed-in visitors (one per account per day) + 5 points per weighted pixel award (never the maker's own).
  async function standings(week) {
    const [row, visits, awards] = await Promise.all([
      store.get('competitions', week),
      store.list('uniqueVisits', {filters: [['week', week]], limit: 100000}),
      store.list('awards', {filters: [['week', week]], limit: 10000})
    ]);
    if (row?.mode === 'auto' || isAutoWeek(week)) {
      const visitCounts = new Map();
      const awardRows = new Map();
      const candidateIds = new Set();
      for (const v of visits) {
        if (!v?.toolId) continue;
        candidateIds.add(v.toolId);
        visitCounts.set(v.toolId, (visitCounts.get(v.toolId) || 0) + 1);
      }
      for (const a of awards) {
        if (!a?.toolId) continue;
        candidateIds.add(a.toolId);
        if (!awardRows.has(a.toolId)) awardRows.set(a.toolId, []);
        awardRows.get(a.toolId).push(a);
      }
      const ownerCache = new Map();
      const profileCache = new Map();
      const getOwner = async id => {
        if (!ownerCache.has(id)) ownerCache.set(id, await ownerOf(id));
        return ownerCache.get(id);
      };
      const getHandle = async uid => {
        if (!uid) return '';
        if (!profileCache.has(uid)) profileCache.set(uid, (await profileOf(uid))?.handle || '');
        return profileCache.get(uid);
      };
      const rows = [];
      for (const toolId of candidateIds) {
        if (!await toolExists(toolId)) continue;
        const visitors = visitCounts.get(toolId) || 0;
        const uid = (await getOwner(toolId)) || '';
        const list = awardRows.get(toolId) || [];
        const awardPoints = list
          .filter(a => !uid || a.giverUid !== uid)
          .reduce((n, a) => n + AWARD_POINTS * (AWARDS[a.kind]?.weight || 0), 0);
        const score = visitors + awardPoints;
        if (score <= 0) continue;
        rows.push({toolId, uid, handle: await getHandle(uid), visitors, awardPoints, score, enteredAt: ''});
      }
      return rows.sort((a, b) => b.score - a.score || b.awardPoints - a.awardPoints || b.visitors - a.visitors || a.toolId.localeCompare(b.toolId));
    }
    const entries = await entriesFor(week);
    return entries.map(e => {
      const visitors = visits.filter(v => v.toolId === e.toolId).length;
      const awardPoints = awards.filter(a => a.toolId === e.toolId && a.giverUid !== e.uid).reduce((n, a) => n + AWARD_POINTS * (AWARDS[a.kind]?.weight || 0), 0);
      return {toolId: e.toolId, uid: e.uid, handle: e.handle, visitors, awardPoints, score: visitors + awardPoints, enteredAt: e.createdAt};
    }).sort((a, b) => b.score - a.score || b.awardPoints - a.awardPoints || a.enteredAt.localeCompare(b.enteredAt));
  }

  // Starts the current week automatically once AUTO_START_WEEK arrives (or runs legacy entry logic before then), and settles prior weeks.
  async function advance() {
    const current = weekOf(new Date(now()));
    // Settle every finished week still marked running, even after weeks without any requests.
    for (const row of await store.list('competitions', {filters: [['status', 'running']], limit: 50})) if (row._key < current) await finalize(row._key);
    if (!await store.get('competitions', current)) {
      if (isAutoWeek(current)) {
        const ids = await getAllToolIds();
        await store.atomic(async tx => {
          if (!await tx.get('competitions', current)) {
            tx.set('competitions', current, {status: 'running', mode: 'auto', entries: ids.length, startedAt: nowISO()});
          }
        });
      } else {
        const entries = await entriesFor(current);
        if (entries.length >= MIN_FIELD) await store.atomic(async tx => { if (!await tx.get('competitions', current)) tx.set('competitions', current, {status: 'running', entries: entries.length, startedAt: nowISO()}); });
        else {
          const next = nextWeek(current);
          await store.atomic(async tx => {
            if (await tx.get('competitions', current)) return;
            const moved = [];
            if (!isAutoWeek(next)) {
              for (const e of entries) moved.push([e, await tx.get('competitionEntries', entryId(next, e.uid))]);
              for (const [e, taken] of moved) {
                tx.delete('competitionEntries', e.id);
                if (!taken) { const {id, ...rest} = e; tx.set('competitionEntries', entryId(next, e.uid), {...rest, week: next, rolledFrom: current}); }
              }
            }
            tx.set('competitions', current, {status: 'skipped', entries: entries.length, rolledTo: next, decidedAt: nowISO()});
          });
        }
      }
    }
  }

  async function finalize(week) {
    const table = (await standings(week)).slice(0, 100);
    const paid = await store.atomic(async tx => {
      const row = await tx.get('competitions', week);
      if (row?.status !== 'running') return null;
      const isAuto = row.mode === 'auto' || isAutoWeek(week);
      if (isAuto) {
        // Group payouts cleanly per claimed uid so multi-tool owners never collide in one transaction.
        const byUid = new Map();
        for (const [i, s] of table.entries()) {
          if (!s.uid) continue;
          const acc = byUid.get(s.uid) || {uid: s.uid, podiumPrize: 0, finisherEligible: false, podiums: 0, wins: 0, ref: s.toolId, bestPlace: i + 1};
          if (i < 3) {
            acc.podiumPrize += PRIZES[i];
            acc.podiums += 1;
            if (i === 0) acc.wins += 1;
          } else {
            acc.finisherEligible = true;
          }
          byUid.set(s.uid, acc);
        }
        const steps = [];
        for (const acc of byUid.values()) {
          const prize = acc.podiumPrize > 0 ? acc.podiumPrize : (acc.finisherEligible ? FINISHER_PRIZE : 0);
          if (prize <= 0) continue;
          const label = acc.podiums > 0 ? `Workshop ${week}: place ${acc.bestPlace}` : `Workshop ${week}: finisher`;
          steps.push([acc, await ledgerStep(tx, acc.uid, 'workshop-' + week, prize, label, acc.ref)]);
        }
        for (const [acc, step] of steps) if (step && !step.short) step.write({
          competitionsEntered: (step.row.competitionsEntered || 0) + 1,
          podiums: (step.row.podiums || 0) + acc.podiums,
          wins: (step.row.wins || 0) + acc.wins
        });
      } else {
        const steps = [];
        for (const [i, s] of table.entries()) {
          if (!s.uid) continue;
          const prize = PRIZES[i] ?? FINISHER_PRIZE;
          steps.push([s, i, await ledgerStep(tx, s.uid, 'workshop-' + week, prize, i < 3 ? `Workshop ${week}: place ${i + 1}` : `Workshop ${week}: finisher`, s.toolId)]);
        }
        for (const [, i, step] of steps) if (step && !step.short) step.write({
          competitionsEntered: (step.row.competitionsEntered || 0) + 1,
          podiums: (step.row.podiums || 0) + (i < 3 ? 1 : 0), wins: (step.row.wins || 0) + (i === 0 ? 1 : 0)});
      }
      tx.set('competitions', week, {...row, status: 'final', finalAt: nowISO(), standings: table.map((s, i) => ({...s, place: i + 1, prize: PRIZES[i] ?? FINISHER_PRIZE}))});
      return [...new Set(table.map(s => s.uid).filter(Boolean))];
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
    async status(user) {
      await tick();
      const current = weekOf(new Date(now())), next = nextWeek(current), last = previousWeek(current);
      const [currentRow, lastRow, nextEntryRows, currentEntryRows] = await Promise.all([
        store.get('competitions', current),
        store.get('competitions', last),
        entriesFor(next),
        entriesFor(current)
      ]);
      const autoCurrent = Boolean(currentRow?.mode === 'auto' || isAutoWeek(current));
      const autoNext = isAutoWeek(next);
      const catalogIds = (autoCurrent || autoNext) ? await getAllToolIds() : [];
      let me = null;
      if (user) {
        const profile = await profileOf(user.uid);
        const reviews = autoNext ? [] : await freshReviews(user.uid);
        const idsToCheck = catalogIds.length ? catalogIds : [...new Set([...(await store.list('publicTools', {limit: 1000})).map(({_key}) => _key), ...baseIds])];
        const owned = [];
        for (const e of idsToCheck) if (await ownerOf(e) === user.uid) owned.push(e);
        me = {
          profile: Boolean(profile),
          reviewsAvailable: reviews.length,
          reviewsNeeded: autoNext ? 0 : REVIEWS_PER_ENTRY,
          tools: owned,
          autoEntered: autoNext || autoCurrent,
          entered: autoNext ? (owned[0] || '') : (nextEntryRows.find(e => e.uid === user.uid)?.toolId || ''),
          running: autoCurrent ? (owned[0] || '') : (currentEntryRows.find(e => e.uid === user.uid)?.toolId || '')
        };
      }
      const running = currentRow?.status === 'running';
      const hideCurrentScores = autoCurrent;
      const autoLast = Boolean(lastRow && (lastRow.mode === 'auto' || isAutoWeek(last)));
      return {
        current,
        next,
        startsAt: weekStart(next).toISOString(),
        endsAt: new Date(weekStart(next).getTime() - 1000).toISOString(),
        running,
        autoMode: autoCurrent,
        autoNext,
        autoStartWeek: AUTO_START_WEEK,
        autoStartAt: weekStart(AUTO_START_WEEK).toISOString(),
        scoresHidden: hideCurrentScores,
        eligibleCount: autoCurrent ? (currentRow?.entries || catalogIds.length) : currentEntryRows.length,
        leaderboard: running && !hideCurrentScores ? (await standings(current)).map(r => publicRow(r, {hideScores: false})) : [],
        nextEntries: autoNext ? catalogIds.length : nextEntryRows.length,
        minField: autoNext ? 1 : MIN_FIELD,
        last: lastRow?.status === 'final' ? {week: last, scoresHidden: autoLast, standings: lastRow.standings.slice(0, autoLast ? 10 : 100).map(r => publicRow(r, {hideScores: autoLast}))} : null,
        me
      };
    },
    async enter(user, toolId) {
      if (!user.email_verified || !await profileOf(user.uid)) throw fail(412, 'Create your profile before entering.');
      if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
      if (await ownerOf(toolId) !== user.uid) throw fail(403, 'You can only enter an approved tool you own.');
      await tick();
      const week = nextWeek(weekOf(new Date(now())));
      if (isAutoWeek(week)) throw fail(400, `All published tools compete automatically starting ${week} — no manual entry or reviews needed.`);
      const profile = await profileOf(user.uid);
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
    // A signed-in visit to a tool competing this week, once per account per day, never the owner's own.
    async visit(user, toolId) {
      if (!user) return false;
      await tick();
      const week = weekOf(new Date(now())), row = await store.get('competitions', week);
      if (row?.status !== 'running') return false;
      if (row.mode === 'auto' || isAutoWeek(week)) {
        if (!await toolExists(toolId)) return false;
        const ownerUid = await ownerOf(toolId);
        if (ownerUid && ownerUid === user.uid) return false;
      } else {
        const entry = (await entriesFor(week)).find(e => e.toolId === toolId);
        if (!entry || entry.uid === user.uid) return false;
      }
      const day = new Date(now()).toISOString().slice(0, 10), id = `${week}--${toolId}--${hash(day + ':' + user.uid)}`;
      return store.atomic(async tx => { if (await tx.get('uniqueVisits', id)) return false; tx.set('uniqueVisits', id, {week, toolId, day}); return true; });
    },
    // The top 3 of the most recent finished week, for the homepage.
    async winners() {
      await tick();
      const finished = await store.list('competitions', {filters: [['status', 'final']], limit: 500});
      const row = finished.sort((a, b) => b._key.localeCompare(a._key))[0];
      const hide = Boolean(row && (row.mode === 'auto' || isAutoWeek(row._key)));
      return row ? {week: row._key, scoresHidden: hide, standings: row.standings.filter(s => s.place <= 3).map(r => publicRow(r, {hideScores: hide}))} : null;
    },
    // The winner of last week keeps a ribbon on their listing for the following 7 days.
    async ribbon(toolId) {
      const last = previousWeek(weekOf(new Date(now()))), row = await store.get('competitions', last);
      const s = row?.status === 'final' ? row.standings.find(x => x.toolId === toolId && x.place <= 3) : null;
      return s ? {week: last, place: s.place} : null;
    }
  };
}
