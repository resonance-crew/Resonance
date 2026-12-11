# Playground: UI spec (question first, then stories)

2026-12-11 · branch `playground` · follows [journey.md](journey.md) (the journey, the question draft, the data) and the [11/26 meeting](meeting-2026-11-26.md).

This file is what the builder builds. Every number here is a CSS px value unless it says otherwise. Where this spec and journey.md differ, the difference is listed in §0.3 with its reason. If a screen needs something this file doesn't say, ask; don't guess.

Read first: the `resonance-ui` skill, `designs/DESIGN.md`, `.claude/rules/layout.md`, `.claude/rules/design-system.md`, `.claude/rules/copy.md`.

---

## 0. Ground rules for every screen

### 0.1 Feel

- **One quiet tap.** Options are rows of words, not radio buttons, not chips, not a form. No "submit", no progress bar, no step counter beyond 「第 2 題，共 6 題」, and no streaks, badges, confetti or celebration copy.
- **Skip is an option like the others.** It has the same row, size, ink and target as an answer, and it leads to the same amount of content.
- **Proportions are calm.** Each one is a short hand-drawn pen line with a dot, the same mark as the feed's end (`FeedEnd` in `home/page.tsx`), plus a number. There are no filled bars, no colours per option and no ranking order (options stay in the file's order whatever their counts).
- **No AI words on screen**: no "why recommended", no tags on cards, no generated text anywhere.

### 0.2 Widths (the web's own breakpoints, which the reused primitives already follow)

| Name | Width | Why this edge |
| --- | --- | --- |
| **Phone** | ≤ 640 | `StoryCard` turns into full-bleed bands and `CardLinkGrid` into one column at 640. The brief's "≤ 600" falls inside this |
| **Tablet** | 641–1023 | `CardLinkGrid` has 2 columns (framed cards) |
| **Desktop** | ≥ 1024 | `CardLinkGrid` has 3 columns |

The header's own phone switch stays at 720 (`AppHeader.module.css`). Only the marker (§1) touches the header, and it looks the same at every width.

Page margin: `--page-pad-x` (`clamp(20px, 4vw, 48px)`). Reading column: `--measure` (680). Wide page: `--page-max-w-wide` (1200).

### 0.3 Where this spec departs from journey.md, and why

