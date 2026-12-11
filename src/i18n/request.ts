import { getRequestConfig } from 'next-intl/server';
import { playgroundOn } from '@/lib/playground/flag';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  let locale = await requestLocale;
  if (!locale || !routing.locales.includes(locale as typeof routing.locales[number])) {
    locale = routing.defaultLocale;
  }
  const messages = (await import(`../messages/${locale}.json`)).default;
  return {
    locale,
    // The playground's words (docs/playground/ui-spec.md §9) live beside it, not in src/messages — whose every key
    // becomes an app string (scripts/apps/l10n.ts) — and join as the `playground` namespace only where it is on.
    messages: playgroundOn() ? { ...messages, playground: (await import(`../lib/playground/messages/${locale}.json`)).default } : messages,
    timeZone: 'Asia/Taipei'
  };
});
