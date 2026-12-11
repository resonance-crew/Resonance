import { createHash } from 'node:crypto';

/**
 * How the options' anchor vectors are kept (src/lib/playground/anchors.json, written offline by
 * scripts/playground/embedAnchors.ts): each vector as little-endian float32 in base64 — 1536 numbers in about 8 KB
 * instead of 30 KB of decimals — beside a hash of the words and the model it was made from, so a test can tell an
 * anchor whose words changed since. Pure: no model is asked here.
 */

export interface AnchorFile {
  /** The embedding model (the card index's: `text-embedding-3-large`). */
  model: string;
  dimensions: number;
  /** By `{questionId}:{optionId}`. */
  entries: Record<string, { hash: string; insight: string; situation: string }>;
}

export const anchorKey = (questionId: string, optionId: string) => `${questionId}:${optionId}`;

/** What an anchor's vectors were made from: its words and the model. */
export function anchorHash(model: string, anchor: { insight: string; situation: string }): string {
  return createHash('sha256').update(`${model}\n${anchor.insight}\n${anchor.situation}`).digest('hex').slice(0, 16);
}

export function encodeVector(v: number[]): string {
  const buf = Buffer.alloc(v.length * 4);
  v.forEach((x, i) => buf.writeFloatLE(x, i * 4));
  return buf.toString('base64');
}

export function decodeVector(s: string): number[] {
  const buf = Buffer.from(s, 'base64');
  const out = new Array<number>(buf.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = buf.readFloatLE(i * 4);
  return out;
}
