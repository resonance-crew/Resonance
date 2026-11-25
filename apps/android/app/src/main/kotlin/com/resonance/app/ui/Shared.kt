package com.resonance.app.ui

import com.resonance.api.models.SummaryTranslation
import com.resonance.kit.story.StoryTranslation
import com.resonance.design.CoverFraming
import com.resonance.design.avatarFill
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.withFrameNanos
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.ui.input.pointer.PointerIcon
import androidx.compose.ui.input.pointer.pointerHoverIcon
import com.resonance.design.BorderedStoryCard
import com.resonance.design.CardListLayout
import com.resonance.design.CardPalette
import com.resonance.design.GridBlockRows
import com.resonance.design.gridUnderBar
import com.resonance.design.LocalWindowLayout
import com.resonance.design.WindowLayout
import com.resonance.design.LayoutClass
import com.resonance.design.PullLoaderSize
import com.resonance.design.PullThreshold
import com.resonance.design.firstContentGap
import com.resonance.design.pullScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.unit.IntOffset
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.style.TextAlign
import android.view.View
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.resonance.api.models.Author
import com.resonance.api.models.FeedCard
import com.resonance.design.AppFonts
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.ui.graphics.Color
import com.resonance.design.LocalHeaderChrome
import com.resonance.design.brandBarHeight
import com.resonance.design.CssText
import com.resonance.design.HeaderEdgeHeight
import com.resonance.design.MiniStoryCard
import com.resonance.design.OklchColor
import com.resonance.design.OrganicBrandBar
import com.resonance.design.OrganicPageTitle
import com.resonance.design.SketchPullIndicator
import com.resonance.design.SketchPullPaper
import com.resonance.design.pulledDown
import com.resonance.design.rememberSketchPull
import com.resonance.design.sketchPull
import com.resonance.design.sketchPullAction
import com.resonance.design.StoryCard
import com.resonance.design.StoryCardContent
import com.resonance.design.cream
import com.resonance.design.generated.Tokens
import com.resonance.design.plainClickable
import com.resonance.kit.l10n.L10n
import com.resonance.kit.l10n.Strings
import com.resonance.kit.reading.RefreshFailure
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import androidx.compose.runtime.Stable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced

/**
 * Where a pushed page's own heading (the card's title, a person's name) ends below the top of the
 * list item holding it (px; null until measured), so a tablet's header can take the heading once it
 * has scrolled up under the bar ([com.resonance.design.scrolledUnderBar], round 5 part C). Measured
 * against the item itself, so the scroll that moves both never skews it.
 */
@Stable
internal class HeadingUnderBar {
    var bottom by mutableStateOf<Float?>(null)
        private set
    private var item: LayoutCoordinates? = null

    /** On the list item that holds the heading. */
    val onItem: Modifier = Modifier.onPlaced { item = it }

    /** On the heading. */
    val onHeading: Modifier = Modifier.onGloballyPositioned { heading ->
        val holder = item?.takeIf { it.isAttached } ?: return@onGloballyPositioned
        bottom = holder.localPositionOf(heading, Offset.Zero).y + heading.size.height
    }
}

/**
 * StoryCard's fields (lib/adapters/story.ts cardToStory); anonymous cards get
 * the dot byline — on their author's own shelves too, where the server names
 * them: the byline everyone sees is what marks one there (design note §13).
 * The recommender's reason is left out on purpose: the web never explains a
 * pick (home/page.tsx), so the card's margin-note slot stays empty everywhere.
 */
fun FeedCard.story(translated: SummaryTranslation? = null, translatedLang: String? = null): StoryCardContent {
    val a = author.takeUnless { anonymous }
    return StoryCardContent(
        id = id,
        title = translated?.title ?: title,
        excerpt = translated?.excerpt ?: excerpt,
        translatedLang = translatedLang.takeIf { translated != null },
        authorName = a?.handle ?: L10n.Card.anonymousAuthor,
        authorInitials = a?.initials ?: "·",
        authorImageUrl = a?.avatarUrl,
        avatarSeed = a?.avatarSeedValue() ?: ((id.firstOrNull()?.code ?: 7) * 31).toDouble(),
        readTime = L10n.App.readMinutes(readMinutes),
        tags = StoryTranslation.tags(tags, translated?.tags),
        imageUrl = imageUrl,
        imageThumbUrl = imageThumbUrl,
        imageLabel = imageLabel ?: title.take(24),
        accentHue = accentHue,
        reason = null,
        imageFrame = framing,
    )
}

