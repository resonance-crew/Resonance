import Foundation
import Synchronization
import Testing
@testable import ResonanceAPI
@testable import ResonanceKit

/// The public card's story as GET /api/cards/view hands it to anyone: read with no
/// account, and only what holds together.
@Suite struct PublicCardStoryTests {
    static let named = """
    {"id":"c1","view":{"card":{"id":"c1","authorId":"bob","slug":"a-walk","thoughtCore":"A walk","story":"Rain.\\n\\nThen sun.",
     "tags":["日常"],"media":null,"originalLocale":"zh-TW","referenceCardId":null,"publishedAt":"2026-09-01T08:00:00.000Z",
     "resonanceCount":0,"accentHue":140,"anonymous":false,
     "linkPreviews":[{"url":"https://example.com/a","title":"A page","image":"/api/link-image?u=x&s=y"}]},
     "author":{"id":"bob","handle":"bob","bio":null,"region":"TW","verified":false,"avatarSeed":"42","avatarUrl":null,
     "initials":"BO","accentColor":"oklch(90% 0.05 60)"}}}
    """

    @Test func aNamedCardsStoryAndBylineAndItsLinksPages() throws {
        let story = try #require(PublicCardStory.decode(Data(Self.named.utf8)))
        #expect(story == PublicCardStory(id: "c1", title: "A walk", story: "Rain.\n\nThen sun.", anonymous: false, authorId: "bob",
                                         linkPreviews: [.init(url: "https://example.com/a", title: "A page", image: "/api/link-image?u=x&s=y")]))
    }

    @Test func anAnonymousCardHasNoBylineAndAnythingElseIsNothing() {
        let anonymous = """
        {"id":"c2","view":{"card":{"id":"c2","authorId":"","slug":null,"thoughtCore":"T","story":"S","tags":[],"media":null,
         "originalLocale":"en","referenceCardId":null,"publishedAt":null,"resonanceCount":0,"accentHue":null,"anonymous":true},
         "author":null}}
        """
        let story = PublicCardStory.decode(Data(anonymous.utf8))
        #expect(story?.anonymous == true)
        #expect(story?.authorId == nil)
        #expect(story?.linkPreviews == [])
        // Not public, not published, gone: no view.
        #expect(PublicCardStory.decode(Data(#"{"id":"c3","view":null}"#.utf8)) == nil)
        #expect(PublicCardStory.decode(Data(#"{"id":null,"view":null}"#.utf8)) == nil)
        // A named card without its byline doesn't hold together.
        #expect(PublicCardStory.decode(Data(Self.named.replacingOccurrences(of: #""author":{"#, with: #""author":null,"x":{"#).utf8)) == nil)
        #expect(PublicCardStory.decode(Data("not json".utf8)) == nil)
    }

    @Test func itAsksTheCardPagesSeedWithNoAccountAndGivesUpQuietly() async {
        let sent = Mutex<[URLRequest]>([])
        let reader = PublicCardReader(origin: URL(string: "https://resonance.channel")!) { request in
            sent.withLock { $0.append(request) }
            let status = request.url?.query?.contains("gone") == true ? 404 : 200
            return (Data(Self.named.utf8), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!)
        }
        #expect(await reader.story("a walk/2")?.id == "c1")
        let request = sent.withLock { $0.first }
        #expect(request?.url?.absoluteString == "https://resonance.channel/api/cards/view?key=a%20walk/2")
        #expect(request?.value(forHTTPHeaderField: "Authorization") == nil)
        #expect(await reader.story("gone") == nil)

        let failing = PublicCardReader(origin: URL(string: "https://resonance.channel")!) { _ in throw URLError(.notConnectedToInternet) }
        #expect(await failing.story("a-walk") == nil)
    }
}
