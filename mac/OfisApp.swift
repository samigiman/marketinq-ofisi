// Ofisin macOS proqramı: öz pəncərəsi və Dock ikonu olan kiçik AppKit + WKWebView qabığı.
// `npm run install-app` bu faylı quraşdırma zamanı swiftc ilə yığır (Xcode layihəsi və xarici kitabxana yoxdur).
// Proqram repo qovluğuna işarə edir (Contents/Resources/ofis.json): ofisi `node launch.mjs --no-open --print-url` başladır,
// ona görə port, .env və arxa planda işləmə qaydası launch.mjs ilə eynidir və ofis yenilənəndə də işləyir.
import Cocoa
import WebKit

struct OfisConfig: Decodable {
  var name: String
  var root: String
  var node: String
  var path: String
  var env: [String: String]?
}

func loadConfig() -> OfisConfig? {
  guard let url = Bundle.main.url(forResource: "ofis", withExtension: "json"), let data = try? Data(contentsOf: url) else { return nil }
  return try? JSONDecoder().decode(OfisConfig.self, from: data)
}

// Ofisin ünvanı ilə eyni yerdəmi (localhost və 127.0.0.1 eyni sayılır)
func isLocal(_ url: URL?, base: URL?) -> Bool {
  guard let url, let base else { return false }
  if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return true }
  let local: Set<String> = ["localhost", "127.0.0.1", "::1", "[::1]"]
  return url.scheme == base.scheme && local.contains(url.host ?? "") && (url.port ?? 80) == (base.port ?? 80)
}

@MainActor
final class OfficeWindow: NSObject, NSWindowDelegate {
  let window: NSWindow
  let webView: WKWebView
  let overlay = NSStackView()
  let label = NSTextField(labelWithString: "")
  let spinner = NSProgressIndicator()
  let button = NSButton(title: "Yenidən aç", target: nil, action: nil)
  weak var app: AppDelegate?
  let isMain: Bool

  init(app: AppDelegate, configuration: WKWebViewConfiguration, isMain: Bool, title: String) {
    self.app = app; self.isMain = isMain
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    webView = WKWebView(frame: .zero, configuration: configuration)
    super.init()
    window.title = title
    window.minSize = NSSize(width: 640, height: 420)
    window.isReleasedWhenClosed = false
    window.delegate = self
    window.tabbingMode = .disallowed
    if isMain {
      window.center()
      window.setFrameAutosaveName("OfisMainWindow") // ölçü və yer yadda qalır
    } else {
      window.setFrameAutosaveName("OfisExtraWindow")
    }
    webView.navigationDelegate = app
    webView.uiDelegate = app
    webView.allowsBackForwardNavigationGestures = true
    webView.allowsMagnification = true
    if #available(macOS 13.3, *) { webView.isInspectable = true }

    let container = NSView()
    webView.translatesAutoresizingMaskIntoConstraints = false
    overlay.translatesAutoresizingMaskIntoConstraints = false
    container.addSubview(webView); container.addSubview(overlay)
    overlay.orientation = .vertical; overlay.alignment = .centerX; overlay.spacing = 14
    let icon = NSImageView(image: NSApp.applicationIconImage)
    icon.translatesAutoresizingMaskIntoConstraints = false
    icon.widthAnchor.constraint(equalToConstant: 96).isActive = true
    icon.heightAnchor.constraint(equalToConstant: 96).isActive = true
    spinner.style = .spinning; spinner.controlSize = .regular
    label.font = .systemFont(ofSize: 15); label.alignment = .center; label.textColor = .secondaryLabelColor
    label.maximumNumberOfLines = 4; label.preferredMaxLayoutWidth = 460
    button.bezelStyle = .rounded; button.target = app; button.action = #selector(AppDelegate.retry(_:))
    for v in [icon, spinner, label, button] as [NSView] { overlay.addArrangedSubview(v) }
    NSLayoutConstraint.activate([
      webView.leadingAnchor.constraint(equalTo: container.leadingAnchor), webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
      webView.topAnchor.constraint(equalTo: container.topAnchor), webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
      overlay.centerXAnchor.constraint(equalTo: container.centerXAnchor), overlay.centerYAnchor.constraint(equalTo: container.centerYAnchor),
      overlay.widthAnchor.constraint(lessThanOrEqualTo: container.widthAnchor, constant: -32),
    ])
    window.contentView = container
  }