/**
 * A feed card's content as the reader sees it (round 25 §F7): with 自動翻譯 on and the card not theirs, the title,
 * excerpt and tags an AI made for the interface's language when the server sent them — made once per card and setting, never
 * fetched, so nothing moves after the card is drawn.
 */
@Composable
internal fun rememberStory(card: FeedCard): StoryCardContent {
    val reader = LocalSummaryReader.current
    return remember(card, reader) {
        val t = StoryTranslation.summary(card, reader.language, reader.on, reader.viewerId)
        card.story(t, StoryTranslation.targetOf(reader.language))
    }
}

/** Where the card's cover is looked at (round 25 §G1, `imageFrame`), as the design draws it; null: centred. */
val FeedCard.framing: CoverFraming? get() = imageFrame?.let { CoverFraming.of(it.cx, it.cy, it.zoom, it.ar) }

/**
 * The colour family of each card of a list as it is shown (design note B3, CardPalette.palettes):
 * none shares one with the three before it, so neither neighbouring bands nor a grid's row or
 * column ever repeat one.
 */
fun cardFamilies(cards: List<FeedCard>): List<Int> = CardPalette.palettes(cards.map { it.accentHue })

/**
 * A card's place in its run, for a list shown as two: the [leading] cards that came on top of the
 * rest after the rest were on screen (the feed's late picks), then the rest. Its colour family
 * ([cardRunFamilies]), its shapes' seeds and its grid rows are worked out within its run, so the
 * cards that were already showing keep every one of them. One run when [leading] is 0 or all.
 */
internal fun runPosition(i: Int, leading: Int, size: Int): Int = if (leading in 1 until size && i >= leading) i - leading else i

/** The colour families of a list shown as two runs ([runPosition]): each run coloured as a list of its own. */
internal fun cardRunFamilies(cards: List<FeedCard>, leading: Int): List<Int> =
    if (leading in 1 until cards.size) cardFamilies(cards.subList(0, leading)) + cardFamilies(cards.subList(leading, cards.size))
    else cardFamilies(cards)

/** Where the card lives on the site (its slug, or its id before it had one). */
val FeedCard.routeKey: String get() = slug ?: id

/**
 * A 私人卡: never published, or published and kept private. Only its author reads one — and, read
 * only, whoever they shared it with in a message (api/v1/sharedCards).
 */
val FeedCard.keptPrivate: Boolean get() = publishedAt == null || visibility == FeedCard.Visibility.`private`

fun Author.avatarSeedValue(): Double = avatarSeed?.toDoubleOrNull() ?: ((initials.firstOrNull()?.code ?: 7) * 13).toDouble()

/** The web's `Number(avatarSeed) || fallback`: Messages draw a missing or zero seed as their own fixed one (5 in the list, 3 in a thread). */
fun seedOr(avatarSeed: String?, fallback: Double): Double = avatarSeed?.toDoubleOrNull()?.takeIf { it != 0.0 && it.isFinite() } ?: fallback
/** The author's avatar colour as the screen's scheme draws it. */
@androidx.compose.runtime.Composable @androidx.compose.runtime.ReadOnlyComposable
fun Author.accent() = avatarFill(accentColor)

/** "Oct 10, 2026" / "2026年10月10日" in the interface language (the web's publishedDate). */
fun mediumDate(iso: String?): String? = iso?.let {
    runCatching { OffsetDateTime.parse(it).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Strings.language.locale)) }.getOrNull()
}

/**
 * Cards as the web lists them on a phone: full-bleed bands, each opening its page (a plain link —
 * no press chrome), which draws the card as the list had it while it reads the rest.
 */
