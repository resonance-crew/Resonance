package com.resonance.app

import android.content.Context
import android.content.SharedPreferences
import android.os.SystemClock
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import coil3.ImageLoader
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import com.google.firebase.auth.GoogleAuthProvider
import com.resonance.api.models.Me
import com.resonance.app.thoughtmap.ThoughtMapStore
import com.resonance.kit.api.AccountApi
import com.resonance.kit.api.ApiConfiguration
import com.resonance.kit.api.ApiFailure
import com.resonance.kit.api.HttpCaching
import com.resonance.kit.api.ChatPicturesApi
import com.resonance.kit.api.MessagingApi
import com.resonance.kit.api.NotificationSettingsApi
import com.resonance.api.models.NotificationSettings
import com.resonance.kit.api.ProfileApi
import com.resonance.kit.api.PushApi
import com.resonance.kit.api.ReadingApi
import com.resonance.kit.api.SafetyApi
import com.resonance.kit.api.WritingApi
import com.resonance.kit.chat.NoteDrafts
import com.resonance.kit.chat.ChatDrafts
import com.resonance.kit.chat.KeyboardHeights
import com.resonance.kit.chat.StickerRecents
import com.resonance.kit.l10n.L10n
import com.resonance.kit.l10n.Strings
import com.resonance.kit.push.NotificationSwitch
import com.resonance.kit.push.NotificationSwitches
import com.resonance.kit.reading.ApiCache
import com.resonance.kit.reading.CardCache
import com.resonance.kit.reading.CardPageLoader
import com.resonance.kit.reading.CardReads
import com.resonance.kit.reading.FeedLoader
import com.resonance.kit.reading.cardsByKey
import java.time.OffsetDateTime
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.NonCancellable
import java.io.File
import com.resonance.app.ui.share.ShareFiles
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import com.resonance.kit.api.InboxApi
import com.resonance.kit.api.SocialApi
import com.resonance.kit.config.ClientConfigApi
import com.resonance.kit.config.ClientConfigStore
import com.resonance.kit.config.Features
import com.resonance.kit.config.UpdateNeed
import com.resonance.kit.realtime.SignalHub
import com.resonance.kit.writing.DraftOutbox
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.tasks.await
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient

/**
 * Who is signed in, and their profile as the API sees it (the twin of iOS's
 * SessionStore). Firebase Auth owns the sign-in state and renews the ID
 * token; every API call asks it for a fresh one.
 *
 * Every API call goes through `http`, which carries the API's HTTP cache
 * ([httpCaching]); [kept] holds what the screens a cold start opens on last
 * showed. Both belong to the account: they are emptied when it signs out
 * (deletion included) or another one signs in.
 */
