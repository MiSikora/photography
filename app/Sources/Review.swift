import SwiftUI

struct Review: View {
    let catalog: Catalog
    let sync: () -> Void
    @Environment(\.dismiss) private var dismiss
    @ViewState private var expanded = false

    var body: some View {
        let changes = catalog.photos.filter(\.altEdited)
        VStack(alignment: .leading, spacing: 16) {
            Text("Review & Sync").font(.title.bold())
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    row("Featured", catalog.photos.filter(\.featured))
                    row("Removed", catalog.photos.filter { $0.savedFeatured && !$0.featured })
                    if !changes.isEmpty {
                        DisclosureGroup("Alt text (\(changes.count))", isExpanded: $expanded) {
                            ForEach(changes) { photo in
                                Divider()
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(photo.id).font(.headline)
                                    Text("Before: " + (photo.savedAlt.isEmpty ? "None" : photo.savedAlt))
                                        .foregroundStyle(.secondary)
                                    Text("After: " + (photo.missingAlt ? "None" : photo.alt))
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                    }
                }
            }
            Divider()
            HStack {
                Text("Sync saves locally. Run photo publish to update the gallery.")
                    .foregroundStyle(.secondary)
                Spacer()
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Sync", action: sync).keyboardShortcut(.defaultAction)
            }
        }
        .padding(22)
        .frame(width: 720, height: 550)
        .onAppear { expanded = catalog.photos.allSatisfy { $0.featured == $0.savedFeatured } }
    }

    private func row(_ title: String, _ photos: [Photo]) -> some View {
        VStack(alignment: .leading) {
            Text("\(title) (\(photos.count))").font(.headline)
            if photos.isEmpty {
                Text("None").foregroundStyle(.secondary)
            } else {
                ScrollView(.horizontal) {
                    LazyHStack {
                        ForEach(photos) { photo in
                            photo.preview(in: catalog.root)
                                .frame(width: 116, height: 116)
                                .help(photo.id)
                        }
                    }
                }
            }
        }
    }
}
