import AppKit

// Keep the existing signed .app.tar.gz channel. The signature is checked both
// before marking a download ready and immediately before extracting it.
struct Release: Decodable {
  struct Asset: Decodable {
    let url: URL
    let signature: String
  }
  let version: String
  let platforms: [String: Asset]
  var mac: Asset? { platforms["darwin-aarch64"] }
  func validate() throws {
    let parts = version.split(separator: ".", omittingEmptySubsequences: false)
    guard parts.count == 3, parts.allSatisfy({ UInt32($0) != nil }),
      mac?.url.absoluteString
        == "https://github.com/imbyc/TokGod/releases/download/v\(version)/TokGod_\(version)_darwin-aarch64.app.tar.gz"
    else { throw Failure.invalid }
  }
  func verify(_ archive: URL) throws {
    try validate()
    guard let sig = mac.flatMap({ Data(base64Encoded: $0.signature) }) else {
      throw Failure.invalid
    }
    let signature = archive.appendingPathExtension("sig")
    try sig.write(to: signature, options: .atomic)
    try execute(
      binaries.appendingPathComponent("tokgod-verify"),
      [resources.appendingPathComponent("updater.pub").path, archive.path, signature.path])
  }
  func unpack(_ archive: URL, at directory: URL) throws -> URL {
    try verify(archive)
    try execute(URL(fileURLWithPath: "/usr/bin/tar"), ["-xzf", archive.path, "-C", directory.path])
    let app = directory.appendingPathComponent("TokGod.app")
    guard let info = Bundle(url: app), info.bundleIdentifier == "com.zaizuole.tokman.desktop",
      info.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String == version,
      files.isExecutableFile(
        atPath: app.appendingPathComponent("Contents/MacOS/tokgod-desktop").path)
    else { throw Failure.invalid }
    try execute(
      URL(fileURLWithPath: "/usr/bin/codesign"), ["--verify", "--deep", "--strict", app.path])
    return app
  }
}

final class Updates: ObservableObject {
  weak var link: WindowLink?
  @Published var pendingVersion: String?
  @Published var downloaded = false
  func notify() {
    guard !WindowLink.inWindow else { return }
    link?.send(Event(name: "updates", text: message, busy: busy, ready: archive != nil))
    link?.send(Event(name: "updates", value: 1, text: available?.version))
  }
  func receive(_ event: Event) {
    if event.value == 1 {
      pendingVersion = event.text
      return
    }
    message = event.text ?? ""
    busy = event.busy == true
    downloaded = event.ready == true
  }
  @Published var message = "尚未检查更新" { didSet { notify() } }
  @Published var busy = false { didSet { notify() } }
  @Published var available: Release?
  @Published var archive: URL?
  private lazy var session = URLSession(configuration: .ephemeral)
  private let directory = files.temporaryDirectory.appendingPathComponent(
    "tokgod-" + UUID().uuidString)
  func cleanup() { try? files.removeItem(at: directory) }
  private func failed() {
    message = "更新未完成，请检查网络或前往发布页下载。"
    busy = false
  }
  func check(download: Bool) {
    if WindowLink.inWindow {
      link?.send(Event(name: "check"))
      return
    }
    guard !busy else { return }
    busy = true
    message = "正在检查更新…"
    let url = URL(string: "https://github.com/imbyc/TokGod/releases/latest/download/latest.json")!
    session.dataTask(
      with: URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
    ) { data, response, _ in
      DispatchQueue.main.async {
        guard (response as? HTTPURLResponse)?.statusCode == 200, let data = data,
          let release = try? JSONDecoder().decode(Release.self, from: data),
          (try? release.validate()) != nil
        else {
          self.failed()
          return
        }
        if self.available?.mac?.signature != release.mac?.signature {
          self.cleanup()
          self.archive = nil
        }
        self.busy = false
        guard release.version.compare(version, options: .numeric) == .orderedDescending else {
          self.available = nil
          self.message = "当前已是最新版本"
          return
        }
        self.available = release
        self.message =
          self.archive == nil ? "发现新版本 \(release.version)" : "\(release.version) 已下载，安装后将重启应用"
        if download && self.archive == nil { self.fetch(install: false) }
      }
    }.resume()
  }
  func fetch(install: Bool) {
    if WindowLink.inWindow {
      link?.send(Event(name: "install", text: pendingVersion))
      return
    }
    guard !busy, let release = available, let asset = release.mac else { return }
    if let archive = archive {
      if install { replace(release, archive) }
      return
    }
    busy = true
    message = "正在下载更新…"
    session.downloadTask(with: asset.url) { url, response, _ in
      do {
        guard let url = url, (response as? HTTPURLResponse)?.statusCode == 200 else {
          throw Failure.invalid
        }
        self.cleanup()
        try files.createDirectory(
          at: self.directory, withIntermediateDirectories: true,
          attributes: [.posixPermissions: 0o700])
        let target = self.directory.appendingPathComponent("update.tar.gz")
        try files.moveItem(at: url, to: target)
        try release.verify(target)
        DispatchQueue.main.async {
          self.busy = false
          self.archive = target
          self.message = "\(release.version) 已下载，安装后将重启应用"
          if install { self.replace(release, target) }
        }
      } catch { DispatchQueue.main.async { self.failed() } }
    }.resume()
  }
  private func replace(_ release: Release, _ archive: URL) {
    busy = true
    message = "正在安装…"
    let windowPID = link?.windowPID.map { String($0) } ?? ""
    DispatchQueue.global(qos: .userInitiated).async {
      let current = bundle.bundleURL
      let staging = current.deletingLastPathComponent().appendingPathComponent(
        ".tokgod-" + UUID().uuidString)
      do {
        try files.createDirectory(
          at: staging, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        let next = try release.unpack(archive, at: staging)
        // Atomic exchange on the same volume: a failed replacement leaves the app intact.
        guard renamex_np(next.path, current.path, UInt32(RENAME_SWAP)) == 0 else {
          throw Failure.invalid
        }
        let launcher = Process()
        launcher.executableURL = URL(fileURLWithPath: "/bin/sh")
        launcher.arguments = [
          "-c", "for pid in \"$1\" \"$3\"; do [ -n \"$pid\" ] || continue; n=0; while kill -0 \"$pid\" 2>/dev/null && [ $n -lt 150 ]; do sleep 0.2; n=$((n+1)); done; done; exec /usr/bin/open -a \"$2\"",
          "relaunch", String(getpid()), current.path, windowPID,
        ]
        do { try launcher.run() } catch {
          guard renamex_np(next.path, current.path, UInt32(RENAME_SWAP)) == 0 else {
            DispatchQueue.main.async {
              self.message = "请手动重启应用"
              self.busy = false
            }
            return
          }
          throw error
        }
        try? files.removeItem(at: staging)
        DispatchQueue.main.async { NSApp.terminate(nil) }
      } catch {
        try? files.removeItem(at: staging)
        DispatchQueue.main.async {
          self.archive = nil
          self.failed()
        }
      }
    }
  }
}
