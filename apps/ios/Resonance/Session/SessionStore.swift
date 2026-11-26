import DesignSystem
import FirebaseAuth
import GoogleSignIn
import Observation
import ResonanceAPI
import ResonanceKit
import SafariServices
import Synchronization
import UIKit
import UserNotifications

/// Who is signed in, and their profile as the API sees it.
///
/// Firebase Auth owns the sign-in state (it persists across launches and
/// refreshes the ID token); every API call asks it for a fresh token.
@Observable
final class SessionStore {
    enum Phase: Equatable { case restoring, signedOut, signedIn }
    enum ProfileState: Equatable { case unknown, loading, loaded, missing, failed(String) }

    /// Where a signed-in person lands: the tabs, or onboarding (the pen-name
    /// step) when the API says the account has no profile yet — or one that
    /// never got a pen name.
    enum Landing: Equatable {
        /// The loader, until the first answer about a new sign-in's profile —
        /// so a new account never glimpses the tabs before onboarding.
        case pending
        case onboarding
        case tabs

        /// What an answer about the profile does to it. Only the API's own
        /// "no profile yet" (404 not_found), or a profile without a pen name,
        /// opens onboarding; a failed request (offline, a server error) can
        /// only let a waiting person into the tabs, never send anyone to onboarding.
        func after(_ answer: ProfileAnswer) -> Landing {
            switch answer {
            case .found: .tabs
            case .missing, .unnamed: .onboarding
            case .failed: self == .pending ? .tabs : self
            }
        }
    }

    /// `unnamed`: a profile that never got a pen name (older accounts can have
    /// one). It can reach no one — notes, messages and resonances take a pen
    /// name — so it goes through onboarding, where choosing one names it
    /// (POST /api/v1/me), as the web's AppShell does.
    enum ProfileAnswer {
        case found, unnamed, missing, failed

        static func of(_ me: Components.Schemas.Me) -> ProfileAnswer {
            me.handle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .unnamed : .found
        }
    }

    private(set) var phase: Phase = .restoring
    private(set) var uid: String?
    private(set) var me: Components.Schemas.Me?
    private(set) var profile: ProfileState = .unknown
    private(set) var landing: Landing = .pending
    private(set) var isSigningIn = false
    var signInError: String?

    /// When a scheduled account deletion will run (the undo banner shows until
    /// then): it comes with the account (`Me.deletion`), the kept one on a cold start.
    var deletionDate: Date? { me?.deletion?.value1.purgeAfter }
    /// Cancels of a scheduled deletion here, so a /me answer asked for before one
    /// (still on its way when the person tapped undo) can't bring the banner back.
    @ObservationIgnored private var deletionCancels = DeletionCancels()
    /// Set when the app signed the person out because they scheduled deletion.
    private(set) var signedOutForDeletion = false
    /// Bumped when the interface language changes, so the whole UI re-renders.
    private(set) var languageEpoch = 0
    /// Bumped when the app comes back to the foreground with what it shows
    /// grown old (`ForegroundRefresh`): the screens drawing kept answers ask
    /// the server again, keeping theirs on screen meanwhile.
    private(set) var awayRefreshes = 0
    @ObservationIgnored private var foreground = ForegroundRefresh(last: .now)
    /// The last change in who this account is connected with (`ConnectionsMove`): the screens
    /// showing what a connection opens ask again when it concerns their person.
    private(set) var connectionsMoved = ConnectionsMove()
    /// The block list kept from the last run, until the live one arrives.
    private var keptBlocked: Set<String> = []

