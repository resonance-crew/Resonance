import DesignSystem
import Foundation
import Observation
import ResonanceKit

/// A card page's data: the card and the lists around it (web: useCard,
/// useResonanceCards, useReferencedCard, useRelated, useLinkedToCard), in one
/// request — the card brings its resonances, related cards, the cards linking
/// to it (yours only) and the cards its story embeds.
///
/// Opened from a list, the page starts from that list's copy of the card
/// (`placeholder`: byline, cover, title) while the card itself is asked for —
/// and, when the account's ID token has to be renewed first (after an hour away:
/// an App Check attestation, then the token, a few seconds), the public card's
/// story under it (`previewBlocks`, from the CDN's copy every signed-out reader
/// gets), never trusted beyond that either.
/// Read again once shown (an edit, a connection gone), it stays on the page
/// should that read fail; only a card that is gone takes the page with it.
@Observable
final class CardModel {
    enum Phase: Equatable { case loading, loaded, notFound, failed(String) }

    private(set) var phase: Phase = .loading
    private(set) var detail: CardDetail?
    /// The list's copy of the card, drawn until the card arrives; never trusted beyond that.
    private(set) var placeholder: FeedCard?
    /// The story, parsed once when it arrives, its bare web addresses made links.
    private(set) var blocks: [StoryBlock] = []
    /// How the title and story are set and the language they are in, read off both together once the
    /// card arrives (`ScriptRule.storyType`, the web's storyType); from a list's copy, its title and
    /// excerpt until then.
    private(set) var storyType = StoryType(script: .cjk, lang: nil)
    /// The story's h2 and h3, for a wide page's table of contents.
    private(set) var toc: [TocEntry] = []
    private(set) var resonances: [FeedCard] = []
    private(set) var related: [FeedCard] = []
    private(set) var links: [FeedCard] = []
    /// The cards the story embeds that the reader may see, as the server summarised them.
    private(set) var embeds: [FeedCard] = []
    /// The pages of the story's standalone links, as the server read them, by their links' keys.
    private(set) var linkPreviews: [String: LinkPreview] = [:]
    /// The story of the public card as any signed-out reader gets it, drawn under the list's copy while
    /// the card itself waits for the account's token (`mayPreview`); empty otherwise, and once it arrives.
    private(set) var previewBlocks: [StoryBlock] = []

    let key: String
    /// Called with each card the server returns whole (the card, its embeds:
    /// the session's previews keep the freshest copy).
    @ObservationIgnored var onLoaded: (FeedCard) -> Void = { _ in }
    /// Called when the server says the card isn't here (for this reader).
    @ObservationIgnored var onNotFound: (String) -> Void = { _ in }
    /// Called each time the card's page is drawn from the server's answer (`CardReads` counts it).
    @ObservationIgnored var onShown: (CardDetail) -> Void = { _ in }
    private let fetch: @Sendable (String) async throws -> CardDetail
    /// The public card's story with no account (`PublicCardReader`); nil: never asked.
    private let publicStory: (@Sendable (String) async -> PublicCardStory?)?
    /// Whether the card's own read has a token to wait for (signed in, and none good at hand).
    private let tokenToWaitFor: () -> Bool
    /// The people the reader has blocked, as the app knows them.
    private let blocked: () -> Set<String>
    /// The API's origin: a preview's picture is a path of it.
    private let origin: URL
    private var isLoading = false

    init(key: String, placeholder: FeedCard? = nil, origin: URL = URL(string: "https://resonance.channel")!,
         publicStory: (@Sendable (String) async -> PublicCardStory?)? = nil, tokenToWaitFor: @escaping () -> Bool = { false },
         blocked: @escaping () -> Set<String> = { [] },
         fetch: @escaping @Sendable (String) async throws -> CardDetail) {
        self.key = key
        self.placeholder = placeholder
        self.origin = origin
        self.publicStory = publicStory
        self.tokenToWaitFor = tokenToWaitFor
        self.blocked = blocked
        self.fetch = fetch
        if let placeholder { storyType = ScriptRule.storyType(title: placeholder.title, story: placeholder.excerpt) }
    }

    convenience init(key: String, api: ReadingAPI, origin: URL, placeholder: FeedCard? = nil,
                     publicStory: (@Sendable (String) async -> PublicCardStory?)? = nil, tokenToWaitFor: @escaping () -> Bool = { false },
                     blocked: @escaping () -> Set<String> = { [] }) {
        self.init(key: key, placeholder: placeholder, origin: origin, publicStory: publicStory, tokenToWaitFor: tokenToWaitFor,
                  blocked: blocked) { try await api.card($0, include: ReadingAPI.CardInclude.page) }
    }

