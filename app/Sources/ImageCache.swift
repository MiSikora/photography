import Foundation
import ImageIO

struct ImageCache: Sendable {
    let root: URL

    func image(for photo: Photo, large: Bool) async throws -> CGImage {
        let width = large ? photo.widths.last! : photo.widths[0]
        let path = "\(photo.id)/\(photo.revision)/\(width).jpg"
        let file = root.appending(path: ".photo-cache").appending(path: path)
        if let data = try? Data(contentsOf: file), let image = decode(data) {
            return image
        }

        let url = URL(string: "https://images.mehow.io/")!.appending(path: path)
        let (data, response) = try await URLSession.shared.data(from: url)
        guard (response as? HTTPURLResponse)?.statusCode == 200, let image = decode(data) else {
            throw URLError(.cannotDecodeContentData)
        }
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: file, options: .atomic)
        return image
    }

    private func decode(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetType(source) == "public.jpeg" as CFString else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
    }
}
