# The playground's own database

Since 2026-12-12 (the owner: "Playground 要有一个单独的资料库，就是有点像是分成 Production 和测试站这样子两个"),
playground.resonance.channel reads and writes a Firestore database of its own.

- **What**: `projects/resonance-stories/databases/playground`, asia-east1, beside `(default)`. Same Firebase project, so
  the same sign-in (Google, Apple, e-mail): a friend uses their real account, but every card, tap, note, chat,
  bell row and answer they make there stays in `playground`.
- **The switch**: `NEXT_PUBLIC_FIRESTORE_DATABASE_ID` (`src/lib/db/firestore/databaseId.ts`), read by the server's
  Admin SDK (`src/server/infra/firestore/db.ts`) and the browser's Lite and full SDKs (`client/init.ts`,
  `client/realtime.ts`). Unset or `(default)`: production's database, as ever. Vercel sets it to `playground` for
  the `playground` branch's previews only.
- **Rules and indexes**: the branch's own `firebase/firestore.rules` and `firestore.indexes.json`, deployed with
  `cd firebase && firebase deploy --only firestore --config firebase.playground.json --project resonance-stories`.
  That config names only the `playground` database: it never touches production's rules (release
  `cloud.firestore`) or indexes. Production's deploy (`firebase.json`) never touches the playground's.
- **What's in it**: `scripts/playground/seedFromProduction.ts` copies production's public face — published public
  cards not in the trash (anonymous ones with their fields as they are, under the same rules), their translations
  and vectors, their authors' public `users/{uid}` docs and pen names, `config/*`. Nothing private: no private or
  connections-only card, draft, note, tap, chat, bell, interest profile or token. Dry run by default; `--apply`
  writes. First run 2026-12-12: 24 cards (1 anonymous), 20 translations, 62 vectors, 11 authors.
- **Refreshing**: run the script again. It overwrites each copy whole and deletes, with its vectors and
  translations, any card it copied earlier that production no longer shows publicly (its list:
  `config/playgroundSeed`). A card written in the playground itself is never touched. Until it runs, a card
  deleted or made private in production — or an account deleted there — stays in the playground's copy.
- **Still shared with production**: Firebase Auth (accounts), FCM, the public picture bucket (R2; pictures
  uploaded in the playground are stored beside production's under their own UUID keys, referenced only from the
  playground's database), OpenAI. No crons run on a preview.
- **Cost**: a named database has no free tier; at the playground's size it is cents a month.
