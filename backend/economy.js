// Emeralds, daily streaks and awards. Emeralds are earn-only game points: no purchase, no cash-out, no transfers.
// Every change is a ledger entry with a fixed id, written in the same transaction as the balance,
// so a retry or a race can never pay or charge twice.
import { createHash } from 'node:crypto';

export const AWARDS = {
  spark:  {name: 'Spark',          cost: 5,   weight: 1,  label: 'neat find',     shine: ''},
  nail:   {name: 'Iron Nail',      cost: 10,  weight: 1,  label: 'solid work',    shine: ''},
  coffee: {name: 'Coffee',         cost: 15,  weight: 1,  label: 'kept shipping', shine: ''},
  brain:  {name: 'Big Brain',      cost: 25,  weight: 2,  label: 'clever design', shine: ''},
  hammer: {name: "Smith's Hammer", cost: 50,  weight: 3,  label: 'well forged',   shine: ''},
  rocket: {name: 'Rocket',         cost: 75,  weight: 4,  label: 'huge unlock',   shine: 'gold'},
  gear:   {name: 'Golden Gear',    cost: 100, weight: 5,  label: 'crafted well',  shine: 'gold'},
  anvil:  {name: 'Anvil',          cost: 200, weight: 8,  label: 'masterwork',    shine: 'gold'},
  crown:  {name: 'Emerald Crown',  cost: 500, weight: 15, label: 'hall of fame',  shine: 'prismatic'}
};
export const STREAK_REWARDS = [2, 3, 4, 5, 6, 8, 15];
export const STREAK_GRACE_MS = 36 * 3600_000;
export const EARN = {
  daily: 2, review: 10, helpful: 2, helpfulDailyCap: 20, approved: 50, achievement: 25, badge: 30,
  feedPost: 5, feedPostDailyCap: 5, feedReply: 2, feedReplyDailyCap: 6, feedLike: 2, feedLikeDailyCap: 12
};

const hash = v => createHash('sha256').update(String(v)).digest('hex');
export const nowISO = () => new Date().toISOString();
export const today = (d = new Date()) => d.toISOString().slice(0, 10);

