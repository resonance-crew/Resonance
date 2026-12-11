import { describe, expect, it } from 'vitest';
import { EMBED_DIMENSIONS, embedModel } from '@/lib/ai/openai';
import anchorsJson from './anchors.json';
import { anchorHash, anchorKey, decodeVector, encodeVector, type AnchorFile } from './anchorCodec';
import { QUESTIONS } from './questions';

// The anchors' vectors are made offline (scripts/playground/embedAnchors.ts) and read at runtime with no OpenAI call:
// this holds them to the questions file — a changed anchor without a new vector fails here, not in front of people —
// and to the card index's model, or no card vector would be comparable with them.
const ANCHORS = anchorsJson as AnchorFile;

describe('the anchors file', () => {
  it("is made with the card index's own model and dimensions", () => {
    delete process.env.OPENAI_EMBED_MODEL;
    expect(ANCHORS.model).toBe(embedModel());
    expect(ANCHORS.dimensions).toBe(EMBED_DIMENSIONS);
  });

  it("holds a current vector pair for every option's words, and nothing else", () => {
    const keys: string[] = [];
    for (const q of QUESTIONS) {
      for (const o of q.options) {
        const key = anchorKey(q.id, o.id);
        keys.push(key);
        const entry = ANCHORS.entries[key];
        expect(entry, `${key}: run npx tsx scripts/playground/embedAnchors.ts`).toBeDefined();
        expect(entry.hash, `${key}: its words changed — run npx tsx scripts/playground/embedAnchors.ts`).toBe(anchorHash(ANCHORS.model, o.anchor));
        for (const v of [decodeVector(entry.insight), decodeVector(entry.situation)]) {
          expect(v).toHaveLength(EMBED_DIMENSIONS);
          // Unit vectors (the model's), so a dot product is the cosine the recommender compares.
          expect(Math.abs(Math.hypot(...v) - 1)).toBeLessThan(1e-3);
        }
      }
    }
    expect(Object.keys(ANCHORS.entries)).toEqual(keys);
  });

  it('round-trips a vector through its float32 encoding', () => {
    const v = [0.5, -0.25, 0.125, 1];
    expect(decodeVector(encodeVector(v))).toEqual(v);
  });
});
