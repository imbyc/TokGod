import AppKit
import SQLite3

let files = FileManager.default
let bundle = Bundle.main
let resources = bundle.resourceURL!
let binaries = bundle.executableURL!.deletingLastPathComponent()
let version = bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as! String
let defaults = UserDefaults.standard
let home = files.homeDirectoryForCurrentUser
let startFile = home.appendingPathComponent("Library/LaunchAgents/TokGod.plist")
let petNames = ["munch", "hamster", "vortex"]
let modes = ["dynamic", "fixed", "off"]
let periods = ["day", "week", "month", "year", "all"]
let shanghai: Calendar = {
  var c = Calendar(identifier: .gregorian)
  c.timeZone = TimeZone(secondsFromGMT: 8 * 3600)!
  return c
}()
func dateKey(_ date: Date) -> String {
  let c = shanghai.dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
}

// Read only the four display/update preferences from the previous desktop version.
// The usage ledger, sync credentials and startup item keep their original locations.
func importPreferences() {
  guard !defaults.bool(forKey: "migrated"), bundle.bundleIdentifier == "com.zaizuole.tokman.desktop"
  else { return }
  let root = home.appendingPathComponent(
    "Library/WebKit/com.zaizuole.tokman.desktop/WebsiteData/Default")
  guard
    let paths = files.enumerator(
      at: root, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles])
  else { return }
  for case let file as URL in paths where file.lastPathComponent == "localstorage.sqlite3" {
    var db: OpaquePointer?
    defer { sqlite3_close(db) }
    guard sqlite3_open_v2(file.path, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else { continue }
    var query: OpaquePointer?
    defer { sqlite3_finalize(query) }
    guard
      sqlite3_prepare_v2(
        db, "SELECT key,value FROM ItemTable WHERE key IN ('pet','sloganMode','auto','download')",
        -1, &query, nil) == SQLITE_OK
    else { continue }
    while sqlite3_step(query) == SQLITE_ROW {
      let key = String(cString: sqlite3_column_text(query, 0))
      guard let ptr = sqlite3_column_blob(query, 1), defaults.object(forKey: key) == nil else {
        continue
      }
      let data = Data(bytes: ptr, count: Int(sqlite3_column_bytes(query, 1)))
      if let value = String(data: data, encoding: .utf16LittleEndian),
        (modes + ["on", "off", "0", "1", "2"]).contains(value)
      {
        defaults.set(value, forKey: key)
      }
    }
  }
  defaults.set(true, forKey: "migrated")
}

struct Snapshot: Decodable {
  let label: String
  let rate, interval: Int
}
struct Scan: Decodable { let tray: Snapshot }
struct Source: Decodable {
  let id, count, cost: String
  let ratio: Double
}
struct Bar: Decodable {
  let key, label: String
  let counts: [String]
  let values: [Double]
}
struct Report: Decodable {
  struct SyncNotice: Decodable { let message: String; let prominent: Bool }
  let syncNotice: SyncNotice?
  let phase: Phase?
  let daily: Daily?
  let badge: Daily.Comparison?
  let state, comment, periodTitle, rank, comparison, total, exact, cost, lastHour, peak: String
  let titles, errors, notes, axis: [String]
  let scanned: Double?
  let canAdvance: Bool
  let sources: [Source]
  let bars: [Bar]
  let ceiling: Double
  let models: [[String]]
}
struct Repo: Decodable {
  let fullName, defaultBranch: String
  let `private`: Bool
}
struct GitStatus: Decodable {
  struct Config: Decodable {
    let enabled: Bool
    let repo, branch: String
  }
  struct Auth: Decodable {
    let connected: Bool
    let login, error, source: String?
  }
  struct Published: Decodable { let result: String? }
  let auth: Auth?
  let github: Config?
  let published: Published?
  let repos: [Repo]?
  let error: String?
}

enum Failure: Error { case invalid }
// Drain stdout before waiting so a large year/all report cannot block in the pipe.
@discardableResult func execute(_ file: URL, _ args: [String], secret: String? = nil) throws -> Data
{
  let task = Process()
  let pipe = Pipe()
  task.executableURL = file
  task.arguments = args
  var env = ProcessInfo.processInfo.environment
  env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + (env["PATH"] ?? "/usr/bin:/bin")
  if let secret = secret { env["TOKMAN_GITHUB_TOKEN_INPUT"] = secret }
  task.environment = env
  task.standardOutput = pipe
  task.standardError = FileHandle.nullDevice
  task.standardInput = FileHandle.nullDevice
  try task.run()
  let data = pipe.fileHandleForReading.readDataToEndOfFile()
  task.waitUntilExit()
  guard task.terminationStatus == 0 else { throw Failure.invalid }
  return data
}
func engine<T: Decodable>(_ args: [String], secret: String? = nil, done: @escaping (T?) -> Void) {
  DispatchQueue.global(qos: .utility).async {
    let value: T? = autoreleasepool {
      try? JSONDecoder().decode(
        T.self,
        from: execute(binaries.appendingPathComponent("tokgod-engine"), args, secret: secret))
    }
    DispatchQueue.main.async { done(value) }
  }
}
struct Phase: Decodable {
  struct Guide: Decodable {
    struct Row: Decodable { let name, threshold: String }
    let intro, note: String
    let rows: [Row]
  }
  let date, stage, ratio, usual, badge, art, champion, recordText, recordGain, replayLabel: String
  let guide: Guide
  let replayDate: String?
  let personalized: Bool
  let petFrame: Int
  let petLines: [String]
  let today, king: Bool
  let progress: Double
  let history: [Double]
  let lines: [String]
  let receipt: Receipt?
}
struct Receipt: Decodable {
  let petFrame: Int
  let date, title, total, rank, art, comment: String
  let rows: [[String]]
}
