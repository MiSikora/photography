import SwiftUI

struct Editor: View {
    let catalog: Catalog
    private enum Focus { case grid, text }
    @FocusState private var focus: Focus?
    @ViewState private var reviewing = false
    @ViewState private var failure: String?

    private var verses: Bool { catalog.tab == .verses }

    var body: some View {
        let photos = catalog.visible
        let stars = photos.count(where: \.featured)
        VStack(spacing: 0) {
            header
            Divider()
            GeometryReader { area in
                HStack(spacing: 0) {
                    if photos.isEmpty {
                        ContentUnavailableView("No photos", systemImage: "photo.on.rectangle")
                    } else {
                        grid(photos)
                    }
                    if let photo = catalog.selected {
                        Divider()
                        inspector(photo, width: area.size.width * 0.46)
                    }
                }
            }
            Divider()
            HStack {
                if verses {
                    let missing = photos.count(where: \.missingVerse)
                    Text("\(photos.count - missing) with verse · \(missing) without verse")
                } else {
                    Text("\(stars) starred · \(photos.count - stars) unstarred · \(photos.count(where: \.missingAlt)) missing alt")
                }
                Spacer()
                Text(focus == .text ? "Esc returns to grid · ⌘ Return advances" : "Arrows move · F toggles featured · E edits text")
                    .foregroundStyle(.secondary)
            }
            .font(.callout)
            .padding()
        }
        .frame(minWidth: 850, minHeight: 610)
        .onReceive(NotificationCenter.default.publisher(for: NSWindow.didBecomeKeyNotification)) { _ in
            if focus == nil { focus = .grid }
        }
        .sheet(isPresented: $reviewing, onDismiss: { focus = .grid }) {
            Review(catalog: catalog) {
                reviewing = false
                do { try catalog.sync() }
                catch { failure = error.localizedDescription }
            }
        }
        .alert("Sync stopped", isPresented: Binding(
            get: { failure != nil }, set: { if !$0 { failure = nil } }
        )) {
            Button("OK") {}
        } message: { Text(failure ?? "") }
    }

    private var header: some View {
        HStack {
            ForEach(Catalog.Tab.allCases, id: \.self) { tab in
                Button(tab.rawValue) {
                    catalog.enter(tab)
                    focus = .grid
                }
                .buttonStyle(.borderedProminent)
                .tint(catalog.tab == tab ? .accentColor : .secondary)
            }
            Menu {
                Button("No filter") { apply(nil) }
                if verses {
                    Button("With verse") { apply(.withVerse) }
                    Button("Without verse") { apply(.withoutVerse) }
                } else {
                    Button("Missing alt") { apply(.missingAlt) }
                }
                Button("Edited") { apply(.edited) }
            } label: {
                switch catalog.filter {
                case nil: Text("No filter")
                case .missingAlt: Text("Missing alt")
                case .edited: Text("Edited")
                case .withVerse: Text("With verse")
                case .withoutVerse: Text("Without verse")
                }
            }
            .fixedSize()
            Spacer()
            if catalog.needsDone {
                Button("Done") { catalog.done() }
            } else {
                Button("Review & Sync (\(catalog.photos.count(where: \.edited)))") { reviewing = true }
                    .buttonStyle(.borderedProminent)
                    .disabled(!catalog.hasEdits)
            }
        }
        .padding()
    }

    private func apply(_ filter: Catalog.Filter?) {
        catalog.apply(filter)
        focus = .grid
    }

    private func grid(_ photos: [Photo]) -> some View {
        GeometryReader { area in
            let count = max(1, Int((area.size.width - 16) / 184))
            let columns = Array(repeating: GridItem(.flexible(), spacing: 16), count: count)
            ScrollViewReader { reader in
                let revealSelection = {
                    if let id = catalog.selection { reader.scrollTo(id) }
                }
                ScrollView {
                    LazyVGrid(columns: columns, spacing: 16) {
                        ForEach(photos) { photo in
                            tile(photo)
                        }
                    }
                    .padding(16)
                }
                .focusable()
                .focusEffectDisabled()
                .focused($focus, equals: .grid)
                .onMoveCommand { direction in
                    switch direction {
                    case .left: move(-1)
                    case .right: move(1)
                    case .up: move(-count)
                    case .down: move(count)
                    default: break
                    }
                }
                .onKeyPress("f") {
                    if let id = catalog.selection { catalog.toggle(id) }
                    return .handled
                }
                .onKeyPress("e") {
                    focus = .text
                    return .handled
                }
                .onChange(of: catalog.selection, initial: true, revealSelection)
                .onChange(of: area.size, revealSelection)
                .onChange(of: photos.map(\.id), revealSelection)
            }
        }
    }