  // Ofisin yüklənmə/xəta vəziyyəti: veb səhifə yerinə sadə yerli görünüş
  func showState(_ text: String, busy: Bool, retry: String? = nil) {
    label.stringValue = text
    spinner.isHidden = !busy
    if busy { spinner.startAnimation(nil) } else { spinner.stopAnimation(nil) }
    button.isHidden = retry == nil
    if let retry { button.title = retry }
    overlay.isHidden = false
    webView.isHidden = true
  }
  func showWeb() { overlay.isHidden = true; spinner.stopAnimation(nil); webView.isHidden = false }

  func windowWillClose(_ notification: Notification) {
    if !isMain { app?.extraClosed(self) }
  }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  let config = loadConfig()
  var base: URL?
  var main: OfficeWindow!
  var extras: [OfficeWindow] = []
  var starting = false
  var displayName: String { config?.name ?? (Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "Ofis") }

  func applicationDidFinishLaunching(_ notification: Notification) {
    buildMenu()
    main = OfficeWindow(app: self, configuration: makeConfiguration(), isMain: true, title: displayName)
    main.window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    DistributedNotificationCenter.default().addObserver(self, selector: #selector(screenUnlocked(_:)), name: NSNotification.Name("com.apple.screenIsUnlocked"), object: nil)
    startOffice()
  }

  // Ekran kilidli və ya pəncərə gizli ikən açılan səhifədə WebGL başlamaya bilər (ofis «3D görünüş əlçatan deyil» göstərir):
  // pəncərə yenidən görünəndə səhifə özü yenilənir
  func reviveScene() {
    guard base != nil, let wv = main?.webView, !wv.isHidden, main.window.isVisible else { return }
    wv.evaluateJavaScript("document.body.classList.contains('scene-unavailable')") { r, _ in if (r as? Bool) == true { wv.reload() } }
  }
  @objc func screenUnlocked(_ n: Notification) { reviveScene() }
  func applicationDidBecomeActive(_ notification: Notification) { reviveScene() }

  func makeConfiguration() -> WKWebViewConfiguration {
    let c = WKWebViewConfiguration()
    c.websiteDataStore = .default() // ayarlar, dil və s. localStorage-da qalır
    c.mediaTypesRequiringUserActionForPlayback = []
    c.preferences.javaScriptCanOpenWindowsAutomatically = true
    if #available(macOS 12.3, *) { c.preferences.isElementFullscreenEnabled = true }
    return c
  }

  // Ofisi launch.mjs ilə başladır (artıq işləyirsə dərhal qayıdır) və ünvanını oxuyur
  func startOffice() {
    guard !starting else { return }
    guard let config else { main.showState("Proqramın ayarı tapılmadı. Ofis qovluğunda «npm run install-app» əmrini yenidən işlədin.", busy: false); return }
    starting = true
    main.showState("Ofis açılır…", busy: true)
    runLaunch(config, args: ["--no-open", "--print-url"]) { [weak self] status, output in
      guard let self else { return }
      self.starting = false
      let line = output.split(whereSeparator: \.isNewline).last(where: { $0.hasPrefix("OFIS_URL=") })
      if status == 0, let line, let url = URL(string: String(line.dropFirst("OFIS_URL=".count))) {
        self.base = url
        self.main.webView.load(URLRequest(url: url))
      } else {
        let log = (config.env?["OUT_DIR"] ?? (config.root as NSString).appendingPathComponent("outputs")) + "/server.log"
        let msg = output.trimmingCharacters(in: .whitespacesAndNewlines)
        self.main.showState("Ofis başlamadı.\n\(msg.isEmpty ? "" : msg + "\n")Jurnal: \(log)", busy: false, retry: "Yenidən cəhd et")
      }
    }
  }

  func runLaunch(_ config: OfisConfig, args: [String], done: @escaping @MainActor (Int32, String) -> Void) {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: config.node)
    p.arguments = [(config.root as NSString).appendingPathComponent("launch.mjs")] + args
    p.currentDirectoryURL = URL(fileURLWithPath: config.root)
    var env = ProcessInfo.processInfo.environment
    env["PATH"] = config.path // ikonla açılan proqram terminalın PATH-ini görmür: claude/codex əmrləri üçün
    for (k, v) in config.env ?? [:] { env[k] = v }
    p.environment = env
    let pipe = Pipe(); p.standardOutput = pipe; p.standardError = pipe
    p.terminationHandler = { proc in
      let data = pipe.fileHandleForReading.readDataToEndOfFile()
      let out = String(decoding: data, as: UTF8.self), status = proc.terminationStatus
      DispatchQueue.main.async { MainActor.assumeIsolated { done(status, out) } }
    }
    do { try p.run() } catch { done(-1, "node işə düşmədi: \(config.node)") }
  }

