// Badge verification, legacy grandfathered 14-day boosts, and post-cutoff emerald rewards (+30 emeralds).
// Starting 2026-12-16 UTC, new badge claims no longer grant an automatic 14-day boost; instead they award
// +30 emeralds (halfway to a 7-day Workshop boost at 60 emeralds). Existing 14-day boosts stay active until expiry.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import https from 'node:https';

export const BOOST_DAYS = 14, STALE_HOURS = 48, RECHECK_COOLDOWN_MS = 60_000;
export const BADGE_CUTOFF_ISO = '2026-12-16T00:00:00Z';
export const BADGE_CUTOFF_MS = Date.parse(BADGE_CUTOFF_ISO);
export const GENERIC_BADGE_ID = 'toolindex';
const DAY = 86_400_000;

// ---- Fetching a page someone else controls -------------------------------------------------------------
// Only public HTTPS hosts. The address is resolved and checked here, and the connection goes to that address,
// so a name that later resolves to an internal address (DNS rebinding) cannot be used. Redirects are followed
// by hand, at most 3, each one checked again.
const blocked = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 128], ['::1', 128], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) blocked.addSubnet(net, bits, 'ipv6');
// IPv6 forms that carry an IPv4 address (::ffff:a.b.c.d, 64:ff9b::a.b.c.d) are judged by that IPv4 address.
// (Node's BlockList would match a ::ffff:0:0/96 rule against every IPv4 address, so it is not listed above.)
export function publicAddress(address, family) {
  const v6 = family === 6 || isIP(address) === 6;
  if (!v6) return !blocked.check(address, 'ipv4');
  const mapped = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return !blocked.check(mapped[1], 'ipv4');
  if (/^(?:::ffff:|64:ff9b::)/i.test(address)) return false; // hex-written mapped forms: refuse rather than decode
  return !blocked.check(address, 'ipv6');
}

export function checkedURL(value) {
  let url; try { url = new URL(value); } catch { throw Object.assign(new Error('Enter a full https:// address.'), {status: 400}); }
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || url.username || url.password || isIP(url.hostname.replace(/^\[|\]$/g, '')))
    throw Object.assign(new Error('Use an https:// address on a public domain name.'), {status: 400});
  url.hash = '';
  return url;
}

const MAX_BYTES = 1_000_000, TIMEOUT_MS = 10_000;
function getOnce(url, address, family) {
  return new Promise((resolve, reject) => {
    const req = https.request({hostname: url.hostname, servername: url.hostname, port: 443, path: url.pathname + url.search, method: 'GET',
      // Always the checked address. Newer Node asks for a list (opts.all).
      lookup: (_host, opts, cb) => opts?.all ? cb(null, [{address, family}]) : cb(null, address, family), timeout: TIMEOUT_MS,
      headers: {'User-Agent': 'ToolIndexBadgeCheck/1.0 (+https://toolindex.org/about/)', Accept: 'text/html,text/plain,text/markdown;q=0.9'}}, res => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400) { res.resume(); return resolve({redirect: res.headers.location || ''}); }
      if (status !== 200) { res.resume(); return reject(new Error('The page answered ' + status + '.')); }
      if (!/^(text\/html|text\/plain|text\/markdown)/i.test(String(res.headers['content-type'] || ''))) { res.resume(); return reject(new Error('The page is not HTML or text.')); }
      let size = 0; const chunks = [];
      res.on('data', c => { size += c.length; if (size > MAX_BYTES) { req.destroy(); reject(new Error('The page is larger than 1 MB.')); } else chunks.push(c); });
      res.on('end', () => resolve({body: Buffer.concat(chunks).toString('utf8')}));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The page took too long to answer.')));
    req.on('error', reject);
    req.end();
  });
}
export async function fetchPage(value) {
  let url = checkedURL(value);
  for (let hop = 0; hop <= 3; hop++) {
    const answers = await lookup(url.hostname, {all: true}).catch(() => []);
    if (!answers.length) throw new Error('The domain name does not resolve.');
    if (answers.some(a => !publicAddress(a.address, a.family))) throw new Error('The address is not on the public internet.');
    const out = await getOnce(url, answers[0].address, answers[0].family);
    if (out.body !== undefined) return out.body;
    url = checkedURL(new URL(out.redirect, url).href);
  }
  throw new Error('Too many redirects.');
}