    private func move(_ step: Int) {
        let photos = catalog.visible
        guard let index = photos.firstIndex(where: { $0.id == catalog.selection }),
              photos.indices.contains(index + step) else { return }
        catalog.selection = photos[index + step].id
    }

    private func tile(_ photo: Photo) -> some View {
        let selected = catalog.selection == photo.id
        let status: String?
        if photo.featured != photo.savedFeatured {
            status = photo.featured ? "Pending addition" : "Pending removal"
        } else {
            status = catalog.tab == .featured && !photo.featured ? "Not featured" : nil
        }
        return VStack(spacing: 6) {
            photo.preview(in: catalog.root)
                .aspectRatio(1, contentMode: .fit)
                .overlay(alignment: .topLeading) {
                    if let status {
                        Text(status)
                            .font(.caption.bold())
                            .padding(5)
                            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 5))
                            .padding(5)
                    }
                }
            HStack(spacing: 5) {
                star(photo)
                Text(photo.id).lineLimit(1).truncationMode(.middle)
                Spacer(minLength: 0)
                if photo.edited {
                    Image(systemName: "circle.fill").font(.system(size: 7))
                        .foregroundStyle(Color.accentColor).accessibilityLabel("Edited")
                }
                if verses {
                    Text(photo.missingVerse ? "No verse" : "Verse").foregroundStyle(.secondary)
                } else {
                    Text(photo.missingAlt ? "Missing alt" : "ALT").foregroundStyle(.secondary)
                }
            }
            .font(.caption)
        }
        .padding(6)
        .background(selected ? Color.accentColor.opacity(0.13) : .clear, in: RoundedRectangle(cornerRadius: 9))
        .overlay {
            if selected { RoundedRectangle(cornerRadius: 9).stroke(Color.accentColor, lineWidth: 2) }
        }
        .contentShape(Rectangle())
        .onTapGesture {
            catalog.selection = photo.id
            focus = .grid
        }
    }

    private func star(_ photo: Photo) -> some View {
        Button {
            catalog.selection = photo.id
            catalog.toggle(photo.id)
            focus = .grid
        } label: {
            Image(systemName: photo.featured ? "star.fill" : "star")
                .font(.title2)
                .foregroundStyle(photo.featured ? Color.orange : .secondary)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(photo.featured ? "Remove from Featured" : "Feature photo")
    }

    private func inspector(_ photo: Photo, width: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            photo.preview(in: catalog.root, large: true)
                .frame(maxHeight: width)
            HStack {
                star(photo)
                Text(photo.featured ? "Featured" : "Not featured")
                Spacer()
                Button("Previous") { move(-1) }.disabled(photo.id == catalog.visible.first?.id)
                Button("Next") { move(1) }.disabled(photo.id == catalog.visible.last?.id)
            }
            let id = Text(photo.id).font(.headline).textSelection(.enabled)
            let date = Text(photo.addedAt.map { "Added " + $0.formatted(date: .abbreviated, time: .shortened) } ?? "Date unknown")
                .foregroundStyle(.secondary)
            ViewThatFits(in: .horizontal) {
                HStack {
                    id
                    Spacer()
                    date
                }
                VStack(alignment: .leading, spacing: 4) {
                    id
                    date
                }
            }
            let editingVerse = verses
            let label = editingVerse ? "Verse (optional)" : "Alt text"
            Text(label).font(.headline)
            TextEditor(text: Binding(
                get: { editingVerse ? catalog.selected?.verse ?? "" : catalog.selected?.alt ?? "" },
                set: { catalog.setText($0, for: photo.id, verse: editingVerse) }
            ))
            .accessibilityLabel(label)
            .id(catalog.tab)
            .focused($focus, equals: .text)
            .onExitCommand { focus = .grid }
            .font(.body)
            .padding(.vertical, 6)
            .padding(.horizontal, 3)
            .frame(height: 110)
            .background(Color(nsColor: .textBackgroundColor))
            .border(.quaternary)
            Button(verses ? "Next photo" : "Next description") {
                move(1)
                focus = .text
            }
            .keyboardShortcut(.return, modifiers: .command)
            .disabled(photo.id == catalog.visible.last?.id)
        }
        .padding(18)
        .frame(width: width)
        .frame(maxHeight: .infinity, alignment: .top)
        .background(.bar)
    }
}
