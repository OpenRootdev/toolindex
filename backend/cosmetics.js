// Profile and listing customizations (themes, colors, over-the-border profile frames) and Feed stickers.
// Every visual maps strictly to fixed CSS classes and static local assets: zero user CSS or URLs.
import { ledgerStep } from './economy.js';

export const THEMES = {
  default:   {id: 'default',   name: 'Default Ink',        cost: 0,  desc: 'Clean flat 1px black border, Manrope font.', colorable: false},
  blueprint: {id: 'blueprint', name: 'Blueprint Drafting', cost: 45, desc: 'Technical drafting grid, + crop marks + color picker (black default).', colorable: true},
  dotmatrix: {id: 'dotmatrix', name: 'Dot-Matrix Print',   cost: 40, desc: 'Clean halftone dot surface & crisp hover lift.', colorable: false}
};

export const COLORS = ['ink', 'cobalt', 'green', 'amber', 'crimson'];

// Over-the-border frames apply strictly to creator profiles (/people/ and /people/:handle/),
// never to Browse listings so Browse stays calm and scannable.
// All 6 badge-inspired frames are strictly earned through rank shields (never purchasable with emeralds).
export const PROFILE_FRAMES = {
  none:           {id: 'none',           name: 'Clean Border',            cost: 0,    unlockTier: '',         unlockAch: '', desc: 'Standard crisp black border.'},
  'copper-rivets':{id: 'copper-rivets',  name: 'Copper Bevel Corners',    cost: null, unlockTier: 'copper',   unlockAch: '', desc: 'Warm matte copper corner clasps. Earned at Copper shield.'},
  'iron-brackets':{id: 'iron-brackets',  name: 'Silver Forged Corners',   cost: null, unlockTier: 'silver',   unlockAch: '', desc: 'Forged metallic notched corner plates. Earned at Silver shield.'},
  'img-brass':    {id: 'img-brass',      name: 'Royal Brass & Crown',     cost: null, unlockTier: 'gold',     unlockAch: '', desc: 'Beveled 3D gold clasps & centered top crown. Earned at Gold shield.'},
  'img-forge':    {id: 'img-forge',      name: 'Pixel Forge & Flame',        cost: null, unlockTier: 'forge',    unlockAch: '',          desc: 'Thick-outlined pixel iron brackets & corner flame. Earned at Forge shield.'},
  'img-crystal':  {id: 'img-crystal',    name: 'Pixel Crystal Shards',       cost: null, unlockTier: 'crystal',  unlockAch: '',          desc: 'Faceted icy-blue pixel crystal corner clusters. Earned at Crystal shield.'},
  'img-vines':    {id: 'img-vines',      name: 'Pixel Emerald Vines',        cost: null, unlockTier: 'emerald',  unlockAch: '',          desc: 'Thick-outlined pixel vines & emerald gems. Earned at Emerald shield.'},
  'img-gauntlet': {id: 'img-gauntlet',   name: 'Gauntlet Crystal Shards',    cost: null, unlockTier: 'gauntlet', unlockAch: '',          desc: 'Legendary faceted crystal shards. Earned at Gauntlet shield.'},
  'img-chosen':   {id: 'img-chosen',     name: 'Chosen One Ancient Marble',  cost: null, unlockTier: '',         unlockAch: 'acclaim-4', desc: 'Sculpted marble border with purple underglow and corner hands reaching inward toward the crowned hammer. Earned with Chosen One.'}
};

export const STICKERS = {
  'linus-thumbs':  {id: 'linus-thumbs',  name: 'Linus Approved', src: '/assets/stickers/linus-thumbs.png'},
  'linus-finger':  {id: 'linus-finger',  name: 'Linus NACK',     src: '/assets/stickers/linus-finger.png'},
  'sam-wholesome': {id: 'sam-wholesome', name: 'Wholesome Sam',  src: '/assets/stickers/sam-wholesome.png'},
  'ram-altman':    {id: 'ram-altman',    name: 'RAM Altman',     src: '/assets/stickers/ram-altman.png'}
};

const TIER_ORDER = ['', 'copper', 'silver', 'gold', 'forge', 'crystal', 'emerald', 'gauntlet', 'obsidian'];
const tierAtLeast = (have, need) => Boolean(need) && TIER_ORDER.indexOf(have || '') >= TIER_ORDER.indexOf(need);