  @objc func retry(_ sender: Any?) { startOffice() }

  @objc func reloadPage(_ sender: Any?) {
    let target = (NSApp.keyWindow.flatMap { w in ([main] + extras).first { $0?.window == w } } ?? main)!
    if base == nil || target.webView.url == nil { startOffice() } else { target.webView.reload() }
  }

  @objc func stopOffice(_ sender: Any?) {
    guard let config else { return }
    let a = NSAlert()
    a.messageText = "Ofis söndürülsün?"
    a.informativeText = "İşçilər dayanacaq. Yenidən açmaq üçün proqram ikonuna basın."
    a.addButton(withTitle: "Söndür"); a.addButton(withTitle: "İmtina")
    guard a.runModal() == .alertFirstButtonReturn else { return }
    for w in extras { w.window.close() }
    main.showState("Ofis söndürülür…", busy: true)
    runLaunch(config, args: ["--stop"]) { [weak self] _, output in
      guard let self else { return }
      self.base = nil
      self.main.webView.loadHTMLString("", baseURL: nil)
      let msg = output.trimmingCharacters(in: .whitespacesAndNewlines)
      self.main.showState(msg.isEmpty ? "Ofis söndürüldü." : msg, busy: false, retry: "Ofisi aç")
    }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
  // Dock ikonuna basanda (və ya proqramı yenidən açanda) bağlanmış pəncərə qayıdır
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    if !main.window.isVisible { main.window.makeKeyAndOrderFront(nil) }
    if base == nil && !starting { startOffice() } else { reviveScene() }
    return true
  }
  func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

  func extraClosed(_ w: OfficeWindow) { extras.removeAll { $0 === w } }
  func owner(of webView: WKWebView) -> OfficeWindow? { ([main] + extras).compactMap { $0 }.first { $0.webView === webView } }