    let config: AppConfig
    /// The API's HTTP cache, the signed-in account's only (its own URLCache).
    let httpCache = APIHTTPCache.standard()
    /// The answers a cold start draws before the network has said anything.
    let kept = APICache.standard()
    /// Notes typed and not sent, per card (the signed-in account's only): the composer starts from them.
    let noteDrafts = NoteDrafts.standard()
    /// Messages left unsent in each conversation (round 22 §4.4), this account's alone.
    let chatDrafts = ChatDrafts.standard()
    /// Notes sent on after their composer closed: their client ids, refusals and the toast's 再寄一次 (round 21).
    let noteSends = NoteSends()
    let api: Client
    let account: AccountAPI
    let writing: WritingAPI
    let notifications = NotificationsStore()
    let conversations = ConversationsStore()
    /// What the server says to this build: the paths to take, and whether it is too old (Phase 2 of the middleware
    /// decouple). Asked at launch and on the way back to the foreground; the last answer kept on disk.
    let clientConfig: ClientConfigStore
    /// `signals/{uid}`: what tells the lists read through the API to pull again (and their 60 s foreground pull).
    let signals = SignalListener()
    /// Cards seen in lists, drawn while a card's page loads (this account's only).
    let cardPreviews = CardPreviewCache()
    /// The card reads this run has reported, by account and card (never shown).
    let cardReads: CardReads
    /// How each page view of someone else's card was read (round 26 §U7), kept until the server has it.
    let readingReports: ReadingReports
    /// The writer's saves on their way to `/api/v1` (`features.apiDrafts`), kept on the device until the server has
    /// them — sent whatever the flag says now, so nothing written under it is lost.
    let draftOutbox: DraftOutbox
    /// The app's one toast (「已移到垃圾桶 · 復原」, 「已還原」): shown over the tabs' foot by the shell
    /// (`MainTabView`'s ToastHost), so it outlives the page that asked for it.
    let toasts = ToastCenter()
    /// Asking for notifications in context: the reply ask after reaching someone, and the invites on the
    /// feed and the conversations (this account's memory on this install).
    let notifyAsks: NotificationAsks
    /// 「已還原 — 這張卡片回來了，但不再與原本那張卡片共振」: a resonance restored from the trash that came
    /// back on its own. Said in a notice the shell draws (it outlives whatever restored the card: the
    /// toast's 復原 after the card's ⋯ left with its card).
    var restoredAloneNotice = false
    /// The messages this account sent that are still on their way, one queue per conversation
    /// (they outlive the thread that sent them; emptied when the account changes).
    let outboxes: ChatOutboxes
    /// The pictures of this account's conversations, read with its credentials (emptied when the account changes).
    let chatImages: ChatImageStore
    /// The account's thought map, kept between visits so opening it again within a
    /// while shows it at once without reading a hundred cards (ThoughtMapStore.open).
    private(set) var thoughtMap: ThoughtMapStore
    let push = PushCenter.shared
    /// A link into the app (a universal link, the Smart App Banner's 打開) waiting for the tabs to open it.
    let links = LinkInbox()
    @ObservationIgnored private var listener: AuthStateDidChangeListenerHandle?
    /// The last account's local data is being cleared: the next one's lists wait for it (`apply`).
    @ObservationIgnored private var forgettingAccount = false
    @ObservationIgnored private let apple = AppleSignIn()

