/**
 * Which Firestore database this deployment reads and writes: the project's `(default)` unless
 * `NEXT_PUBLIC_FIRESTORE_DATABASE_ID` names another. Every Vercel preview sets `playground` (2026-12-12): a database
 * of its own in the same project — the playground site's (playground.resonance.channel, branch `playground`) — so a
 * preview, public since preview protection is off, shares production's sign-in but none of its data. Production sets
 * none. One variable for the server and the browser alike: written out in full here, so Next inlines it into the
 * client bundle.
 */
export function firestoreDatabaseId(value: string | undefined = process.env.NEXT_PUBLIC_FIRESTORE_DATABASE_ID): string | undefined {
  const id = value?.trim();
  return id && id !== '(default)' ? id : undefined;
}
