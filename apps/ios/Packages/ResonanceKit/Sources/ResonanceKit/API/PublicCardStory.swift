import Foundation
import ResonanceAPI

/// A public, published card's story as any signed-out reader gets it — the web's
/// `GET /api/cards/view?key=` (outside the contract: the card page's own seed, kept
/// by the CDN a minute), asked with no account at all.
///
/// The card page draws it under a list's copy of the card while the account's own
/// read waits for a fresh ID token — after an hour away, Firebase Auth first fetches
/// an App Check token (an attestation) and then the ID token, a few seconds before
/// the first API call can go. It is never more than that: the account's answer
/// replaces it whole, and a page that has none (`CardModel.mayPreview`) never asks.
public struct PublicCardStory: Sendable, Equatable {
    public let id: String
    public let title: String
    public let story: String
    public let anonymous: Bool
    /// The byline's id; nil on an anonymous card.
    public let authorId: String?
    public let linkPreviews: [Components.Schemas.LinkPreview]

    public init(id: String, title: String, story: String, anonymous: Bool, authorId: String?,
                linkPreviews: [Components.Schemas.LinkPreview] = []) {
        self.id = id
        self.title = title
        self.story = story
        self.anonymous = anonymous
        self.authorId = authorId
        self.linkPreviews = linkPreviews
    }

    /// The seed's shape (`CardSeed` in src/lib/data/cardSeed.ts), only what the page draws early.
    private struct Seed: Decodable {
        struct View: Decodable {
            struct Card: Decodable {
                let id: String
                let thoughtCore: String
                let story: String
                let anonymous: Bool
                let linkPreviews: [Components.Schemas.LinkPreview]?
            }
            struct Author: Decodable { let id: String }
            let card: Card
            let author: Author?
        }
        let view: View?
    }

    /// The story in a seed; nil for anything the seed doesn't show (`view: null`: not public, not
    /// published, gone) or doesn't hold together (a named card without its byline).
    public static func decode(_ data: Data) -> PublicCardStory? {
        guard let view = (try? JSONDecoder().decode(Seed.self, from: data))?.view else { return nil }
        let card = view.card
        let authorId = card.anonymous ? nil : view.author?.id
        guard card.anonymous || authorId != nil else { return nil }
        return PublicCardStory(id: card.id, title: card.thoughtCore, story: card.story, anonymous: card.anonymous,
                               authorId: authorId, linkPreviews: card.linkPreviews ?? [])
    }
}

/// Reads `PublicCardStory`: no ID token, no account — so it never waits for one.
public struct PublicCardReader: Sendable {
    let origin: URL
    let send: @Sendable (URLRequest) async throws -> (Data, URLResponse)

    public init(origin: URL, session: URLSession = AppHTTP.session) {
        self.init(origin: origin) { try await session.data(for: $0) }
    }

    public init(origin: URL, send: @escaping @Sendable (URLRequest) async throws -> (Data, URLResponse)) {
        self.origin = origin
        self.send = send
    }

    /// The story of the card `key` (slug or id), or nil — for any failure too: the page just waits for
    /// the account's read, as it always did.
    public func story(_ key: String) async -> PublicCardStory? {
        var components = URLComponents(url: origin.appending(path: "api/cards/view"), resolvingAgainstBaseURL: false)
        components?.queryItems = [URLQueryItem(name: "key", value: key)]
        guard let url = components?.url else { return nil }
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let answer = try? await send(request),
              (answer.1 as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return PublicCardStory.decode(answer.0)
    }
}