    init(config: AppConfig) {
        self.config = config
        let configuration = APIConfiguration(origin: config.origin, idToken: { force in try await Self.idToken(forceRefresh: force) })
        // Story pictures are drawn from this site's hosts only; any other is a link (StoryPictures).
        StoryPictures.siteHost = config.origin.host(percentEncoded: false)?.lowercased()
        // A sticker this build doesn't carry is read from the site (round 22).
        StickerLibrary.shared.origin = config.origin
        let client = ResonanceClient.make(configuration, cache: httpCache)
        api = client
        cardReads = CardReads { try await ReadingAPI(client: client).countRead($0) }
        readingReports = ReadingReports { id, report in try await ReadingAPI(client: client).reportReading(id, report) }
        draftOutbox = DraftOutbox(send: .init(DraftsAPI(client: client)), file: DraftOutbox.standardFile())
        outboxes = ChatOutboxes(messaging: { MessagingAPI(client: client) }, sent: { PushCenter.shared.reachedOut(.reply) })
        chatImages = ChatImageStore { id, size in try await MessagingAPI(client: client).chatImage(id, thumb: size == .thumb) }
        account = AccountAPI(configuration)
        // Emptying the trash waits 70 s for each page's answer, not the app's 30 (round 8 §6.2).
        writing = WritingAPI(client: api, configuration: configuration,
                             slowClient: ResonanceClient.make(configuration, cache: httpCache, session: AppHTTP.slowSession))
        thoughtMap = ThoughtMapStore(api: ReadingAPI(client: api))
        clientConfig = ClientConfigStore(fetch: { try await ClientConfigAPI(client: client).fetch() })
        let settingsAPI = NotificationSettingsAPI(client: client)
        notifyAsks = NotificationAsks(permission: { await PushCenter.shared.permission() },
                                      ask: { await PushCenter.shared.askIfUndetermined() },
                                      fetch: { try await settingsAPI.settings() }, save: { try await settingsAPI.set($0, $1) })
        if let saved = UserDefaults.standard.string(forKey: Self.languageKey), let language = Strings.Language(rawValue: saved) {
            Strings.shared.language = language
        }
        listener = Auth.auth().addStateDidChangeListener { [weak self] _, user in
            MainActor.assumeIsolated { self?.apply(user?.uid) }
        }
        push.onToken = { [weak self] _ in Task { await self?.registerPush() } }
        let (asks, toasts) = (notifyAsks, toasts)
        push.onReachedOut = { moment in Task { await asks.reachedOut(moment) } }
        asks.tell = { message, offersSettings in
            toasts.show(message, action: offersSettings ? ToastCenter.Action(
                label: L10n.NotifyAsk.openSettings, accessibilityLabel: "\(message) · \(L10n.NotifyAsk.openSettings)") {
                if let url = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(url) }
            } : nil)
        }
        // Someone blocked or unblocked (here or on another device): what a list showed may no longer be theirs to see.
        conversations.onBlocksChange = { [weak self] in
            self?.cardPreviews.clear()
            self?.noteOwnWrite()
        }
        conversations.onBlocks = { [weak self] ids in
            guard let self, let uid else { return }
            kept.save(ids.sorted(), as: .blocked, uid: uid)
        }
        // Connected or no longer (a resonance or a take-back, an answered letter, a block — anyone's, anywhere).
        conversations.onConnectionsChange = { [weak self] people in self?.connectionsChanged(people) }
        // The server changed the paths: the live lists start again on the new ones.
        clientConfig.onFeaturesChange = { [weak self] _ in self?.restartLive() }
        Task { [clientConfig] in await clientConfig.refresh() }
    }

    /// The live lists of `uid` on the paths `clientConfig` names: the bell and the conversations through the API
    /// with `apiBell` / `apiInbox` / `apiSocial` — pulled when `signals/{uid}` moves (listened to with `signals`) —
    /// else their Firestore listeners, as before.
    private func startLive(_ uid: String) {
        let paths = livePaths
        signals.start(uid: uid, listens: paths.signals)
        let inbox = InboxAPI(client: api)
        // Each read of the bell fetches its rows' cards and covers ahead, so 通知 opens on them.
        notifications.makeExtras = { [weak self] in self.map { BellExtras.make(reading: $0.reading, readPeople: $0.peopleReader) } }
        notifications.start(uid: uid, bell: paths.bell ? inbox : nil, signals: signals)
        conversations.readPeople = peopleReader ?? { ids in await PeopleBook.readEach(ids) { await ConversationsStore.read($0) } }
        conversations.start(uid: uid, inbox: paths.conversations ? inbox : nil,
                            social: paths.social ? SocialAPI(client: api) : nil, signals: signals)
        // The thought map through GET /me/thought-map and op batches with `apiThoughtMap` (read again on `map`).
        thoughtMap.use(paths.thoughtMap ? ThoughtMapAPI(client: api) : nil, signals: signals)
    }

    private func stopLive() {
        notifications.stop()
        conversations.stop()
        signals.stop()
    }

    /// The paths changed under a signed-in account (a client-config answer): its lists start again on them.
    private func restartLive() {
        guard phase == .signedIn, let uid, !forgettingAccount else { return }
        stopLive()
        startLive(uid)
    }

    /// The paths this run's reads and writes take.
    var livePaths: LivePaths { LivePaths(clientConfig.features) }

    /// People by id the API's way (GET /users, 30 at a time) with `features.apiSocial`; nil: the older path.
    var peopleReader: (@Sendable (Set<String>) async -> [String: PeopleBook.Read])? {
        guard livePaths.social else { return nil }
        let social = SocialAPI(client: api)
        return { ids in
            do { return PeopleBook.reads(try await social.users(Array(ids))) } catch {
                return Dictionary(uniqueKeysWithValues: ids.map { ($0, PeopleBook.Read.failed) })
            }
        }
    }

    /// Who this account is connected with changed: what the server said about it (a profile's
    /// `isConnected`, a card for connections only) may be in the HTTP cache, so the next GET asks
    /// again; then the screens showing it are told (`connectionsMoved`).
    func connectionsChanged(_ people: Set<String>) {
        guard !people.isEmpty else { return }
        httpCache.freshness.invalidate()
        connectionsMoved = connectionsMoved.next(people)
    }

    var reading: ReadingAPI { ReadingAPI(client: api) }
    var profiles: ProfileAPI { ProfileAPI(client: api) }
    var safety: SafetyService? {
        let freshness = httpCache.freshness
        let social = livePaths.social ? SocialAPI(client: api) : nil
        let conversations = conversations
        return uid.map { me in
            SafetyService(uid: me, api: SafetyAPI(client: api), onWrite: freshness.invalidate, social: social,
                          onBlockChange: { other, blocked in
                              conversations.blockChanged(other, blocked: blocked)
                              // Their pushes, and their name where the system keeps who wrote, go with them.
                              if blocked { PushCenter.forgetConversation(ThreadModel.pairId(me, other)) }
                          })
        }
    }
    var bookmarks: BookmarkService? {
        let freshness = httpCache.freshness
        let social = livePaths.social ? SocialAPI(client: api) : nil
        return uid.map { BookmarkService(uid: $0, onWrite: freshness.invalidate, social: social, reading: reading) }
    }
    /// Drafts and pending edits: through `/api/v1` and the outbox with `features.apiDrafts`, else Firestore.
    var drafts: DraftService? {
        guard let uid else { return nil }
        guard livePaths.drafts else { return DraftService(uid: uid) }
        return DraftService(uid: uid, outbox: draftOutbox, api: DraftsAPI(client: api), reading: reading, writing: writing)
    }
    var hints: HintService? {
        let social = livePaths.social ? SocialAPI(client: api) : nil
        return uid.map { HintService(uid: $0, social: social, profile: profiles) }
    }
    var messaging: MessagingAPI { MessagingAPI(client: api) }
    var pushAPI: PushAPI { PushAPI(client: api) }
    var notificationSettings: NotificationSettingsAPI { NotificationSettingsAPI(client: api) }
    /// The people this account has blocked: the live list, or until it has
    /// arrived the one kept from the last run — what kept answers are
    /// filtered with before they're drawn.
    var blockedIds: Set<String> { conversations.blockedIds ?? keptBlocked }

    /// The viewer wrote something the API doesn't see (a draft, a bookmark, a
    /// block — straight to Firestore): the next GET of every URL asks the
    /// server again instead of trusting the HTTP cache. Writes through the API
    /// do this themselves (`FreshnessMiddleware`).
    func noteOwnWrite() {
        httpCache.freshness.invalidate()
    }

    // MARK: - Coming back

    /// The app is in the foreground again: when what the screens show was
    /// last asked for long enough ago, they ask again (`awayRefreshes`),
    /// the profile with them. Returns whether they do.
    @discardableResult
    func cameBack(now: Date = .now) -> Bool {
        guard phase == .signedIn else { return false }
        signals.setForeground(true)
        readingReports.flush(uid: uid)
        draftOutbox.sendNow()
        guard foreground.isStale(at: now) else { return false }
        foreground = ForegroundRefresh(last: now)
        awayRefreshes += 1
        Task { await loadMe() }
        return true
    }

    /// What the account signed in with (settings → account shows them read-only).
    var email: String? { Auth.auth().currentUser?.email }
    var phoneNumber: String? { Auth.auth().currentUser?.phoneNumber }
    /// The account signs in with Apple: deleting it goes through Apple's sheet first (``scheduleDeletion()``).
    var signsInWithApple: Bool { appleUser != nil }
    /// The account's Apple ID, as Firebase keeps it for its apple.com provider.
    private var appleUser: String? { Auth.auth().currentUser?.providerData.first { $0.providerID == "apple.com" }?.uid }

    // MARK: - Language

    static let languageKey = "appLanguage"

    func setLanguage(_ language: Strings.Language) {
        Strings.shared.language = language
        UserDefaults.standard.set(language.rawValue, forKey: Self.languageKey)
        languageEpoch += 1
        // Pushes are written in the app's language.
        Task { await registerPush() }
    }

    // MARK: - Push

    /// The push registration on its way, if any.
    @ObservationIgnored private var pushSending: PushRegistration?

    /// This install gets the signed-in person's pushes (again whenever the token, the language, the
    /// app's version or the time zone changes — and once a day; not on every launch, see PushRegistration).
    func registerPush() async {
        guard phase == .signedIn, let uid, let token = push.token else { return }
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        // PushAPI sends none in place of a zone over the contract's 64 characters.
        let timeZone = TimeZone.current.identifier
        let wanted = PushRegistration(installationId: PushCenter.installationId, uid: uid, token: token,
                                      language: Strings.shared.language.rawValue, version: version, timeZone: timeZone)
        // Sent already today, as it is now: not again on every launch (nor twice at once —
        // a new token and a sign-in arrive together).
        guard !PushRegistration.isFresh(PushCenter.lastRegistration, wanted, now: .now), pushSending != wanted else { return }
        pushSending = wanted
        defer { pushSending = nil }
        do {
            try await pushAPI.register(installationId: wanted.installationId, token: token,
                                       language: Strings.shared.language, appVersion: version, timeZone: timeZone)
            if self.uid == uid { PushCenter.lastRegistration = wanted.encode(sentAt: .now) }
        } catch {
            #if DEBUG
            print("Push registration failed: \(error)")
            #endif
        }
    }

    // MARK: - Account deletion

    /// Schedules deletion; the server revokes every session, so sign out here
    /// too — and nothing of the account stays on the phone meanwhile. An
    /// account that signs in with Apple confirms in Apple's sheet first, which
    /// revokes its Apple token (``AppleTokenRevocation``); closing the sheet
    /// throws `CancellationError` and schedules nothing. This install stops
    /// getting its pushes next, while the token is still good (after the
    /// revocation the server would refuse the request); should the scheduling
    /// fail, it registers again.
    func scheduleDeletion() async throws {
        let apple = self.apple
        try await AppleTokenRevocation(appleUser: appleUser, authorize: { try await apple.authorize() },
                                       revoke: { try await Auth.auth().revokeToken(withAuthorizationCode: $0) }).run()
        PushCenter.lastRegistration = nil
        try? await pushAPI.unregister(installationId: PushCenter.installationId)
        do {
            try await account.scheduleDeletion()
        } catch {
            await registerPush()
            throw error
        }
        kept.removeAll()
        noteDrafts.retainOnly(nil)
        chatDrafts.retainOnly(nil)
        readingReports.retainOnly(nil)
        draftOutbox.start(uid: nil)
        notifyAsks.use(account: nil)
        httpCache.use(account: nil)
        signedOutForDeletion = true
        signOut()
    }

    /// Cancels the scheduled deletion: the banner goes, from the kept account too.
    func cancelDeletion() async throws {
        try await account.cancelDeletion()
        deletionCancels.cancelled()
        // Not through the v1 client: its next GET /me asks the server, not the HTTP cache.
        noteOwnWrite()
        guard let uid, var current = me else { return }
        current.deletion = nil
        me = current
        kept.save(current, as: .me, uid: uid)
    }

    /// The current user's ID token; the SDK renews it before it expires.
    /// A forced refresh that fails for good (the account was deleted or its
    /// sessions revoked) signs the person out instead of leaving them stuck.
    nonisolated static func idToken(forceRefresh: Bool = false) async throws -> String? {
        guard let user = Auth.auth().currentUser else { return nil }
        do {
            let result = try await user.getIDTokenResult(forcingRefresh: forceRefresh)
            tokenClock.withLock { $0 = TokenClock(uid: user.uid, expires: result.expirationDate) }
            LaunchTrace.mark("id token")
            return result.token
        } catch let error as NSError where forceRefresh && error.domain == AuthErrorDomain
            && [AuthErrorCode.userNotFound.rawValue, AuthErrorCode.userTokenExpired.rawValue,
                AuthErrorCode.invalidUserToken.rawValue, AuthErrorCode.userDisabled.rawValue].contains(error.code) {
            await MainActor.run { try? Auth.auth().signOut() }
            return nil
        }
    }

    /// Whose ID token the SDK last handed over, and when it ends.
    nonisolated private struct TokenClock {
        let uid: String
        let expires: Date
    }

    nonisolated private static let tokenClock = Mutex<TokenClock?>(nil)

    /// Whether an API call can go at once: the SDK holds the signed-in account's ID token, good for more than
    /// `TokenFreshness.margin` — it renews one nearer its end before handing it over, and after an hour away
    /// renews it behind an App Check attestation, a few seconds in all (the card page draws the public story
    /// meanwhile). False before the first token of a launch.
    nonisolated static func tokenAtHand(now: Date = .now) -> Bool {
        guard let uid = Auth.auth().currentUser?.uid, let clock = tokenClock.withLock({ $0 }), clock.uid == uid else { return false }
        return TokenFreshness.atHand(expires: clock.expires, now: now)
    }

    private func apply(_ newUID: String?) {
        guard newUID != uid || phase == .restoring else { return }
        let wasRestoring = phase == .restoring
        if wasRestoring { LaunchTrace.mark(newUID == nil ? "session restored (signed out)" : "session restored") }
        let previous = uid
        uid = newUID
        // Only this account's answers are kept from now on: the last one's
        // (signed out, or switched from) go, HTTP cache and all — its unsent notes too.
        httpCache.use(account: newUID)
        kept.retainOnly(newUID)
        noteDrafts.retainOnly(newUID)
        chatDrafts.retainOnly(newUID)
        readingReports.retainOnly(newUID)
        // The writer's saves kept on the device: only this account's, and what it left unsent goes now.
        draftOutbox.start(uid: newUID)
        notifyAsks.use(account: newUID)
        StickerLibrary.shared.use(account: newUID)
        if previous != newUID { noteSends.reset() }
        keptBlocked = newUID.flatMap { kept.value(.blocked, uid: $0) }.map(Set.init) ?? []
        foreground = ForegroundRefresh(last: .now)
        // Drawn until the API answers (the card box's header on a cold start).
        me = newUID.flatMap { kept.value(.me, uid: $0) }
        cardPreviews.clear()
        // Messages still on their way were the last account's, and the pictures read; so was a toast's undo.
        outboxes.clear()
        chatImages.clear()
        toasts.dismiss()
        restoredAloneNotice = false
        push.signedIn = newUID
        // The thought map belongs to the account too (kept between visits while it is signed in).
        thoughtMap = ThoughtMapStore(api: reading)
        profile = .unknown
        phase = newUID == nil ? .signedOut : .signedIn
        // An account this install has seen with a profile opens straight onto the tabs.
        land(newUID != nil && UserDefaults.standard.string(forKey: Self.profiledKey) == newUID ? .tabs : .pending)
        // The last account's listeners stop before anything of it is cleared off the device.
        stopLive()
        // Signed out (deletion signs out too), or switched: what Firestore and the system kept of
        // the last account goes — the next one's listeners start once that is done.
        if previous != nil { PushCenter.lastRegistration = nil }
        let forgetting = previous.map { previous in Task { await Self.forget(previous) } }
        forgettingAccount = forgetting != nil
        if let newUID {
            signedOutForDeletion = false
            Task { [weak self] in
                await forgetting?.value
                guard let self, self.uid == newUID else { return }
                forgettingAccount = false
                startLive(newUID)
                // Reading reports an earlier run couldn't send (the app went away first).
                readingReports.flush(uid: newUID)
            }
            Task { await loadMe() }
            Task { await registerPush() }
        }
        #if DEBUG
        if wasRestoring { autoSignInForTesting() }
        #endif
    }

    /// What the device still holds of an account that signed out (or was
    /// switched from), beyond the API caches and the push registration's
    /// memo `apply` empties: Firestore's local cache (its messages,
    /// notifications and drafts), the pushes still in Notification Center, the
    /// people the system was told wrote to it (`PushCenter.forgetPeople`) and
    /// the badge, a backup the account exported, and the mark that it has a
    /// profile.
    nonisolated static func forget(_ uid: String) async {
        await FirebaseBootstrap.clearLocalData()
        // Its pushes stop here even when the unregister never reached the server.
        await PushCenter.shared.forgetToken()
        // A sign-in to the site made in the in-app browser (a policy page's header offers one) is the account's too.
        await SFSafariViewController.DataStore.default.clearWebsiteData()
        let center = UNUserNotificationCenter.current()
        center.removeAllDeliveredNotifications()
        PushCenter.forgetPeople()
        try? await center.setBadgeCount(0)
        let tmp = FileManager.default.temporaryDirectory
        for name in (try? FileManager.default.contentsOfDirectory(atPath: tmp.path)) ?? [] where name.hasPrefix(exportPrefix) {
            try? FileManager.default.removeItem(at: tmp.appending(path: name))
        }
        if UserDefaults.standard.string(forKey: profiledKey) == uid {
            UserDefaults.standard.removeObject(forKey: profiledKey)
        }
    }

    /// The name an exported backup starts with (settings → account).
    nonisolated static let exportPrefix = "resonance-backup-"

    #if DEBUG
    /// Emulator builds launched with `-email … -password …` sign that seeded
    /// account in on start (switching from whoever was restored), so screens
    /// can be checked without typing.
    private func autoSignInForTesting() {
        let defaults = UserDefaults.standard
        // `-signedOut YES`: the signed-out start, whoever was restored (the release screenshots).
        if config.usesEmulator, defaults.bool(forKey: "signedOut") {
            if Auth.auth().currentUser != nil { signOut() }
            VisualReady.shared.mark("account")
            return
        }
        guard config.usesEmulator, let email = defaults.string(forKey: "email"),
              let password = defaults.string(forKey: "password"),
              Auth.auth().currentUser?.email?.lowercased() != email.lowercased() else { return }
        Task { await signIn(email: email, password: password) }
    }

    /// The release screenshots' sign-in launch (scripts/visual/ready.ts `waitSignedIn`): once the account it was launched
    /// with (`-email`) is signed in and its profile read and kept (or found missing), the app says `account <token>`,
    /// and the harness stops waiting its fixed 10 s. Nothing unless the launch asked for the signal (VisualReady).
    private func markSettledForTesting() {
        guard config.usesEmulator, let email = UserDefaults.standard.string(forKey: "email"),
              Auth.auth().currentUser?.email?.lowercased() == email.lowercased() else { return }
        VisualReady.shared.mark("account")
    }
    #endif

    /// Where a signed-in person lands. Reaching the tabs is when the app
    /// registers for pushes, if they are allowed already; asking waits for the
    /// first note, message or card published (`PushCenter.reachedOut`).
    private func land(_ next: Landing) {
        let arrived = next == .tabs && landing != .tabs
        if arrived { LaunchTrace.mark("landing: tabs") }
        landing = next
        if arrived, phase == .signedIn { Task { await push.registerIfAllowed() } }
    }

    /// The last account this install saw with a profile and its pen name (see `landing`).
    nonisolated static let profiledKey = "profiledAccount"

    /// Asks for the account's profile. A failure keeps whatever was known
    /// (the card box offers a retry); only the API's "no profile yet" sends
    /// the person to onboarding (`Landing.after`).
    func loadMe() async {
        guard let asked = uid else { return }
        let cancels = deletionCancels.count
        profile = .loading
        do {
            let found = try await profiles.me()
            // Signed out, or someone else signed in, while this was on its way.
            guard uid == asked else { return }
            if let found {
                adopt(deletionCancels.answer(found, asked: cancels))
            } else {
                me = nil
                kept.remove(.me, uid: asked)
                profile = .missing
                land(landing.after(.missing))
                if UserDefaults.standard.string(forKey: Self.profiledKey) == asked {
                    UserDefaults.standard.removeObject(forKey: Self.profiledKey)
                }
            }
            #if DEBUG
            markSettledForTesting()
            #endif
        } catch {
            guard uid == asked else { return }
            profile = .failed((error as? APIFailure)?.message ?? error.localizedDescription)
            land(landing.after(.failed))
        }
    }

    /// A profile the API just returned (loaded, created in onboarding, saved
    /// in settings) becomes the session's, and the tabs open — or, while it
    /// has no pen name, onboarding, to choose one.
    func adopt(_ found: Components.Schemas.Me) {
        guard let uid, found.id == uid else { return }
        me = found
        kept.save(found, as: .me, uid: uid)
        profile = .loaded
        let answer = ProfileAnswer.of(found)
        land(landing.after(answer))
        // Only a named profile opens straight onto the tabs next time; one without waits for its answer.
        if answer == .found {
            UserDefaults.standard.set(uid, forKey: Self.profiledKey)
        } else if UserDefaults.standard.string(forKey: Self.profiledKey) == uid {
            UserDefaults.standard.removeObject(forKey: Self.profiledKey)
        }
    }

    // MARK: - Signing in

    func signInWithApple() async {
        await signIn {
            let nonce = AppleSignIn.randomNonce()
            let credential = try await self.apple.request(nonce: nonce)
            guard let token = credential.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
                throw SignInError.missingToken
            }
            let firebase = OAuthProvider.appleCredential(withIDToken: token, rawNonce: nonce, fullName: credential.fullName)
            _ = try await Auth.auth().signIn(with: firebase)
        }
    }

    func signInWithGoogle() async {
        await signIn {
            guard let presenter = UIApplication.shared.topViewController else { throw SignInError.noWindow }
            let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
            guard let idToken = result.user.idToken?.tokenString else { throw SignInError.missingToken }
            let credential = GoogleAuthProvider.credential(withIDToken: idToken, accessToken: result.user.accessToken.tokenString)
            _ = try await Auth.auth().signIn(with: credential)
        }
    }

    /// Email and password — only offered in emulator builds, for the seeded
    /// test accounts (the site itself signs in with Google or Apple).
    func signIn(email: String, password: String) async {
        await signIn { _ = try await Auth.auth().signIn(withEmail: email, password: password) }
    }

    func signOut() {
        let finish = {
            try? Auth.auth().signOut()
            GIDSignIn.sharedInstance.signOut()
        }
        guard Auth.auth().currentUser != nil else { return finish() }
        // This install stops getting the account's pushes: ask with the ID token
        // it still has (usually cached), then sign out without waiting for the answer.
        // By installation id, always — whether or not this launch has its push token
        // yet, the server may hold one from an earlier launch.
        let origin = config.origin
        Task {
            let token = try? await Self.idToken()
            finish()
            guard let token else { return }
            let api = PushAPI(client: ResonanceClient.make(APIConfiguration(origin: origin, idToken: { _ in token })))
            try? await api.unregister(installationId: PushCenter.installationId)
        }
    }

    private func signIn(_ work: @escaping () async throws -> Void) async {
        isSigningIn = true
        signInError = nil
        defer { isSigningIn = false }
        do {
            try await work()
        } catch where SignInError.isCancellation(error) {
            // The person closed the sheet; nothing to report.
        } catch {
            #if DEBUG
            print("Sign-in failed: \(error)")
            #endif
            signInError = L10n.Auth.signInError
        }
    }
}