// ---- Which pages count -----------------------------------------------------------------------------------
// The page must be on the listing's own site: the same domain as its source link (subdomains included), or the
// creator's profile website. On shared code hosts only the listing's own repository counts; on GitHub we read
// the README file itself, because GitHub rewrites image links on the rendered page.
const SHARED_HOSTS = new Set(['github.com', 'gitlab.com', 'gitea.com', 'codeberg.org', 'bitbucket.org', 'huggingface.co', 'npmjs.com', 'www.npmjs.com', 'pypi.org', 'sourceforge.net']);
const bare = host => host.toLowerCase().replace(/^www\./, '');
const within = (host, site) => host === site || host.endsWith('.' + site);
export function pageToCheck(pageUrl, listing, profileWebsite = '') {
  const page = checkedURL(pageUrl), host = bare(page.hostname);
  let source; try { source = new URL(listing.repository); } catch { source = null; }
  const sourceHost = source ? bare(source.hostname) : '';
  if (source && SHARED_HOSTS.has(source.hostname.toLowerCase())) {
    const repoPath = source.pathname.split('/').filter(Boolean).slice(0, 2);
    const pagePath = page.pathname.split('/').filter(Boolean);
    if (host === sourceHost && repoPath.length === 2 && repoPath.every((part, i) => part.toLowerCase() === (pagePath[i] || '').toLowerCase())) {
      if (sourceHost === 'github.com') return {fetch: `https://raw.githubusercontent.com/${repoPath[0]}/${repoPath[1]}/HEAD/README.md`, page: page.href};
      return {fetch: page.href, page: page.href};
    }
  } else if (sourceHost && within(host, sourceHost)) return {fetch: page.href, page: page.href};
  let site = ''; try { site = profileWebsite ? bare(new URL(profileWebsite).hostname) : ''; } catch {}
  if (site && !SHARED_HOSTS.has(site) && within(host, site)) return {fetch: page.href, page: page.href};
  throw Object.assign(new Error('Use a page on the tool\'s own site (the domain of its source link), your profile website, or the tool\'s repository README.'), {status: 400});
}

