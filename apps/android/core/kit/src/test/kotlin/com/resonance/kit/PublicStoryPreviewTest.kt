package com.resonance.kit

import com.resonance.api.models.FeedCard
import com.resonance.kit.api.PublicCardStory
import com.resonance.kit.reading.PublicStoryPreview
import com.resonance.kit.reading.TokenFreshness
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * After an hour away the card's own read first waits for a new ID token (an App Check attestation, then the
 * token — a few seconds). Opened from a list, the page meanwhile draws the public card's story, as any
 * signed-out reader gets it, under that list's copy — never anything that list didn't show the reader.
 */
class PublicStoryPreviewTest {
    private fun story(id: String = "c1", anonymous: Boolean = false, by: String? = "bob") =
        PublicCardStory(id, "A walk", "Rain.\n\nThen sun.", anonymous, if (anonymous) null else by)

    private fun listed(id: String = "c1", anonymous: Boolean = false, visibility: String = "public", published: Boolean = true): FeedCard {
        val base = cardJson(id, "a-walk", "bob", visibility)
            .replace(""""anonymous":false""", """"anonymous":$anonymous""")
            .let { if (anonymous) it.replace(Regex(""""author":\{[^}]*\}"""), """"author":null""") else it }
            .let { if (published) it else it.replace(""""publishedAt":"2026-09-01T08:00:00.000Z"""", """"publishedAt":null""") }
        return Json { ignoreUnknownKeys = true }.decodeFromString(FeedCard.serializer(), base)
    }

    @Test fun whileTheTokenIsRenewedThePublicStoryIsDrawnUntilTheCardArrives() = runBlocking {
        val asked = mutableListOf<String>()
        var drawn: PublicStoryPreview.Shown? = null
        val preview = PublicStoryPreview(read = { asked += it; story() }, tokenToWaitFor = { true }, blocked = { emptySet() })
        preview.start(this, "a-walk", listed(), waiting = { true }) { drawn = it }?.join()
        assertEquals(listOf("a-walk"), asked)
        assertEquals(2, drawn?.blocks?.size)
        assertEquals("c1", drawn?.story?.id)
    }

    @Test fun aTokenAtHandOrNoListsCopyAsksNothing() = runBlocking {
        val asked = mutableListOf<String>()
        val read: suspend (String) -> PublicCardStory? = { asked += it; story() }
        // The token is good: the card's own read goes at once.
        assertNull(PublicStoryPreview(read, { false }, { emptySet() }).start(this, "a-walk", listed(), { true }) {})
        // A link or a push: no list showed this reader the card, nothing to check the public copy against.
        assertNull(PublicStoryPreview(read, { true }, { emptySet() }).start(this, "a-walk", null, { true }) {})
        // A card the list showed as private, for connections, or a draft: the public copy holds nothing of it.
        for (card in listOf(listed(visibility = "private"), listed(visibility = "connections"), listed(published = false))) {
            assertNull(PublicStoryPreview(read, { true }, { emptySet() }).start(this, "a-walk", card, { true }) {})
        }
        assertEquals(emptyList(), asked)
    }

    @Test fun theCardFirstLeavesThePublicStoryUndrawn() = runBlocking {
        val answer = CompletableDeferred<PublicCardStory?>()
        var waiting = true
        var drawn = false
        val job = PublicStoryPreview({ answer.await() }, { true }, { emptySet() })
            .start(this, "a-walk", listed(), waiting = { waiting }) { drawn = true }
        waiting = false // the card came
        answer.complete(story())
        job?.join()
        assertFalse(drawn)
        // A failed public read is nothing either.
        PublicStoryPreview({ null }, { true }, { emptySet() }).start(this, "a-walk", listed(), { true }) { drawn = true }?.join()
        assertFalse(drawn)
    }

    @Test fun onlyTheCardTheListShowedUnderItsBylineByNoOneBlocked() {
        val named = listed()
        assertTrue(PublicStoryPreview.mayDraw(story(), named, emptySet()))
        // Another card, another byline, blocked since the list was read.
        assertFalse(PublicStoryPreview.mayDraw(story("c2"), named, emptySet()))
        assertFalse(PublicStoryPreview.mayDraw(story(by = "eve"), named, emptySet()))
        assertFalse(PublicStoryPreview.mayDraw(story(), named, setOf("bob")))
        // Made anonymous since (or the CDN's copy older than the list): never a byline the list didn't show.
        assertFalse(PublicStoryPreview.mayDraw(story(anonymous = true), named, emptySet()))
        val anonymous = listed(anonymous = true)
        assertFalse(PublicStoryPreview.mayDraw(story(), anonymous, emptySet()))
        // An anonymous card is the same to everyone: whoever the reader blocked, it shows as the list did.
        assertTrue(PublicStoryPreview.mayDraw(story(anonymous = true), anonymous, setOf("bob")))
        assertFalse(PublicStoryPreview.mayDraw(story(), listed(visibility = "connections"), emptySet()))
    }

    @Test fun aTokenIsAtHandUntilItsLastFiveMinutes() {
        val now = 1_800_000_000_000L
        assertTrue(TokenFreshness.atHand(now + 3_600_000, now))
        assertTrue(TokenFreshness.atHand(now + 301_000, now))
        assertFalse(TokenFreshness.atHand(now + 300_000, now))
        assertFalse(TokenFreshness.atHand(now - 60_000, now))
    }
}