1. **Tapping a result row doesn't change your answer.** The journey has both "tap another option on the results page to change it" (step 2) and "tap another option's row to jump to its stories" (step 3), which collide on the same row. Here a result row takes you to that option's stories (one tap to the other side, as 方方 wanted), and changing your answer is the explicit 「換一個答案」 (§4.6). The 10-minute overwrite stays a server rule.
2. **On `/questions`, the list comes before 「給你的故事」.** The list is six short rows, the page's index. Six cards above it would push it off a phone's first screen.
3. **The "測試版" marker sits in the header row, never on the bar's pen line** (the critique's Must 1: a pill hanging under the fixed bar would float over every page's content and break the wave). From 721 it is a pill 12 after the wordmark; on a phone a small badge on the wordmark's top end (§1, the owner's call 2 taken at the critique's default).
4. **The playground's strings are not in `src/messages/*.json`.** `scripts/apps/l10n.ts` turns every key there into app strings, and CI fails on a diff (zero-exception rule 11). They live in `src/lib/playground/messages/{zh-TW,en}.json`, which `src/i18n/request.ts` merges in as the `playground` namespace only when the flag is on (§9).
5. **The publish step's line is a switch.** Its off state writes no link, so the card is a plain card (§7.2).
6. **A signed-in reader's answers live on the server only, never in `localStorage`.** Only a signed-out reader's are kept on the device, and they leave it the moment they are claimed at sign-in, so a second person signing in on the same device never inherits someone else's answers.
7. **One left edge on `/questions/[id]` and `/questions`** (the critique's Must 2): the head, the rows and the answer block start at the wide page's content start, as the stories below do, capped at 680 — nothing is centred in a 680 column. From 720 the question page's top splits like the home card (§2.3).
8. **The home band counts as shown once it has been in view for a second**, answered or not (the owner's call 1, taken at the critique's default: 「首頁一天最多出一題」).

**Built:** §1–§10. The card page line (§6) and the writer's line and publish link (§7) came second (2026-12-12), on the card-link routes (`PUT/DELETE/GET /api/playground/card-links/{cardId}`). What they settled where this spec was silent is written into §6 and §7 as "As built".

---

## 1. The "測試版" marker (every page that wears `AppHeader`)

- **What**: `TagPill size="sm" outlined`, words 「測試版」 / `Playground`, fill `var(--button-tonal)`, words `var(--button-on-tonal)`, the outline at its default (the tag stroke). It is a `Link` to `/questions` (`components/playground/PlaygroundMarker`).
- **Where (from 721)**: in the header row, 12 after the wordmark (the row's gap 20 pulled back 8), its end margin `auto` taking the row's free room so the account keeps the row's end. Hit box 44 × 44 around the ~20-tall pill. Nothing hangs on the bar's line, nothing floats over the page.
- **Where (≤ 720)**: a small badge (9px words, weight 700, the same tonal fill and ink, padding 1 · 5, fully round) on the wordmark's top end, `top: -9px; inset-inline-end: -10px`, inside the wordmark's own link, like the bell's count badge: no width, over nothing. It is seen, not read (`aria-hidden`); the menu's 「題目」 row (§1.1) is the way to the questions on a phone.
- **Not there**: pages with their own bar (the writer's `HeaderBar`, a settings detail's phone bar, an open thread on a phone). Those all have another way back to `/questions` through the home band or the hamburger menu (§1.1).
- **Flag off**: not rendered (the component returns `null` before any hook that would differ).
- **a11y**: accessible name 「測試版：看全部題目」 / `Playground: see all questions`.

### 1.1 The phone menu

`AppMobileNavModal` gets one more row after 共振場 for everyone, signed in or not: 「題目」 / `Questions` → `/questions`. It appears only with the flag on. No icon: the menu's rows carry none (the critique's Could about `note` vs `document` is moot).

---

## 2. The home band (entry A): `/home`, the question of the day

### 2.1 When it shows

Show the band when the flag is on, the reader has a question due today (journey §3 A, §7: an unanswered one in file order, or after all six the oldest one answered ≥ 30 days ago), and `resonance:playground:homeBandDay` isn't today's date. `homeBandDay` is set to today once the band has been at least half in view for 1 s, and on any answer or skip in it (§0.3 item 8): someone who scrolls past it meets it again tomorrow, not on every open today.

Which question is due comes from `GET /api/playground/questions` when signed in, and from `localStorage` when signed out.

**It never pushes the feed down under the reader.** If the answer arrives before the feed's first cards are shown, the band renders above them. If it arrives later while `scrollY ≤ 4`, the band opens in place: its height goes from 0 to auto over 220 ms ease-out (`grid-template-rows: 0fr → 1fr`), and under reduced motion it is simply there. If it arrives later and the reader has scrolled, it isn't shown on this visit. There is no skeleton for the band.

When the band is shown, `CardLinkGrid` gets `seamTop={false}`, so the first card band draws its own top rule under the question band.

### 2.2 Phone (≤ 640): a band

An aside on a feed of bands is a band (layout.md):

- Full bleed: `margin: 0 calc(-1 * var(--page-pad-x))`. Its paper is `var(--bubble-theirs)` with `GrainOverlay` at `STORY_GRAIN.band` (0.045). It is the first band under the bar, so its paper runs up under the bar's wave the way `StoryCard`'s `isFirst` does, with no rule of its own on top.
- Padding and top: as the first `StoryCard` band (the critique's Should 2): `margin-top: -14px; padding: calc(32px + 14px) var(--page-pad-x) 20px`, so the eyebrow stands 32 under the wave where every first band's cover does. Measured at 390 × 844 (zh-TW, question 2): about 420 tall, half the screen.
- Contents, top to bottom:
  1. **Eyebrow**: 「今天的一題」, or on a re-ask 「過了一陣子，還是這樣嗎？」. Body face, 12/1.4, weight 600, tracking 0.06em, `--color-text-muted`.
  2. 8 under it, **the question** as an `h2`: `--font-heading`, 20/1.4, weight 700, tracking 0.02em for CJK (none for Latin), `--color-text`.
  3. On a re-ask only, 6 under the question: 「上次你選了「{option}」· {when}」, 13/1.5, muted.
  4. 14 under that, **the option rows** (§2.4): four options, then skip.
  5. 12 under the rows, **「全部題目」**: a link (`Link` to `/questions`), 13/1.5, weight 600, `--button-on-tonal`, wearing the story link's pen wave under a pointer (`storyLinkWaveVars`, as `FeedMore` does). It sits at the start of the line. Hit box at least 44 tall (`padding-block: 12px`, pulled back with `margin-block: -12px`).
- The first `StoryCard` band follows directly, with its own top rule.

### 2.3 Tablet and desktop (≥ 641): a borderless card over the grid

An aside over a grid of cards is a borderless card (layout.md):

- Width: the grid's full width (the home page's column, `--page-max-w-wide` less the padding), at the page's existing top (`--app-header-h` + 28), with `margin-bottom: var(--feed-gap)` (24) to the cards.
- Shape: `HandDrawnBorder` **fill only** (no stroke), `R 22`, seed 7, the `StoryCard` desktop wobble parameters (`segmentsH [3,4]`, `segmentsV [2,3]`, `curve 0.55`, `cornerJitter 0.7`, `cornerOffset 4`, `mag min(w,h) × 0.025`). Fill `var(--bubble-theirs)`, with `ShapeGrain` at `STORY_GRAIN.paper` (0.2) and frequency 0.85. It measures before it draws (`useElementSize`, `null` until measured, `res-shape-fade-in`), and until then a CSS stand-in with `border-radius: 22px` and the same fill (skill rule 8/9).
- Padding: 28 on tablet, 32 on desktop.
- **641–719**: one column, the same order and gaps as the phone (§2.2), the question at 22/1.4.
- **720–1023** (the critique's Should 3: a landscape phone keeps its first screen): two columns, `minmax(0, 5fr) minmax(0, 7fr)`, gap 40. Left: the eyebrow, the question, the re-ask line, and 「全部題目」 pinned to the column's foot. Right: the rows.
- **≥ 1024** (the critique's Should 4): the card grid's own columns, `repeat(3, minmax(0, 1fr))`, gap 24 (`--feed-gap`): the question in column 1 (24/1.4), the rows over columns 2–3, so their edge falls near the second card's edge below.

### 2.4 The option rows (shared by the band and the question page in answer mode)

They are built on the banded-row language of 「選一段」 (`TapPassages`): `BandWash` + `bandHost` + `useBandPress`, with a `BandRule` between rows. Keys are `opt:{questionId}:{optionId}`, the skip row's key is `opt:{questionId}:skip`, and `bandsBelow(keys, BAND_END_KEY)` gives each row's bottom curve.

- **Element**: one `<button type="button">` per row inside a `<ul role="list">`, the whole list wrapped in `<div role="group" aria-labelledby={questionHeadingId}>`. No radio semantics: an arrow key must never answer.
- **Row box**: `min-height: 48` (選一段's, the critique's Should 1), `padding-block: 12` (the words carry it), `text-align: start`, `width: 100%`.
  - Phone: edge to edge, the words on the page margin. The row's box is `margin-inline: calc(-1 * var(--page-pad-x))` and its padding-inline is `var(--page-pad-x)`.
  - Inside the wide card, and in the question page's column on tablet/desktop: the box reaches 20 past the content on each side (`margin-inline: -20px; padding-inline: 20px`), and its wash is cut with corners 16 (the wide band rule in design-system.md, Banded lists).
- **Words**: body face, 16/1.5 on a phone and 17/1.5 wider, `--color-text`, wrapped in full, never cut.
- **Between rows**: `BandRule`, clipped to the words' span (`clip-path: inset(0 <inline pad> 0 <inline pad>)`), as `TapPassages .rule` does.
- **The skip row** has the same box, size and ink. It stands 8 lower (`margin-top: 8px` on its `li`) and the rule above it is drawn too.
- **States**:
  - At rest: nothing drawn.
  - Fine-pointer hover: 6 % (band host).
  - Press: 12 % from 80 ms (`useBandPress`).
  - **Chosen**: holds `data-band-pressed` (12 %) alone. The words keep their weight (the critique's Must 4: 600 is wider in DM Sans and would rewrap a row at the moment of the tap). There is no check glyph (round 35, the owner removed it from 選一段).
  - Focus-visible: `outline: 2px solid var(--color-terracotta); outline-offset: -4px; border-radius: 12px`.
- **On a tap**:
  1. The row takes the chosen state at once and every row takes `aria-disabled` (one answer per open).
  2. The answer is written right away: with `PUT /api/playground/answers/{qid}` when signed in, on the device when signed out (§0.3 item 6).
  3. After **300 ms** (`PASSAGE_CHOSEN_MS`, 0 under reduced motion): in the band, navigate to `/questions/{qid}?from=home` (the page opens in results mode, §4.3); on the question page, switch to results mode in place.
  4. If the PUT fails: the toast 「沒記下來，再點一次」, the rows go back to answer mode, and the local answer is removed.
  5. `homeBandDay` is set to today on any answer or skip made in the band.

### 2.5 Band a11y

- The band is a `<section aria-labelledby={questionHeadingId}>`, its `h2` the question. The home page's own `h1` stays the screen-reader-only 共振場.
- The tab order is the rows (four, then skip), then 「全部題目」.

---

## 3. `/questions`: the list (and 給你的故事)

`src/app/[locale]/(app)/questions/page.tsx`. `notFound()` when the flag is off.

### 3.1 Frame

`PageShell width="wide"`. Inside it, a centred column `max-width: var(--measure)` holds everything except 「給你的故事」's grid, which takes the wide page's full width.

### 3.2 Head

`PageTitle align="start"`:

- `eyebrow`: `TagPill size="sm" outlined` 「測試版」, the same face as the marker, but here not a link.
- Title: 「題目」 / `Questions`.
- `subtitle`: 「先回答一題，再看看跟你一樣、跟你不一樣的人怎麼寫」.

8 under the subtitle (the `PageTitle` margin is kept): 「這裡是給朋友試的新功能，題目還在改」, 14/1.6, `--color-text-muted`.

### 3.3 The list

The bell's banded list (`BandWash` rows, keys `q:{questionId}`), one row per question in file order.

- **Phone**: rows edge to edge, the content on the page margin.
- **Tablet/desktop**: in the 680 column, the band cut 20 past the content with corners 16.

Each row is a `Link` to `/questions/{id}` with `min-height: 64` and padding-block 12 (`BAND_ROW_PAD`). It is laid out as a three-column grid, `grid-template-columns: 28px minmax(0,1fr) 16px`, gap 12, items centred:

1. **Number**: `--font-heading`, 15/1, `--color-text-muted`, `font-variant-numeric: lining-nums tabular-nums`.
2. **Question**: body face, 16/1.45 (17 from 641), weight 600, `--color-text`. 4 under it, the status line (13/1.5, muted), only when there is something to say:
   - 「你上次選了「{option}」· {when}」 (`when` from `bellWhen`)
   - 「你先跳過了 · {when}」
   - nothing for an unanswered question
3. **Arrow**: `Icon arrow-right` size 16, `--color-text-muted`, opacity 0.6.

Between rows there is no visible rule at rest; the curves show only when pressed (the bell's list).

Under the list, 16 below, only when every question is answered: 「{total} 題都答過了，過一陣子再回來看看想法有沒有變」, 14/1.6, muted.

### 3.4 給你的故事 (signed in, at least one non-skip answer)

- 56 under the list (40 on a phone). An `h2` 「給你的故事」: `--font-heading`, 24/1.3 (20 on a phone), weight 700. 16 under it, `CardLinkGrid` with **6** cards (`GET /api/playground/for-you` returns up to 8; show the first 6).
  - Cards go in with `tags: []`; the adapter clears them, `StoryCard` is unchanged.
  - No `quoteFor`, no `renderCaption`.
- If fewer than 3 cards come back, the section isn't shown at all.
- While loading: `FeedSkeleton count={3}`.
- On a load error: the section is left out (a quiet page; the list still works).

### 3.5 Signed out

Statuses come from `localStorage`, there is no 給你的故事, and nothing tells the visitor to sign in on this page.

---

## 4. `/questions/[id]`: one question (entries A, B, C, D land here)

`src/app/[locale]/(app)/questions/[id]/page.tsx`. `notFound()` when the flag is off or the id is unknown.

The question, options and prompts come from the static file, so the page renders them on the server. Counts and stories come from `GET /api/playground/questions/{qid}` (SWR, client).

### 4.1 Frame and order

`PageShell width="wide"`. Top to bottom:

| # | Block | Width |
| --- | --- | --- |
| 1 | Head (eyebrow + question) | content start; ≥ 720 the left column |
| 2 | Option rows (answer mode) or result rows (results mode) | content start, ≤ 680; ≥ 720 the right column (≥ 1024 columns 2–3) |
| 3 | The answer block (§4.5), results mode only | under the rows |
| 4 | Your option's stories (§5.1); for a skipper, every option's preview (§5.3) | wide |
| 5 | The other options (§5.2) | wide |
| 6 | Signup mode only: the page foot with 「到首頁」 | 680 column |

Vertical gaps (phone in brackets):

- eyebrow → question: 10
- question → rows: 28 (24)
- rows → answer block: 20
- answer block → first story section: 64 (48)
- section → section: 64 (48)
- last section → page foot: 56 (40)

### 4.2 Head

- **Eyebrow** (12/1.4, weight 600, tracking 0.06em, muted):
  - 「第 {n} 題，共 {total} 題」
  - with `?from=signup`: 「先問你一題」 instead
- **Question**: the page's `h1`, `--font-heading`, `clamp(26px, 3.6vw, 34px)`, line-height 1.35, weight 700, tracking 0.02em for CJK, `--color-text`.

### 4.3 Answer mode

This is the state when there is no answer yet (signed in: none on the server; signed out: none in `localStorage`).

- The rows are as in §2.4.
- Above the rows there is no instruction line; the group's accessible name carries it (「選一個最像你的，或跳過」).
- **No stories are shown in answer mode.** The page ends after the rows, plus in signup mode the page foot. Seeing the stories is what a tap brings: the meeting's flow, and the reason a shared link shows the question first (journey entry C).
- Before the reader answers, the page prefetches `GET /api/playground/questions/{qid}`, so results mode opens complete.

### 4.4 Results mode (after a tap, or on arrival with an answer)

The rows stay where they were and become **result rows**. The words don't move: each row grows a second line under them.

**Result row:**

- Element: a `<button>` (the critique's Should 8: not a hash link, which would move focus and the URL). A tap scrolls smoothly (`'instant'` under reduced motion) to that option's section and expands it if it is collapsed (§5.2), then moves focus to the section's heading (`tabIndex={-1}`).
- Same box, bands and rules as §2.4. **Your own row** holds the chosen state (12 % ink, words 600); the others are at rest.
- Line 1: the words, plus at the row's end the share: 14/1.5, weight 600, `tabular-nums`, right-aligned in a slot of `min-width: 3.5em` that grows (gap 12; the critique's Should 7). It's `--color-text` on your row and `--color-text-muted` on the others. It is one of:
  - 「42%」
  - 「少數」 (fewer than 3)
  - empty (under the threshold: §4.4.1)
- Line 2: 6 under the words, **the proportion mark**, 8 tall:
  - SVG, `overflow: visible`, width = the share × track. Track = `min(320, row content width − 60)`.
  - Path: `penWave(len, seed = hash(optionId), 1.2, 4.5)`, stroke width `INK`, round caps.
  - Ink: your row `var(--link-wave)`; the others `var(--field-border-hover)` at `strokeOpacity 0.7` (FeedEnd's).
  - At its end a dot, `r 1.6`: `var(--color-terracotta)` on your row, `var(--field-border-hover)` on the others.
  - A share under 2 % still draws a 6-long stub so the dot has something to sit on. 「少數」 draws the dot alone, no line.
  - Under the threshold there is no line 2 at all.
- Line 3, **your row only, if there is an earlier answer**: 6 under line 2, 「上次你選了「{option}」· {when}」 or 「上次你先跳過 · {when}」, 13/1.5, muted.
- The skip row in results mode keeps its words 「先跳過，只想看看」. Its share slot shows the skip count instead of a percent (「12 人」 / `12 skipped`), muted, and it has no line 2. Tapping it scrolls to the top of block 4. If you skipped, it is your row (chosen state).

**Motion when switching to results** (no motion under `prefers-reduced-motion: reduce`):

1. Line 2's space opens: grid row `0fr → 1fr`, 220 ms ease-out, all rows together.
2. Then each mark draws with `stroke-dasharray`/`stroke-dashoffset` from 0 to its length over 600 ms `cubic-bezier(0.2, 0.7, 0.2, 1)`, row i starting 60 ms × i later. The dot appears (opacity 0 → 1, 120 ms) as its line ends, and the share text fades in (0 → 1, 200 ms) with the line.
3. Arriving already answered, the marks draw once on first paint of the counts (the same motion), never again on re-render.

**Numbers:**

- Shares are computed by the server with the largest-remainder method over the non-skip answers of the options that aren't 「少數」, so the shown ones never total over 100 — in steps of 5 % while fewer than 50 have answered (the critique's Should 5: at 10 answers one friend moves an exact share by 10 %).
- An option under 3 is sent as `few: true` with no number, and counts for nothing in the others' shares: shown over everyone, they summed to 100 and the one 「少數」 row was whatever they left (the flow test: 80 % · 少數 · 0 % · 0 % made 少數 20 %, two people).
- Under the 10-answer threshold no shares are sent at all.

#### 4.4.1 Count states (the line under the rows, in the answer block)

Exactly one of these shows, as the first line of the answer block:

| State | Line |
| --- | --- |
| 0 answers, signed in | 「你是第一個回答的人」 |
| 0 answers, signed out (their own answer is on the device and isn't counted) | 「還沒有其他人回答」 |
| 1 answer, signed in, and it is yours (an option) | 「你是第一個回答的人」 |
| 1–9 answers otherwise | 「目前 {n} 人回答，滿 10 人後會顯示比例」 |
| ≥ 10 | nothing here (the shares are on the rows) |
| a skip, 0 answers | nothing here |

How many skipped is said once, in the skip row's share slot (「{n} 人」); there is no skip line here (the UI review and the flow test: the same number twice, a few px apart, read like an error).

All count lines are 13/1.5, `--color-text-muted`, 6 apart.

### 4.5 The answer block (results mode, the 680 column)

In this order, each present only when its condition holds:

1. **The count lines** (§4.4.1).
2. **You skipped**: 「你先跳過了，每個選項的故事都在下面」 (13/1.5, muted).
3. **Signed out, answered**: 「你的回答只留在這台裝置，{signIn}後才會算進來」. `{signIn}` is a link to `/signin?next=<this page>` with the words 「登入」, in running text: `--button-on-tonal`, the pen wave under a pointer.
4. **Signed in, answered an option, not skipped**: the share switch row, 16 above it.
   - Grid `minmax(0,1fr) auto`, gap 16, align-items start.
   - Left: the label 「把我的故事也放在這裡」 (15/1.45, `--color-text`), and 4 under it the hint 「你公開具名的卡會出現在「{option}」底下，看到的人會知道你選了它」 (13/1.5, muted, its id the toggle's `describedBy`).
   - Right: `ToggleSwitch` (50×28), seed 71, `ariaLabel` = the label, default off. A change PATCHes optimistically; on failure the toggle goes back and the toast says 「沒存成，再試一次」 (`native.saveError`).
5. **The actions row**, 20 above it, left-aligned, gap 10:
   - `OrganicButton variant="tonal" size="sm"` 「換一個答案」
   - in signup mode also `OrganicButton variant="tonal" size="sm"` 「到首頁」 (a `Link` to `/home`)

### 4.6 Changing your answer (re-answer mode)

「換一個答案」 turns the result rows back into option rows in place: the reverse of §4.4's motion, line 2 closing over 220 ms with no draw. Your current option keeps the chosen state, and focus goes to it.

- **Under the rows**, 20 below, the foot (`display: flex; justify-content: space-between; align-items: center`):
  - Start: `OrganicButton variant="quiet" size="sm"` 「收回我的回答」, shown only when signed in with a server answer. Signed out, it reads the same and clears the local answer without asking.
  - End: `OrganicButton variant="tonal" size="sm"` 「不改了」, which goes back to results without writing.
- **A tap on a row** answers as in §2.4 (tapping your current option re-confirms it; the server records it as a new answer per its 10-minute rule), then results mode again.
- **「收回我的回答」** opens `ConfirmModal`:
  - Title: 「收回這題的回答？」
  - Body: 「這題的回答和之前的紀錄都會刪掉」
  - Verb `danger` 「收回」, way out 「再想想」
  - On confirm: `DELETE`, the page goes to answer mode, focus to the first row, and the toast 「已收回」.

### 4.7 Signup mode (`?from=signup`, entry B)

Everything as above, except:

- the eyebrow (§4.2)
- 「到首頁」 in the actions row
- a page foot after the last section: 56 above, centred, `OrganicButton variant="tonal" size="sm"` 「到首頁」. It is also there in answer mode, right under the rows (28 above), so a new person can leave without answering.

The skip row is the same size as every answer (§2.4).

### 4.8 Arriving from a card (entry D) or a shared link (entry C)

Same page and states. `?from=` only tags `source` on the first answer; it changes nothing on screen besides signup.

---

## 5. Stories (block 4 and 5)

All grids are `CardLinkGrid` on the wide page, with:

- cards passed with `tags: []`
- `seamTop={false}`
- no `quoteFor`, no `renderCaption`
- `eagerCovers` 0
- link, prefill and translation behaviour unchanged

Card colours are chosen per grid by `cardPalettes`, as everywhere.

### 5.1 Your option (block 4), `id="o-{optionId}"`

**Alignment rule for blocks 4 and 5:** every head, label and line sits at the wide page's content start (the grid's left edge; the page margin on a phone), never centred in the 680 column. Running text there (empty lines, the write block) is capped at `max-width: 680px`. Only blocks 1–3 sit in the centred 680 column.

- **Section head**:
  - Eyebrow 「你選的」 (12/1.4, weight 600, tracking 0.06em, muted)
  - 8 under it, an `h2`: the option's words, `--font-heading` 24/1.35 (20 on a phone), weight 700, `tabIndex={-1}`
- 28 under the head, **Layer 1 「跟你一樣的人」**:
  - Its label is body face 14/1.4, weight 600, `--color-text-muted`.
  - 12 under the label, the grid with the first 3 cards (`same`). Under the grid, 16 below, when `more`: `OrganicButton variant="tonal" size="sm"` 「看更多」, which loads `layer=same` pages of 6 and appends them (`enterFrom` set, the cards rise in as on the feed). The button shows its loader while loading and is removed when there is nothing more.
- 40 under layer 1, **Layer 2 「跟這個選項有關的故事」**: the same pattern with `layer=near`.
- 40 under layer 2, **the write block** (§5.4).

**Empty and low-data states** (journey §10):

| State | What shows |
| --- | --- |
| Layer 1 empty | Layer 1's label and line are left out (the critique's Must 3: read first, then write). Layer 2 shows as usual, and the write block stays last, with 「還沒有人把故事放在這裡，你可以是第一個」 (14/1.6, muted) 12 above its prompt |
| Layer 2 empty (nothing above τ, or the card index isn't ready) | Layer 2 (label included) is left out. Nothing pads it |
| Both empty, and every other option empty too | Block 4 shows its head and the write block with its empty line. Then, 40 below, 「這一題還沒有故事」 (14/1.6, muted) and `OrganicButton variant="tonal" size="sm"` 「去首頁看看」 (`Link` `/home`), 12 apart. Block 5 is left out |

### 5.2 The other options (block 5)

- **Head**: an `h2` 「其他選項」, `--font-heading` 22/1.35 (20 on a phone), weight 700, then 24 under it the first option.
- **Each option**, in file order without yours, as a `<section id="o-{optionId}">`:
  - An `h3` with the option's words: body face 17/1.45, weight 600, `--color-text`, `tabIndex={-1}`. On the same line at its end, its share in the result row's style (14/600, muted). It is omitted under the threshold.
  - 12 under it, **a preview of one grid row**: 1 card on a phone (a band is ~460 tall; the critique's Should 6), 2 on a tablet, 3 on a desktop (`useFeedColumns`). Layer 1's cards first, then layer 2's, deduped, no layer labels.
  - 12 under it, `OrganicButton variant="tonal" size="sm"` 「看更多」. It **expands the section in place** into the two labelled layers exactly as §5.1 shows them (3 each, then their own 「看更多」 pages), with no write block. The section keeps its place; nothing scrolls. The expanded state is held per option for the visit, and a tap on that option's result row expands it too.
  - 40 between options.
- **An option with no stories** keeps its `h3` and shows 「這個選項還沒有故事」 (14/1.6, muted), with no button.

### 5.3 You skipped

Block 4 is replaced by block 5 with:

- the head 「每個選項」 instead of 「其他選項」
- all four options, each a preview with 「看更多」 (§5.2)

There is no write block in previews. An expanded option's section ends with its write block (§5.4), so a skipper can still write from any option. Every option gets exactly the same preview size ("跳過的人每個選項都一樣多").

### 5.4 The write block

- At the content start, `max-width: 680px`.
- **The option's prompt** (引子): `--font-story-serif`, 19/1.6 (18 on a phone), `--color-text`, the CJK tracking `0.03em` for zh-TW, no quotation marks.
- 16 under it, `OrganicButton variant="solid" size="sm"` with `<Icon name="pen" size={16} />` and 「寫下你的」. It is a `Link` to `/write?question={qid}&option={optionId}`. Signed out, the same link: middleware sends them to sign in and back.
- This is the only `solid` button on the page: writing is the page's verb.

### 5.5 Loading and errors

- **Loading**, counts not here yet: result rows show line 1 without shares and no line 2. When the counts arrive, §4.4's motion plays. Stories still loading: block 4's head (你選的 and the option) and the 「跟你一樣的人」 label with `FeedSkeleton count={3}` under it, then block 5's head and each other option's h3 with one row of skeleton (`count={cols}`) — the heads are known from the questions file, so nothing jumps when the data comes.
- **Load error** (`GET` failed): in place of blocks 4–5, `LoadError` with `onRetry` = SWR `mutate()`, 40 under the answer block, centred. The rows and the answer itself still work: the answer is written separately.

---

## 6. The card page line (entry D)

`src/app/[locale]/(app)/card/[slug]/CardDetailClient.tsx`, client read.

The line shows when the flag is on and the card has a `playgroundCardLinks` row that is listable (public, named, published, not trashed, not unlisted, no block between reader and author; the server decides). An author sees it on their own private card too.

- **Place**: right above the `h1.story-title`, inside the article column, with `margin: 0 0 12px`. With a cover, it sits under the cover's `--story-cover-gap`, so the cover → line gap is the cover gap and line → title is 12.
- **Words**: 「回答「{question}」」. A `Link` to `/questions/{qid}`, body face 13/1.5, weight 600, `--button-on-tonal`, the pen wave under a pointer. The question is in quotes; the option is **not** shown (the reader sees the option on the question page if the author agreed).
- **The author's ⋯ menu** (`CardActionsMenu`) gains one plain row 「從這一題拿掉」 with the `minus` icon, shown when a link exists. It sends `DELETE /api/playground/card-links/{cardId}`, the line goes away, and the toast says 「已從這一題拿掉」. It isn't `danger` (it removes a link, not the card).

**As built** (`lib/playground/cardLine` `useCardQuestionLink`, `playground/CardQuestionLine`):

- One SWR read per card and viewer (`['playground:cardLine', cardId, uid]`), asked only with the flag on; it shows once the browser's read answers (the server's HTML never has it). Not over a card in its owner's trash.
- The words are a `PenLink` (13/1.5, 600, `--button-on-tonal`, the pen wave under a pointer, a 44 hit box that doesn't move the layout), in a `<p>` with `margin: 0 0 12px` right before the `h1`.
- `CardActionsMenu` takes `extraItems` (key, icon, words, what choosing does), laid before 刪除; the card page passes the one row only to the author while the line is there. The line goes at once; a refused DELETE puts it back and says `native.saveError`.

---

## 7. The writer (`/write?question=&option=`)

### 7.1 The writing step

`CardEditor`, flag on, valid params. Above the title block, in the place and spacing of the trashed line (`.trashed`: `margin: 0 0 clamp(20px, 3vw, 28px)`, flex, gap 8 · 12, align-items center):

- **Words**, `flex: 1 1 16em`, 14/1.5, `--color-text-muted`: 「從「{question}」寫起 · {option}」. With `option` absent (a skipper writing from the question): 「從「{question}」寫起」.
- **At the end**: `BareIconButton icon="close" iconSize={16} label="不從這一題寫"` (36 box, 44 under a coarse pointer). Pressing it:
  - the line folds (grid row 1fr → 0fr and opacity 1 → 0, 150 ms; removed at once under reduced motion)
  - the story's placeholder goes back to `write.storyPlaceholder`
  - `router.replace` drops both params
  - focus moves to the title
- **The story placeholder**: the option's prompt (引子), styled by `globals.css` as every placeholder is. The title placeholder doesn't change. Nothing is written into the title or the story.

**As built** (`lib/playground/writeFrom` `useWriteFrom`, `playground/QuestionLine`):

- The write page reads `question` / `option` (`writeFromParams`: only a question and option the file has; `option` absent is a skipper; an unknown option drops both) and hands them to `CardEditor` through `WriteWorkspace` (`writeFrom`). With the flag off nothing is read and `QuestionLine` isn't mounted, so no playground string loads.
- **Reloads**: the draft's first save swaps `/write?…` for `/write/{id}`, which no longer says the question, so from then on it is kept on this device under the draft's id (`localStorage` `resonance:playground:writeFrom` = `{ [cardId]: { questionId, optionId, off? } }`). Reopening that draft anywhere (a reload, the card box, the thought map's pane) shows the line and the prompt again. It is forgotten by the ✕ and once publishing (or 儲存 as a 私人卡) has settled the link. Another device opening the draft sees a plain writer.
- The ✕ drops the params with `history.replaceState` (no navigation, so the editor isn't remounted) rather than `router.replace`.
- The prompt can change after the story's editor is made (the ✕), so `MarkdownEditor` reads its placeholder through a ref and redraws it with an empty transaction; the editor is never rebuilt.

### 7.2 The publish step

`PublishStep`, after group 4 (誰可以看見) and before the foot's rule, as its own group.

**When the chosen audience is public and named**:

- A row, grid `minmax(0,1fr) auto`, gap 16, align-items center.
- Left: 「這張卡會出現在「{option}」底下」, 13/1.5, muted, with `Icon note` 14 in `--color-terracotta` before it, gap 8 (the `.resonance` line's look).
- Right: `ToggleSwitch` seed 83, default **on**, `ariaLabel` = the words.
- On publish:
  - on → `PUT /api/playground/card-links/{cardId}` after the publish succeeds
  - off → nothing is written
  - a failed link write is silent apart from a console warning (the card is published, and the link is an extra)

**When it is anonymous or private**: the same line with no switch, its words 「匿名和私人的卡不會放在選項底下」. On publish the link is written (it is counted, never listed: journey §13).

**`option` absent**: no line at all; the link is written with `optionId: null`.

**As built** (`playground/PublishLink`, `PublishStep` `extra`):

- The line is the last thing in the step's fieldset (after 卡片類型 and the resonance line, before the foot's rule), so a publish on its way disables the switch with the rest.
- **連結的人** (named, but not public): no line, since neither line's words are true of it; the link is written (counted, never listed), as for anonymous and private.
- The switch's state is kept with the draft on this device (`off`), so it survives a reload of the step.
- The PUT is awaited after `publishCard` (and after the 私人卡's save) before the card page opens, so the page's own read finds the link; a failed write is a console warning only. Only a never-published card's step shows the line (an update of a live card has none).

---

## 8. Toasts (all through `useToast().show`)

| When | zh-TW | en |
| --- | --- | --- |
| An answer's PUT failed | 沒記下來，再點一次 | That didn't save, tap it again |
| Sign-in claimed device answers (n ≥ 1), shown once right after the claim | 你登入前的 {n} 個回答已經算進來了 | `{n, plural, one {Your answer from before you signed in is counted now} other {Your # answers from before you signed in are counted now}}` |
| Withdrew an answer | 已收回 | Taken back |
| Removed a card from its question | 已從這一題拿掉 | Removed from this question |
| The share switch failed | (`native.saveError`) 沒存成，再試一次 | (`native.saveError`) |

---

## 9. Copy (final strings)

Namespace `playground`, in `src/lib/playground/messages/zh-TW.json` and `en.json`, merged in `src/i18n/request.ts` only when `NEXT_PUBLIC_PLAYGROUND === '1'` (§0.3 item 4).

A test `src/lib/playground/messages.test.ts` applies `src/messages/punctuation.test.ts`'s rule to them: a sentence or fragment has no full stop in either language. The one exception is `withdraw.body` in en, a one-sentence confirm body that keeps its period (Apple style), listed in that test.

The questions' own words, options and prompts live in `src/lib/playground/questions.ts` (journey §9) and follow the same rule.

| Key | zh-TW | en |
| --- | --- | --- |
| `marker` | 測試版 | Playground |
| `markerLabel` | 測試版：看全部題目 | Playground: see all questions |
| `menuRow` | 題目 | Questions |
| `list.title` | 題目 | Questions |
| `list.subtitle` | 先回答一題，再看看跟你一樣、跟你不一樣的人怎麼寫 | Answer one question, then see how people like you, and unlike you, wrote about it |
| `list.friends` | 這裡是給朋友試的新功能，題目還在改 | A new feature we're trying with friends, and the questions are still changing |
| `list.answered` | 你上次選了「{option}」· {when} | Last time you chose “{option}” · {when} |
| `list.skipped` | 你先跳過了 · {when} | You skipped it · {when} |
| `list.allDone` | {total} 題都答過了，過一陣子再回來看看想法有沒有變 | You've answered all {total}, come back in a while to see if anything has changed |
| `list.forYou` | 給你的故事 | Stories for you |
| `home.eyebrow` | 今天的一題 | Today's question |
| `home.again` | 過了一陣子，還是這樣嗎？ | It's been a while. Still the same? |
| `home.all` | 全部題目 | All questions |
| `q.position` | 第 {n} 題，共 {total} 題 | Question {n} of {total} |
| `q.signupEyebrow` | 先問你一題 | One question first |
| `q.groupLabel` | 選一個最像你的，或跳過 | Pick the one most like you, or skip |
| `q.skip` | 先跳過，只想看看 | Skip, just looking |
| `q.goHome` | 到首頁 | Go to the home feed |
| `results.few` | 少數 | A few |
| `results.skipCount` | {n} 人 | {n} |
| `results.first` | 你是第一個回答的人 | You're the first to answer |
| `results.noneElse` | 還沒有其他人回答 | No one else has answered yet |
| `results.threshold` | 目前 {n} 人回答，滿 {min} 人後會顯示比例 | {n, plural, one {# person has answered} other {# people have answered}} so far, shares show from {min} |
| `results.youSkipped` | 你先跳過了，每個選項的故事都在下面 | You skipped it, every option's stories are below |
| `results.deviceOnly` | 你的回答只留在這台裝置，`<signIn>`登入`</signIn>`後才會算進來 | Your answer stays on this device until you `<signIn>`sign in`</signIn>` |
| `results.previous` | 上次你選了「{option}」· {when} | Last time you chose “{option}” · {when} |
| `results.previousSkipped` | 上次你先跳過 · {when} | Last time you skipped · {when} |
| `results.rowLabel` | {option}，{share} | {option}, {share} |
| `results.rowLabelMine` | {option}，{share}，你的回答 | {option}, {share}, your answer |
| `results.share` | 把我的故事也放在這裡 | Put my stories here too |
| `results.shareHint` | 你公開具名的卡會出現在「{option}」底下，看到的人會知道你選了它 | Your public cards under your name will show under “{option}”, so readers will know you chose it |
| `results.change` | 換一個答案 | Change my answer |
| `results.keep` | 不改了 | Keep it |
| `results.withdraw` | 收回我的回答 | Take back my answer |
| `withdraw.title` | 收回這題的回答？ | Take back your answer? |
| `withdraw.body` | 這題的回答和之前的紀錄都會刪掉 | Your answer to this question and its history will be deleted. |
| `withdraw.confirm` | 收回 | Take back |
| `withdraw.cancel` | 再想想 | Not now |
| `live.answered` | 已記下「{option}」 | Saved “{option}” |
| `live.skipped` | 已跳過 | Skipped |
| `stories.yourChoice` | 你選的 | Your choice |
| `stories.same` | 跟你一樣的人 | People like you |
| `stories.near` | 跟這個選項有關的故事 | Stories close to this one |
| `stories.others` | 其他選項 | The other options |
| `stories.every` | 每個選項 | Every option |
| `stories.more` | 看更多 | See more |
| `stories.emptySame` | 還沒有人把故事放在這裡，你可以是第一個 | No one has put a story here yet, yours could be the first |
| `stories.emptyOption` | 這個選項還沒有故事 | No stories for this option yet |
| `stories.emptyAll` | 這一題還沒有故事 | No stories for this question yet |
| `stories.goHome` | 去首頁看看 | Look around the home feed |
| `write.cta` | 寫下你的 | Write yours |
| `write.line` | 從「{question}」寫起 · {option} | From “{question}” · {option} |
| `write.lineQuestion` | 從「{question}」寫起 | From “{question}” |
| `write.remove` | 不從這一題寫 | Don't write from this question |
| `publish.link` | 這張卡會出現在「{option}」底下 | This card will show under “{option}” |
| `publish.notListed` | 匿名和私人的卡不會放在選項底下 | Anonymous and private cards aren't placed under an option |
| `card.answering` | 回答「{question}」 | In answer to “{question}” |
| `card.removeLink` | 從這一題拿掉 | Remove from this question |
| `toast.answerFailed` | 沒記下來，再點一次 | That didn't save, tap it again |
| `toast.claimed` | 你登入前的 {n} 個回答已經算進來了 | (plural, §8) |
| `toast.withdrawn` | 已收回 | Taken back |
| `toast.linkRemoved` | 已從這一題拿掉 | Removed from this question |

Notes on the copy:

- 「共振」 never appears in these strings (copy.md: 共振 is the tap alone).
- `{when}` is `bellWhen(at, now, locale, justNow)` with the bell's 「剛剛」 key.
- `home.again` keeps its ？ (copy.md: ？！… stay). In en it is two sentences, so both keep their stops.
- `{share}` in the aria labels is 「42%」, 「少數」 / `A few`, or empty, in which case the label drops its trailing separator.

---

## 10. Keyboard, focus and screen readers

- **Option rows**: buttons in tab order, Enter/Space answers. After the 300 ms hold, results mode keeps focus on the same row's link (the element is swapped; focus moves to the new `<a>` of the chosen row). A polite live region (one per page, visually hidden) says `live.answered` or `live.skipped`, then on the counts' arrival the chosen row's `rowLabelMine`.
- **Result rows**: links whose accessible name is `rowLabel` / `rowLabelMine`. The marks and dots are `aria-hidden`.
- **Re-answer mode**: focus goes to the current option's row. 「不改了」 returns focus to 「換一個答案」.
- **Section headings** (`h2`/`h3` with `tabIndex={-1}`) take focus after a row's jump, with `scroll-margin-top: calc(var(--app-header-h) + 16px)`.
- **ToggleSwitch**: `role="switch"`, named by its label, described by its hint.
- **The marker**: a link, in tab order right after the header row's last control.
- **Headings outline**:
  - `/questions`: h1 題目 → h2 給你的故事
  - `/questions/[id]`: h1 the question → h2 your option (or 每個選項) → h2 其他選項 → h3 each other option
  - The home band: h2 inside the sr-only h1 共振場
- **Contrast**: every word is `--color-text`, `--color-text-muted` or `--button-on-tonal` on cream, `--bubble-theirs` or a 12 % ink wash (all ≥ 4.5:1 by `contrast.test.ts`'s existing pairs). The terracotta appears only as the dot and the mark (non-text).
- **Reduced motion**: no line draw, no height animation, no card rise, instant scroll, a 0 ms hold after a tap.

---

## 11. Files to reuse (and the few new ones)

| Need | Reuse |
| --- | --- |
| Page frame, title | `molecules/PageShell` (`PageShell`, `PageTitle`) |
| Rows, their wash, rules, press | `atoms/BandWash` (`BandWash`, `BandRule`, `bandHost`, `useBandPress`), `lib/design/listBands` (`bandsBelow`, `BAND_END_KEY`) |
| The 300 ms hold | `molecules/CardDetail/tapMotion` (`PASSAGE_CHOSEN_MS`) |
| Proportion mark | `lib/design/wavyPath` (`penWave`), `lib/design/strokes` (`INK`) |
| Story grids | `molecules/CardLinkGrid` (+ `useFeedColumns`), `atoms/CardSkeleton` (`FeedSkeleton`) |
| Buttons | `atoms/OrganicButton` (`solid`, `tonal`, `quiet`, `danger` through `ConfirmModal`) |
| Switch | `atoms/ToggleSwitch` |
| Confirm | `molecules/ConfirmModal` |
| Marker, eyebrow pill | `atoms/TagPill` |
| ✕ in the writer | `atoms/BareIconButton` |
| Borderless card | `atoms/HandDrawnBorder`, `atoms/ShapeGrain`, `lib/hooks/useElementSize`, `lib/design/grain` (`STORY_GRAIN`) |
| Phone band grain | `atoms/GrainOverlay` |
| Links' pen wave | `lib/design/storyLinkWave`, `lib/design/useAppearance` (`useLinkWaveInk`) |
| Relative time | `sections/AppHeader/bellTime` (`bellWhen`) |
| Errors, toasts | `molecules/LoadError`, `providers/ToastProvider` |
| Icons | `note`, `pen`, `arrow-right`, `close`, `minus` (all registered; no new icon) |

New (all under `src/components/playground/` or `src/lib/playground/`, each with its CSS module):

- `QuestionBand`: home, §2
- `OptionRows`: answer mode, re-answer mode and result rows, §2.4 / §4.4 / §4.6
- `ProportionMark`: §4.4 line 2
- `AnswerBlock`: §4.5
- `OptionStories`: §5.1 / §5.2 layers
- `WriteFromOption`: §5.4
- `PlaygroundMarker`: §1
- `QuestionLine`: writer §7.1
- `PublishLink`: §7.2
- `CardQuestionLine`: §6

Shared files touched by a few lines each, all behind the flag:

- `AppHeader`, `AppMobileNavModal`
- `home/page.tsx` (the band and `seamTop`)
- `CardEditor`, `PublishStep` (an `extra` slot), `MarkdownEditor` (a placeholder that may change), `WriteWorkspace` and `write/page.tsx` (the params passed through)
- `CardDetailClient`, `CardActionsMenu` (an `extraItems` list)
- `src/i18n/request.ts`

No other shared component changes: `StoryCard` and `CardLinkGrid` are unchanged, and tags are cleared in the playground's adapter.

The design ratchets apply as everywhere: no inline style for design values (only layout values like `--enter-delay` or grid templates), no numeric `strokeWidth`, no shadows, no flat 1 px borders, no per-component `::placeholder`, and palette tokens only. The `ui-rules` hook's tests must stay green.

---

## 12. Verification the builder owes (zero-exception rule 1)

- **Both widths in the preview**, plus tablet:
  - 390 × 844 (phone)
  - 820 × 1180 (tablet, upright)
  - 1440 × 900 (desktop)
- **Every state on each width**:
  - home band (new, re-ask; band and card form)
  - `/questions` signed out and in (with and without 給你的故事)
  - a question in answer mode, results mode at 0 / 7 / ≥ 10 answers with a 「少數」 row, skipped, re-answer, signup mode
  - the empty states of §5.1
  - the writer line and publish line
  - the card line
  - dark mode on one of each
- **Release screenshots**: new screens join `SCREENS` in `scripts/visual/screens.ts` only if the owner wants the playground in the release run. It is off in production, so this round captures them by hand in the preview and doesn't add them to `SCREENS`. Say so in the commit; a `Visual:` trailer names the shared screens touched (`home`, `card`, `write`), which must look unchanged with the flag off.

---

## 13. Not built in this round

- Native apps (iOS, Android, Mac): nothing changes there, and `/api/v1` is untouched.
- User-submitted questions, a daily new question, AI-written anything on screen, "why recommended" reasons, tags on the playground's cards.
- 「立體的人」 (a person's stories as a graph).
- Streaks, badges, completion rates, progress bars, a "you've done 3 of 6" screen.
- A share image or share menu for a question page (the browser's own share/copy of the URL is enough for friends).
- Showing *who* picked an option beyond their opted-in cards; any list of people or faces under an option.
- Counts in any ranking; answers feeding `readerSignals` or the production recommendations.
- A separate onboarding screen; the signup entry is the question page itself.
- Editing questions in an admin UI: the team edits `src/lib/playground/questions.ts` (DRAFT).
- Push notifications or e-mails about questions.
- Release screenshots in `SCREENS` and Maestro flows (the feature is web-only and off in production).