fun LazyListScope.storyCards(
    cards: List<FeedCard>,
    open: (Route) -> Unit,
    onLast: (() -> Unit)? = null,
    firstUnderBar: Boolean = false,
    layout: CardListLayout = CardListLayout.Phone,
    /** How many of the first cards came on top of the others once those showed (the feed's late picks): a run of their own. */
    leading: Int = 0,
    /** Keeps the items' keys apart from another list's in the same page (a card page's resonances and related cards). */
    keyPrefix: String = "",
    /** The cards a tap of the feed's 「顯示更多」 just brought in: they rise into place ([CardEntrance]). */
    entering: CardEntrance? = null,
) {
    if (layout.isGrid) return borderedCards(cards, open, onLast, firstUnderBar, layout, keyPrefix = keyPrefix, leading = leading, entering = entering)
    // No card wears the family of any of the three before it (design note B3), over the list as shown — each run as its own.
    val palettes = cardRunFamilies(cards, leading)
    itemsIndexed(cards, key = { _, c -> keyPrefix + c.id }, contentType = { _, _ -> "storyCard" }) { i, card ->
        // Mapped once per card (its strings and accent), not on every recomposition of the list.
        val content = rememberStory(card)
        StoryCard(
            content, runPosition(i, leading, cards.size), i == cards.lastIndex,
            Modifier.entering(entering, i).plainClickable { open(Route.Card(card.routeKey, card)) }.pointerHoverIcon(PointerIcon.Hand),
            isFirst = firstUnderBar && i == 0, inset = layout.inset, palette = palettes[i],
        )
        if (i == cards.lastIndex) onLast?.invoke()
    }
}

/**
 * An expanded window's cards (design note §10): the web desktop's bordered cards in columns,
 * row-major — card i in column i mod n, each column stacking its own cards (CardLinkGrid) —
 * [GridBlockRows] rows to a block of the lazy list, so a long feed still composes as it scrolls.
 * Cards that came on top of the others once those showed ([leading]: the feed's late picks) are
 * blocked apart, so the others keep their rows and their blocks' keys — the list keeps the block
 * being read in place, the new ones above it.
 */
internal fun LazyListScope.borderedCards(
    cards: List<FeedCard>,
    open: (Route) -> Unit,
    onLast: (() -> Unit)?,
    firstUnderBar: Boolean,
    layout: CardListLayout,
    /** Where a card leads (its page; a draft, its writer). */
    tap: (FeedCard) -> Route = { Route.Card(it.routeKey, it) },
    /** Keeps the blocks' keys apart from another grid's in the same list (a card page's lists). */
    keyPrefix: String = "",
    /** Laid over a card's top-end corner (the owner's ⋯ on their shelves). */
    overlay: (@Composable BoxScope.(FeedCard, Int) -> Unit)? = null,
    /** Under each card (the trash shelf's where-from and when). */
    caption: (@Composable (FeedCard) -> Unit)? = null,
    /** How many of the first cards came on top of the others once those showed: a run of blocks of their own. */
    leading: Int = 0,
    /** The cards a tap of the feed's 「顯示更多」 just brought in: they rise into place ([CardEntrance]). */
    entering: CardEntrance? = null,
) {
    val n = layout.columns
    val blocks = gridBlocks(cards.size, n * GridBlockRows, leading)
    // The same families as the list read top to bottom (each run as its own): row-major, so none shares one with the cards beside or above it.
    val palettes = cardRunFamilies(cards, leading)
    itemsIndexed(blocks, key = { _, block -> "${keyPrefix}grid:${block.key}:${cards[block.indices.first()].id}" }, contentType = { _, _ -> "cardGrid" }) { b, block ->
        val gap = Tokens.FeedGap.dp
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = layout.gridInset)
                .padding(top = if (b == 0) (if (firstUnderBar) LocalWindowLayout.current.gridUnderBar else 0.dp) else gap),
            horizontalArrangement = Arrangement.spacedBy(gap),
        ) {
            for (c in 0 until n) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(gap)) {
                    for ((m, i) in block.indices.withIndex()) if (m % n == c) {
                        val card = cards[i]
                        Column(Modifier.entering(entering, i)) {
                            Box {
                                BorderedStoryCard(rememberStory(card), runPosition(i, leading, cards.size), Modifier.plainClickable { open(tap(card)) }, palette = palettes[i])
                                overlay?.invoke(this, card, i)
                            }
                            caption?.invoke(card)
                        }
                    }
                }
            }
        }
        if (b == blocks.lastIndex) onLast?.invoke()
    }
}