    /// The source card (if this one responds to another) and the responses,
    /// deduped — the web's ResonanceCards merges them the same way.
    var resonanceSection: [FeedCard] {
        let source = detail?.referenceCard.map { [$0.value1] } ?? []
        var seen = Set<String>()
        return (source + resonances).filter { seen.insert($0.id).inserted }
    }

    /// The card a story's `/card/{key}` link embeds, matched by slug or id;
    /// nil when the reader can't see it (any more), and the link stays a link.
    func embed(for href: String) -> FeedCard? {
        guard let key = CardKey.of(href: href) else { return nil }
        return embeds.first { $0.slug == key || $0.id == key }
    }

    /// The page of a link standing alone in the story (`StoryBlock.soleLink`), when the server read
    /// one for it; nil leaves the paragraph as it is written.
    func linkPreview(href: String?, text: String) -> LinkPreview? {
        StoryLinks.key(href: href, text: text).flatMap { linkPreviews[$0] }
    }

    /// A link standing alone as its own address with no page read for it — the server reads none for a
    /// private or unpublished card — drawn all the same as a card (round 16 review S3), the writer's: its
    /// host over the address as written, no picture, nothing fetched. Nil for our own pages and bare IP
    /// addresses, which stay the words they are.
    func linkFallback(href: String?, text: String) -> StoryLinkFallback? {
        guard linkPreview(href: href, text: text) == nil,
              let link = StoryLinks.cardable(href: href, text: text, siteHost: origin.host(percentEncoded: false)) else { return nil }
        let written = (href ?? text).trimmingCharacters(in: .whitespacesAndNewlines)
        return StoryLinkFallback(link: link, host: link.host.replacingOccurrences(of: "www.", with: "", options: .anchored),
                                 address: written)
    }

    func load() async {
        LaunchTrace.mark("card request")
        guard !isLoading else { return }
        isLoading = true
        // The public story, only while the card's own read waits for the account's token.
        let early = previewTask()
        defer {
            isLoading = false
            early?.cancel()
        }
        do {
            let detail = try await fetch(key)
            // Read off the main thread: the answer mostly arrives while the page is still sliding in.
            let title = detail.card.title, story = detail.story
            let read = await Task.detached(priority: .userInitiated) { CardModel.read(title: title, story: story) }.value
            self.detail = detail
            storyType = read.type
            blocks = read.blocks
            toc = read.toc
            resonances = detail.resonances?.cards ?? []
            related = detail.related?.cards ?? []
            links = detail.links?.cards ?? []
            embeds = detail.embeds?.cards ?? []
            linkPreviews = StoryLinks.previews(detail.linkPreviews, origin: origin)
            placeholder = nil
            previewBlocks = []
            LaunchTrace.mark("card drawn")
            phase = .loaded
            onLoaded(detail.card)
            embeds.forEach(onLoaded)
            onShown(detail)
        } catch let failure as APIFailure where failure.isNotFound {
            placeholder = nil
            previewBlocks = []
            phase = .notFound
            onNotFound(key)
        } catch {
            // Read again while shown (offline, a server error): the page stays as it was.
            guard detail == nil else { return }
            previewBlocks = []
            phase = .failed((error as? APIFailure)?.message ?? error.localizedDescription)
        }
    }

    /// Asks for the public card's story beside the card's own read, when that read has a token to wait
    /// for and the page has a list's copy to check the answer against; nil otherwise. What comes back is
    /// drawn only while the card hasn't arrived, and only when it is the card that list showed (`mayPreview`).
    private func previewTask() -> Task<Void, Never>? {
        guard detail == nil, previewBlocks.isEmpty, let listed = placeholder, let publicStory,
              Self.mayAsk(over: listed), tokenToWaitFor() else { return nil }
        let key = key
        return Task { [weak self] in
            guard let story = await publicStory(key), !Task.isCancelled else { return }
            let read = await Task.detached(priority: .userInitiated) { CardModel.read(title: story.title, story: story.story) }.value
            guard let self, !Task.isCancelled, self.detail == nil, let listed = self.placeholder,
                  Self.mayPreview(story, over: listed, blocked: self.blocked()) else { return }
            self.storyType = read.type
            self.linkPreviews = StoryLinks.previews(story.linkPreviews, origin: self.origin)
            self.previewBlocks = read.blocks
        }
    }

    /// Only a card a list showed the reader as public and published: the public copy holds nothing else.
    nonisolated static func mayAsk(over listed: FeedCard) -> Bool {
        listed.publishedAt != nil && listed.visibility == ._public
    }