class Session(
    val config: AppConfig,
    private val prefs: SharedPreferences,
    http: OkHttpClient = OkHttpClient(),
    private val httpCaching: HttpCaching = HttpCaching(null),
    private val kept: ApiCache? = null,
    /** Where a card's share pictures are written (cacheDir/share, ui/share/ShareFiles): emptied with the account. */
    private val shareFiles: File? = null,
    /** Notes written and not sent yet, per account and card (note-drafts.xml): emptied with the account. */
    private val noteDraftStore: NoteDrafts? = null,
    /** Messages written and not sent yet, per account and conversation (chat-drafts.xml, round 22): emptied with the account. */
    chatDraftStore: ChatDrafts? = null,
    /** The stickers an account sent last (sticker-recents.xml, round 22): emptied with the account. */
    private val stickerRecentsStore: StickerRecents? = null,
    /** How tall this device's keyboard is, per orientation (composer.xml): a panel takes its place (round 22). */
    val keyboardHeights: KeyboardHeights = KeyboardHeights(object : KeyboardHeights.Storage {
        override fun read(key: String): Float? = null
        override fun write(key: String, value: Float) {}
    }),
    /** The app's client without the API's HTTP cache: chat pictures go up and are read through it, with the token ([pictures]). */
    pictureHttp: OkHttpClient = OkHttpClient(),
    /** The loader the thread's pictures are read with, over [pictures]' client (ChatPictures.loader); null: none (a test). */
    pictureLoader: ((OkHttpClient) -> ImageLoader)? = null,
    /** Reading reports not sent yet, per account (reading-reports.xml, round 26 §U7): emptied with the account. */
    private val readingReports: com.resonance.app.ui.ReadingReports? = null,
    /** This build (versionCode), against client-config's `minBuild.android` / `recommendedBuild.android`. */
    private val appBuild: Int = BuildConfig.VERSION_CODE,
    /** The writer's words on their way through the contract, per account (draft-outbox.xml): emptied with the account. */
    private val draftOutboxPrefs: SharedPreferences? = null,
) {
    enum class Phase { Restoring, SignedOut, SignedIn }
    sealed interface Profile {
        data object Unknown : Profile
        data object Loading : Profile
        data class Loaded(val me: Me) : Profile
        data object Missing : Profile
        data object Failed : Profile
    }

    /**
     * What a signed-in person sees: the tabs, or first the pen-name step (a new
     * account, or a profile made before onboarding asked for a pen name), or —
     * before this device knows which — the paper and a loader. Only the API's
     * own `not_found` for /me, or a profile it answers without a pen name, sends
     * someone to onboarding; any other failure lets them in (the card box offers
     * the retry), so a bad connection never traps an existing account there.
     */
    enum class Entry {
        Waiting, Onboarding, App;

        companion object {
            /**
             * Where an account with the profile [me] goes: a profile without a pen name chooses
             * one first, as on the web (AppShell) — reaching anyone (a message, a note, a
             * resonance) takes one, and onboarding (POST /api/v1/me) names such a profile.
             */
            fun of(me: Me): Entry = if (me.handle.isBlank()) Onboarding else App
        }
    }

    private val _phase = MutableStateFlow(Phase.Restoring)
    val phase: StateFlow<Phase> = _phase
    private val _profile = MutableStateFlow<Profile>(Profile.Unknown)
    val profile: StateFlow<Profile> = _profile
    private val _signingIn = MutableStateFlow(false)
    val signingIn: StateFlow<Boolean> = _signingIn
    private val _signInError = MutableStateFlow<String?>(null)
    val signInError: StateFlow<String?> = _signInError
    private val _entry = MutableStateFlow(Entry.Waiting)
    val entry: StateFlow<Entry> = _entry

    val api = ApiConfiguration(config.origin) { force -> idToken(force) }
    val reading = ReadingApi(api, http)
    /** A public card's story with no account (the card page draws it while the token is renewed; [PublicStoryPreview]). */
    val publicStories = com.resonance.kit.api.PublicCardReader(config.origin, http)
    val account = AccountApi(api, http)
    val writing = WritingApi(api, http)
    val messaging = MessagingApi(api, http)
    /** The resonance tap (round 26 §R1): 共振 on a card, and the faces' lists. */
    val taps = com.resonance.kit.api.TapApi(api, http)
    /** Pictures in chat: sent up and read back with the account's token, never through a plain image loader. */
    val pictures = ChatPicturesApi(api, pictureHttp)
    /** The thread's pictures on this device: their loader and caches, and the ones sent from here (emptied with the account). */
    val chatPictures: ChatPictures? = pictureLoader?.let { ChatPictures(it(pictures.client)) }
    val pushApi = PushApi(api, http)
    private val notificationSettings = NotificationSettingsApi(api, http)
    val profiles = ProfileApi(api, http)
    private val safetyApi = SafetyApi(api, http)
    /** Conversations, their messages and the bell through the contract (Phase 2, `apiInbox` / `apiBell`). */
    val inbox = InboxApi(api, http)
    /** People, bookmarks, blocks, connections, hints and the avatar through the contract (Phase 2, `apiSocial`). */
    val social = SocialApi(api, http)
    /** Drafts, pending edits and the thought map through the contract (Phase 2, `apiDrafts` / `apiThoughtMap`). */
    val writer = com.resonance.kit.api.WriterApi(api, http)
    /**
     * client-config (GET /api/v1/client-config) as this install last read it — which paths go through
     * /api/v1 instead of Firestore, and whether this build is still wanted ([updateNeed]). Asked at
     * launch and back in the foreground ([enteredForeground], throttled); kept for the next cold start.
     */
    val clientConfig = ClientConfigStore(
        fetch = ClientConfigApi(api, http)::fetch,
        storage = object : ClientConfigStore.Storage {
            override fun read(): String? = prefs.getString(CLIENT_CONFIG_KEY, null)
            override fun write(json: String) = prefs.edit().putString(CLIENT_CONFIG_KEY, json).apply()
        },
    )
    /** client-config's switches as they stand now (never read: every path as before). */
    val features: Features get() = clientConfig.features
    /** Whether this build may go on (below `minBuild.android`: only the way to the store). */
    val updateNeed: StateFlow<UpdateNeed> = clientConfig.config.map { UpdateNeed.of(it, appBuild) }
        .stateIn(MainScope(), SharingStarted.Eagerly, UpdateNeed.of(clientConfig.config.value, appBuild))
    /** `signals/{uid}`'s counters, which the stores on the API path pull on. */
    val signals = SignalHub()
    private val signalListener = SignalListener(signals)
    /** Whether the app is on screen: the stores' minute safety pull runs only then. */
    private val _onScreen = MutableStateFlow(true)
    /** The API path's clients and switches, for the live lists and the thread. */
    val remote = LiveRemote(inbox, social, signals, _onScreen) { features }
    val notifications = NotificationsStore().also { it.remote = remote }
    val conversations = ConversationsStore().also { it.remote = remote }
    /**
     * Cards this account has seen, drawn at once when a page opens and then read again
     * (per account: emptied when someone signs in or out, after the person's own card
     * changes, and whenever the blocks change).
     */
    val cardCache = CardCache()
    val cardPages = CardPageLoader(reading, cardCache)

    init {
        // A bell pull reads its rows' cards (and covers) in the background, as the screen would: it opens on them.
        notifications.extrasSource = NotificationsStore.ExtrasSource(
            person = { uid -> conversations.person(uid) ?: notifications.readPerson(uid) },
            cards = { ids -> reading.cardsByKey(ids).also { read -> read.values.filterNotNull().forEach(cardCache::rememberPreview) } },
        )
    }
    /** Reads of others' cards told to the server (never shown): asked once per account and card while the app runs. */
    val cardReads = CardReads(reading::countRead)

    /**
     * When a scheduled account deletion will run (the undo banner shows until then): as /me
     * answers it (`deletion`), or as the profile kept on the device had it until /me answers.
     */
    private val _deletionDate = MutableStateFlow<OffsetDateTime?>(null)
    val deletionDate: StateFlow<OffsetDateTime?> = _deletionDate
    /** Set when the app signed the person out because they scheduled deletion. */
    private val _signedOutForDeletion = MutableStateFlow(false)
    val signedOutForDeletion: StateFlow<Boolean> = _signedOutForDeletion
    /** Bumped when the interface language changes, so the whole UI re-renders. */
    private val _languageEpoch = MutableStateFlow(0)
    val languageEpoch: StateFlow<Int> = _languageEpoch

    /**
     * Counts the changes that may have moved a card: the writer closing (saved,
     * published, revised, discarded), a card's ⋯ (visibility, delete) and a
     * change to the blocks (which hides cards). The screens showing cards
     * watch it to read them again (iOS's WriteLauncher.changes) — from the
     * server, not the HTTP cache.
     */
    private val _cardChanges = MutableStateFlow(0)
    val cardChanges: StateFlow<Int> = _cardChanges

    /** Which card a change was about, and the card it answers (a resonance); no card: any of them (a block). */
    data class CardChange(val cardId: String? = null, val referenceCardId: String? = null) {
        /**
         * Whether a page showing `cardId` may show something else now: the card itself, or one of
         * its resonances (a change naming no card counts) — iOS's WriteLauncher.Change.concerns.
         */
        fun concerns(cardId: String): Boolean = this.cardId == null || this.cardId == cardId || referenceCardId == cardId
    }

    /** The latest of [cardChanges] (iOS's WriteLauncher.lastChange). */
    var lastCardChange: CardChange? = null
        private set

    fun noteCardChange(change: CardChange = CardChange()) {
        lastCardChange = change
        cardCache.clear()
        httpCaching.invalidate()
        _cardChanges.update { it + 1 }
    }

    /** What the writer wrote since it opened (a covered writer comes back as a new one: kept here, not in it). */
    private var writerChange: CardChange? = null

    /** The writer saved, published, revised or dropped something. */
    fun writerWrote(change: CardChange) {
        writerChange = change
    }

    /** The writer is gone: what it wrote, if anything — a visit that wrote nothing changes nothing. */
    fun takeWriterChange(): CardChange? = writerChange.also { writerChange = null }

    /**
     * The account's thought map, kept between visits so opening it again within a while shows it
     * at once without reading a hundred cards ([ThoughtMapStore.open]).
     */
    var thoughtMap = newThoughtMap()
        private set

    /** A thought map for the account now: its own changes' queue, on the path client-config says at each read. */
    private fun newThoughtMap() = ThoughtMapStore(reading).also {
        it.remote = ThoughtMapStore.Remote(writer, signals, _onScreen) { features }
    }

    /** A write that goes straight to Firestore (a bookmark): what the API reads back is read afresh. */
    fun noteOwnWrite() = httpCaching.invalidate()

    /** A refresh asked for by hand (a pull): the server answers the next reads, not the HTTP cache. */
    fun readAfresh() = httpCaching.invalidate()

    /** When the app last came to the foreground (the screens read again then if what they hold is old). */
    private val _foregrounded = MutableStateFlow(0L)
    val foregrounded: StateFlow<Long> = _foregrounded
    private var meReadAt = 0L

    /** Whom the person has blocked as last read on this device, until Firestore says (a cold start). */
    private val _keptBlocks = MutableStateFlow<Set<String>>(emptySet())

    /** What the signed-in account's screens last showed (the feed's store, the published shelf). */
    fun kept(uid: String): ApiCache.Account? = kept?.of(uid)

    var uid: String? = null
        private set
    /** [uid] as state: the tabs (their stacks, pages and ViewModels) belong to one account and start afresh for another. */
    private val _signedInUid = MutableStateFlow<String?>(null)
    val signedInUid: StateFlow<String?> = _signedInUid

    val safety: SafetyService? get() = uid?.let { SafetyService(it, safetyApi, social.takeIf { features.apiSocial }, conversations::graphChanged) }
    val bookmarks: BookmarkService? get() = uid?.let { BookmarkService(it, if (features.apiSocial) BookmarkService.Api(social, reading) else null) }
    val drafts: DraftService? get() = uid?.let { DraftService(it, draftOutbox?.takeIf { features.apiDrafts }?.let { o -> DraftService.Api(writer, o) }) }

    /**
     * The signed-in account's [DraftOutbox] (client-config's `apiDrafts`): started at sign-in whatever the
     * switch says now, so words a last launch left on their way still go; stopped and emptied with the account.
     */
    private var draftOutbox: DraftOutbox? = null

    private fun outboxFor(who: String): DraftOutbox = DraftOutbox(
        storage = object : DraftOutbox.Storage {
            private val key = outboxKey(who)
            override fun read(): String? = (draftOutboxPrefs ?: prefs).getString(key, null)
            override fun write(value: String?) {
                (draftOutboxPrefs ?: prefs).edit().apply { if (value == null) remove(key) else putString(key, value) }.apply()
            }
        },
        sender = DraftService.Sender(writer, writing),
        scope = scope,
        log = { if (BuildConfig.DEBUG) android.util.Log.d("DraftOutbox", it) },
    )

    private fun outboxKey(who: String) = "outbox:$who"

    /**
     * The device has a network again (ResonanceApp's default-network callback): what waits on its way —
     * the drafts' outbox, the map's changes — goes now, not at the end of a retry wait of up to 30 s.
     */
    fun networkBack() {
        draftOutbox?.kick()
        thoughtMap.queue?.kick()
    }
    val hints: HintService? get() = uid?.let { HintService(it, prefs, if (features.apiSocial) HintService.Api(social, { me }, ::setMe) else null) }
    /** Notes on their way from the account (round 21): their client ids, and a failed one's 再寄一次. */
    val noteSends = NoteSends()

    /**
     * The signed-in person as their face is drawn (round 26 §U2: their own face slides in first when they tap 共振), as
     * the server last drew it — its avatar's seed is the server's, which /me doesn't carry. Learnt from a card page's
     * faces; forgotten with the account.
     */
    @Volatile var selfFace: com.resonance.api.models.Author? = null

    /**
     * A card page's reading report (round 26 §U7.2): kept on the device, then sent from the account's scope (leaving
     * the page doesn't stop it); delivered, forgotten — else it waits for the next launch.
     */
    fun reportReading(cardId: String, report: com.resonance.api.models.ReadingReportRequest) {
        val who = uid ?: return
        readingReports?.keep(who, cardId, report)
        scope.launch { sendReading(who, cardId, report) }
    }

    private suspend fun sendReading(who: String, cardId: String, report: com.resonance.api.models.ReadingReportRequest) {
        try {
            if (uid != who) return
            reading.reportReading(cardId, report)
            readingReports?.sent(who, cardId, report)
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiFailure) {
            // Refused for good (a card gone, a report the contract doesn't take): it would be refused again.
            if (e.status in 400..499 && e.status != 429) readingReports?.sent(who, cardId, report)
        } catch (e: Exception) {
            // Offline: it waits for the next launch.
        }
    }

    private suspend fun sendPendingReadings(who: String) {
        val pending = readingReports?.pending(who).orEmpty()
        for (p in pending) sendReading(who, p.cardId, p.report)
    }
    /** The signed-in account's unsent notes, by card (the note composer's words, kept until sent). */
    val noteDrafts: NoteDrafts.Account? get() = uid?.let { noteDraftStore?.of(it) }
    /** The signed-in account's unsent messages, by conversation (round 22 §4.4). */
    val chatDrafts = ChatDraftBook(chatDraftStore)
    /** The stickers the signed-in account sent last (the sticker panel's 🕘). */
    val stickerRecents: StickerRecents.Account? get() = uid?.let { stickerRecentsStore?.of(it) }
    /** The signed-in profile once loaded (the publish panel's card head). */
    val me: Me? get() = (_profile.value as? Profile.Loaded)?.me
    /** The sign-in email and phone, shown read-only on the account screen. */
    val email: String? get() = auth.currentUser?.email
    val phoneNumber: String? get() = auth.currentUser?.phoneNumber

    private val auth: FirebaseAuth get() = AppFirebase.auth
    private val scope = MainScope()

    /**
     * Runs [work] in the account's scope, on the main thread: what it does and says outlives the screen
     * that asked — an optimistic move (round 21) closes its question at once, and its answer (or its
     * failure's toast, and the way back) comes after.
     */
    fun launch(work: suspend kotlinx.coroutines.CoroutineScope.() -> Unit): Job = scope.launch(block = work)

    /** Messages on their way, per conversation: they outlive the thread screen (see [ChatOutboxes]). */
    val outboxes = ChatOutboxes(scope, messaging, pictures) { PushCenter.reachedOut(AskKind.Reply) }

    /**
     * Whom the person has blocked: live once Firestore has said, until then as last read. Lists
     * drawn from what the app kept are filtered by it before they show, and again when it changes.
     */
    val blocked: StateFlow<Set<String>> =
        combine(conversations.blockedIds, _keptBlocks) { live, kept -> live ?: kept }.stateIn(scope, SharingStarted.Eagerly, emptySet())

    init {
        // Each new FCM token is registered under whoever is signed in.
        PushCenter.onToken = { scope.launch { registerPush() } }
        // A block (from any device) hides cards: the screens showing cards read them again, past the caches.
        conversations.onBlocksChanged = { noteCardChange() }
        // client-config changed a switch (its first answer on this install, or the server sending the app back):
        // the live lists start again on the path it says.
        scope.launch {
            clientConfig.config.map { Features.of(it) }.distinctUntilChanged().drop(1).collect {
                val who = uid
                if (who != null && _phase.value == Phase.SignedIn) startLive(who)
            }
        }
        // The block list as Firestore says it, kept for the next cold start's lists.
        scope.launch {
            conversations.blockedIds.collect { ids ->
                val who = uid
                if (ids != null && who != null) kept?.of(who)?.saveBlocked(ids)
            }
        }
    }

    fun start(onSignedIn: suspend () -> Unit) {
        auth.addAuthStateListener { a ->
            val next = a.currentUser?.uid
            if (next == uid && _phase.value != Phase.Restoring) return@addAuthStateListener
            val previous = uid
            uid = next
            _signedInUid.value = next
            cardCache.clear()
            thoughtMap.queue?.stop()
            thoughtMap = newThoughtMap()
            draftOutbox?.stop()
            draftOutbox = next?.let(::outboxFor)?.also { it.start() }
            writerChange = null
            // Signed out (deletion signs out too) or someone else signed in: nothing of the account stays.
            // Its listeners stop first; the next account's start once Firestore's copy of it is gone.
            notifications.stop()
            conversations.stop()
            signalListener.stop()
            outboxes.clear()
            noteSends.clear()
            val forgetting = previous?.let(::forget)
            chatDrafts.start(next)
            _keptBlocks.value = emptySet()
            // The invites' memory (spec §3–4) is the account's, on this install.
            notifySettingsRead?.cancel()
            _notifySettings.value = null
            _cardPageOpens.value = next?.let { prefs.getInt(cardOpensKey(it), 0) } ?: 0
            _invitesAnswered.value = next?.let { who -> NotificationSwitch.entries.filter { prefs.getBoolean(inviteKey(who, it), false) }.toSet() } ?: emptySet()
            meReadAt = 0L
            _profile.value = Profile.Unknown
            // A profile this device has already seen lets the tabs open at once; otherwise wait for /me.
            _entry.value = if (next != null && prefs.getBoolean(profileKey(next), false)) Entry.App else Entry.Waiting
            _deletionDate.value = null
            _phase.value = if (next == null) Phase.SignedOut else Phase.SignedIn
            com.resonance.kit.visual.LaunchTrace.mark(if (next == null) "signed out" else "signed in (restored)")
            if (next != null) {
                _signedOutForDeletion.value = false
                val listen = { if (uid == next) startLive(next) }
                if (forgetting == null) listen() else scope.launch { forgetting.join(); listen() }
                scope.launch { restoreKept(next) }
                scope.launch { runCatching { onSignedIn() } }
                scope.launch { registerPush() }
                // What the last launch read and couldn't send (round 26 §U7.2).
                scope.launch { sendPendingReadings(next) }
            }
        }
    }

    /** The live lists (and the one signal listener), on the paths client-config says now. */
    private fun startLive(who: String) {
        if (features.signals) signalListener.start(who) else signalListener.stop()
        notifications.start(who)
        conversations.start(who)
    }

    /** Whose ID token the SDK last handed over, and when it ends (ms since the epoch). */
    private data class TokenClock(val uid: String, val expiresAt: Long)

    @Volatile private var tokenClock: TokenClock? = null

    /**
     * Whether an API call can go at once: the SDK holds the signed-in account's ID token, good for more than
     * [com.resonance.kit.reading.TokenFreshness.MARGIN_MILLIS] — it renews one nearer its end before handing it
     * over, and after an hour away renews it behind a Play Integrity attestation, a few seconds in all (the card
     * page draws the public story meanwhile). False before the first token of a launch.
     */
    fun tokenAtHand(now: Long = System.currentTimeMillis()): Boolean {
        val uid = auth.currentUser?.uid ?: return false
        val clock = tokenClock?.takeIf { it.uid == uid } ?: return false
        return com.resonance.kit.reading.TokenFreshness.atHand(clock.expiresAt, now)
    }

    /** The ID token; a forced refresh that fails for good signs the person out. */
    private suspend fun idToken(forceRefresh: Boolean): String? {
        val user = auth.currentUser ?: return null
        return try {
            val result = user.getIdToken(forceRefresh).await()
            tokenClock = TokenClock(user.uid, result.expirationTimestamp * 1000)
            result.token.also { com.resonance.kit.visual.LaunchTrace.mark("id token") }
        } catch (e: FirebaseAuthInvalidUserException) {
            if (forceRefresh) auth.signOut()
            null
        }
    }

    /** The account's profile and blocks as this device last read them: the card box draws at once. */
    private suspend fun restoreKept(who: String) {
        val account = kept?.of(who) ?: return
        account.blocked()?.let { if (uid == who) _keptBlocks.value = it }
        // A kept profile without a pen name opens nothing: /me decides where it goes.
        val me = account.me()?.takeIf { Entry.of(it) == Entry.App } ?: return
        val now = _profile.value
        if (uid == who && (now == Profile.Unknown || now == Profile.Loading || now == Profile.Failed)) {
            _profile.value = Profile.Loaded(me)
            _deletionDate.value = me.deletion?.purgeAfter
        }
    }

    /**
     * Empties what the account left on the device: the HTTP cache, what the screens kept and its
     * unsent notes. Its calls still running stop at once, before the next account's first call goes out.
     */
    private fun forget(who: String): Job {
        httpCaching.cancelCalls()
        scope.launch(NonCancellable + Dispatchers.IO) {
            httpCaching.evict()
            kept?.clear(who)
            // The last share's pictures (a card picture names its author).
            shareFiles?.let(ShareFiles::clear)
            // The pictures of its conversations: read, and sent from here.
            chatPictures?.clear()
        }
        // The notes it wrote and didn't send: words to someone, kept for this account alone.
        noteDraftStore?.forget(who)
        // Its drafts' words not sent yet, as Firestore's own queue of them goes below — at once, not in a coroutine
        // that could run after the same account signed in again and started its outbox from what was kept.
        (draftOutboxPrefs ?: prefs).edit().remove(outboxKey(who)).apply()
        // How it read cards, not sent yet (round 26 §U7).
        readingReports?.forget(who)
        selfFace = null
        // Its unsent messages (round 22) and the stickers it sent last, likewise.
        chatDrafts.forget(who)
        stickerRecentsStore?.forget(who)
        // The pushes it got, still in the shade, what this install told the server, and the mark that it has a profile.
        PushCenter.clearDelivered()
        PushCenter.lastRegistration = null
        // Its pushes stop here even when the unregister never reached the server.
        scope.launch(NonCancellable) { PushCenter.forgetToken(config.usesEmulator) }
        prefs.edit().remove(profileKey(who)).remove(cardOpensKey(who))
            .apply { NotificationSwitch.entries.forEach { remove(inviteKey(who, it)) } }.apply()
        // Firestore's own copy of it: messages, notifications, drafts, writes not yet sent.
        return scope.launch { withContext(NonCancellable) { AppFirebase.clearLocalData() } }
    }

    /** Firestore's connection, started afresh on a return after a while away (every live list at once). */
    private val reconnects = ForegroundReconnect(reconnect = AppFirebase::reconnect)

    /** The app left the screen (`at`: elapsed time, sleep counted); how long it stays away decides what [enteredForeground] does. */
    fun enteredBackground(at: Long = SystemClock.elapsedRealtime()) {
        _onScreen.value = false
        reconnects.left(at)
    }

    /**
     * The app came back to the foreground: after a while away Firestore's streams start afresh, so the
     * thread on screen, the Messages list, the badges and the bell catch up at once ([ForegroundReconnect]);
     * a profile read long ago is read again (it stays on screen meanwhile).
     */
    fun enteredForeground(now: Long = System.currentTimeMillis(), at: Long = SystemClock.elapsedRealtime()) {
        _foregrounded.value = now
        _onScreen.value = true
        // client-config: at launch (the first start), then at most every few minutes.
        scope.launch { clientConfig.refresh() }
        reconnects.cameBack(at, signedIn = _phase.value == Phase.SignedIn)
        // Live lists whose listener failed (or whose people couldn't be read) listen again.
        if (_phase.value == Phase.SignedIn) {
            // Words that waited offline go now rather than at their next retry.
            draftOutbox?.kick()
            signalListener.resume()
            notifications.resume()
            conversations.resume()
        }
        if (_phase.value == Phase.SignedIn && meReadAt != 0L && now - meReadAt > FeedLoader.STALE_AFTER.inWholeMilliseconds) {
            scope.launch { loadMe() }
        }
    }

    suspend fun loadMe() {
        val asked = uid ?: return
        // What is on screen (the profile as last read) stays while it is read again.
        val shown = _profile.value as? Profile.Loaded
        if (shown == null) _profile.value = Profile.Loading
        meReadAt = System.currentTimeMillis()
        val result = try {
            Profile.Loaded(reading.me())
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiFailure) {
            // Only the contract's "this account has no profile yet" — not a bare 404 from a proxy.
            if (e.isNotFound) Profile.Missing else Profile.Failed
        } catch (e: Exception) {
            Profile.Failed
        }
        // Someone else signed in meanwhile: their own load decides.
        if (uid != asked) return
        when (result) {
            is Profile.Loaded -> setMe(result.me)
            Profile.Missing -> {
                _profile.value = Profile.Missing
                prefs.edit().remove(profileKey(asked)).apply()
                scope.launch(Dispatchers.IO) { kept?.clear(asked) }
                _entry.value = Entry.Onboarding
            }
            else -> {
                // A failed read keeps the profile already on screen; with none, the card box offers the retry.
                if (_profile.value !is Profile.Loaded) _profile.value = result
                if (_entry.value == Entry.Waiting) _entry.value = Entry.App
            }
        }
    }

    /**
     * Onboarding: the new account's pen name, region and writing language
     * (POST /api/v1/me). An account that already had a profile gets it back
     * unchanged — named, if it had no pen name; a name taken meanwhile throws a
     * conflict [ApiFailure]. Named, the account opens on the tabs as any sign-in
     * does: the home feed first, not the writer.
     */
    suspend fun createProfile(handle: String, region: String, primaryLocale: String) {
        val me = profiles.create(handle, region, primaryLocale)
        setMe(me)
    }

    /** Settings' profile fields (PATCH /api/v1/me): null leaves one as it is. */
    suspend fun updateProfile(handle: String? = null, bio: String? = null, region: String? = null): Me {
        val me = profiles.update(handle, bio, region)
        setMe(me)
        return me
    }

    /**
     * A new profile photo (design note B7): the framed square up through /api/upload as an avatar
     * (the server fits it to 256), then saved on the profile as the web saves it — the owner's own
     * `users/{uid}` write ([ProfilePhoto.fields]), which the rules take for a file we stored; no v1
     * field carries it — and Me read again past the HTTP cache, so the settings row, the card box
     * and the writer's byline show it (other screens on their next read).
     */
    suspend fun setAvatar(jpeg: ByteArray) {
        val who = uid ?: throw IllegalStateException("Signed out")
        val url = writing.upload(jpeg, "avatar.jpg", "image/jpeg", purpose = ProfilePhoto.PURPOSE)
        if (features.apiSocial) {
            // PATCH /me answers the profile as it now is.
            val me = social.setAvatar(url)
            if (uid == who) setMe(me)
            return
        }
        AppFirebase.db.collection("users").document(who).set(ProfilePhoto.fields(url), SetOptions.merge()).await()
        noteOwnWrite()
        loadMe()
    }

    /**
     * The profile as the API returned it, with the account's scheduled deletion; the device
     * remembers the account has one (and the profile, for the next cold start) — once it has a
     * pen name: one without is sent to choose it ([Entry.of]), and is asked for again next time.
     */
    private fun setMe(me: Me) {
        _profile.value = Profile.Loaded(me)
        _deletionDate.value = me.deletion?.purgeAfter
        val entry = Entry.of(me)
        uid?.let { who ->
            if (entry == Entry.App) {
                prefs.edit().putBoolean(profileKey(who), true).apply()
                scope.launch { kept?.of(who)?.saveMe(me) }
            } else {
                prefs.edit().remove(profileKey(who)).apply()
            }
        }
        _entry.value = entry
    }

    private fun profileKey(uid: String) = "hasProfile:$uid"

    /**
     * The "Continue with Google" button: Sign in with Google's own button flow
     * (GetSignInWithGoogleOption) — the account chooser, which can also add an
     * account — rather than the bottom sheet of accounts already on the
     * device, which fails outright on a phone without one.
     */
    suspend fun signInWithGoogle(context: Context) = signIn {
        val option = GetSignInWithGoogleOption.Builder(context.getString(R.string.default_web_client_id)).build()
        val result = CredentialManager.create(context).getCredential(context, GetCredentialRequest.Builder().addCredentialOption(option).build())
        val credential = result.credential
        check(credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
            "unexpected credential ${credential.type}"
        }
        val google = GoogleIdTokenCredential.createFrom(credential.data)
        auth.signInWithCredential(GoogleAuthProvider.getCredential(google.idToken, null)).await()
    }

    /** Email and password — emulator builds only, for the seeded test accounts. */
    suspend fun signIn(email: String, password: String) = signIn { auth.signInWithEmailAndPassword(email, password).await() }

    /**
     * This install stops getting the account's pushes: ask with the ID token the person still has
     * (usually cached), then sign out without waiting for the answer (iOS's SessionStore.signOut).
     * By installation id, always — whether or not this run has fetched its FCM token yet, the
     * server may hold one from an earlier run.
     */
    fun signOut() {
        val user = auth.currentUser ?: return auth.signOut()
        scope.launch {
            val token = runCatching { user.getIdToken(false).await().token }.getOrNull()
            auth.signOut()
            if (token == null) return@launch
            // Its own client: signing out cancels the calls of the shared one.
            val signedOut = PushApi(ApiConfiguration(config.origin) { token })
            runCatching { signedOut.unregister(PushCenter.installationId) }
        }
    }

    fun setLanguage(language: Strings.Language) {
        Strings.language = language
        prefs.edit().putString(LANGUAGE_KEY, language.tag).apply()
        _languageEpoch.value += 1
        // Pushes are written in the app's language, and the channel is named in it.
        PushCenter.createChannel()
        scope.launch { registerPush() }
    }

    // Push

    /** The push registration on its way, if any. */
    private var pushSending: PushRegistration? = null

    /**
     * This install gets the signed-in person's pushes (again whenever the token, the language, the
     * app's version or the time zone changes — and once a day; not on every cold start, see [PushRegistration]).
     */
    suspend fun registerPush() {
        val token = PushCenter.token
        val uid = uid
        if (_phase.value != Phase.SignedIn || uid == null || token == null || !PushCenter.canNotify) return
        val wanted = PushRegistration(
            PushCenter.installationId, uid, token, Strings.language.tag, BuildConfig.VERSION_NAME, PushCenter.CAPABILITIES.joinToString(","),
            timeZone = ZoneId.systemDefault().id,
        )
        // Nor twice at once (a new token and a sign-in arrive together; both run on the main thread).
        if (PushRegistration.isFresh(PushCenter.lastRegistration, wanted, System.currentTimeMillis()) || pushSending == wanted) return
        pushSending = wanted
        try {
            pushApi.register(wanted.installationId, token, Strings.language, wanted.version, PushCenter.CAPABILITIES, wanted.timeZone)
            if (this.uid == uid) PushCenter.lastRegistration = wanted.encode(System.currentTimeMillis())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            android.util.Log.w("Session", "push registration failed", e)
        } finally {
            pushSending = null
        }
    }

    /**
     * The person let the app notify — the permission given, or notifications turned on in the
     * system settings and back: this install registers now, rather than at the next launch
     * ([registerPush] skips while notifications can't show).
     */
    fun pushesAllowed() {
        scope.launch { registerPush() }
    }

    /**
     * Settings → Notifications' switches, read afresh each time the section opens. A flip is sent on
     * the session's scope, so leaving the section right after it doesn't drop it.
     */
    fun notificationSwitches(): NotificationSwitches =
        NotificationSwitches(
            scope,
            read = { notificationSettings.get().also(::knowNotifySettings) },
            write = { switch, on -> notificationSettings.set(switch, on).also(::knowNotifySettings) },
        )

    // Invites (docs/specs/notification-asks.md §3–4)

    private val _notifySettings = MutableStateFlow<NotificationSettings?>(null)
    /** The push switches as last read or written this session (null until read): what the invites go by. */
    val notifySettings: StateFlow<NotificationSettings?> = _notifySettings
    private var notifySettingsRead: Job? = null

    private fun knowNotifySettings(settings: NotificationSettings) {
        _notifySettings.value = settings
    }

    /** Reads the switches once a session, when an invite's reason first holds (a failure tries again next time it is asked). */
    fun readNotifySettingsOnce() {
        val who = uid ?: return
        if (_notifySettings.value != null || notifySettingsRead?.isActive == true) return
        notifySettingsRead = scope.launch {
            try {
                val settings = notificationSettings.get()
                if (uid == who) knowNotifySettings(settings)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                android.util.Log.w("Session", "notification settings not read", e)
            }
        }
    }

    /** An invite's 好，通知我: [switch] on, saved (a failure throws; the invite stays). */
    suspend fun turnOnPush(switch: NotificationSwitch) {
        val who = uid
        val saved = notificationSettings.update(mapOf(switch to true))
        if (uid == who) knowNotifySettings(saved)
    }

    private val _cardPageOpens = MutableStateFlow(0)
    /** How many card pages this account has opened on this install (§3: the evening card is offered from [NotifyAskRules.CARD_OPENS_FOR_PICKS]). */
    val cardPageOpens: StateFlow<Int> = _cardPageOpens

    /** A card page opened (any card): counted, up to the number the invite needs. */
    fun cardPageOpened() {
        val who = uid ?: return
        val now = _cardPageOpens.value
        if (now >= NotifyAskRules.CARD_OPENS_FOR_PICKS) return
        _cardPageOpens.value = now + 1
        prefs.edit().putInt(cardOpensKey(who), now + 1).apply()
    }

    private val _invitesAnswered = MutableStateFlow<Set<NotificationSwitch>>(emptySet())
    /** The invites this account has answered on this install — 不用了, or turned on: they never show again. */
    val invitesAnswered: StateFlow<Set<NotificationSwitch>> = _invitesAnswered

    fun answerInvite(switch: NotificationSwitch) {
        val who = uid ?: return
        _invitesAnswered.value = _invitesAnswered.value + switch
        prefs.edit().putBoolean(inviteKey(who, switch), true).apply()
    }

    private fun cardOpensKey(uid: String) = "cardPageOpens:$uid"
    private fun inviteKey(uid: String, switch: NotificationSwitch) = "notifyInvite:$uid:${switch.name}"

    // Account deletion

    /**
     * Schedules deletion; the server revokes every session, so sign out here too. This install
     * stops getting the account's pushes first, while its token is still good (after the
     * revocation the server would refuse the request); should the scheduling fail, it registers
     * again.
     */
    suspend fun scheduleDeletion() {
        PushCenter.lastRegistration = null
        runCatching { pushApi.unregister(PushCenter.installationId) }
        try {
            account.scheduleDeletion()
        } catch (e: Exception) {
            registerPush()
            throw e
        }
        _signedOutForDeletion.value = true
        auth.signOut()
    }

    suspend fun cancelDeletion() {
        account.cancelDeletion()
        _deletionDate.value = null
        // The profile kept for the next cold start no longer has it either.
        me?.let { setMe(it.copy(deletion = null)) }
    }

    companion object {
        const val LANGUAGE_KEY = "appLanguage"
        /** Where the last client-config answer is kept (the device's, not the account's: it outlives a sign-out). */
        private const val CLIENT_CONFIG_KEY = "clientConfig"
    }

    private suspend fun signIn(work: suspend () -> Unit) {
        _signingIn.value = true
        _signInError.value = null
        try {
            work()
        } catch (e: GetCredentialCancellationException) {
            // The person closed the sheet.
        } catch (e: Exception) {
            android.util.Log.w("Session", "sign-in failed", e)
            _signInError.value = L10n.Auth.signInError
        } finally {
            _signingIn.value = false
        }
    }
}