/**
 * The cards a tap of the home feed's 「顯示更多」 brought in (round 19, the web's CardLinkGrid
 * `enterFrom`): from the list's card [from] on, each rises 18 dp into place as its ink comes up,
 * 460 ms on cubic-bezier(0.2, 0.7, 0.2, 1), [EnterStaggerMs] after the one before it (none waiting
 * more than [EnterMaxDelayMs]). Timed from [startedAt] ([System.nanoTime], when they came in), so a
 * card composed later — scrolled to, or the list laid out again — is drawn where the entrance is by
 * then: still, once it is over. Cards before [from] never move.
 */
@Immutable
class CardEntrance(val from: Int, val startedAt: Long = System.nanoTime())

private const val EnterStaggerMs = 70L
private const val EnterMaxDelayMs = 420L
private const val EnterDurationMs = 460f
private val EnterEasing = CubicBezierEasing(0.2f, 0.7f, 0.2f, 1f)
private val EnterRise = 18.dp

/** Card [index]'s part of [entrance] (nothing for a card before it, or none). */
@Composable
internal fun Modifier.entering(entrance: CardEntrance?, index: Int): Modifier {
    if (entrance == null || index < entrance.from) return this
    val delay = minOf((index - entrance.from) * EnterStaggerMs, EnterMaxDelayMs)
    fun at(now: Long) = (((now - entrance.startedAt) / 1_000_000f - delay) / EnterDurationMs).coerceIn(0f, 1f)
    val progress = remember(entrance) { mutableFloatStateOf(at(System.nanoTime())) }
    LaunchedEffect(entrance) {
        while (progress.floatValue < 1f) withFrameNanos { progress.floatValue = at(System.nanoTime()) }
    }
    val rise = with(LocalDensity.current) { EnterRise.toPx() }
    // Read in the layer alone: the entrance redraws the card, never composes it again.
    return graphicsLayer {
        val e = EnterEasing.transform(progress.floatValue)
        alpha = e
        translationY = (1f - e) * rise
    }
}

/** A block of a card grid: the cards' indices in the list, and its key within the list (`$b`, or `lead$b` for the leading run's). */
internal class GridBlock(val key: String, val indices: List<Int>)

/**
 * A grid of [size] cards in blocks of [perBlock], the [leading] ones (when some, not all) blocked
 * apart from the rest: the rest's blocks — their cards and keys — are exactly what they were
 * without the leading run.
 */
internal fun gridBlocks(size: Int, perBlock: Int, leading: Int = 0): List<GridBlock> {
    fun run(range: IntRange, tag: String) = range.toList().chunked(perBlock).mapIndexed { b, indices -> GridBlock("$tag$b", indices) }
    return if (leading in 1 until size) run(0 until leading, "lead") + run(leading until size, "") else run(0 until size, "")
}

/**
 * A refresh by hand that brought nothing back, said quietly over what stayed on screen (never the
 * page's load error): a muted line, centred, tucked under the heading above it, gone with the next
 * answer — iOS's RefreshNote. TalkBack hears it from [announce], wherever the list is scrolled.
 */
fun LazyListScope.refreshNote(failure: RefreshFailure?, underBar: Boolean = false) {
    if (failure == null) return
    item(key = "refresh-note") {
        BasicText(
            failure.message,
            style = AppFonts.body(13f, lineHeight = 1.6f, color = Tokens.TextMuted).copy(textAlign = TextAlign.Center),
            modifier = Modifier
                .animateItem()
                .fillMaxWidth()
                // The feed's list starts under the bar's wavy band: the note keeps clear of the bar instead.
                .padding(start = 20.dp, end = 20.dp, top = if (underBar) HeaderEdgeHeight + 16.dp else 0.dp, bottom = 24.dp)
                .layout { measurable, constraints ->
                    // 12 closer to what is above it than the list's own gap (iOS's −12).
                    val placeable = measurable.measure(constraints)
                    val tuck = if (underBar) 0 else 12.dp.roundToPx()
                    layout(placeable.width, (placeable.height - tuck).coerceAtLeast(0)) { placeable.place(0, -tuck) }
                },
        )
    }
}

/** Says [text] to TalkBack now (a refresh asked for away from the list's top has nothing in view to say it). */
@Suppress("DEPRECATION")
internal fun View.announce(text: String) = announceForAccessibility(text)

/** How a card page's resonances and the owner's linked cards are drawn ([answerCards]). */
internal enum class AnswerListStyle { MiniBands, Grid }

/**
 * The card page's other lists take the related list's layout at every width (round 5 D3): mini
 * bands where it draws bands (a phone, a medium window), its bordered grid on an expanded one.
 */
