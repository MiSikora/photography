import SwiftUI

extension Photo {
    func preview(in root: URL, large: Bool = false) -> some View {
        PhotoPreview(root: root, photo: self, large: large)
            .id(id + ":" + revision)
    }
}

private struct PhotoPreview: View {
    let root: URL
    let photo: Photo
    let large: Bool
    @ViewState private var image: CGImage?
    @ViewState private var failed = false

    var body: some View {
        Color.black.opacity(0.9)
            .overlay {
                if let image {
                    Image(image, scale: 1, label: Text(photo.id)).resizable().scaledToFit()
                } else if failed {
                    VStack {
                        Text("Image unavailable").font(.caption).foregroundStyle(.white)
                        Button("Retry") { failed = false }
                    }
                } else {
                    ProgressView().controlSize(.small)
                        .task {
                            do {
                                let result = try await ImageCache(root: root).image(for: photo, large: large)
                                if !Task.isCancelled { image = result }
                            } catch {
                                if !Task.isCancelled { failed = true }
                            }
                        }
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 5))
    }
}
