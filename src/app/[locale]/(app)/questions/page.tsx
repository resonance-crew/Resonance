import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { QuestionList } from '@/components/playground/QuestionList';
import { playgroundOn } from '@/lib/playground/flag';

/** The playground's questions (docs/playground/ui-spec.md §3): only where NEXT_PUBLIC_PLAYGROUND=1, else 404. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  if (!playgroundOn()) return {};
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'playground' });
  return { title: t('list.title') };
}

export default function QuestionsPage() {
  if (!playgroundOn()) notFound();
  return <QuestionList />;
}