internal fun answerListStyle(related: CardListLayout): AnswerListStyle =
    if (related.isGrid) AnswerListStyle.Grid else AnswerListStyle.MiniBands

/**
 * A card page's linked cards (被連結, the owner's), laid out as its related list is
 * ([answerListStyle]): on an expanded window the same bordered card in the same columns, gutter
 * and side insets, so the page's lists line up — a lone card in the first column, start-aligned,
 * never centred or stretched (the web's MiniCardGrid) — else the mini bands.
 */
internal fun LazyListScope.answerCards(cards: List<FeedCard>, open: (Route) -> Unit, keyPrefix: String, related: CardListLayout) {
    when (answerListStyle(related)) {
        AnswerListStyle.Grid -> borderedCards(cards, open, null, false, related, keyPrefix = keyPrefix)
        AnswerListStyle.MiniBands -> miniCards(cards, open, keyPrefix)
    }
}

/** MiniCardGrid on a phone: the resonance and linked-cards lists, as pared-back bands. */
fun LazyListScope.miniCards(cards: List<FeedCard>, open: (Route) -> Unit, keyPrefix: String) {
    val palettes = cardFamilies(cards)
    itemsIndexed(cards, key = { _, c -> "$keyPrefix${c.id}" }, contentType = { _, _ -> "miniCard" }) { i, card ->
        // Wider than a phone, the band's content keeps to the centred reading column.
        MiniStoryCard(
            remember(card) { card.story() }, i, i == cards.lastIndex,
            Modifier.plainClickable { open(Route.Card(card.routeKey, card)) }.pointerHoverIcon(PointerIcon.Hand),
            inset = LocalWindowLayout.current.bandInset, palette = palettes[i],
        )
    }
}

/** Past the web header's 20px scroll threshold, when its pen line inks in fully. */
@Composable
fun LazyListState.scrolledPast20(): Boolean {
    val threshold = with(LocalDensity.current) { 20.dp.toPx() }
    val scrolled by remember(this, threshold) { derivedStateOf { firstVisibleItemIndex > 0 || firstVisibleItemScrollOffset > threshold } }
    return scrolled
}

/**
 * A tab's root, as a phone shows the web's app pages: the pinned bar (content
 * scrolls under it and ends on its wavy line), then the list, with room for
 * the docked tab bar.
 *
 * The feed keeps the brand in the bar and no title at all (`title` null): its
 * list starts under the bar's wavy band, so the first card's paper runs up
 * beneath the wave and the bar's pen line is that card's top edge (design note
 * §2). The other tabs (`titleInBar`) have no title block either: the title
 * takes the brand's place in the bar, with the wave mark before it and
 * `trailing` at the bar's end, and the list starts a little under the bar's
 * line. A title in the page (`title` set, not `titleInBar`) is the old
 * home heading and its lede.
 *
 * With [onRefresh], the list can be pulled down past its top to run it: the gap
 * that opens under the bar draws the Resonance loader (SketchPullIndicator),
 * never Material's spinner — and the list offers it as a "Refresh"
 * accessibility action too (sketchPullAction).
 */
