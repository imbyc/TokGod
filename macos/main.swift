import AppKit
import Darwin
import SwiftUI

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, ObservableObject {
  let link = WindowLink()
  lazy var item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
  var motion: TrayMotion!
  var window: NSWindow?
  var rate = 0
  var scanTimer: Timer?, viewTimer: Timer?, autoTimer: Timer?
  @Published var scanning = false
  @Published var settings = false
  @Published var report: Report?
  @Published var error = ""
  @Published var period = 0
  @Published var selected: Date?
  @Published var pet = min(2, max(0, defaults.integer(forKey: "pet"))) {
    didSet {
      defaults.set(pet, forKey: "pet")
      if WindowLink.inWindow {
        link.send(Event(name: "pet", value: pet))
      } else {
        motion.set(pet, rate)
      }
    }
  }
  @Published var mode = modes.firstIndex(of: defaults.string(forKey: "sloganMode") ?? "") ?? 0 {
    didSet {
      defaults.set(modes[mode], forKey: "sloganMode")
      updateTitle()
    }
  }
  @Published var automatic = defaults.string(forKey: "auto") != "off" {
    didSet {
      defaults.set(automatic ? "on" : "off", forKey: "auto")
      if WindowLink.inWindow {
        link.send(Event(name: "auto", value: automatic ? 1 : 0))
      } else {
        scheduleUpdate()
      }
    }
  }
  @Published var download = defaults.string(forKey: "download") != "off" {
    didSet {
      defaults.set(download ? "on" : "off", forKey: "download")
      if WindowLink.inWindow { link.send(Event(name: "download", value: download ? 1 : 0)) }
    }
  }
  let updates = Updates()
  lazy var sync = SyncSettings()
  private var reading = false, pending = false, manualLine = false
  private var conversation = "{}"
  private var generation = 0

  func applicationDidFinishLaunching(_ notification: Notification) {
    let main = NSMenu()
    let appMenu = NSMenu()
    let edit = NSMenu(title: "编辑")
    let root = main.addItem(withTitle: "TokGod", action: nil, keyEquivalent: "")
    root.submenu = appMenu
    appMenu.addItem(withTitle: "设置…", action: #selector(openSettings), keyEquivalent: ",").target =
      self
    appMenu.addItem(
      withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    appMenu.addItem(withTitle: "退出蹬糕", action: #selector(quit), keyEquivalent: "q").target = self
    main.addItem(withTitle: "编辑", action: nil, keyEquivalent: "").submenu = edit
    for (name, key, action) in [
      ("剪切", "x", "cut:"), ("复制", "c", "copy:"), ("粘贴", "v", "paste:"), ("全选", "a", "selectAll:"),
    ] {
      edit.addItem(withTitle: name, action: NSSelectorFromString(action), keyEquivalent: key)
    }
    NSApp.mainMenu = main
    link.receive = { [weak self] in self?.handle($0) }
    updates.link = link
    if WindowLink.inWindow {
      link.connect()
      settings = CommandLine.arguments.last == "settings"
      show()
      link.send(Event(name: "ready"))
      return
    }
    let button = item.button!
    button.target = self
    button.action = #selector(clicked)
    button.sendAction(on: [.leftMouseUp, .rightMouseUp])
    motion = TrayMotion(button)
    motion.set(pet, 0)
    if !CommandLine.arguments.contains("--tray") { openDashboard() }
    engine(["tray"]) { (snapshot: Snapshot?) in
      if let snapshot = snapshot, !self.scanning { self.apply(snapshot) }
      if !self.scanning { self.scan() }
    }
    scheduleUpdate()
  }
  @objc func quit() {
    if WindowLink.inWindow { link.send(Event(name: "quit")) } else { NSApp.terminate(nil) }
  }
  func handle(_ event: Event) {
    if WindowLink.inWindow {
      switch event.name {
      case "settings": openSettings()
      case "dashboard": openDashboard()
      case "show": show()
      case "scanning": scanning = true
      case "scanned":
        scanning = false
        load()
      case "failed":
        scanning = false
        error = "统计失败，请检查本地数据或重试"
      case "updates": updates.receive(event)
      default: break
      }
      return
    }
    switch event.name {
    case "ready":
      if scanning { link.send(Event(name: "scanning")) }
      updates.notify()
    case "closing": link.willClose()
    case "pet": if let n = event.value, petNames.indices.contains(n) { pet = n }
    case "auto": automatic = event.value == 1
    case "download": download = event.value == 1
    case "scan": scan(manual: true)
    case "check": updates.check(download: download)
    case "install": if event.text == updates.available?.version { updates.fetch(install: true) }
    case "quit": NSApp.terminate(nil)
    default: break
    }
  }
  func scheduleUpdate() {
    autoTimer?.invalidate()
    guard automatic else { return }
    let timer = Timer(fire: Date().addingTimeInterval(15), interval: 21600, repeats: true) {
      [weak self] _ in
      guard let self = self else { return }
      self.updates.check(download: self.download)
    }
    RunLoop.main.add(timer, forMode: .common)
    autoTimer = timer
  }
  @objc func clicked() {
    guard
      NSApp.currentEvent?.type == .rightMouseUp
        || NSApp.currentEvent?.modifierFlags.contains(.control) == true
    else {
      show()
      return
    }
    let menu = NSMenu()
    menu.addItem(withTitle: "用量仪表盘", action: #selector(openDashboard), keyEquivalent: "").target =
      self
    menu.addItem(withTitle: "设置", action: #selector(openSettings), keyEquivalent: "").target = self
    menu.addItem(.separator())
    menu.addItem(
      withTitle: "退出蹬糕", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    item.menu = menu
    item.button?.performClick(nil)
    item.menu = nil
  }
  @objc func openDashboard() {
    if WindowLink.inWindow {
      settings = false
      show()
    } else {
      link.present("dashboard")
    }
  }
  @objc func openSettings() {
    if WindowLink.inWindow {
      settings = true
      show()
    } else {
      link.present("settings")
    }
  }
  func show() {
    guard WindowLink.inWindow else {
      link.present("show")
      return
    }
    if window == nil {
      let w = NSWindow(
        contentRect: NSRect(x: 0, y: 0, width: 1080, height: 750),
        styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered,
        defer: false)
      w.isReleasedWhenClosed = false
      w.title = "蹬糕 TokGod"
      w.delegate = self
      window = w
      w.contentView = NSHostingView(rootView: Dashboard(app: self))
      w.minSize = NSSize(width: 820, height: 600)
      w.center()
      w.setFrameAutosaveName("Dashboard")
      viewTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
        self?.load()
      }
    }
    NSApp.activate(ignoringOtherApps: true)
    if window?.isKeyWindow == true { load() }
    window?.makeKeyAndOrderFront(nil)
  }
  func windowDidDeminiaturize(_ notification: Notification) { load() }
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool
  {
    show()
    return false
  }
  func windowDidBecomeKey(_ notification: Notification) { load() }
  func windowWillClose(_ notification: Notification) {
    link.send(Event(name: "closing"))
    DispatchQueue.main.async { NSApp.terminate(nil) }
  }
  func applicationWillTerminate(_ notification: Notification) {
    if !WindowLink.inWindow {
      link.shutdown()
      updates.cleanup()
    }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
  private func apply(_ data: Snapshot) {
    item.button?.title = " " + data.label
    item.button?.toolTip = "蹬糕 · 今日 " + data.label
    rate = data.rate
    motion.set(pet, rate)
  }
  func scan(manual: Bool = false) {
    if WindowLink.inWindow {
      link.send(Event(name: "scan"))
      return
    }
    guard !scanning else { return }
    link.send(Event(name: "scanning"))
    scanning = true
    scanTimer?.invalidate()
    engine([manual ? "scan" : "tick"]) { [self] (result: Scan?) in
      self.scanning = false
      if let data = result?.tray {
        self.apply(data)
        self.link.send(Event(name: "scanned"))
      } else {
        self.link.send(Event(name: "failed"))
      }
      let delay = max(60, min(86400, result?.tray.interval ?? 60))
      self.scanTimer = Timer.scheduledTimer(withTimeInterval: Double(delay), repeats: false) {
        [weak self] _ in self?.scan()
      }
    }
  }
  func updateTitle() { if let data = report { window?.title = data.titles[mode] } }
  func change(_ index: Int, _ date: Date?) {
    generation += 1
    period = index
    selected = date
    report = nil
    load()
  }
  func move(_ step: Int) {
    let unit: Calendar.Component = [.day, .weekOfYear, .month, .year][period]
    guard let date = shanghai.date(byAdding: unit, value: step, to: selected ?? Date()) else {
      return
    }
    change(
      period,
      date >= Date() || shanghai.isDate(date, equalTo: Date(), toGranularity: unit) ? nil : date)
  }
  func load(next: Bool = false) {
    guard let w = window, !w.isMiniaturized else { return }
    manualLine = manualLine || next
    guard !reading else {
      pending = true
      return
    }
    let ticket = generation
    let args = [
      "native", periods[period], dateKey(selected ?? Date()), conversation,
      manualLine ? "next" : "normal",
    ]
    reading = true
    pending = false
    manualLine = false
    engine(args) { (data: Report?) in
      self.reading = false
      if self.generation == ticket, self.window != nil {
        if let data = data {
          self.conversation = data.state
          self.report = data
          self.error = ""
          self.updateTitle()
        } else {
          self.error = "未能读取统计，请重试"
        }
      }
      if self.pending { self.load() }
    }
  }
}

signal(SIGPIPE, SIG_IGN)
let application = NSApplication.shared
if !WindowLink.inWindow, let identifier = bundle.bundleIdentifier,
  NSRunningApplication.runningApplications(withBundleIdentifier: identifier).first(where: {
    $0.processIdentifier != getpid() && !$0.isTerminated && $0.activationPolicy != .accessory
  }) != nil
{
  if !CommandLine.arguments.contains("--tray") {
    DistributedNotificationCenter.default().postNotificationName(
      .init(identifier + ".show"), object: nil, userInfo: nil, deliverImmediately: true)
  }
  exit(0)
}
if !WindowLink.inWindow { importPreferences() }
let delegate = App()
application.delegate = delegate
application.setActivationPolicy(WindowLink.inWindow ? .accessory : .regular)
if !WindowLink.inWindow {
  DistributedNotificationCenter.default().addObserver(
    delegate, selector: #selector(App.openDashboard),
    name: .init(bundle.bundleIdentifier! + ".show"), object: nil)
}
application.run()
