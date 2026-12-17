// Workshop emerald listing boosts and competitive spot bidding.
// Creators stake earned emeralds for a boost window (24h, 72h, or 7d). When multiple tools are boosted
// at the same time, higher total bids rank first; owners can raise their active bid anytime in +5 increments.
import { ledgerStep, nowISO } from './economy.js';

export const BOOST_PLANS = {
  '24h': {id: '24h', hours: 24, minBid: 15, label: '24 hours'},
  '72h': {id: '72h', hours: 72, minBid: 30, label: '72 hours (3 days)'},
  '7d':  {id: '7d',  hours: 168, minBid: 60, label: '7 days (1 week)'}
};
export const MIN_RAISE = 5;
const HOUR = 3600_000;
const fail = (status, message) => Object.assign(new Error(message), {status});

export function listingBoostsModule(store, {ownerOf, profileOf, toolExists, now = () => Date.now()}) {
  const isActive = (row, t = now()) => Boolean(row && row.bid > 0 && Date.parse(row.expiresAt) > t);

  async function activeList() {
    const t = now();
    const rows = (await store.list('emeraldBoosts', {limit: 1000}))
      .filter(r => isActive(r, t))
      .sort((a, b) => b.bid - a.bid || a.updatedAt.localeCompare(b.updatedAt));
    return rows.map((r, i) => ({
      toolId: r.toolId || r._key,
      handle: r.handle || '',
      bid: r.bid,
      spot: i + 1,
      spotlight: i < 3,
      duration: r.duration || '24h',
      startedAt: r.startedAt,
      expiresAt: r.expiresAt,
      updatedAt: r.updatedAt
    }));
  }

  return {
    activeList,
    async activeMap() {
      return new Map((await activeList()).map(r => [r.toolId, r]));
    },
    async bid(user, toolId, {amount, duration = '24h'} = {}) {
      if (!user.email_verified) throw fail(403, 'Verify your email before boosting a listing.');
      const profile = await profileOf(user.uid);
      if (!profile) throw fail(412, 'Create your profile first.');
      if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
      if (await ownerOf(toolId) !== user.uid) throw fail(403, 'You can only boost a published listing you own.');
      const add = Number(amount);
      if (!Number.isInteger(add) || add < MIN_RAISE || add > 10000) throw fail(400, `Enter a whole number of emeralds (at least ${MIN_RAISE}).`);
      const plan = BOOST_PLANS[duration];
      if (!plan) throw fail(400, 'Choose a 24h, 72h, or 7d boost.');

      const t = now();
      const result = await store.atomic(async tx => {
        const cur = await tx.get('emeraldBoosts', toolId);
        const live = isActive(cur, t);
        if (!live && add < plan.minBid) throw fail(400, `Starting a ${plan.label} boost requires at least ${plan.minBid} emeralds.`);
        const bidSeq = (cur?.bidCount || 0) + 1;
        const reason = live ? `Raised boost bid (+${add})` : `Boosted listing (${plan.id})`;
        const step = await ledgerStep(tx, user.uid, `boost-${toolId}-${t}-${bidSeq}`, -add, reason, toolId);
        if (!step || step.short) throw fail(402, `That bid needs ${add} emeralds. You have ${step?.balance ?? 0}.`);

        const nextRow = live
          ? {...cur, bid: cur.bid + add, bidCount: bidSeq, updatedAt: new Date(t).toISOString()}
          : {toolId, ownerUid: user.uid, handle: profile.handle, bid: add, bidCount: bidSeq, duration: plan.id,
              startedAt: new Date(t).toISOString(), expiresAt: new Date(t + plan.hours * HOUR).toISOString(), updatedAt: new Date(t).toISOString()};
        tx.set('emeraldBoosts', toolId, nextRow);
        step.write();
        return {toolId, bid: nextRow.bid, expiresAt: nextRow.expiresAt, duration: nextRow.duration, balance: step.balance};
      });
      const list = await activeList();
      const mine = list.find(x => x.toolId === toolId);
      return {...result, spot: mine?.spot || 1, ladder: list};
    }
  };
}
