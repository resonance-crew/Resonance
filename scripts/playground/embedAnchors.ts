/**
 * The playground options' anchor vectors, made offline (docs/playground/journey.md §9, §13): each option's two
 * human-written anchor sentences (src/lib/playground/questions.ts) embedded with the card index's own model and
 * dimensions, written to src/lib/playground/anchors.json — so the pages find stories near an option without asking
 * OpenAI at runtime.
 *
 *   npx tsx scripts/playground/embedAnchors.ts           only the anchors whose words changed (or are missing)
 *   npx tsx scripts/playground/embedAnchors.ts --all     every anchor again
 *
 * Needs OPENAI_API_KEY (from .env). Sends only the anchors' own words — no card, no person.
 */
import 'dotenv/config';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { EMBED_DIMENSIONS, embed, embedModel } from '../../src/lib/ai/openai';
import { anchorHash, anchorKey, encodeVector, type AnchorFile } from '../../src/lib/playground/anchorCodec';
import { QUESTIONS } from '../../src/lib/playground/questions';

const OUT = join(__dirname, '../../src/lib/playground/anchors.json');
/** One embeddings call carries every changed anchor; it may take this long. */
const EMBED_TIMEOUT_MS = 60_000;

async function main() {
  const all = process.argv.includes('--all');
  const model = embedModel();
  const kept: AnchorFile | null = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')) as AnchorFile) : null;
  const file: AnchorFile = { model, dimensions: EMBED_DIMENSIONS, entries: {} };
  const owed: { key: string; hash: string; insight: string; situation: string }[] = [];
  for (const q of QUESTIONS) {
    for (const o of q.options) {
      const key = anchorKey(q.id, o.id);
      const hash = anchorHash(model, o.anchor);
      const old = kept?.model === model ? kept.entries[key] : undefined;
      if (!all && old && old.hash === hash) file.entries[key] = old;
      else owed.push({ key, hash, ...o.anchor });
    }
  }
  if (!owed.length) {
    console.log(`Every anchor is current (${Object.keys(file.entries).length}).`);
    return;
  }
  const texts = owed.flatMap((a) => [a.insight, a.situation]);
  const vectors = await embed(texts, { model, signal: AbortSignal.timeout(EMBED_TIMEOUT_MS) });
  if (vectors.length !== texts.length) throw new Error(`Asked for ${texts.length} vectors, got ${vectors.length}`);
  owed.forEach((a, i) => {
    const insight = vectors[i * 2];
    const situation = vectors[i * 2 + 1];
    if (insight.length !== EMBED_DIMENSIONS || situation.length !== EMBED_DIMENSIONS) throw new Error(`${a.key}: wrong dimensions`);
    file.entries[a.key] = { hash: a.hash, insight: encodeVector(insight), situation: encodeVector(situation) };
  });
  // In the questions' order, so a diff reads as the file does.
  const ordered: AnchorFile = { ...file, entries: {} };
  for (const q of QUESTIONS) for (const o of q.options) ordered.entries[anchorKey(q.id, o.id)] = file.entries[anchorKey(q.id, o.id)];
  writeFileSync(OUT, `${JSON.stringify(ordered, null, 1)}\n`);
  console.log(`Embedded ${owed.length} anchor(s) with ${model}; ${Object.keys(ordered.entries).length} in ${OUT}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
