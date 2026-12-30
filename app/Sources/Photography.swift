import SwiftUI

@main
@MainActor
final class Photography: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private var window: NSWindow?
    private var catalog: Catalog?

    static func main() {
        let app = NSApplication.shared
        let delegate = Photography()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenu()
        NSApp.activate()
        openProject()
    }

    private func openProject() {
        let defaults = UserDefaults.standard
        let resource = Bundle.main.url(forResource: "project", withExtension: nil)
        let path = resource.flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        let builtFrom = path.map { URL(fileURLWithPath: $0.trimmingCharacters(in: .newlines)) }
        let locationKey = "checkout:" + (builtFrom?.path ?? "")
        var root = defaults.url(forKey: locationKey) ?? builtFrom
        while true {
            if let root, isProject(root) {
                do {
                    let catalog = try Catalog(root: root)
                    self.catalog = catalog
                    if root != builtFrom { defaults.set(root, forKey: locationKey) }
                    showWindow(catalog)
                    return
                } catch {
                    NSAlert(error: error).runModal()
                }
            }
            let panel = NSOpenPanel()
            panel.message = "Locate the Photography checkout with gallery.config.json and a photos folder."
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            guard panel.runModal() == .OK else {
                NSApp.terminate(nil)
                return
            }
            root = panel.url
        }
    }

    private func isProject(_ root: URL) -> Bool {
        let config = root.appending(path: "gallery.config.json")
        let photos = root.appending(path: "photos")
        return (try? config.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true
            && (try? photos.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true
    }

    private func showWindow(_ catalog: Catalog) {
        let window = NSWindow(contentViewController: NSHostingController(rootView: Editor(catalog: catalog)))
        window.title = "Photography"
        window.setContentSize(NSSize(width: 1180, height: 780))
        window.center()
        window.delegate = self
        window.isReleasedWhenClosed = false
        self.window = window
        window.makeKeyAndOrderFront(nil)
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        guard let catalog, !catalog.hasEdits, window?.attachedSheet == nil else { return }
        reload()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window?.makeKeyAndOrderFront(nil)
        return true
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        resolveEdits(closing: true) ? .terminateNow : .terminateCancel
    }

    @objc private func reload() {
        guard let catalog, window?.attachedSheet == nil else { return }
        if catalog.hasEdits {
            _ = resolveEdits(closing: false)
        } else {
            do { try catalog.reload() }
            catch { NSAlert(error: error).runModal() }
        }
    }

    private func resolveEdits(closing: Bool) -> Bool {
        guard let catalog, catalog.hasEdits else { return true }
        let alert = NSAlert()
        alert.messageText = closing ? "Sync before closing?" : "Sync before reloading?"
        alert.informativeText = "Sync saves your edits to the local photo catalog."
        alert.addButton(withTitle: closing ? "Sync & Close" : "Sync")
        alert.addButton(withTitle: "Discard").hasDestructiveAction = true
        alert.addButton(withTitle: "Cancel")
        do {
            switch alert.runModal() {
            case .alertFirstButtonReturn: try catalog.sync()
            case .alertSecondButtonReturn:
                if !closing { try catalog.reload() }
            default: return false
            }
            return true
        } catch {
            NSAlert(error: error).runModal()
            return false
        }
    }

    private func installMenu() {
        let menu = NSMenu()
        func submenu(_ title: String) -> NSMenu {
            let item = menu.addItem(withTitle: title, action: nil, keyEquivalent: "")
            let sub = NSMenu(title: title)
            item.submenu = sub
            return sub
        }
        let app = submenu("Photography")
        app.addItem(withTitle: "Hide Photography", action: #selector(NSApp.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit Photography", action: #selector(NSApp.terminate(_:)), keyEquivalent: "q")
        let file = submenu("File")
        file.addItem(withTitle: "Reload", action: #selector(reload), keyEquivalent: "r").target = self
        file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = submenu("Edit")
        for (title, key) in [("Undo", "z"), ("Redo", "Z"), ("Cut", "x"), ("Copy", "c"), ("Paste", "v"), ("Select All", "a")] {
            let action = title == "Select All" ? "selectAll:" : title.lowercased() + ":"
            edit.addItem(withTitle: title, action: Selector(action), keyEquivalent: key)
        }
        NSApp.mainMenu = menu
    }
}

// The command line SDK lacks the SwiftUI State macro plugin. Use the property wrapper.
typealias ViewState<Value> = State<Value>