  // MARK: naviqasiya: başqa saytlar (Drive, GitHub, giriş səhifələri) adi brauzerdə açılır
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
    if action.shouldPerformDownload { return decisionHandler(.download) }
    guard let url = action.request.url else { return decisionHandler(.allow) }
    let mainFrame = action.targetFrame?.isMainFrame ?? true
    if mainFrame && !isLocal(url, base: base) {
      NSWorkspace.shared.open(url)
      return decisionHandler(.cancel)
    }
    decisionHandler(.allow)
  }

  func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
    let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
    if response.isForMainFrame && (!response.canShowMIMEType || disposition.hasPrefix("attachment")) { return decisionHandler(.download) }
    decisionHandler(.allow)
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if webView.url?.scheme == "about" && owner(of: webView)?.isMain == true { return } // söndürüləndən sonrakı boş səhifə: yerli vəziyyət qalır
    owner(of: webView)?.showWeb()
  }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(webView, error) }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(webView, error) }
  func failed(_ webView: WKWebView, _ error: Error) {
    let e = error as NSError
    if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
    if e.domain == "WebKitErrorDomain" && e.code == 102 { return } // yükləməyə çevrilən naviqasiya
    guard let w = owner(of: webView) else { return }
    if w.isMain { base = nil; w.showState("Ofis əlçatan deyil.", busy: false, retry: "Yenidən aç") } else { w.window.close() }
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

  // MARK: yeni pəncərələr (window.open, target=_blank)
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url, !isLocal(url, base: base), url.absoluteString != "" {
      NSWorkspace.shared.open(url); return nil
    }
    let w = OfficeWindow(app: self, configuration: configuration, isMain: false, title: displayName)
    extras.append(w)
    w.showWeb()
    w.window.makeKeyAndOrderFront(nil)
    return w.webView
  }
  func webViewDidClose(_ webView: WKWebView) { if let w = owner(of: webView), !w.isMain { w.window.close() } }

  // MARK: alert / confirm / prompt və fayl seçmə (loqo yükləmə, tapşırığa fayl əlavə etmə)
  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
    let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.runModal(); completionHandler()
  }
  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
    let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.addButton(withTitle: "İmtina")
    completionHandler(a.runModal() == .alertFirstButtonReturn)
  }
  func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
    let a = NSAlert(); a.messageText = prompt; a.addButton(withTitle: "OK"); a.addButton(withTitle: "İmtina")
    let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24)); field.stringValue = defaultText ?? ""
    a.accessoryView = field
    completionHandler(a.runModal() == .alertFirstButtonReturn ? field.stringValue : nil)
  }
  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
    let p = NSOpenPanel()
    p.allowsMultipleSelection = parameters.allowsMultipleSelection
    p.canChooseDirectories = parameters.allowsDirectories
    p.canChooseFiles = true
    completionHandler(p.runModal() == .OK ? p.urls : nil)
  }

  // MARK: yükləmələr (hesabatlar, CSV): ~/Downloads qovluğuna, sonra Finder-də göstərilir
  var downloadPaths: [ObjectIdentifier: URL] = [:]
  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor (URL?) -> Void) {
    let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
    let name = suggestedFilename.isEmpty ? "ofis-fayl" : suggestedFilename
    let ext = (name as NSString).pathExtension, stem = (name as NSString).deletingPathExtension
    var url = dir.appendingPathComponent(name), n = 1
    while FileManager.default.fileExists(atPath: url.path) {
      n += 1; url = dir.appendingPathComponent(ext.isEmpty ? "\(stem) \(n)" : "\(stem) \(n).\(ext)")
    }
    downloadPaths[ObjectIdentifier(download)] = url
    completionHandler(url)
  }
  func downloadDidFinish(_ download: WKDownload) {
    if let url = downloadPaths.removeValue(forKey: ObjectIdentifier(download)) { NSWorkspace.shared.activateFileViewerSelecting([url]) }
  }
  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    downloadPaths.removeValue(forKey: ObjectIdentifier(download))
    let a = NSAlert(); a.messageText = "Fayl yüklənmədi"; a.informativeText = error.localizedDescription; a.runModal()
  }

  // MARK: menyu
  func buildMenu() {
    let bar = NSMenu()
    func item(_ menu: NSMenu, _ title: String, _ action: Selector?, _ key: String, _ mods: NSEvent.ModifierFlags = .command, target: AnyObject? = nil) {
      let i = NSMenuItem(title: title, action: action, keyEquivalent: key); i.keyEquivalentModifierMask = mods; if let target { i.target = target }; menu.addItem(i)
    }
    func sub(_ title: String) -> NSMenu { let m = NSMenu(title: title); let i = NSMenuItem(); i.submenu = m; bar.addItem(i); return m }

    let appMenu = sub(displayName)
    item(appMenu, "\(displayName) haqqında", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "")
    appMenu.addItem(.separator())
    item(appMenu, "Ofisi söndür", #selector(stopOffice(_:)), "", target: self)
    appMenu.addItem(.separator())
    item(appMenu, "Gizlət", #selector(NSApplication.hide(_:)), "h")
    item(appMenu, "Digərlərini gizlət", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option])
    item(appMenu, "Hamısını göstər", #selector(NSApplication.unhideAllApplications(_:)), "")
    appMenu.addItem(.separator())
    item(appMenu, "Çıx (ofis arxa planda işləməyə davam edir)", #selector(NSApplication.terminate(_:)), "q")

    let edit = sub("Redaktə")
    item(edit, "Geri al", Selector(("undo:")), "z")
    item(edit, "Təkrarla", Selector(("redo:")), "z", [.command, .shift])
    edit.addItem(.separator())
    item(edit, "Kəs", #selector(NSText.cut(_:)), "x")
    item(edit, "Kopyala", #selector(NSText.copy(_:)), "c")
    item(edit, "Yapışdır", #selector(NSText.paste(_:)), "v")
    item(edit, "Hamısını seç", #selector(NSText.selectAll(_:)), "a")

    let view = sub("Görünüş")
    item(view, "Yenidən yüklə", #selector(reloadPage(_:)), "r", target: self)
    view.addItem(.separator())
    item(view, "Tam ekran", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])

    let win = sub("Pəncərə")
    item(win, "Bağla", #selector(NSWindow.performClose(_:)), "w")
    item(win, "Kiçilt", #selector(NSWindow.performMiniaturize(_:)), "m")
    item(win, "Böyüt", #selector(NSWindow.performZoom(_:)), "")
    NSApp.windowsMenu = win
    NSApp.mainMenu = bar
  }
}

let app = NSApplication.shared
let delegate = MainActor.assumeIsolated { AppDelegate() }
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