export function unlockedSet({owned = [], tier = '', achievements = {}} = {}) {
  const set = new Set(['default', 'none', ...owned]);
  for (const f of Object.values(PROFILE_FRAMES)) {
    if (f.cost === 0) set.add(f.id);
    if (f.unlockTier && tierAtLeast(tier, f.unlockTier)) set.add(f.id);
    if (f.unlockAch && achievements?.[f.unlockAch]) set.add(f.id);
  }
  return set;
}

export function normalizeCosmetics(raw = {}, {isListing = false} = {}) {
  const theme = typeof raw?.theme === 'string' && Object.hasOwn(THEMES, raw.theme) ? raw.theme : 'default';
  const color = typeof raw?.color === 'string' && COLORS.includes(raw.color) ? raw.color : 'ink';
  const frame = !isListing && typeof raw?.frame === 'string' && Object.hasOwn(PROFILE_FRAMES, raw.frame) ? raw.frame : 'none';
  return {theme, color, frame};
}

export function styleClasses(raw = {}, {isListing = false} = {}) {
  const {theme, color, frame} = normalizeCosmetics(raw, {isListing});
  const cls = [];
  if (theme === 'blueprint') cls.push('style-blueprint', 'bp-' + color);
  else if (theme === 'dotmatrix') cls.push('style-dotmatrix');
  if (!isListing && frame !== 'none') cls.push('style-' + frame);
  return cls.join(' ');
}

// Static markup only (no user text, no inline styles — strictly CSP style-src 'self' safe).
export function styleDecorHTML(raw = {}, {isListing = false} = {}) {
  const {theme, frame} = normalizeCosmetics(raw, {isListing});
  let html = '';
  if (theme === 'blueprint') {
    html += '<span class="bp-marks" aria-hidden="true"><span class="tl">+</span><span class="tr">+</span><span class="bl">+</span><span class="br">+</span></span>';
  }
  if (isListing || frame === 'none') return html;
  if (frame === 'copper-rivets') {
    html += '<span class="corner-deco deco-copper" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  } else if (frame === 'iron-brackets') {
    html += '<span class="corner-deco deco-iron" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  } else if (frame === 'img-crystal') {
    html += '<img class="frame-sprite fs-crystal-tr pixelated" src="/assets/frames/crystal-tr.png" alt="" aria-hidden="true"><img class="frame-sprite fs-crystal-bl pixelated" src="/assets/frames/crystal-tr.png" alt="" aria-hidden="true">';
  } else if (frame === 'img-vines') {
    html += '<img class="frame-sprite fs-vines-tl pixelated" src="/assets/frames/vines-tl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-vines-br pixelated" src="/assets/frames/vines-br.png" alt="" aria-hidden="true">';
  } else if (frame === 'img-forge') {
    html += '<img class="frame-sprite fs-forge-tl pixelated" src="/assets/frames/forge-tl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-forge-tr pixelated" src="/assets/frames/forge-tr.png" alt="" aria-hidden="true"><img class="frame-sprite fs-forge-bl pixelated" src="/assets/frames/forge-bl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-forge-br pixelated" src="/assets/frames/forge-br.png" alt="" aria-hidden="true">';
  } else if (frame === 'img-brass') {
    html += '<img class="frame-sprite fs-brass-tl" src="/assets/frames/brass-tl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-brass-tr" src="/assets/frames/brass-tr.png" alt="" aria-hidden="true"><img class="frame-sprite fs-brass-bl" src="/assets/frames/brass-bl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-brass-br" src="/assets/frames/brass-br.png" alt="" aria-hidden="true"><img class="frame-sprite fs-brass-crown" src="/assets/frames/brass-crown.png" alt="" aria-hidden="true">';
  } else if (frame === 'img-gauntlet') {
    html += '<img class="frame-sprite fs-gauntlet-tr" src="/assets/frames/gauntlet-tr.png" alt="" aria-hidden="true"><img class="frame-sprite fs-gauntlet-bl" src="/assets/frames/gauntlet-bl.png" alt="" aria-hidden="true">';
  } else if (frame === 'img-chosen') {
    html += '<img class="frame-sprite fs-chosen-center pixelated" src="/assets/frames/chosen-center.png" alt="" aria-hidden="true"><img class="frame-sprite fs-chosen-tl pixelated" src="/assets/frames/chosen-tl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-chosen-tr pixelated" src="/assets/frames/chosen-tl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-chosen-bl pixelated" src="/assets/frames/chosen-bl.png" alt="" aria-hidden="true"><img class="frame-sprite fs-chosen-br pixelated" src="/assets/frames/chosen-bl.png" alt="" aria-hidden="true">';
  }
  return html;
}

