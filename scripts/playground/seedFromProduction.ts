/**
 * Copies production's public face into the playground's own database (docs/playground/database.md):
 * every published public card that isn't in the trash (anonymous ones too, their fields as they are, so the
 * same rules keep their authors hidden), each card's translations, the cards' vectors (so the questions can
 * recommend them), their authors' public `users/{uid}` docs and pen-name reservations, and `config/*`.
 * Nothing else — no private or connections-only card, draft, note, tap, chat, bell, profile signal or token.
 *
 * Reads (default), writes `playground` (or --to). A dry run unless --apply. Run again to refresh: a copy is
 * overwritten whole; a card gone from production since is deleted from the playground with its vectors and
 * translations, but only a card this script copied (the ids it lists in `config/playgroundSeed`, a doc only the
 * playground's database has), never one written there.
 *
 *   npx tsx scripts/playground/seedFromProduction.ts [--apply] [--to playground]
 *
 * Needs the service account in .env (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).
 */
import 'dotenv/config';
import { cert, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const toIndex = args.indexOf('--to');
const target = toIndex >= 0 ? args[toIndex + 1] : 'playground';
if (!target || target === '(default)') throw new Error('--to must name a database other than (default)');
if (process.env.FIRESTORE_EMULATOR_HOST) throw new Error('FIRESTORE_EMULATOR_HOST is set: this copies the real project');

const projectId = process.env.FIREBASE_PROJECT_ID;
const app = initializeApp(
  {
    projectId,
    credential: cert({
      projectId,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  },
  'playground-seed',
);
const source = getFirestore(app);
const dest = getFirestore(app, target);

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function byIds(db: Firestore, collection: string, ids: string[]) {
  const docs = [];
  for (const part of chunks(ids, 30)) {
    const snap = await db.collection(collection).where(FieldPath.documentId(), 'in', part).get();
    docs.push(...snap.docs);
  }
  return docs;
}

async function main() {
  console.log(`${apply ? 'Copying' : 'Dry run (no writes; add --apply)'} — project ${projectId}: (default) → ${target}`);

  // Filtered here rather than with a second where(): that pairing wants an index production doesn't keep.
  const publicCards = await source.collection('cards').where('visibility', '==', 'public').get();
  const cards = publicCards.docs.filter((d) => d.get('publishedAt') != null && d.get('trashedAt') == null);
  const cardIds = new Set(cards.map((d) => d.id));
  const authorIds = [...new Set(cards.map((d) => d.get('authorId')).filter((id): id is string => typeof id === 'string'))];

  const translations = (await Promise.all(cards.map((d) => d.ref.collection('translations').get()))).flatMap((s) => s.docs);
  const vectors = (await source.collection('cardVectors').where('visibility', '==', 'public').get()).docs.filter((d) =>
    cardIds.has(d.get('cardId')),
  );
  const users = await byIds(source, 'users', authorIds);
  const handles = [];
  for (const part of chunks(authorIds, 30)) handles.push(...(await source.collection('handles').where('uid', 'in', part).get()).docs);
  const config = (await source.collection('config').get()).docs;

  // What an earlier run copied that production no longer shows publicly.
  const seeded = ((await dest.doc('config/playgroundSeed').get()).get('cardIds') ?? []) as string[];
  const gone = seeded.filter((id) => !cardIds.has(id));

  console.log(
    `cards ${cards.length} (anonymous ${cards.filter((d) => d.get('anonymous') === true).length}), translations ${translations.length}, ` +
      `vectors ${vectors.length}, authors ${users.length}, pen names ${handles.length}, config ${config.length}; ` +
      `to remove (gone from production) ${gone.length}`,
  );
  if (!apply) return;

  const writer = dest.bulkWriter();
  let failed = 0;
  writer.onWriteError((e) => {
    failed += 1;
    console.error(`  ✗ ${e.documentRef.path}: ${e.message}`);
    return false;
  });
  const copy = (path: string, data: DocumentData) => void writer.set(dest.doc(path), data);

  for (const d of cards) copy(d.ref.path, d.data());
  for (const d of translations) copy(d.ref.path, d.data());
  for (const d of vectors) copy(d.ref.path, d.data());
  for (const d of users) copy(d.ref.path, d.data());
  for (const d of handles) copy(d.ref.path, d.data());
  for (const d of config) copy(d.ref.path, d.data());

  for (const id of gone) {
    const card = dest.collection('cards').doc(id);
    for (const t of (await card.collection('translations').get()).docs) void writer.delete(t.ref);
    for (const v of (await dest.collection('cardVectors').where('cardId', '==', id).get()).docs) void writer.delete(v.ref);
    void writer.delete(card);
  }
  copy('config/playgroundSeed', { cardIds: [...cardIds], seededAt: new Date() });

  await writer.close();
  console.log(failed ? `Done with ${failed} failed writes` : 'Done');
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