@Composable
fun TabScreen(
    title: String?,
    subtitle: String? = null,
    /** The title in the bar instead of the brand (Messages, Notifications, My Card Box); no lede then. */
    titleInBar: Boolean = false,
    trailing: @Composable RowScope.() -> Unit = {},
    list: LazyListState = rememberLazyListState(),
    /** What a pull past the list's top runs (a refresh asked for by hand), awaited while the loader is docked; null: no pull. */
    onRefresh: (suspend () -> Unit)? = null,
    /** Whether a pull may start now (not while a first read still shows its skeleton). */
    refreshEnabled: Boolean = true,
    /**
     * The paper of the band the list starts with right under the bar (the feed's first card): the gap
     * a pull opens wears it, so the band looks taller rather than parted from the bar (design note B1).
     */
    pullPaper: Color? = null,
    /** Whether a tablet's page starts its first row 32 below the header's pen line (round 5 E2); Messages keeps its panes as they are. */
    tabletAir: Boolean = true,
    /**
     * The first row's place under the bar's foot when the page heads with a person (My Card Box: the
     * people head, round 9 §9) instead of a tab's own [titledBarGap].
     */
    headGap: Dp? = null,
    /** The phone's tab bar slides away while this list is read down (round 16 §2: the home feed alone). */
    hidesTabBar: Boolean = false,
    /** Laid over the list in its frame, under the bar (the paper puppets' island, round 19). */
    overlay: (@Composable (Modifier) -> Unit)? = null,
    content: LazyListScope.() -> Unit,
) {
    val top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + brandBarHeight() + HeaderEdgeHeight
    // Beside the header's tabs the bar carries the navigation: it stays put (design note B2).
    val pinned = LocalHeaderChrome.current != null
    val quickReturn = rememberQuickReturn(list)
    // The tab chosen again while its root shows (round 5, part C): back to the list's top.
    val rootTaps = LocalRootTaps.current
    val pageTab = LocalPageTab.current
    val autoHide = LocalTabBarAutoHide.current.takeIf { hidesTabBar }
    LaunchedEffect(rootTaps, pageTab, list) {
        rootTaps.collect {
            if (it != pageTab) return@collect
            // Back to the top brings the tab bar back at once, not when the top is reached.
            autoHide?.show()
            list.animateScrollToItem(0)
        }
    }
    val cls = LocalWindowLayout.current.cls
    // A tablet's pull: the gap and the loader half as big again (round 5 E2).
    val pullScale = cls.pullScale()
    val pull = rememberSketchPull(onRefresh ?: {}, threshold = PullThreshold * pullScale)
    // The pull is the outer of the two: pushing a pulled list back up is the pull's, not the bar's to slide away on.
    val pulling = Modifier.sketchPull(pull, enabled = onRefresh != null && (refreshEnabled || pull.refreshing))
    // The conversations beside a thread: the list keeps to its pane, the bar is the window's header.
    val pane = LocalListPane.current
    val barHiding = if (autoHide != null && !pinned) Modifier.nestedScroll(rememberTabBarHiding(list, autoHide)) else Modifier
    Box(Modifier.fillMaxSize().cream().then(pulling).then(barHiding).then(if (pinned) Modifier else Modifier.nestedScroll(quickReturn.connection))) {
        // Without the title block, the first row still starts clear of the bar's line.
        // For whoever can't pull, the same refresh is the list's "Refresh" action (in TalkBack's Actions on any of its rows).
        val refreshAction = Modifier.sketchPullAction(pull, L10n.Native.refresh, enabled = onRefresh != null && refreshEnabled) { !list.canScrollBackward }
        val listTop = when {
            titleInBar -> top + (headGap ?: titledBarGap(LocalWindowLayout.current, tabletAir))
            title == null -> top - HeaderEdgeHeight
            else -> top
        }
        // Room for the docked tab bar; with the tabs in the header, only the navigation bar's.
        val bottom = if (LocalWindowLayout.current.topTabs) WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + 40.dp else 120.dp
        // Behind the list: the first band's paper, for whatever a pull opens above it (design note B1, round 5 E4).
        if (pullPaper != null) Box(if (pane != null) Modifier.width(pane).fillMaxHeight() else Modifier.fillMaxSize()) { SketchPullPaper(pull, top, pullPaper) }
        LazyColumn(
            Modifier.then(if (pane != null) Modifier.width(pane).fillMaxHeight() else Modifier.fillMaxSize()).pulledDown(pull).then(refreshAction),
            state = list, contentPadding = PaddingValues(top = listTop, bottom = bottom),
        ) {
            if (!titleInBar && title != null) item {
                // The web's page padding: 40 under the header, the title block 40 above the content (home's header).
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(top = 40.dp, bottom = if (subtitle != null) 40.dp else 28.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    OrganicPageTitle(title, trailing = trailing)
                    if (subtitle != null) CssText(subtitle, AppFonts.Family.Body, 15f, lineHeight = 1.6f, color = Tokens.TextMuted)
                }
            }
            content()
        }
        // In the list's frame, as the list's own sibling: an overlay sharing the pointer with what is under it
        // (the island) must not sit in a box of its own, which would take the touch from the list.
        overlay?.invoke(if (pane != null) Modifier.width(pane).fillMaxHeight() else Modifier.fillMaxSize())
        Box(if (pane != null) Modifier.width(pane).fillMaxHeight() else Modifier.fillMaxSize()) { SketchPullIndicator(pull, top, size = PullLoaderSize * pullScale) }
        // The bar slides up under the status bar while reading down and comes back on the way up
        // (the brand has nothing to press, so it gives the stories the room); the status bar keeps its paper.
        val bar = if (pinned) Modifier else Modifier.offset { IntOffset(0, quickReturn.offset.roundToInt()) }
        if (titleInBar && title != null) OrganicBrandBar(list.scrolledPast20(), bar, brand = title, isHeading = true, trailing = trailing)
        else OrganicBrandBar(list.scrolledPast20(), bar)
        Box(Modifier.fillMaxWidth().windowInsetsTopHeight(WindowInsets.statusBars).background(Tokens.Cream))
    }
}

