package com.resonance.kit

import com.resonance.api.models.LinkPreview
import com.resonance.kit.api.PublicCardReader
import com.resonance.kit.api.PublicCardStory
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** The public card's story as GET /api/cards/view hands it to anyone: read with no account, and only what holds together. */
class PublicCardStoryTest {
    private val server = MockWebServer()

    private val named = """
        {"id":"c1","view":{"card":{"id":"c1","authorId":"bob","slug":"a-walk","thoughtCore":"A walk","story":"Rain.\n\nThen sun.",
         "tags":["日常"],"media":null,"originalLocale":"zh-TW","referenceCardId":null,"publishedAt":"2026-09-01T08:00:00.000Z",
         "resonanceCount":0,"accentHue":140,"anonymous":false,
         "linkPreviews":[{"url":"https://example.com/a","title":"A page","image":"/api/link-image?u=x&s=y"}]},
         "author":{"id":"bob","handle":"bob","bio":null,"region":"TW","verified":false,"avatarSeed":"42","avatarUrl":null,
         "initials":"BO","accentColor":"oklch(90% 0.05 60)"}}}
    """.trimIndent()

    @BeforeTest fun start() = server.start()
    @AfterTest fun stop() = server.shutdown()

    @Test fun aNamedCardsStoryAndBylineAndItsLinksPages() {
        assertEquals(
            PublicCardStory("c1", "A walk", "Rain.\n\nThen sun.", anonymous = false, authorId = "bob",
                linkPreviews = listOf(LinkPreview("https://example.com/a", "A page", null, null, "/api/link-image?u=x&s=y"))),
            PublicCardStory.decode(named),
        )
    }

    @Test fun anAnonymousCardHasNoBylineAndAnythingElseIsNothing() {
        val anonymous = """
            {"id":"c2","view":{"card":{"id":"c2","authorId":"","slug":null,"thoughtCore":"T","story":"S","tags":[],"media":null,
             "originalLocale":"en","referenceCardId":null,"publishedAt":null,"resonanceCount":0,"accentHue":null,"anonymous":true},
             "author":null}}
        """.trimIndent()
        val story = PublicCardStory.decode(anonymous)
        assertEquals(true, story?.anonymous)
        assertNull(story?.authorId)
        assertEquals(emptyList(), story?.linkPreviews)
        // Not public, not published, gone: no view.
        assertNull(PublicCardStory.decode("""{"id":"c3","view":null}"""))
        assertNull(PublicCardStory.decode("""{"id":null,"view":null}"""))
        // A named card without its byline doesn't hold together.
        assertNull(PublicCardStory.decode(named.replace(""""author":{""", """"author":null,"x":{""")))
        assertNull(PublicCardStory.decode("not json"))
    }

    @Test fun itAsksTheCardPagesSeedWithNoAccountAndGivesUpQuietly() = runBlocking {
        val reader = PublicCardReader(server.url("/").toString(), OkHttpClient())
        server.enqueue(MockResponse().setBody(named).setHeader("Content-Type", "application/json"))
        assertEquals("c1", reader.story("a walk")?.id)
        val request = server.takeRequest()
        assertEquals("/api/cards/view?key=a%20walk", request.path)
        assertNull(request.getHeader("Authorization"))

        server.enqueue(MockResponse().setResponseCode(503))
        assertNull(reader.story("a-walk"))
        server.shutdown()
        assertNull(reader.story("a-walk"))
    }
}
