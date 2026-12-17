// Fills the local Firebase emulators with fake ToolIndex data for development and QA.
// It runs only against the emulators: it refuses to start unless both emulator hosts are set
// and the project id starts with "demo-", so it can never write to the real project.
// Everything goes through the same domain() methods the site uses, so handles, public
// projections, standing, achievements and the emerald ledger stay consistent.
//
//   node dev/seed.mjs            seed, refusing if data already exists
//   node dev/seed.mjs --if-empty seed only when the emulator is empty (used on container start)
//   node dev/seed.mjs --reset    wipe the emulators, then seed
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FirestoreStore } from '../backend/store.js';
import { domain } from '../backend/domain.js';

const projectId = process.env.GOOGLE_CLOUD_PROJECT || '';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST || '';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '';
if (!firestoreHost || !authHost || !projectId.startsWith('demo-')) {
  console.error('Refusing to seed: set FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST and a GOOGLE_CLOUD_PROJECT that starts with "demo-".');
  process.exit(2);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
export const PASSWORD = 'toolindex-dev-password';
const origin = process.env.PUBLIC_ORIGIN || 'http://localhost:8080';

async function wipe() {
  for (const url of [`http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    `http://${authHost}/emulator/v1/projects/${projectId}/accounts`]) {
    const r = await fetch(url, {method: 'DELETE'});
    if (!r.ok) throw new Error(`Could not clear ${url}: ${r.status}`);
  }
}

initializeApp({projectId});
const auth = getAuth(), store = new FirestoreStore();
const existing = await store.list('profiles', {limit: 1});
if (args.has('--reset')) await wipe();
else if (existing.length) {
  console.log(args.has('--if-empty') ? 'Emulator already has data; not seeding.' : 'Emulator already has data. Use --reset to start over.');
  process.exit(args.has('--if-empty') ? 0 : 1);
}

const catalogPath = process.env.CATALOG_PATH || path.resolve(here, '../dist/catalog.json');
const baseCatalog = JSON.parse(await readFile(catalogPath, 'utf8'));
// Seed content is ours, so it is allowed straight away instead of waiting for a moderator.
const api = domain(store, baseCatalog, origin, {moderate: async () => ({verdict: 'allow', reason: 'Seed data', by: 'seed'})});

// Test accounts. All use PASSWORD. Emails use the reserved .test domain, so nothing can be delivered.
const people = [
  {uid: 'seed-reviewer', email: 'reviewer@toolindex.test', admin: true, profile: {handle: 'rae-reviewer', displayName: 'Rae Reviewer', bio: 'Reviews submissions on the dev site.'}},
  {uid: 'seed-ada', email: 'ada@toolindex.test', profile: {handle: 'ada-builds', displayName: 'Ada Builder', bio: 'Small command-line tools for coding agents.', website: 'https://example.com/ada'}},
  {uid: 'seed-bea', email: 'bea@toolindex.test', profile: {handle: 'bea-blends', displayName: 'Bea Blends', bio: 'Blender add-ons and 3D pipelines driven by agents.'}},
  {uid: 'seed-cy', email: 'cy@toolindex.test', profile: {handle: 'cy-research', displayName: 'Cy Research', bio: 'Research assistants and paper readers.'}},
  {uid: 'seed-dee', email: 'dee@toolindex.test', profile: {handle: 'dee-data', displayName: 'Dee Data', bio: 'Data cleaning and CSV wrangling skills.'}},
  {uid: 'seed-eli', email: 'eli@toolindex.test', profile: {handle: 'eli-ops', displayName: 'Eli Ops', bio: 'Deploy and on-call helpers.', discoverable: false}},
  {uid: 'seed-fin', email: 'fin@toolindex.test', profile: {handle: 'fin-new', displayName: 'Fin Newcomer', bio: 'Just joined.'}},
  // Edge cases: an account that has not verified its email, and one with no profile yet.
  {uid: 'seed-gus', email: 'gus@toolindex.test', unverified: true},
  {uid: 'seed-hal', email: 'hal@toolindex.test'}
];
const user = Object.fromEntries(people.map(p => [p.uid, {uid: p.uid, email: p.email, email_verified: !p.unverified, admin: Boolean(p.admin)}]));
for (const p of people) {
  await auth.createUser({uid: p.uid, email: p.email, password: PASSWORD, emailVerified: !p.unverified, displayName: p.profile?.displayName});
  if (p.profile) await api.saveProfile(user[p.uid], {website: '', avatar: '', discoverable: true, ...p.profile});
}
const reviewer = user['seed-reviewer'];

const tool = (name, summary, type, category, extra = {}) => ({name, summary, type, category,
  repository: `https://github.com/toolindex-dev/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  version: '1.0.0', license: 'MIT', openSource: true,
  installation: `npx ${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')} --help`, manualSetup: '', pricing: 'Free', ...extra});
// owner, listing, what happens to it
const plan = [
  ['seed-ada', tool('Diff Whisperer', 'Explains a git diff in plain language before you commit.', 'CLI', 'Coding'), 'publish'],
  ['seed-ada', tool('Test Shepherd', 'Finds flaky tests and reruns only the ones that changed.', 'Skill', 'Coding'), 'publish'],
  ['seed-ada', tool('Lint Lantern', 'Turns linter output into a short fix list for an agent.', 'MCP server', 'Coding'), 'submitted'],
  ['seed-bea', tool('Mesh Mender', 'Repairs non-manifold meshes in Blender from a chat prompt.', 'Plugin', '3D & Blender', {media: [{url: 'https://placehold.co/1280x720.png', alt: 'Placeholder screenshot of the add-on panel'}]}), 'publish'],
  ['seed-bea', tool('Render Relay', 'Queues Blender renders and reports progress to your agent.', 'MCP server', '3D & Blender'), 'publish'],
  ['seed-cy', tool('Paper Pilot', 'Reads a paper and answers questions with page references.', 'Skill', 'Research'), 'publish'],
  ['seed-cy', tool('Cite Check', 'Checks that every citation in a draft resolves to a real source.', 'API', 'Research', {license: 'Proprietary', openSource: false, pricing: 'Free tier, then paid'}), 'reject'],
  ['seed-dee', tool('CSV Tamer', 'Cleans messy CSV files with a reviewable plan before it edits.', 'Library', 'Data'), 'publish'],
  ['seed-dee', tool('Schema Scout', 'Guesses a JSON schema from sample files and explains it.', 'CLI', 'Data'), 'draft'],
  ['seed-eli', tool('Pager Pal', 'Summarises an incident channel into a timeline.', 'Workflow', 'Operations'), 'publish'],
  ['seed-eli', tool('Deploy Diary', 'Writes a changelog entry from the commits in a deploy.', 'Harness', 'Operations'), 'withdrawn']
];
const published = {};
for (const [uid, input, outcome] of plan) {
  const d = await api.saveTool(user[uid], input);
  if (outcome === 'draft') continue;
  await api.submit(user[uid], d.id, d.revision);
  if (outcome === 'submitted') continue;
  const row = await store.get('submissions', d.id);
  if (outcome === 'reject') { await api.review(reviewer, d.id, row.revision, 'reject', 'Please add a public repository link and setup steps.'); continue; }
  await api.review(reviewer, d.id, row.revision, 'publish', 'Seed listing reviewed on the dev site.');
  if (outcome === 'withdrawn') { await api.withdraw(user[uid], d.id); continue; }
  published[input.name] = d.id;
}

// Emeralds so awards and the Workshop can be tried. Set directly, as the backend tests do.
for (const uid of ['seed-ada', 'seed-bea', 'seed-cy', 'seed-dee', 'seed-fin']) {
  await api.refreshStanding(uid);
  const row = await store.get('userStats', uid) || {};
  await store.atomic(async tx => tx.set('userStats', uid, {...row, emeralds: (row.emeralds || 0) + 500}));
}

const review = 'I tried this on a real project for a week. Setup took a few minutes, the output was clear, and it saved me time on every change. Docs could show one more example.';
const reviews = [];
for (const [uid, name] of [['seed-bea', 'Diff Whisperer'], ['seed-cy', 'Diff Whisperer'], ['seed-ada', 'Mesh Mender'], ['seed-dee', 'Paper Pilot']]) {
  reviews.push(await api.writeReview(user[uid], published[name], review));
}
await api.voteReview(user['seed-dee'], reviews[0].id);

await api.giveAward(user['seed-bea'], published['Diff Whisperer'], 'hammer');
await api.giveAward(user['seed-cy'], published['Diff Whisperer'], 'nail');
await api.giveAward(user['seed-ada'], published['Mesh Mender'], 'anvil');

const post = await api.feed.post(user['seed-ada'], {text: 'Shipped Diff Whisperer 1.0 today. Feedback welcome.', toolId: published['Diff Whisperer']});
await api.feed.post(user['seed-bea'], {text: 'Anyone using agents to clean up photogrammetry scans in Blender?'});
await api.feed.reply(user['seed-cy'], post.id, {text: 'Tried it on a big refactor, the summary was spot on.'});
await api.feed.like(user['seed-bea'], post.id);

await api.cosmetics.buy(user['seed-ada'], 'blueprint');
await api.cosmetics.equipProfile(user['seed-ada'], {theme: 'blueprint', color: 'cobalt', frame: 'none'});

for (const p of people.filter(p => p.profile)) await api.refreshStanding(p.uid);
console.log(`Seeded ${people.length} accounts and ${plan.length} listings (${Object.keys(published).length} published) into ${projectId}. Password for every account: ${PASSWORD}`);
