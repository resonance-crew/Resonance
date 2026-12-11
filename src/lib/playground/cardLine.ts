'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/providers/ToastProvider';
import { callApi } from '@/lib/db/firestore/client/api';
import { playgroundOn } from './flag';
import { questionById } from './questions';
import type { CardLineBody } from './types';

/** The card page's read of the question a card was written from (one per card and viewer). */
export const cardLineKey = (cardId: string, uid: string | null) => ['playground:cardLine', cardId, uid ?? ''] as const;

export interface CardQuestionLink {
  /** The question the line names, when the viewer may see it (the server decides: ui-spec §6); else null. */
  questionId: string | null;
  /** The author's ⋯ row 「從這一題拿掉」, while a link is there to take away (none for anyone else). */
  removeItem: { key: string; icon: 'minus'; label: string; onChoose: () => void } | null;
}

const NONE: CardQuestionLink = { questionId: null, removeItem: null };

/**
 * The card page's playground link (ui-spec §6): what GET /api/playground/card-links/{cardId} says the viewer may
 * see, and for the card's author the ⋯ row that takes it away (DELETE, the line gone at once, 已從這一題拿掉; put
 * back and 沒存成 if the server refuses). Nothing is asked where the playground is off.
 */
export function useCardQuestionLink(cardId: string | undefined, uid: string | null, isOwner: boolean): CardQuestionLink {
  const t = useTranslations();
  const toast = useToast();
  const key = playgroundOn() && cardId ? cardLineKey(cardId, uid) : null;
  const { data, mutate } = useSWR(key, () => callApi<CardLineBody>(`/api/playground/card-links/${encodeURIComponent(cardId!)}`), {
    revalidateOnFocus: false,
  });

  const remove = useCallback(async () => {
    if (!cardId) return;
    const before = data;
    void mutate({ questionId: null }, { revalidate: false });
    try {
      await callApi<null>(`/api/playground/card-links/${encodeURIComponent(cardId)}`, { method: 'DELETE' });
      toast.show({ message: t('playground.toast.linkRemoved') });
    } catch (e) {
      console.warn('[playground] card link', e);
      void mutate(before, { revalidate: true });
      toast.show({ message: t('native.saveError') });
    }
  }, [cardId, data, mutate, t, toast]);

  const questionId = data?.questionId && questionById(data.questionId) ? data.questionId : null;
  if (!key || !questionId) return NONE;
  return {
    questionId,
    removeItem: isOwner ? { key: 'playground:removeLink', icon: 'minus', label: t('playground.card.removeLink'), onChoose: () => void remove() } : null,
  };
}
