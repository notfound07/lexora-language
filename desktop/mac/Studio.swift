import AppKit
import WebKit
import UniformTypeIdentifiers

final class Studio: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var dirty = false
    var ready = false
    var pending: URL?
    var documents = [String:URL]()
    let lex = UTType(filenameExtension: "lex") ?? .plainText

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "lexora")
        web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0,y: 0,width: 1100,height: 735), styleMask: [.titled,.closable,.resizable,.miniaturizable], backing: .buffered, defer: false)
        window.contentMinSize = NSSize(width: 720, height: 485)
        window.title = "Lexora Studio"
        window.contentView = web
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("LexoraStudio")
        let menu = NSMenu()
        func section(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            menu.addItem(item)
            let sub = NSMenu(title: title)
            item.submenu = sub
            return sub
        }
        let app = section("Lexora Studio")
        app.addItem(withTitle: "About Lexora Studio", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(withTitle: "Quit Lexora Studio", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        func item(_ menu: NSMenu, _ label: String, _ id: String, _ key: String) {
            let action = menu.addItem(withTitle: label, action: #selector(menuAction(_:)), keyEquivalent: key)
            action.representedObject = id
            action.target = self
        }
        let file = section("File")
        item(file, "New", "new", "n")
        item(file, "Open…", "open", "o")
        item(file, "Open Project Folder…", "folder", "O")
        item(file, "Save", "save", "s")
        item(file, "Save As…", "saveas", "S")
        file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = section("Edit")
        for (label,selector,key) in [("Undo","undo:","z"),("Redo","redo:","Z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")] {
            edit.addItem(withTitle: label, action: NSSelectorFromString(selector), keyEquivalent: key)
        }
        let program = section("Program")
        item(program, "Run", "run", "\r")
        item(program, "Check", "check", "k")
        item(program, "Stop", "stop", ".")
        item(program, "Keyboard Shortcuts", "help", "/")
        NSApp.mainMenu = menu
        guard let url = Bundle.main.url(forResource:"Lexora",withExtension:"html") else { fatalError("Missing Lexora.html") }
        web.loadFileURL(url, allowingReadAccessTo: url)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    @objc func menuAction(_ sender: NSMenuItem) {
        if let id = sender.representedObject as? String { deliver("command",[id]) }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == Bundle.main.url(forResource:"Lexora",withExtension:"html") ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(confirm(message))
    }
    func confirm(_ message: String) -> Bool {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle:"Cancel")
        alert.addButton(withTitle:"Discard")
        return alert.runModal() == .alertSecondButtonReturn
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if dirty && !confirm("Discard unsaved changes and close Lexora Studio?") { return false }
        dirty = false
        return true
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        return !dirty || confirm("Discard unsaved changes and quit Lexora Studio?") ? .terminateNow : .terminateCancel
    }
    func deliver(_ method: String, _ args: [Any]) {
        web.callAsyncJavaScript("window.studio[method](...values)", arguments:["method":method,"values":args], in:nil, in:.page, completionHandler:nil)
    }
    func register(_ url: URL) -> String {
        let id = UUID().uuidString
        documents[id] = url
        return id
    }
    func text(_ url: URL) throws -> String {
        let attrs = try url.resourceValues(forKeys: [.fileSizeKey,.isRegularFileKey])
        guard url.pathExtension.lowercased() == "lex", attrs.isRegularFile == true, (attrs.fileSize ?? 0) <= 1048576 else {
            throw NSError(domain:"Lexora", code:1,userInfo:[NSLocalizedDescriptionKey:"Choose a .lex file up to 1 MB."])
        }
        return try String(contentsOf:url,encoding:.utf8)
    }
    func open(_ url: URL) {
        do { deliver("opened",[url.lastPathComponent,try text(url),register(url)]) }
        catch { deliver("error",[error.localizedDescription]) }
    }
    func application(_ application: NSApplication, open urls: [URL]) {
        if let url = urls.first { if ready { open(url) } else { pending=url } }
    }
    func project(_ root: URL) throws {
        var docs = [[String:String]]()
        var total = 0
        guard let files = FileManager.default.enumerator(at:root, includingPropertiesForKeys:[.isSymbolicLinkKey], options:[.skipsHiddenFiles,.skipsPackageDescendants]) else { return }
        for case let file as URL in files where file.pathExtension.lowercased()=="lex" {
            if try file.resourceValues(forKeys:[.isSymbolicLinkKey]).isSymbolicLink == true { continue }
            let source = try text(file)
            total += source.utf8.count
            if total > 5242880 || docs.count >= 200 {
                deliver("error",["Choose a project with up to 200 .lex files and 5 MB of source."]); return
            }
            let name = file.pathComponents.dropFirst(root.pathComponents.count).joined(separator:"/")
            docs.append(["name":name,"saved":source,"nativeId":register(file)])
        }
        deliver("project",[docs.sorted{ $0["name"]! < $1["name"]! }])
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let data = message.body as? [String:Any], let type = data["type"] as? String else { return }
        do {
            switch type {
            case "ready":
                ready = true
                if let url = pending { open(url);pending=nil }
            case "edited":
                dirty = (data["dirty"] as? Bool) == true
                window.isDocumentEdited = dirty
            case "open", "folder":
                let panel = NSOpenPanel()
                panel.canChooseDirectories = type == "folder"
                panel.canChooseFiles = type == "open"
                if type == "open" { panel.allowedContentTypes = [lex] }
                if panel.runModal() == .OK, let url = panel.url {
                    if type == "open" { open(url) } else { try project(url) }
                }
            case "save":
                guard let source = data["source"] as? String, let name = data["name"] as? String else { return }
                let target: URL
                if let id = data["id"] as? String, let url = documents[id] { target = url }
                else {
                    let panel = NSSavePanel()
                    panel.nameFieldStringValue = name
                    panel.allowedContentTypes = [lex]
                    guard panel.runModal() == .OK, let url = panel.url else { deliver("cancelled",[data["ticket"] ?? ""]); return }
                    target = url
                }
                guard target.pathExtension.lowercased()=="lex" else { deliver("error",["Use a .lex filename."]); return }
                try source.write(to:target,atomically:true,encoding:.utf8)
                let id = data["id"] as? String
                deliver("saved",[target.lastPathComponent,source,id ?? register(target),data["ticket"] ?? ""])
            case "copy":
                if let text = data["text"] as? String {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(text,forType:.string)
                }
            default: break
            }
        } catch { deliver("error",[error.localizedDescription]) }
    }
}
let delegate = Studio()
let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
