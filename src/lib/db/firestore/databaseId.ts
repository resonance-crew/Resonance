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