/// A scheduled deletion cancelled here stays cancelled: an answer about the
/// account asked for before the cancel still names it, and is taken without it.
struct DeletionCancels {
    private(set) var count = 0

    mutating func cancelled() { count += 1 }

    /// `me` as the session takes it, from a request sent when `count` was `asked`.
    func answer(_ me: Components.Schemas.Me, asked: Int) -> Components.Schemas.Me {
        guard asked != count, me.deletion != nil else { return me }
        var me = me
        me.deletion = nil
        return me
    }
}

/// When the screens last asked the server for what they show. Coming back
/// to the foreground after `staleAfter`, or on a new UTC day (today's picks
/// change with it), they ask again.
/// When an ID token the SDK holds still goes out as it is: Firebase Auth renews one in its last five minutes
/// before handing it over (a round trip, and after an hour away an App Check attestation before it).
nonisolated enum TokenFreshness {
    static let margin: TimeInterval = 5 * 60

    static func atHand(expires: Date, now: Date) -> Bool {
        expires.timeIntervalSince(now) > margin
    }
}

struct ForegroundRefresh: Equatable {
    static let staleAfter: TimeInterval = 15 * 60

    let last: Date

    func isStale(at now: Date) -> Bool {
        now.timeIntervalSince(last) > Self.staleAfter || APICache.utcDay(now) != APICache.utcDay(last)
    }
}

