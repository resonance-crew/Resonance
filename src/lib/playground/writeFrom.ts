'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { callApi } from '@/lib/db/firestore/client/api';
import type { Visibility } from '@/lib/db/types';
import { playgroundOn } from './flag';
import { optionOf, questionById, wordsIn } from './questions';

/**
 * A card written from a question (ui-spec §7, journey §4 step 5): the writer opened at
 * `/write?question=&option=` says so in a line over the title, the option's prompt stands in the story's
 * placeholder, and publishing links the card to the question (PUT /api/playground/card-links/{cardId}).
 *
 * The address carries it only until the draft's first save (the writer swaps /write?… for /write/{id}), so from
 * then on this device keeps it under the draft's id (localStorage), and the draft reopened — a reload, the card
 * box, the thought map's pane — still says where it was written from. It is forgotten when the line's ✕ drops it
 * and once publishing (or keeping it as a 私人卡) has decided the link. Nothing here runs where the playground is off.
 */

/** What the writer was opened with: a question, and the option (null for a skipper writing from the question). */
export interface WriteFrom {
  questionId: string;
  optionId: string | null;
}

const DRAFTS_KEY = 'resonance:playground:writeFrom';

interface Kept extends WriteFrom {
  /** The publish step's switch, when it was turned off (on by default). */
  off?: true;
}

/** The writer's `?question=&option=`, when both name something in the questions file; else null. */
export function writeFromParams(question: string | null, option: string | null): WriteFrom | null {
  if (!playgroundOn() || !question) return null;
  const q = questionById(question);
  if (!q) return null;
  if (!option) return { questionId: q.id, optionId: null };
  return optionOf(q, option) ? { questionId: q.id, optionId: option } : null;
}

function readAll(): Record<string, Kept> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(DRAFTS_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, Kept>) : {};
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, Kept>) {
  try {
    if (Object.keys(all).length) window.localStorage.setItem(DRAFTS_KEY, JSON.stringify(all));
    else window.localStorage.removeItem(DRAFTS_KEY);
  } catch {
    // Private mode or a full store: the line still holds for this visit.
  }
}

/** The question a draft on this device was written from (a valid one only). */
export function keptFor(cardId: string): Kept | null {
  if (typeof window === 'undefined') return null;
  const kept = readAll()[cardId];
  if (!kept || typeof kept.questionId !== 'string') return null;
  const valid = writeFromParams(kept.questionId, kept.optionId ?? null);
  return valid ? { ...valid, ...(kept.off ? { off: true } : {}) } : null;
}

function keep(cardId: string, value: Kept) {
  writeAll({ ...readAll(), [cardId]: value });
}

export function forget(cardId: string) {
  const all = readAll();
  if (!(cardId in all)) return;
  delete all[cardId];
  writeAll(all);
}

/** Who reads a card in this audience under an option: only a public card under its author's name is listed there. */
export function listedUnderOption(visibility: Visibility, anonymous: boolean): boolean {
  return visibility === 'public' && !anonymous;
}

export interface WriteFromState extends WriteFrom {
  /** The option's prompt (引子) in the writer's language, for the story's placeholder; null without an option. */
  prompt: string | null;
  /** The publish step's switch (a public, named card's link). */
  listed: boolean;
  setListed: (on: boolean) => void;
  /** The line's ✕: the writer is a plain writer again, and the link is never written. */
  drop: () => void;
  /**
   * After publishing (or keeping it as a 私人卡): the link written when the card is public and named with the switch
   * on, or in any other audience (counted, never listed: journey §13); nothing when the switch is off. A failed
   * write is only logged — the card is out, and the link is an extra. Forgotten on this device either way.
   */
  settle: (cardId: string, visibility: Visibility, anonymous: boolean) => Promise<void>;
}

/**
 * The writer's question, if any: from the address (`param`, the write page's), else what this device kept for the
 * draft (`cardId`). Null where the playground is off, so the writer is untouched there.
 */
export function useWriteFrom(param: WriteFrom | null | undefined, cardId: string | undefined, locale: string): WriteFromState | null {
  const [from, setFrom] = useState<Kept | null>(() => {
    if (!playgroundOn()) return null;
    if (param) return param;
    return cardId ? keptFor(cardId) : null;
  });
  // Kept under the draft's id from its first save on (the address loses it then), with the switch as it stands.
  useEffect(() => {
    if (from && cardId) keep(cardId, from);
  }, [from, cardId]);

  const drop = useCallback(() => {
    setFrom(null);
    if (cardId) forget(cardId);
    // The address too, if it still has them (before the first save): a reload is a plain writer.
    const params = new URLSearchParams(window.location.search);
    if (params.has('question') || params.has('option')) {
      params.delete('question');
      params.delete('option');
      const rest = params.toString();
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
    }
  }, [cardId]);

  const setListed = useCallback((on: boolean) => {
    setFrom((now) => {
      if (!now) return now;
      const { off: _off, ...rest } = now;
      return on ? rest : { ...rest, off: true };
    });
  }, []);

  const fromRef = useRef(from);
  fromRef.current = from;
  const settle = useCallback(async (id: string, visibility: Visibility, anonymous: boolean) => {
    const now = fromRef.current;
    forget(id);
    if (!now || (listedUnderOption(visibility, anonymous) && now.off)) return;
    try {
      await callApi<null>(`/api/playground/card-links/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: { questionId: now.questionId, optionId: now.optionId },
      });
    } catch (e) {
      console.warn('[playground] card link', e);
    }
  }, []);

  if (!from) return null;
  const q = questionById(from.questionId)!;
  const option = from.optionId ? optionOf(q, from.optionId) : undefined;
  return {
    questionId: from.questionId,
    optionId: from.optionId,
    prompt: option ? wordsIn(option.prompt, locale) : null,
    listed: !from.off,
    setListed,
    drop,
    settle,
  };
}