/** Under the bar's foot to the first row, on a phone's tab whose title is in the bar. */
private val TitledBarGap = 16.dp

/**
 * Under the bar's foot to the first row of a tab whose title is in the bar: a phone's
 * [TitledBarGap]; a tablet's header air below its pen line, by the window's width (round 5 E2:
 * [firstContentGap]), unless the page keeps its panes as they are (Messages: not [tabletAir]).
 */
internal fun titledBarGap(layout: WindowLayout, tabletAir: Boolean): Dp = when {
    layout.cls == LayoutClass.Compact -> TitledBarGap
    tabletAir -> layout.firstContentGap(TitledBarGap)
    else -> TitledBarGap
}

/**
 * The brand bar's quick return: how far it has slid up (−bar height…0), fed by
 * the list's scrolling. A list too short to scroll keeps its bar: a drag there
 * moves nothing, so neither does the bar.
 */
class QuickReturn(private val range: Float, private val list: LazyListState) {
    var offset by mutableFloatStateOf(0f)
    val connection = object : NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
            if (!list.canScrollForward && !list.canScrollBackward) return Offset.Zero
            offset = (offset + available.y).coerceIn(-range, 0f)
            return Offset.Zero
        }
    }
}

@Composable
private fun rememberQuickReturn(list: LazyListState): QuickReturn {
    val range = with(LocalDensity.current) { brandBarHeight().toPx() }
    val q = remember(range, list) { QuickReturn(range, list) }
    // Let go half-way and it settles, shown or hidden — and it is always shown back at the top.
    LaunchedEffect(q, list.isScrollInProgress) {
        if (list.isScrollInProgress) return@LaunchedEffect
        val atTop = list.firstVisibleItemIndex == 0 && list.firstVisibleItemScrollOffset < range
        val target = if (atTop || q.offset > -range / 2) 0f else -range
        animate(q.offset, target, animationSpec = tween(180)) { v, _ -> q.offset = v }
    }
    return q
}

/**
 * A strip that scrolls sideways fades out at an edge with more beyond it, so a tab (or a tool) cut
 * by the screen's edge reads as "more this way" rather than as broken.
 */
internal fun Modifier.fadingEdges(scroll: androidx.compose.foundation.ScrollState, width: Dp = 32.dp): Modifier =
    graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }.drawWithContent {
        drawContent()
        val w = width.toPx()
        if (scroll.canScrollForward) drawRect(
            androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(Color.Transparent, Color.Black), startX = size.width - w, endX = size.width),
            topLeft = androidx.compose.ui.geometry.Offset(size.width - w, 0f), size = androidx.compose.ui.geometry.Size(w, size.height),
            blendMode = androidx.compose.ui.graphics.BlendMode.DstOut,
        )
        if (scroll.canScrollBackward) drawRect(
            androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(Color.Black, Color.Transparent), startX = 0f, endX = w),
            size = androidx.compose.ui.geometry.Size(w, size.height), blendMode = androidx.compose.ui.graphics.BlendMode.DstOut,
        )
    }

/**
 * A [java.time.format.DateTimeFormatter] for [pattern] in [locale], made once per pair (A13): a
 * thread's rows and the lists' dates asked for one, and compiled the pattern again, on every row.
 */
internal fun cachedFormatter(pattern: String, locale: java.util.Locale): java.time.format.DateTimeFormatter =
    Formatters.byPattern.getOrPut(pattern to locale) { java.time.format.DateTimeFormatter.ofPattern(pattern, locale) }

private object Formatters {
    val byPattern = java.util.concurrent.ConcurrentHashMap<Pair<String, java.util.Locale>, java.time.format.DateTimeFormatter>()
}