const fail = (status, message) => Object.assign(new Error(message), {status});

export function cosmeticsModule(store, {profileOf, ownerOf, toolExists}) {
  const allItems = {...THEMES, ...PROFILE_FRAMES};
  return {
    catalog(userState = {}) {
      const unlocked = unlockedSet(userState);
      return {
        colors: COLORS,
        themes: Object.values(THEMES).map(t => ({...t, unlocked: unlocked.has(t.id)})),
        frames: Object.values(PROFILE_FRAMES).map(f => ({...f, unlocked: unlocked.has(f.id)}))
      };
    },
    async buy(user, itemId) {
      if (!user.email_verified) throw fail(403, 'Verify your email before buying styles.');
      if (!await profileOf(user.uid)) throw fail(412, 'Create your profile first.');
      if (typeof itemId !== 'string' || !Object.hasOwn(allItems, itemId)) throw fail(400, 'Unknown style.');
      const item = allItems[itemId];
      if (item.cost === null) throw fail(403, 'This frame is earned through rank progression and cannot be bought.');
      if (item.cost === 0) return {itemId, owned: true};
      return store.atomic(async tx => {
        const row = await tx.get('userStats', user.uid) || {};
        const owned = new Set(row.ownedCosmetics || []);
        if (owned.has(itemId)) return {itemId, balance: row.emeralds || 0, owned: true};
        const step = await ledgerStep(tx, user.uid, 'shop-' + itemId, -item.cost, 'Bought style: ' + item.name, itemId);
        if (!step) return {itemId, balance: row.emeralds || 0, owned: true};
        if (step.short) throw fail(402, `${item.name} costs ${item.cost} emeralds. You have ${step.balance}.`);
        owned.add(itemId);
        step.write({ownedCosmetics: [...owned]});
        return {itemId, balance: step.balance, owned: true};
      });
    },
    async equipProfile(user, input) {
      if (!user.email_verified) throw fail(403, 'Verify your email first.');
      const p = await profileOf(user.uid);
      if (!p) throw fail(412, 'Create your profile first.');
      const style = normalizeCosmetics(input, {isListing: false});
      const stats = await store.get('userStats', user.uid) || {};
      const unlocked = unlockedSet({owned: stats.ownedCosmetics || [], tier: stats.tier || '', achievements: stats.achievements || {}});
      if (!unlocked.has(style.theme)) throw fail(403, 'Unlock this theme before equipping it.');
      if (!unlocked.has(style.frame)) throw fail(403, 'Unlock this profile frame before equipping it.');
      await store.atomic(async tx => {
        const prof = await tx.get('profiles', user.uid);
        if (!prof) throw fail(412, 'Create your profile first.');
        const pub = prof.discoverable ? await tx.get('publicProfiles', prof.handle) : null;
        tx.set('profiles', user.uid, {...prof, cosmetics: style});
        if (pub) tx.set('publicProfiles', prof.handle, {...pub, cosmetics: style});
      });
      return style;
    },
    async equipListing(user, toolId, input) {
      if (!user.email_verified) throw fail(403, 'Verify your email first.');
      if (!await toolExists(toolId)) throw fail(404, 'Tool not found');
      if (await ownerOf(toolId) !== user.uid) throw fail(403, 'You can only customize listings you own.');
      const style = normalizeCosmetics(input, {isListing: true});
      const stats = await store.get('userStats', user.uid) || {};
      const unlocked = unlockedSet({owned: stats.ownedCosmetics || [], tier: stats.tier || '', achievements: stats.achievements || {}});
      if (!unlocked.has(style.theme)) throw fail(403, 'Unlock this theme before equipping it.');
      await store.atomic(async tx => { tx.set('listingCosmetics', toolId, {toolId, ownerUid: user.uid, ...style}); });
      return style;
    },
    async listingMap() {
      const map = new Map();
      for (const r of await store.list('listingCosmetics', {limit: 5000})) map.set(r.toolId || r._key, normalizeCosmetics(r, {isListing: true}));
      return map;
    }
  };
}
