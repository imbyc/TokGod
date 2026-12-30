import SwiftUI

final class SyncSettings: ObservableObject {
  @Published var connected = false
  @Published var enabled = false
  @Published var busy = false
  @Published var repo = ""
  @Published var login = ""
  @Published var message = ""
  @Published var source = ""
  @Published var repos = [Repo]()
  private var branch = "main", savedRepo = ""
  private func accept(_ result: GitStatus?) {
    if let auth = result?.auth {
      connected = auth.connected
      login = auth.login ?? ""
      source = auth.source ?? ""
    }
    if let config = result?.github {
      enabled = config.enabled
      repo = config.repo
      savedRepo = repo
      branch = config.branch
    }
    if let list = result?.repos { repos = list }
    message = result?.error ?? result?.published?.result ?? (result == nil ? "操作失败，请重试" : "")
    if message.hasPrefix("已推送 "), let repo = message.dropFirst(4).split(separator: "@").first {
      message = "上次已同步到 " + repo
    }
  }
  func load() {
    guard !busy else { return }
    busy = true
    message = "正在读取同步设置…"
    engine(["settings"]) { (data: GitStatus?) in
      self.accept(data)
      if self.connected {
        engine(["github-repos"]) { (list: GitStatus?) in
          let status = self.message
          self.accept(list)
          if self.message.isEmpty { self.message = status }
          self.busy = false
        }
      } else {
        self.busy = false
      }
    }
  }
  func auth(_ token: String?) {
    guard !busy else { return }
    busy = true
    engine([token == nil ? "github-auth-clear" : "github-auth-save"], secret: token) {
      (data: GitStatus?) in
      self.busy = false
      self.accept(data)
      if self.connected && token == nil { self.load() }
    }
  }
  func save(_ value: Bool) {
    guard !busy, !value || (connected && !repo.isEmpty) else { return }
    let selected =
      repos.first { $0.fullName == repo }?.defaultBranch ?? (repo == savedRepo ? branch : "main")
    let payload: [String: Any] = ["repo": repo, "branch": selected, "enabled": value]
    guard let json = try? JSONSerialization.data(withJSONObject: payload) else { return }
    busy = true
    message = "正在保存…"
    engine(["settings-save", String(decoding: json, as: UTF8.self)]) { (data: GitStatus?) in
      self.accept(data)
      self.busy = false
      if self.message.isEmpty { self.message = value ? "已保存" : "已关闭同步" }
    }
  }
}
struct Preferences: View {
  @ObservedObject var app: App
  @ObservedObject var updates: Updates
  @ObservedObject var sync: SyncSettings
  @State private var token = ""
  @State private var startError = ""
  @State private var start = files.fileExists(atPath: startFile.path)
  @State private var confirm = false
  @State private var showPhrases = false
  @State private var manual = false
  @State private var draft = ""
  @State private var showKey = false
  @State private var pendingRepo: String?
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      section("菜单栏与托盘") { general }
      section("天气背景") { WeatherSettings() }
      section("GitHub 同步") { github.disabled(sync.busy) }
      section("关于蹬糕") { about }
      Text("关闭窗口后继续在托盘运行。要停止统计，请从托盘菜单退出。").hint()
    }.frame(maxWidth: 690).padding(.top, 14).buttonStyle(Outline()).toggleStyle(SwitchRow())
      .onAppear { sync.load() }
  }
  func section<Content: View>(_ heading: String, @ViewBuilder content: () -> Content) -> some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(heading).font(.system(size: 16, weight: .bold))
      content().frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 18).padding(
        .horizontal, 23
      ).panel()
    }.padding(.bottom, 22)
  }
  var general: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 14) {
        ForEach(0..<3) { i in
          Button {
            app.pet = i
          } label: {
            HStack(spacing: 14) {
              Image(nsImage: sprite(i, 0)).resizable().interpolation(.none).frame(
                width: 48, height: 42)
              Text(["贪吃怪", "仓鼠", "黑洞"][i]).font(.system(size: 13, weight: .medium))
            }.frame(maxWidth: .infinity).frame(height: 82).background(Color.shade).cornerRadius(12)
              .overlay(
                RoundedRectangle(cornerRadius: 12).strokeBorder(
                  app.pet == i ? Color.accent : .clear, lineWidth: 2)
              )
              .overlay(alignment: .topTrailing) {
                if app.pet == i {
                  Image(systemName: "checkmark").font(.system(size: 12, weight: .bold))
                    .foregroundColor(.accent).padding(9)
                }
              }.contentShape(Rectangle())
          }.buttonStyle(.plain)
        }
      }.padding(.bottom, 16)
      Rule()
      Toggle("开机自动启动", isOn: Binding(get: { start }, set: setStartup))
      if !startError.isEmpty { Text(startError).foregroundColor(.orange) }
      Rule()
      HStack {
        Text("标题栏文案")
        Button("全部文案") { showPhrases = true }.sheet(isPresented: $showPhrases) { PhraseBook() }
        Spacer()
        HStack(spacing: 2) {
          ForEach(0..<3) { i in
            Button {
              app.mode = i
            } label: {
              Text(["动态", "固定", "关闭"][i]).chip(i == app.mode)
            }.buttonStyle(.plain)
          }
        }.segments()
      }.padding(.top, 12)
      if app.mode != 2 {
        HStack {
          Button {
            app.load(next: true)
          } label: {
            Text(app.report?.titles[app.mode] ?? "蹬糕 TokGod — 烧 Token，不烧心。").font(
              .system(size: 13, weight: .medium)
            ).foregroundColor(.accent)
          }.buttonStyle(.plain).disabled(app.mode != 0)
          Spacer()
          if app.mode == 0 { Button("换一句") { app.load(next: true) } }
        }.frame(minHeight: 42)
      }
      if app.mode == 0 { Text("根据今日用量每 15 分钟换一句，点左上角「蹬糕」换句，点宠物投喂。").hint().padding(.top, 4) }
    }
  }
  var about: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 14) {
        Image(nsImage: sprite(app.pet, 0)).resizable().interpolation(.none).frame(
          width: 48, height: 42)
        VStack(alignment: .leading, spacing: 4) {
          Text("蹬糕 TokGod \(version)").font(.system(size: 17, weight: .bold))
          Text("烧 Token，不烧心。　·　MIT License").hint()
        }
        Spacer()
        Button("检查更新") { updates.check(download: app.download) }.disabled(updates.busy)
      }.padding(.bottom, 16)
      Rule()
      Toggle("每 6 小时自动检查更新", isOn: $app.automatic)
      Rule()
      Toggle("自动下载更新，安装前确认", isOn: $app.download)
      Rule()
      HStack {
        Text(updates.message).hint()
        Spacer()
        if updates.pendingVersion != nil {
          Button(!updates.downloaded ? "下载并安装" : "安装并重启") { updates.fetch(install: true) }.disabled(
            updates.busy)
        } else if updates.message.contains("发布页") {
          Link("发布页", destination: URL(string: "https://github.com/imbyc/TokGod/releases/latest")!)
        }
      }.padding(.top, 10).frame(minHeight: 36)
    }
  }
  func step(_ number: String, _ text: String) -> some View {
    HStack(spacing: 10) {
      Text(number).font(.system(size: 12, weight: .bold)).frame(width: 22, height: 22).background(
        Color.shade
      ).clipShape(Circle()).overlay(Circle().stroke(Color.line))
      Text(text).bold()
    }.padding(.top, 8)
  }
  var github: some View {
    VStack(alignment: .leading, spacing: 7) {
      Text("把每天的用量数字和图表，保存到你自己的 GitHub 仓库。默认关闭，不会上传聊天内容。").hint().padding(.bottom, 6)
      step("1", "连接 GitHub")
      if sync.connected {
        Text("已连接：\(sync.login)").font(.system(size: 12, weight: .bold)).foregroundColor(
          Color(hex: 0x36c390))
        Text(
          sync.source == "gh"
            ? "这台电脑已经登录了 GitHub，不用再填密钥。"
            : sync.source == "saved" ? "已使用你保存在这台电脑上的密钥。" : "已使用这台电脑环境里的 GitHub 登录信息。"
        ).hint()
        if sync.source == "saved" {
          Button("断开连接") { sync.auth(nil) }
        } else if !showKey {
          Button("改用自己的密钥") { showKey = true }.padding(.top, 4)
        }
      } else if sync.busy {
        Text("正在读取同步设置…").hint()
      }
      if (!sync.connected && !sync.busy) || showKey { connect }
      Rule()
      repository.opacity(sync.connected ? 1 : 0.62)
      Rule()
      VStack(alignment: .leading, spacing: 6) {
        step("3", "打开同步")
        Toggle(
          "每 15 分钟自动同步",
          isOn: Binding(
            get: { sync.enabled },
            set: { on in
              if on { confirm = true } else { sync.save(false) }
            })
        ).disabled(!sync.enabled && (!sync.connected || sync.repo.isEmpty))
        Text("只同步用量摘要和图表。换电脑后，完整历史仍以本机数据库为准。").hint()
        if !sync.message.isEmpty { Text(sync.message).hint().textSelection(.enabled) }
      }.opacity(sync.connected && !sync.repo.isEmpty ? 1 : 0.62)
    }.alert("确认同步到 \(pendingRepo ?? sync.repo)？", isPresented: $confirm) {
      Button("取消", role: .cancel) { pendingRepo = nil }
      Button("确认同步") {
        if let repo = pendingRepo { sync.repo = repo }
        pendingRepo = nil
        sync.save(true)
      }
    } message: {
      Text(
        sync.repos.first { $0.fullName == (pendingRepo ?? sync.repo) }?.private == true
          ? "会将用量摘要和图表推送到此私有仓库。" : "仓库为公开或可见性未知，其他人可能看到你的统计。")
    }
  }
  var connect: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("先点「打开 GitHub」，登录你自己的账号。勾选 repo，在页面底部生成密钥并复制到下面。").hint()
      Button("打开 GitHub") {
        NSWorkspace.shared.open(
          URL(string: "https://github.com/settings/tokens/new?scopes=repo&description=TokGod")!)
      }
      SecureField("把 GitHub 生成的密钥贴到这里", text: $token).textFieldStyle(.plain).padding(9).background(
        Color.shade
      ).cornerRadius(7)
      HStack {
        Button("连接 GitHub") {
          sync.auth(token)
          token = ""
          showKey = false
        }.disabled(token.isEmpty)
        if showKey {
          Button("取消") {
            token = ""
            showKey = false
          }
        }
      }
      Text("密钥只保存在这台电脑，不会写进仓库，也不会随安装包发给别人。").hint()
    }
  }
  func useRepo(_ name: String) {
    guard name.range(of: "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", options: .regularExpression) != nil
    else {
      sync.message = "请按 用户名/仓库名 填写"
      return
    }
    manual = false
    if sync.enabled {
      pendingRepo = name
      confirm = true
    } else {
      sync.repo = name
      sync.save(false)
    }
  }
  var repository: some View {
    VStack(alignment: .leading, spacing: 6) {
      step("2", "选择仓库")
      Text(sync.connected ? "选一个你能写入的仓库。想保密请选「私有」。" : "先完成第 1 步，这里会列出你的仓库。").hint()
      HStack {
        Text("同步到")
        Spacer()
        Picker(
          "同步到",
          selection: Binding(
            get: { manual ? "manual" : sync.repo },
            set: { name in
              if name == "manual" {
                draft = sync.repo
                manual = true
              } else if !name.isEmpty {
                useRepo(name)
              }
            })
        ) {
          Text("请选择仓库").tag("")
          if !sync.repo.isEmpty && !sync.repos.contains(where: { $0.fullName == sync.repo }) {
            Text(sync.repo).tag(sync.repo)
          }
          ForEach(sync.repos, id: \.fullName) { repo in
            Text(repo.fullName + (repo.private ? "（私有）" : "（公开）")).tag(repo.fullName)
          }
          Text("列表里没有，手动填写").tag("manual")
        }.labelsHidden().pickerStyle(.menu).buttonStyle(.automatic).controlSize(.small).frame(
          maxWidth: 250
        ).disabled(!sync.connected)
      }.frame(minHeight: 46)
      if manual {
        HStack {
          TextField("例如 yourname/stats", text: $draft)
          Button("使用这个仓库") { useRepo(draft.trimmingCharacters(in: .whitespaces)) }
        }
      }
      if sync.repos.first(where: { $0.fullName == sync.repo })?.private == false {
        Text("当前选的是公开仓库，同步后别人也能看到这些统计。").hint()
      }
    }
  }
  func setStartup(_ enabled: Bool) {
    do {
      if enabled {
        let config: [String: Any] = [
          "Label": "TokGod",
          "ProgramArguments": [binaries.appendingPathComponent("tokgod-desktop").path, "--tray"],
          "RunAtLoad": true,
        ]
        try files.createDirectory(
          at: startFile.deletingLastPathComponent(), withIntermediateDirectories: true)
        try PropertyListSerialization.data(fromPropertyList: config, format: .xml, options: 0)
          .write(to: startFile, options: .atomic)
      } else {
        try files.removeItem(at: startFile)
      }
      start = enabled
      startError = ""
    } catch { startError = "系统未允许修改开机启动设置" }
  }
}
struct Rule: View { var body: some View { Rectangle().fill(Color.line).frame(height: 1) } }
struct SwitchRow: ToggleStyle {
  func makeBody(configuration: Configuration) -> some View {
    Button {
      withAnimation(.easeOut(duration: 0.15)) { configuration.isOn.toggle() }
    } label: {
      HStack {
        configuration.label
        Spacer()
        Capsule().fill(configuration.isOn ? Color(hex: 0x2bae86) : Color.muted.opacity(0.7)).frame(
          width: 38, height: 22
        )
        .overlay(
          Circle().fill(.white).frame(width: 16, height: 16).offset(x: configuration.isOn ? 8 : -8))
      }.frame(minHeight: 46).contentShape(Rectangle())
    }.buttonStyle(.plain).accessibilityValue(configuration.isOn ? "开启" : "关闭")
  }
}
struct Outline: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.system(size: 13, weight: .medium)).padding(.horizontal, 12).frame(
      height: 30
    )
    .background(configuration.isPressed ? Color.line : Color.clear).cornerRadius(7)
    .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(Color.line)).contentShape(Rectangle())
  }
}
extension View {
  func hint() -> some View { font(.system(size: 12)).foregroundColor(.muted).lineSpacing(4) }
  func segments() -> some View {
    padding(3).background(Color.shade).cornerRadius(9).overlay(
      RoundedRectangle(cornerRadius: 9).strokeBorder(Color.line))
  }
}

