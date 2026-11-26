import Foundation
import ResonanceKit
import Testing
@testable import Resonance

/// After an hour away the card's own read first waits for a new ID token (an App Check attestation, then the
/// token — a few seconds). Opened from a list, the page meanwhile draws the public card's story, as any
/// signed-out reader gets it, under that list's copy — never anything that list didn't show the reader.
@MainActor @Suite struct PublicStoryPreviewTests {
    nonisolated static func story(_ id: String = "c1", text: String = "Rain.\n\nThen sun.", anonymous: Bool = false,
                      by author: String? = "bob") -> PublicCardStory {
        PublicCardStory(id: id, title: "A walk", story: text, anonymous: anonymous, authorId: anonymous ? nil : author)
    }

    @Test func whileTheTokenIsRenewedThePublicStoryShowsUntilTheCardArrives() async {
        let listed = Fixture.card("c1", slug: "a-walk", title: "A walk")
        let card = Gate<CardDetail>()
        let asked = Calls<String>()
        let model = CardModel(key: "a-walk", placeholder: listed, publicStory: { key in
            await asked.record(key)
            return Self.story()
        }, tokenToWaitFor: { true }) { _ in await card.wait() }

        let loading = Task { await model.load() }
        #expect(await eventually { !model.previewBlocks.isEmpty })
        #expect(await asked.all == ["a-walk"])
        #expect(model.phase == .loading)
        #expect(model.placeholder?.title == "A walk")

        await card.open(Fixture.detail(Fixture.card("c1", slug: "a-walk"), story: "Rain, edited."))
        await loading.value
        #expect(model.phase == .loaded)
        #expect(model.previewBlocks.isEmpty)
        #expect(model.blocks.count == 1)
    }

    @Test func aTokenAtHandOrNoListsCopyAsksNothing() async {
        let asked = Calls<String>()
        let publicStory: @Sendable (String) async -> PublicCardStory? = { key in
            await asked.record(key)
            return Self.story()
        }
        let detail = Fixture.detail(Fixture.card("c1", slug: "a-walk"))
        // The token is good: the card's own read goes at once.
        let fresh = CardModel(key: "a-walk", placeholder: Fixture.card("c1", slug: "a-walk"), publicStory: publicStory,
                              tokenToWaitFor: { false }) { _ in detail }
        await fresh.load()
        // A link or a push: no list showed this reader the card, so nothing to check the public copy against.
        let linked = CardModel(key: "a-walk", publicStory: publicStory, tokenToWaitFor: { true }) { _ in detail }
        await linked.load()
        // A card the list showed as private, or for connections: the public copy holds nothing of it.
        let privateCard = CardModel(key: "c1", placeholder: Fixture.card("c1", visibility: "private"), publicStory: publicStory,
                                    tokenToWaitFor: { true }) { _ in detail }
        await privateCard.load()
        #expect(await asked.all.isEmpty)
    }

    @Test func theCardFirstLeavesThePublicStoryUndrawn() async {
        let story = Gate<PublicCardStory?>()
        let model = CardModel(key: "a-walk", placeholder: Fixture.card("c1", slug: "a-walk"), publicStory: { _ in await story.wait() },
                              tokenToWaitFor: { true }) { _ in Fixture.detail(Fixture.card("c1", slug: "a-walk")) }
        await model.load()
        await story.open(Self.story())
        try? await Task.sleep(for: .milliseconds(50))
        #expect(model.phase == .loaded)
        #expect(model.previewBlocks.isEmpty)
    }

    @Test func aCardThatIsGoneTakesThePublicStoryWithIt() async {
        let card = Gate<Void>()
        let model = CardModel(key: "a-walk", placeholder: Fixture.card("c1", slug: "a-walk"), publicStory: { _ in Self.story() },
                              tokenToWaitFor: { true }) { _ in
            await card.wait()
            throw APIFailure(code: "not_found", message: "Not found.", status: 404)
        }
        let loading = Task { await model.load() }
        #expect(await eventually { !model.previewBlocks.isEmpty })
        await card.open(())
        await loading.value
        #expect(model.phase == .notFound)
        #expect(model.previewBlocks.isEmpty)
    }

    @Test func onlyTheCardTheListShowedUnderItsBylineByNoOneBlocked() {
        let named = Fixture.card("c1", by: "bob")
        #expect(CardModel.mayPreview(Self.story(), over: named, blocked: []))
        // Another card, another byline, blocked since the list was read.
        #expect(!CardModel.mayPreview(Self.story("c2"), over: named, blocked: []))
        #expect(!CardModel.mayPreview(Self.story(by: "eve"), over: named, blocked: []))
        #expect(!CardModel.mayPreview(Self.story(), over: named, blocked: ["bob"]))
        // Made anonymous since (or the CDN's copy older than the list): never a byline the list didn't show.
        #expect(!CardModel.mayPreview(Self.story(anonymous: true), over: named, blocked: []))
        let anonymous = Fixture.card("c1", anonymous: true)
        #expect(!CardModel.mayPreview(Self.story(), over: anonymous, blocked: []))
        // An anonymous card is the same to everyone: whoever the reader blocked, it shows as the list did.
        #expect(CardModel.mayPreview(Self.story(anonymous: true), over: anonymous, blocked: ["bob"]))
        #expect(!CardModel.mayPreview(Self.story(), over: Fixture.card("c1", visibility: "connections"), blocked: []))
    }

    @Test func aTokenIsAtHandUntilItsLastFiveMinutes() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        #expect(TokenFreshness.atHand(expires: now.addingTimeInterval(3600), now: now))
        #expect(TokenFreshness.atHand(expires: now.addingTimeInterval(301), now: now))
        #expect(!TokenFreshness.atHand(expires: now.addingTimeInterval(300), now: now))
        #expect(!TokenFreshness.atHand(expires: now.addingTimeInterval(-60), now: now))
    }
}
