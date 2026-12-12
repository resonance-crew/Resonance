import { playgroundOn } from '@/lib/playground/flag';

/**
 * Which Firestore database this deployment reads and writes: the project's `(default)` unless
 * `NEXT_PUBLIC_FIRESTORE_DATABASE_ID` names another — the playground (playground.resonance.channel) sets
 * `playground`, a database of its own in the same project, so the friends who try it share production's
 * sign-in but none of its data (docs/playground/database.md). One variable for the server and the browser
 * alike: written out in full here, so Next inlines it into the client bundle.
 */
export function firestoreDatabaseId(value: string | undefined = process.env.NEXT_PUBLIC_FIRESTORE_DATABASE_ID): string | undefined {
  const id = value?.trim();
  return id && id !== '(default)' ? id : undefined;
}

/**
 * The database this deployment opens — `firestoreDatabaseId()` — refusing to open production's under the playground:
 * a playground build missing the variable would otherwise write its friends' test cards into `(default)` without a
 * word. Against the emulators (`emulated`) anything goes.
 */
export function deploymentDatabaseId(emulated: boolean): string | undefined {
  const id = firestoreDatabaseId();
  if (!id && playgroundOn() && !emulated) {
    throw new Error('The playground runs on a Firestore database of its own: set NEXT_PUBLIC_FIRESTORE_DATABASE_ID');
  }
  return id;
}