// Workshop weeks run Monday 00:00 to Sunday 23:59 UTC and are named by ISO week, e.g. 2026-W49.
export function weekOf(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const year = t.getUTCFullYear(), week = Math.ceil(((t - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}
export function weekStart(week) {
  const [y, w] = week.split('-W').map(Number), jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = new Date(jan4); monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (w - 1) * 7);
  return monday;
}
export const nextWeek = week => weekOf(new Date(weekStart(week).getTime() + 7 * 86400000));

// Ledger ids start with a hash of the account, so one person's entries list together without exposing the uid.
export const ledgerId = (uid, key) => hash(uid).slice(0, 16) + '-' + key;

// Adds a ledger entry and moves the balance inside an open transaction. Reads happen first, then writes.
// Returns a function that does the writes, or null when this entry was already recorded.
export async function ledgerStep(tx, uid, key, amount, reason, ref = '') {
  const id = ledgerId(uid, key);
  const [done, row] = [await tx.get('emeraldLedger', id), await tx.get('userStats', uid)];
  if (done) return null;
  const balance = (row?.emeralds || 0) + amount;
  if (balance < 0) return {short: true, balance: row?.emeralds || 0};
  return {row: row || {}, balance, write: (extra = {}) => {
    tx.set('emeraldLedger', id, {uid, amount, reason, ref, balance, createdAt: nowISO()});
    tx.set('userStats', uid, {...(row || {}), ...extra, emeralds: balance});
  }};
}

export function economy(store, {owner, toolExists, refreshStanding, profileOf, now = () => Date.now()}) {
  let totals = null;
  // Credits emeralds once per key. Safe to call again: the second call does nothing.
  async function earn(uid, key, amount, reason, ref = '') {
    return store.atomic(async tx => {
      const step = await ledgerStep(tx, uid, key, amount, reason, ref);
      if (!step || step.short) return false;
      step.write(); return true;
    });
  }
  return {
    earn,
    // First signed-in visit of each UTC day advances the escalating 7-day return streak (36h grace window).
    async dailyVisit(user) {
      if (!user?.email_verified || !await profileOf(user.uid)) return false;
      const t = now(), day = today(new Date(t));
      const paid = await store.atomic(async tx => {
        const key = 'daily-' + day;
        const id = ledgerId(user.uid, key);
        const [done, row] = [await tx.get('emeraldLedger', id), await tx.get('userStats', user.uid)];
        if (done) return false;
        const prevAt = row?.lastVisitAt ? Date.parse(row.lastVisitAt) : 0;
        const continues = prevAt > 0 && t - prevAt <= STREAK_GRACE_MS;
        const streakDays = continues ? (row?.streakDays || 0) + 1 : 1;
        const longestStreak = Math.max(row?.longestStreak || 0, streakDays);
        const cycleDay = ((streakDays - 1) % STREAK_REWARDS.length) + 1;
        const amount = STREAK_REWARDS[cycleDay - 1];
        const balance = (row?.emeralds || 0) + amount;
        const reason = streakDays > 1 ? `Daily visit (Day ${streakDays} streak)` : 'Daily visit';
        tx.set('emeraldLedger', id, {uid: user.uid, amount, reason, ref: day, balance, createdAt: new Date(t).toISOString()});
        tx.set('userStats', user.uid, {...(row || {}), emeralds: balance, streakDays, longestStreak, lastVisitDay: day, lastVisitAt: new Date(t).toISOString()});
        return true;
      });
      if (paid) await refreshStanding(user.uid).catch(() => {});
      return paid;
    },
    async wallet(user, limit = 25) {
      const row = await store.get('userStats', user.uid) || {};
      const entries = (await store.list('emeraldLedger', {filters: [['uid', user.uid]], limit: 1000}))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
        .map(({amount, reason, ref, createdAt}) => ({amount, reason, ref, createdAt}));
      const t = now(), day = today(new Date(t));
      const prevAt = row.lastVisitAt ? Date.parse(row.lastVisitAt) : 0;
      const activeStreak = prevAt > 0 && t - prevAt <= STREAK_GRACE_MS ? (row.streakDays || 0) : 0;
      const cycleDay = activeStreak ? ((activeStreak - 1) % STREAK_REWARDS.length) + 1 : 0;
      return {
        balance: row.emeralds || 0,
        entries,
        streak: {
          days: activeStreak,
          longest: row.longestStreak || activeStreak,
          cycleDay,
          visitedToday: row.lastVisitDay === day,
          ladder: STREAK_REWARDS
        },
        tasks: {
          dailyDone: row.lastVisitDay === day,
          feedPostEarnedToday: row.feedPostDay === day ? (row.feedPostEarned || 0) : 0,
          feedReplyEarnedToday: row.feedReplyDay === day ? (row.feedReplyEarned || 0) : 0,
          feedLikeEarnedToday: row.feedLikeDay === day ? (row.feedLikeEarned || 0) : 0,
          helpfulEarnedToday: row.helpfulDay === day ? (row.helpfulEarned || 0) : 0
        }
      };
    },
    // One award per giver per listing per week, never to your own listing, paid from the giver's balance.
    async giveAward(user, toolId, kind) {
      if (!user.email_verified) throw Object.assign(new Error('Verify your email before giving awards.'), {status: 403});
      if (typeof kind !== 'string' || !Object.hasOwn(AWARDS, kind)) throw Object.assign(new Error('Unknown award.'), {status: 400});
      const giver = await profileOf(user.uid);
      if (!giver) throw Object.assign(new Error('Create your profile before giving awards.'), {status: 412});
      if (!await toolExists(toolId)) throw Object.assign(new Error('Tool not found'), {status: 404});
      const receiver = await owner(toolId);
      if (receiver === user.uid) throw Object.assign(new Error('You cannot give an award to your own tool.'), {status: 403});
      const week = weekOf(new Date(now())), award = AWARDS[kind], id = `${week}-${toolId}-${hash(user.uid).slice(0, 16)}`;
      const result = await store.atomic(async tx => {
        const given = await tx.get('awards', id);
        if (given) throw Object.assign(new Error('You already gave this tool an award this week.'), {status: 409});
        const theirs = receiver ? await tx.get('userStats', receiver) : null;
        const step = await ledgerStep(tx, user.uid, 'award-' + id, -award.cost, 'Gave ' + award.name, toolId);
        if (!step) throw Object.assign(new Error('You already gave this tool an award this week.'), {status: 409});
        if (step.short) throw Object.assign(new Error(`${award.name} costs ${award.cost} emeralds. You have ${step.balance}.`), {status: 402});
        tx.set('awards', id, {toolId, kind, week, giverUid: user.uid, giverHandle: giver.handle, receiverUid: receiver || '', createdAt: nowISO()});
        step.write({awardsGiven: (step.row.awardsGiven || 0) + 1});
        if (receiver) tx.set('userStats', receiver, {...(theirs || {}), awardsReceived: (theirs?.awardsReceived || 0) + 1, awardWeightReceived: (theirs?.awardWeightReceived || 0) + award.weight});
        return {balance: step.balance};
      });
      totals = null;
      await refreshStanding(user.uid); if (receiver) await refreshStanding(receiver);
      return {kind, week, ...result};
    },
    // Award counts for every listing that has any, for the browse cards. Cached for a minute per instance.
    async awardTotals() {
      if (totals && now() - totals.at < 60000) return totals.value;
      const value = {};
      for (const r of await store.list('awards', {limit: 10000})) {
        if (!Object.hasOwn(AWARDS, r.kind)) continue;
        (value[r.toolId] ||= {})[r.kind] = (value[r.toolId][r.kind] || 0) + 1;
      }
      totals = {at: now(), value}; return value;
    },
    // Who gave one kind of award to a listing, newest first.
    async awardGivers(toolId, kind) {
      if (!Object.hasOwn(AWARDS, kind)) throw Object.assign(new Error('Unknown award.'), {status: 400});
      return (await store.list('awards', {filters: [['toolId', toolId]], limit: 1000})).filter(r => r.kind === kind)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(r => ({handle: r.giverHandle, week: r.week, createdAt: r.createdAt}));
    },
    async awardsFor(toolId) {
      const rows = await store.list('awards', {filters: [['toolId', toolId]], limit: 1000});
      const counts = Object.fromEntries(Object.keys(AWARDS).map(k => [k, rows.filter(r => r.kind === k).length]));
      const anvils = rows.filter(r => r.kind === 'anvil' || r.kind === 'crown').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(r => ({handle: r.giverHandle, week: r.week}));
      return {counts, anvils, rows};
    }
  };
}
