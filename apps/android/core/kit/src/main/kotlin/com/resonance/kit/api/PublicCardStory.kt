package com.resonance.kit.api

import com.resonance.api.models.LinkPreview
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * A public, published card's story as any signed-out reader gets it — the web's `GET /api/cards/view?key=`
 * (outside the contract: the card page's own seed, kept by the CDN a minute), asked with no account at all
 * (the iOS kit's twin).
 *
 * The card page draws it under a list's copy of the card while the account's own read waits for a fresh
 * ID token — after an hour away, Firebase Auth first fetches an App Check token (a Play Integrity
 * attestation) and then the ID token, a few seconds before the first API call can go. It is never more
 * than that: the account's answer replaces it whole, and a page with no list's copy never asks.
 */
data class PublicCardStory(
    val id: String,
    val title: String,
    val story: String,
    val anonymous: Boolean,
    /** The byline's id; null on an anonymous card. */
    val authorId: String?,
    val linkPreviews: List<LinkPreview> = emptyList(),
) {
    companion object {
        private val json = Json { ignoreUnknownKeys = true }

        /** The seed's shape (`CardSeed` in src/lib/data/cardSeed.ts), only what the page draws early. */
        @Serializable
        private data class Seed(val view: View? = null) {
            @Serializable
            data class View(val card: Card, val author: Author? = null)

            @Serializable
            data class Card(
                val id: String,
                val thoughtCore: String,
                val story: String,
                val anonymous: Boolean,
                val linkPreviews: List<Preview>? = null,
            )

            @Serializable
            data class Author(val id: String)

            /** A stored preview leaves out what it lacks (lib/links/previewShape), where the contract's says null. */
            @Serializable
            data class Preview(
                val url: String,
                val title: String,
                val description: String? = null,
                val siteName: String? = null,
                val image: String? = null,
            )
        }

        /**
         * The story in a seed; null for anything the seed doesn't show (`view: null`: not public, not
         * published, gone) or doesn't hold together (a named card without its byline).
         */
        fun decode(text: String): PublicCardStory? {
            val view = runCatching { json.decodeFromString(Seed.serializer(), text) }.getOrNull()?.view ?: return null
            val card = view.card
            val authorId = if (card.anonymous) null else view.author?.id ?: return null
            return PublicCardStory(
                card.id, card.thoughtCore, card.story, card.anonymous, authorId,
                card.linkPreviews.orEmpty().map { LinkPreview(it.url, it.title, it.description, it.siteName, it.image) },
            )
        }
    }
}

/** Reads [PublicCardStory]: no ID token, no account — so it never waits for one. */
class PublicCardReader(private val origin: String, private val http: OkHttpClient) {
    /** The story of the card [key] (slug or id), or null — for any failure too: the page just waits for the account's read. */
    suspend fun story(key: String): PublicCardStory? = withContext(Dispatchers.IO) {
        try {
            val url = (origin.trimEnd('/') + "/api/cards/view").toHttpUrlOrNull()?.newBuilder()
                ?.addQueryParameter("key", key)?.build() ?: return@withContext null
            http.newCall(Request.Builder().url(url).header("Accept", "application/json").build()).execute().use { r ->
                if (r.code != 200) null else r.body?.string()?.let(PublicCardStory::decode)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }
    }
}