private struct PhraseBook: View {
  struct Tab: Decodable {
    struct Topic: Decodable {
      let title: String
      let lines: [String]
    }
    let name: String
    let groups: [Topic]
  }
  @Environment(\.dismiss) private var dismiss
  @State private var index = 0
  private static let tabs: [Tab] = {
    guard let data = try? Data(contentsOf: resources.appendingPathComponent("phrases.json")),
      let tabs = try? JSONDecoder().decode([Tab].self, from: data)
    else { return [] }
    return tabs
  }()
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack {
        Text("蹬糕的段子库").font(.headline)
        Spacer()
        Button("关闭") { dismiss() }.keyboardShortcut(.cancelAction).accessibilityLabel("关闭文案库")
      }
      if Self.tabs.indices.contains(index) {
        Picker("分类", selection: $index) {
          ForEach(Self.tabs.indices, id: \.self) { i in Text(Self.tabs[i].name).tag(i) }
        }.labelsHidden().pickerStyle(.segmented)
        Text(index == 2 ? "花括号中的内容会换成实际的时间或工具名称。" : "按实际触发条件分组。").hint()
        ScrollView {
          LazyVStack(alignment: .leading, spacing: 10) {
            ForEach(Self.tabs[index].groups, id: \.title) { group in
              Text(group.title).font(.headline).foregroundColor(.accent).padding(.top, 6)
              ForEach(group.lines, id: \.self) { line in
                Text(line)
                Rule()
              }
            }
          }.textSelection(.enabled)
        }.id(index)
      } else {
        Text("文案库未能加载")
      }
    }.padding(24).frame(width: 530, height: 480).foregroundColor(.ink).background(Color.panel)
  }
}
