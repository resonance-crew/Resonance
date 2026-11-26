package com.resonance.kit.reading

import com.resonance.api.models.FeedCard
import com.resonance.kit.api.PublicCardStory
import com.resonance.kit.story.StoryBlock
import com.resonance.kit.story.StoryParser
import com.resonance.kit.story.StoryScripts
import com.resonance.kit.story.StoryText
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * When an ID token the SDK holds still goes out as it is: Firebase Auth renews one in its last five minutes
 * before handing it over (a round trip, and after an hour away a Play Integrity attestation for App Check
 * before it). iOS's `TokenFreshness` twin.
 */
object TokenFreshness {
    const val MARGIN_MILLIS = 5 * 60 * 1000L

    fun atHand(expiresAtMillis: Long, nowMillis: Long): Boolean = expiresAtMillis - nowMillis > MARGIN_MILLIS
}

/**
 * The card page's public story (iOS's `CardModel.previewTask` twin): opened from a list while the card's own
 * read waits for the account's token, the page draws the story every signed-out reader gets
 * ([PublicCardStory]) under that list's copy — only while the card hasn't arrived, and only when it is the
 * card that list showed the reader ([mayDraw]).
 */
class PublicStoryPreview(
    private val read: suspend (String) -> PublicCardStory?,
    /** Whether the card's own read has a token to wait for (signed in, and none good at hand). */
    private val tokenToWaitFor: () -> Boolean,
    /** The people the reader has blocked, as the app knows them. */
    private val blocked: () -> Set<String>,
) {
    /** The story as the page draws it: parsed, its script read, off the main thread. */
    class Shown(val story: PublicCardStory, val blocks: List<StoryBlock>, val storyText: StoryText)

    /**
     * Asks for the public story beside the card's own read, when that read has a token to wait for and the
     * page has a list's copy ([listed]) to check the answer against; null otherwise. [show] gets it while
     * [waiting] still says the card hasn't come.
     */
    fun start(scope: CoroutineScope, key: String, listed: FeedCard?, waiting: () -> Boolean, show: (Shown) -> Unit): Job? {
        if (listed == null || !mayAsk(listed) || !tokenToWaitFor()) return null
        return scope.launch {
            val story = read(key) ?: return@launch
            val shown = withContext(Dispatchers.Default) {
                Shown(story, StoryParser.parse(story.story), StoryScripts.storyType(story.title, story.story))
            }
            if (waiting() && mayDraw(story, listed, blocked())) show(shown)
        }
    }

    companion object {
        /** Only a card a list showed the reader as public and published: the public copy holds nothing else. */
        fun mayAsk(listed: FeedCard): Boolean = listed.publishedAt != null && listed.visibility == FeedCard.Visibility.`public`

        /**
         * Whether the public copy may be drawn under [listed] — a list the server made for this reader: the same
         * card, as public and as anonymous as that list showed it, under the same byline, by no one the reader
         * has blocked. An anonymous card's copy has no byline at all; a named one's that differs (made anonymous
         * since, the CDN's copy a few minutes older) is never drawn.
         */
        fun mayDraw(story: PublicCardStory, listed: FeedCard, blocked: Set<String>): Boolean {
            if (!mayAsk(listed) || story.id != listed.id || story.anonymous != listed.anonymous) return false
            if (story.anonymous) return story.authorId == null
            val author = story.authorId ?: return false
            return author == listed.author?.id && author !in blocked
        }
    }
}
