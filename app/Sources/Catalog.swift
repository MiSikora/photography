import Foundation
import Observation

struct Photo: Identifiable, Hashable, Sendable {
    let id: String
    let revision: String
    let addedAt: Date?
    let widths: [Int]
    let savedFeatured: Bool
    let savedAlt, savedVerse: String
    fileprivate(set) var featured: Bool
    fileprivate(set) var alt, verse: String

    var missingAlt: Bool { alt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var altEdited: Bool { alt != savedAlt && !(savedAlt.isEmpty && missingAlt) }
    var missingVerse: Bool { verse.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var verseEdited: Bool { verse != savedVerse && !(savedVerse.isEmpty && missingVerse) }
    var edited: Bool { featured != savedFeatured || altEdited || verseEdited }

    private struct Record: Decodable {
        struct Variant: Decodable {
            let width, height: Int
        }

        let id, revision: String
        let addedAt, alt, verse: String?
        let featured: Bool?
        let topics: [String]
        let hierarchicalSubject: [String]?
        let variants: [Variant]
    }

    private init(_ data: Data, file: URL) throws {
        let record = try JSONDecoder().decode(Record.self, from: data)
        id = record.id
        revision = record.revision
        guard file.lastPathComponent == "\(id).json",
              id.wholeMatch(of: /[a-z0-9]+(?:-[a-z0-9]+)*/) != nil,
              revision.wholeMatch(of: /[a-f0-9]{24}/) != nil,
              (record.topics + (record.hierarchicalSubject ?? [])).allSatisfy({
                  !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
              }),
              (1...3).contains(record.variants.count)
        else { throw CocoaError(.fileReadCorruptFile) }

        var previous = 0
        for variant in record.variants {
            let (w, h) = (variant.width, variant.height)
            let limit = min(w, h) <= max(w, h) / 2 ? 2400 : 1800
            guard w > previous, h > 0, max(w, h) <= limit else {
                throw CocoaError(.fileReadCorruptFile)
            }
            previous = w
        }
        widths = record.variants.map(\.width)
        addedAt = try record.addedAt.map { timestamp in
            var value = timestamp
            if value.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) != nil { value += "T00:00:00Z" }
            if value.contains(/T[\d:.]+$/) { value += "Z" }
            if let date = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(value) {
                return date
            }
            return try Date.ISO8601FormatStyle().parse(value)
        }
        savedFeatured = record.featured ?? false
        featured = savedFeatured
        savedAlt = record.alt ?? ""
        alt = savedAlt
        savedVerse = record.verse ?? ""
        verse = savedVerse
    }

    fileprivate static func read(_ file: URL, applying draft: Photo? = nil) throws -> Photo {
        do {
            let data = try Data(contentsOf: file)
            guard var json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  !["featured", "alt", "verse", "addedAt", "hierarchicalSubject"].contains(where: { json[$0] is NSNull })
            else { throw CocoaError(.fileReadCorruptFile) }
            let latest = try Photo(data, file: file)
            guard let draft else { return latest }
            let changeStar = draft.featured != draft.savedFeatured && draft.featured != latest.featured
            let newAlt = draft.missingAlt ? nil : draft.alt
            let changeAlt = draft.altEdited && (json["alt"] as? String) != newAlt
            let newVerse = draft.missingVerse ? nil : draft.verse
            let changeVerse = draft.verseEdited && (json["verse"] as? String) != newVerse
            guard changeStar || changeAlt || changeVerse else { return latest }
            if changeStar {
                json["featured"] = draft.featured
            }
            if changeAlt {
                json["alt"] = newAlt
            }
            if changeVerse {
                json["verse"] = newVerse
            }
            let encoded = try JSONSerialization.data(
                withJSONObject: json, options: [.prettyPrinted, .withoutEscapingSlashes, .sortedKeys]
            )
            // Match Prettier's json-stringify spacing without touching quoted text.
            let text = String(decoding: encoded, as: UTF8.self)
                .replacingOccurrences(of: #"(?m)^( *"[^"]*") : "#, with: "$1: ", options: .regularExpression)
                .replacingOccurrences(of: #"\[\n\s*\]"#, with: "[]", options: .regularExpression)
                .replacingOccurrences(of: #"\{\n\s*\}"#, with: "{}", options: .regularExpression)
            let updated = Data((text + "\n").utf8)
            let saved = try Photo(updated, file: file)
            try updated.write(to: file, options: .atomic)
            return saved
        } catch {
            throw CatalogError(id: file.deletingPathExtension().lastPathComponent, cause: error)
        }
    }
}

private struct CatalogError: LocalizedError {
    let id: String
    let cause: Error
    var errorDescription: String? { "\(id): \(cause.localizedDescription)" }
}

@MainActor @Observable
final class Catalog {
    enum Tab: String, CaseIterable {
        case all = "All photos"
        case featured = "Featured"
        case verses = "Before You See"
    }
    enum Filter { case missingAlt, edited, withVerse, withoutVerse }

    let root: URL
    private(set) var photos: [Photo] = []
    private(set) var tab = Tab.all
    private(set) var filter: Filter?
    var selection: String?

    private var visit = Set<String>()
    private var results = Set<String>()

    var visible: [Photo] { photos.filter { results.contains($0.id) } }
    var selected: Photo? { photos.first { $0.id == selection } }
    var hasEdits: Bool { photos.contains(where: \.edited) }
    var needsDone: Bool {
        tab == .featured && !hasEdits && photos.contains { visit.contains($0.id) != $0.featured }
    }

    init(root: URL) throws {
        self.root = root
        try reload()
    }

    private var directory: URL { root.appending(path: "photos") }

    func reload() throws {
        let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
        let oldIndex = photos.firstIndex { $0.id == selection }
        photos = try files.filter { $0.pathExtension == "json" }
            .map { try Photo.read($0) }
            .sorted {
                if $0.addedAt == $1.addedAt { return $0.id < $1.id }
                return ($0.addedAt ?? .distantPast) > ($1.addedAt ?? .distantPast)
            }
        if let oldIndex, selected == nil, !photos.isEmpty {
            selection = photos[min(oldIndex, photos.count - 1)].id
        }
        rebuildVisit()
    }

    func enter(_ tab: Tab) {
        self.tab = tab
        filter = nil
        rebuildVisit()
    }

    func done() {
        enter(tab)
    }

    private func rebuildVisit() {
        visit = Set(photos.filter { tab != .featured || $0.featured }.map(\.id))
        apply(filter)
    }

    func apply(_ filter: Filter?) {
        self.filter = filter
        results = Set(photos.filter { photo in
            guard visit.contains(photo.id) else { return false }
            switch filter {
            case .missingAlt: return photo.missingAlt
            case .edited: return photo.edited
            case .withVerse: return !photo.missingVerse
            case .withoutVerse: return photo.missingVerse
            case nil: return true
            }
        }.map(\.id))
        let index = photos.firstIndex { $0.id == selection } ?? 0
        let nearest = photos.indices.filter { results.contains(photos[$0].id) }
            .min { abs($0 - index) < abs($1 - index) }
        selection = nearest.map { photos[$0].id }
    }

    func toggle(_ id: String) {
        guard let index = photos.firstIndex(where: { $0.id == id }) else { return }
        photos[index].featured.toggle()
    }

    func setText(_ text: String, for id: String, verse: Bool) {
        guard let index = photos.firstIndex(where: { $0.id == id }) else { return }
        if verse {
            photos[index].verse = text
        } else {
            photos[index].alt = text
        }
    }

    func sync() throws {
        for index in photos.indices where photos[index].edited {
            let draft = photos[index]
            let file = directory.appending(path: "\(draft.id).json")
            photos[index] = try Photo.read(file, applying: draft)
        }
        try reload()
    }
}