// ---- Finding the badge -------------------------------------------------------------------------------------
// A link to the listing that wraps our badge image with alt text "Listed in ToolIndex", in HTML or Markdown.
// Comments, scripts, templates and code examples do not count. Nothing on the page is run.
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stripNonContent = text => {
  let clean = String(text), before;
  do {
    before = clean;
    clean = clean
      .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
      .replace(/<(script|style|template|noscript|textarea|code|pre)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
      .replace(/^ {0,3}(```|~~~)[\s\S]*?^ {0,3}\1/gm, '');
  } while (clean !== before);
  return clean
    .replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&amp;/g, '&');
};
export function hasBacklink(text, origin) {
  const cleanOrigin = escapeRe(String(origin || '').replace(/\/+$/, ''));
  const clean = stripNonContent(text);
  const mdLink = new RegExp(`\\]\\(\\s*${cleanOrigin}(?:\\/[^\\s)"]*)?\\s*(?:"[^"]*")?\\s*\\)`, 'i');
  if (mdLink.test(clean)) return true;
  const htmlLink = new RegExp(`<a\\b[^>]*\\bhref\\s*=\\s*["']${cleanOrigin}(?:\\/[^"']*)?["']`, 'i');
  return htmlLink.test(clean);
}
export function inspectBadgeMatch(textInput, originArg, idInput, {allowGeneric = false, allowBacklink = false} = {}) {
  const cleanOrigin = String(originArg || '').replace(/\/+$/, '');
  const id = String(idInput || '');
  const text = String(textInput || '').replace(/\r\n?/g, '\n');
  const targets = [escapeRe(`${cleanOrigin}/tools/${id}/`)];
  const images = [`${escapeRe(`${cleanOrigin}/badges/${id}`)}(?:-light)?\\.svg`];
  if (allowGeneric || id === GENERIC_BADGE_ID) {
    targets.push(escapeRe(cleanOrigin) + '\\/?');
    images.push(`${escapeRe(`${cleanOrigin}/badges/${GENERIC_BADGE_ID}`)}(?:-light)?\\.svg`);
  }
  const target = `(?:${targets.join('|')})`, image = `(?:${images.join('|')})`;
  const clean = stripNonContent(text);
  const markdown = new RegExp(`\\[!\\[Listed in ToolIndex\\]\\(${image}(?:\\s+"[^"]*")?\\)\\]\\(${target}(?:\\s+"[^"]*")?\\)`, 'i');
  if (markdown.test(clean)) return {present: true, kind: 'badge'};
  const links = new RegExp(`<a\\b[^>]*\\bhref\\s*=\\s*["']${target}["'][^>]*>([\\s\\S]{0,3000}?)<\\/a\\s*>`, 'gi');
  for (const [, inner] of clean.matchAll(links)) {
    for (const [img] of inner.matchAll(/<img\b[^>]*>/gi)) {
      if (new RegExp(`\\bsrc\\s*=\\s*["']${image}["']`, 'i').test(img) && /\balt\s*=\s*["']\s*Listed in ToolIndex\s*["']/i.test(img)) return {present: true, kind: 'badge'};
    }
  }
  if (allowBacklink && hasBacklink(text, originArg)) return {present: true, kind: 'backlink'};
  return {present: false, kind: ''};
}
export function hasBadge(text, origin, id, opts = {}) {
  return inspectBadgeMatch(text, origin, id, opts).present;
}

// ---- Grant rules -------------------------------------------------------------------------------------------
export function boostActive(b, now = Date.now()) {
  if (!b?.grantedAt || b.badgePresent !== true) return false;
  const end = Date.parse(b.expiresAt), checked = Date.parse(b.lastCheckedAt);
  return now >= Date.parse(b.grantedAt) && now < end && now - checked <= STALE_HOURS * 3600_000;
}
// The same fields the static catalog uses, so the browse page shows and expires the label the same way.
export const boostFields = b => ({granted_at: b.grantedAt, expires_at: b.expiresAt, last_checked_at: b.lastCheckedAt, badge_present: true});
// What the owner sees. Never the fetched page.
export const boostView = (b, now = Date.now()) => b ? {pageUrl: b.pageUrl, status: b.status, badgePresent: b.badgePresent === true, active: boostActive(b, now),
  grantedAt: b.grantedAt || '', expiresAt: b.expiresAt || '', lastCheckedAt: b.lastCheckedAt || '', lastAttemptAt: b.lastAttemptAt || '',
  message: b.message || '', emeraldsClaimed: Boolean(b.emeraldsClaimed), emeraldsAwarded: b.emeraldsAwarded || 0,
  rewardMode: b.grantedAt ? 'boost' : b.emeraldsClaimed ? 'emeralds' : (now >= BADGE_CUTOFF_MS ? 'emeralds' : 'boost')} : null;

export function boosts({store, origin, fetchPage: fetcher = fetchPage, now = () => Date.now(), onBadgeReward = null}) {
  const iso = t => new Date(t).toISOString();
  // One check: fetch, look for the badge, and update the record. A failed fetch keeps the last result
  // (the 48-hour rule then ends grandfathered boosts if the page stays unreachable).
  async function check(id, {precheck = false, allowGeneric = false, allowBacklink = false, listingName = '', rewardFn = onBadgeReward} = {}) {
    const b = await store.get('badgeBoosts', id); if (!b) return null;
    const t = now(), next = {...b, lastAttemptAt: iso(t)};
    let newlyAwarded = false, emeraldsEarnedNow = 0;
    try {
      const match = inspectBadgeMatch(await fetcher(b.fetchUrl), origin, id, {allowGeneric, allowBacklink});
      const present = match.present;
      Object.assign(next, {badgePresent: present, matchKind: match.kind || (present ? 'badge' : ''), lastCheckedAt: iso(t), status: present ? 'present' : 'absent',
        message: present ? 'Badge found.' : 'No badge linking to this listing was found on the page.'});
      if (!precheck && present && !b.grantedAt) {
        if (t < BADGE_CUTOFF_MS) {
          Object.assign(next, {grantedAt: iso(t), expiresAt: iso(t + BOOST_DAYS * DAY)});
        } else if (!b.emeraldsClaimed) {
          Object.assign(next, {emeraldsClaimed: true, rewardedAt: iso(t)});
          newlyAwarded = true;
        }
      }
    } catch (e) {
      Object.assign(next, {status: 'unreachable', message: String(e.message || 'The page could not be read.').slice(0, 200)});
    }
    await store.atomic(async tx => { tx.set('badgeBoosts', id, next); });
    if (newlyAwarded && typeof rewardFn === 'function') {
      const award = await rewardFn({ownerUid: b.ownerUid, toolId: id, name: listingName});
      if (award?.awarded && award.amount > 0) {
        next.emeraldsAwarded = award.amount;
        emeraldsEarnedNow = award.amount;
        await store.atomic(async tx => { tx.set('badgeBoosts', id, next); });
      }
    }
    return {...next, emeraldsEarnedNow};
  }
  async function verifyTarget(user, id, pageUrl, {listing, ownerUid, profileWebsite, allowUnpublished = false, bypassCooldown = false, recordOnAbsent = true, ...rest}) {
    if (!listing || ownerUid !== user.uid) throw Object.assign(new Error('Only the owner of a listing can check its badge.'), {status: 403});
    const target = pageToCheck(String(pageUrl || ''), listing, profileWebsite);
    const old = await store.get('badgeBoosts', id);
    if (!bypassCooldown && old?.lastAttemptAt && now() - Date.parse(old.lastAttemptAt) < RECHECK_COOLDOWN_MS) {
      throw Object.assign(new Error('Checked a moment ago. Try again in a minute.'), {status: 429});
    }
    if (!recordOnAbsent) {
      const t = now();
      try {
        const match = inspectBadgeMatch(await fetcher(target.fetch), origin, id, {allowGeneric: Boolean(rest.allowGeneric), allowBacklink: Boolean(rest.allowBacklink)});
        if (!match.present) return {...(old || {}), toolId: id, ownerUid, pageUrl: target.page, fetchUrl: target.fetch, status: 'absent', badgePresent: false, matchKind: '', lastAttemptAt: iso(t)};
      } catch (e) {
        return {...(old || {}), toolId: id, ownerUid, pageUrl: target.page, fetchUrl: target.fetch, status: 'unreachable', badgePresent: false, message: String(e.message || 'The page could not be read.').slice(0, 200), lastAttemptAt: iso(t)};
      }
    }
    await store.atomic(async tx => {
      tx.set('badgeBoosts', id, {...(old || {}), toolId: id, ownerUid, pageUrl: target.page, fetchUrl: target.fetch,
        status: old?.status || 'pending', badgePresent: old?.badgePresent === true});
    });
    return check(id, {precheck: allowUnpublished, listingName: listing.name || id, ...rest});
  }
  return {
    check,
    async get(id) { return store.get('badgeBoosts', id); },
    // Pre-checks badge presence on a draft/unpublished submission without granting boosts or emeralds.
    async precheck(user, id, pageUrl, opts) {
      return verifyTarget(user, id, pageUrl, {...opts, allowUnpublished: true, allowGeneric: true});
    },
    // Owner sets (or changes) the page on a published listing, and it is checked straight away.
    async claim(user, id, pageUrl, opts) {
      return verifyTarget(user, id, pageUrl, {...opts, allowUnpublished: false, allowGeneric: false});
    },
    // Daily: every grandfathered 14-day boost still inside its window. Expired ones are left alone and never renew.
    async recheckAll({stillOwned}) {
      const t = now(), rows = (await store.list('badgeBoosts', {limit: 5000})).filter(b => b.grantedAt && t < Date.parse(b.expiresAt));
      const out = {checked: 0, present: 0, absent: 0, unreachable: 0, removed: 0};
      for (const b of rows) {
        const id = b.toolId || b._key;
        // A listing that was withdrawn, or moved to another source, loses the boost.
        if (!(await stillOwned(id, b))) { await store.atomic(async tx => { tx.set('badgeBoosts', id, {...b, badgePresent: false, status: 'absent', message: 'The listing or its page changed.'}); }); out.removed++; continue; }
        const r = await check(id); out.checked++; out[r.status] = (out[r.status] || 0) + 1;
      }
      return out;
    },
    // Active grandfathered 14-day boosts by listing id, for the catalog and cards.
    async activeMap() {
      const t = now(), map = new Map();
      for (const b of await store.list('badgeBoosts', {limit: 5000})) if (boostActive(b, t)) map.set(b.toolId || b._key, boostFields(b));
      return map;
    }
  };
}

// The badge images (dark & light), matching the static build for repo listings.
export const badgeSVG = (variant = 'dark') => {
  const fg = variant === 'light' ? '#191716' : '#ffffff';
  const bg = variant === 'light'
    ? '<rect x=".75" y=".75" width="216.5" height="26.5" rx="4" fill="#ffffff" stroke="#191716" stroke-width="1.5"/>'
    : '<rect width="218" height="28" rx="4" fill="#191716"/>';
  const logo = `<g transform="translate(8,4) scale(0.42)" fill="${fg}"><path d="M41 10 46 15V46H15L10 41H41Z"/><path d="M5 2H35C36.66 2 38 3.34 38 5V35C38 36.66 36.66 38 35 38H5C3.34 38 2 36.66 2 35V5C2 3.34 3.34 2 5 2ZM9 11 18 20 9 29H15L24 20L15 11ZM22 26V30H32V26Z"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="218" height="28" role="img" aria-label="Listed in ToolIndex"><title>Listed in ToolIndex</title>${bg}${logo}<text x="36" y="18" fill="${fg}" font-family="ui-monospace,SFMono-Regular,Menlo,Arial,sans-serif" font-size="11.5" font-weight="700" letter-spacing=".3">Listed in ToolIndex</text></svg>`;
};
