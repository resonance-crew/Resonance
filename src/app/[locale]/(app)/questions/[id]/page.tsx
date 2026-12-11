import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { QuestionClient } from '@/components/playground/QuestionClient';
import { playgroundOn } from '@/lib/playground/flag';
import { questionById, wordsIn } from '@/lib/playground/questions';

/**
 * One playground question (docs/playground/ui-spec.md §4): only where NEXT_PUBLIC_PLAYGROUND=1, else 404. The question
 * and its options come from the static file, so the server renders them; counts and stories are read on the client.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }): Promise<Metadata> {
  const { locale, id } = await params;
  const q = playgroundOn() ? questionById(id) : undefined;
  return q ? { title: wordsIn(q.text, locale) } : {};
}

export default async function QuestionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!playgroundOn()) notFound();
  const { id } = await params;
  if (!questionById(id)) notFound();
  const from = (await searchParams).from;
  return <QuestionClient key={id} questionId={id} from={typeof from === 'string' ? from : null} />;
}