    /// Whether the public copy may be drawn under `listed` — a list the server made for this reader: the
    /// same card, as public and as anonymous as that list showed it, under the same byline, by no one the
    /// reader has blocked. An anonymous card's copy has no byline at all; a named one's that differs (made
    /// anonymous since, the CDN's copy a few minutes older) is never drawn.
    nonisolated static func mayPreview(_ story: PublicCardStory, over listed: FeedCard, blocked: Set<String>) -> Bool {
        guard mayAsk(over: listed), story.id == listed.id, story.anonymous == listed.anonymous else { return false }
        if story.anonymous { return story.authorId == nil }
        guard let author = story.authorId, author == listed.author?.value1.id else { return false }
        return !blocked.contains(author)
    }

    /// Shows `move`, made on this page, before the server answers it (round 21): the card in the trash
    /// (its banner, its days counted from now), kept private, or answering nothing. Answers how to put it
    /// back should the server refuse — which leaves alone a card read again since (the server's word).
    func show(_ move: CardMove, now: Date = .now) -> () -> Void {
        guard var shown = detail else { return {} }
        let before = shown
        switch move {
        case .trashed:
            let stamp = ISO8601DateFormatter()
            stamp.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            shown.card.trashedAt = stamp.string(from: now)
            shown.card.purgeAt = stamp.string(from: CardTrash.purgeAt(trashedAt: now))
        case .madePrivate:
            shown.card.visibility = ._private
        case .unresonated:
            shown.card.referenceCardId = nil
            shown.referenceCard = nil
        }
        detail = shown
        return { [weak self] in
            guard let self, self.detail == shown else { return }
            self.detail = before
        }
    }

    /// What the page draws of a story, read off its title and words.
    nonisolated struct ReadStory: Sendable {
        let type: StoryType
        let blocks: [StoryBlock]
        let toc: [TocEntry]
    }

    /// How the title and story are set, the story's blocks — its addresses written bare made links, as
    /// on the web (where the link rules find one) — and its headings. Pure: run off the main thread.
    nonisolated static func read(title: String, story: String) -> ReadStory {
        let type = ScriptRule.storyType(title: title, story: story)
        let blocks = StoryBlock.linkingAddresses(StoryParser.parse(story)) { words in
            ChatLinks.links(in: words).map { (range: $0.range, url: $0.url.absoluteString) }
        }
        return ReadStory(type: type, blocks: blocks, toc: TocEntry.entries(blocks))
    }

    /// Whose connection the reader sees this card through: its author, when it is someone
    /// else's card for connections only — gone from the reader once that connection is.
    var seenThroughConnection: String? {
        guard let detail, !detail.isOwner, detail.card.visibility == .connections else { return nil }
        return detail.card.author?.value1.id
    }
}

/// A story's standalone address with no preview read for it, as its card shows it: the host over the address
/// as the story wrote it (``CardModel/linkFallback(href:text:)``).
struct StoryLinkFallback: Equatable {
    /// The address as the link rules took it: what a tap opens, and whether to ask first.
    let link: ChatLinks.Parsed
    /// Its host without `www.`, the card's title.
    let host: String
    /// The address as written, under it.
    let address: String
}

/// A move a card's ⋯ makes, drawn on its page before the server answers (``CardModel/show(_:now:)``).
enum CardMove: Equatable {
    case trashed, madePrivate, unresonated
}

/// The reads a card page reports (POST /cards/{id}/read — web: lib/data/cardReads): someone else's card,
/// published, not private, not in the trash, once it is drawn from the server's answer. Asked once per
/// account and card for the app's life, in the background: nothing waits on it, shows it or says it
/// failed — a failure only lets a later visit ask again. The server decides the rest (once a day, a
/// block, whether the reader may read it).
final class CardReads {
    private let send: @Sendable (String) async throws -> Void
    private(set) var asked: Set<String> = []

    init(send: @escaping @Sendable (String) async throws -> Void) {
        self.send = send
    }

    /// Reports `detail` as read by `viewer`, when it is a read to report; answers the request's task.
    @discardableResult
    func count(_ detail: CardDetail, viewer: String?) -> Task<Void, Never>? {
        let card = detail.card
        guard let viewer, !detail.isOwner, card.publishedAt != nil, card.visibility != ._private, card.trashedAt == nil
        else { return nil }
        let key = "\(viewer):\(card.id)"
        guard asked.insert(key).inserted else { return nil }
        let send = send, id = card.id
        return Task(priority: .utility) { [weak self] in
            do { try await send(id) } catch { self?.asked.remove(key) }
        }
    }
}