enum SignInError: Error {
    case missingToken, noWindow

    static func isCancellation(_ error: Error) -> Bool {
        let e = error as NSError
        return (e.domain == "com.apple.AuthenticationServices.AuthorizationError" && e.code == 1001)
            || (e.domain == kGIDSignInErrorDomain && e.code == GIDSignInError.canceled.rawValue)
    }
}

extension UIApplication {
    /// The view controller to present system sign-in sheets from.
    var topViewController: UIViewController? {
        let window = connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
        var top = window?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }
}

/// A change in who the account is connected with: whose connection began or ended, numbered so
/// that two alike in a row still count as two.
struct ConnectionsMove: Equatable {
    let count: Int
    let people: Set<String>

    init(count: Int = 0, people: Set<String> = []) {
        self.count = count
        self.people = people
    }

    func next(_ people: Set<String>) -> ConnectionsMove {
        ConnectionsMove(count: count + 1, people: people)
    }

    /// Whether it touches `uid` (an unknown person is no one's).
    func concerns(_ uid: String?) -> Bool {
        uid.map(people.contains) ?? false
    }
}

/// Which path each converged read and write takes, from client-config's `features` (Phase 2 of the middleware
/// decouple): true is `/api/v1`, false the older Firestore path kept one release.
struct LivePaths: Equatable {
    /// `signals/{uid}` is listened to.
    let signals: Bool
    /// The bell (GET /me/bell, POST /notifications/read).
    let bell: Bool
    /// The conversations list and the thread (GET /conversations…, POST …/read).
    let conversations: Bool
    /// Blocks, bookmarks, hints, the avatar, people by id, connections.
    let social: Bool
    /// The thought map (GET /me/thought-map, POST /me/thought-map/ops).
    let thoughtMap: Bool
    /// Drafts and pending edits (POST /cards, PATCH …/draft, …/edits/current), through the outbox.
    let drafts: Bool

    init(_ features: ClientFeatures) {
        signals = features.signals
        bell = features.apiBell
        conversations = features.apiInbox
        social = features.apiSocial
        thoughtMap = features.apiThoughtMap
        drafts = features.apiDrafts
    }
}
