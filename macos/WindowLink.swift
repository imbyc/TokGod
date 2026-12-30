import AppKit

// Lifetime is the window's, not the status item's. Two inherited pipes only:
// no listener, shared temporary files, access tokens or statistics in messages.
struct Event: Codable {
  let name: String
  var value: Int? = nil
  var text: String? = nil
  var busy: Bool? = nil
  var ready: Bool? = nil
}
final class WindowLink {
  static let inWindow = CommandLine.arguments.contains("--dashboard-window")
  private var child: Process?
  var windowPID: Int32? { child?.processIdentifier }
  private var output: FileHandle?
  private var closing = false
  private var reopen: String?
  var receive: (Event) -> Void = { _ in }
  private func listen(_ input: FileHandle, closed: @escaping () -> Void) {
    // FileHandle can split a message at any byte, including inside UTF-8.
    DispatchQueue.global(qos: .utility).async {
      var buffer = Data()
      while true {
        let chunk = input.availableData
        if chunk.isEmpty { break }
        buffer.append(chunk)
        while let end = buffer.firstIndex(of: 10) {
          if let event = try? JSONDecoder().decode(Event.self, from: buffer.prefix(upTo: end)) {
            DispatchQueue.main.async { self.receive(event) }
          }
          buffer.removeSubrange(...end)
        }
        if buffer.count > 16384 { break }
      }
      DispatchQueue.main.async { closed() }
    }
  }
  func connect() {
    output = .standardOutput
    listen(.standardInput) { NSApp.terminate(nil) }
  }
  func send(_ event: Event) {
    guard let output = output, var data = try? JSONEncoder().encode(event) else { return }
    data.append(10)
    do { try output.write(contentsOf: data) } catch { self.output = nil }
  }
  func present(_ page: String) {
    if closing {
      reopen = page
      return
    }
    if child != nil {
      if output == nil {
        reopen = page
        return
      }
      send(Event(name: page))
      return
    }
    let p = Process()
    let input = Pipe()
    let result = Pipe()
    p.executableURL = binaries.appendingPathComponent("tokgod-dashboard")
    p.arguments = ["--dashboard-window", page]
    p.standardInput = input
    p.standardOutput = result
    do { try p.run() } catch {
      let alert = NSAlert()
      alert.messageText = "窗口启动失败，请重新打开蹬糕。"
      alert.runModal()
      return
    }
    child = p
    output = input.fileHandleForWriting
    listen(result.fileHandleForReading) { [weak self] in
      guard let self = self else { return }
      self.output = nil
      self.child = nil
      self.closing = false
      if let page = self.reopen {
        self.reopen = nil
        self.present(page)
      }
    }
  }
  func willClose() { closing = true }
  func shutdown() {
    try? output?.close()
    output = nil
  }
}
