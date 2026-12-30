import SwiftUI

extension Color {
  init(hex n: Int) {
    self.init(
      red: Double(n >> 16) / 255, green: Double((n >> 8) & 255) / 255, blue: Double(n & 255) / 255)
  }
  static func theme(_ light: Int, _ dark: Int) -> Color {
    Color(
      nsColor: NSColor(name: nil) { appearance in
        let n = appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light
        return NSColor(
          srgbRed: CGFloat(n >> 16) / 255, green: CGFloat((n >> 8) & 255) / 255,
          blue: CGFloat(n & 255) / 255, alpha: 1)
      })
  }
  static let canvas = theme(0xf4f5f8, 0x12151e), panel = theme(0xffffff, 0x1c202d),
    line = theme(0xe5e8ef, 0x303648)
  static let muted = theme(0x606a80, 0xa4aec3), ink = theme(0x1a2131, 0xf1f3ff),
    accent = theme(0x355dbe, 0x9eb1ff)
  static let shade = theme(0xf5f7fa, 0x151925)
}
func seriesColor(_ id: String) -> Color {
  Color(
    hex: ["codex": 0x7d9afb, "claude": 0xf69665, "cursor": 0x3bc5a0, "antigravity": 0xb085ef, "grok": 0xce8ceb][id]
      ?? 0xb1bad0)
}
extension View {
  func panel() -> some View {
    background(Color.panel).clipShape(RoundedRectangle(cornerRadius: 16))
      .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.line))
  }
  func card() -> some View { padding(.horizontal, 23).padding(.vertical, 18).panel() }
  func chip(_ selected: Bool) -> some View {
    font(.system(size: 13, weight: .semibold)).padding(.horizontal, 13).frame(height: 26)
      .foregroundColor(selected ? .ink : .muted).background(selected ? Color.panel : Color.clear)
      .cornerRadius(8).contentShape(Rectangle())
  }
}
let logos: [String: NSImage] = {
  var result: [String: NSImage] = [:]
  for id in ["codex", "claude", "cursor", "antigravity", "grok"] {
    let custom = home.appendingPathComponent(".tokman/icons/\(id).png")
    if let info = try? custom.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
      info.isRegularFile == true,
      (info.fileSize ?? Int.max) <= 512 * 1024
    {
      result[id] = NSImage(contentsOf: custom)
    }
    if result[id] == nil {
      result[id] = NSImage(contentsOf: resources.appendingPathComponent("icons/\(id).png"))
    }
  }
  return result
}()
struct Logo: View {
  let id: String
  var size: CGFloat = 18
  var body: some View {
    HStack(spacing: 7) {
      if let icon = logos[id] {
        Image(nsImage: icon).resizable().frame(width: size, height: size).cornerRadius(4)
      }
      Text(id.capitalized).fontWeight(.semibold).lineLimit(1)
    }
  }
}
struct Pet: View {
  let pet: Int
  let size: CGFloat
  var scene: String? = nil
  var idleFrame = 0
  var weather: String? = nil
  @State private var combo = 0
  @State private var last = Date.distantPast
  @State private var frame = 0
  @State private var step = -1
  @State private var active = false
  @State private var hover = false
  @State private var task: Task<Void, Never>?
  var body: some View {
    Button {
      task?.cancel()
      active = true
      combo = Date().timeIntervalSince(last) < 0.8 ? min(3, combo + 1) : 1
      last = Date()
      task = Task { @MainActor in
        let full = combo == 3
        let delay: UInt64 = combo == 1 ? (size < 50 ? 85 : 68) : 48
        if !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
          for i in 0..<(size < 50 && !full ? 6 : 18) {
            guard !Task.isCancelled else { return }
            frame = i % 6
            step = i
            try? await Task.sleep(nanoseconds: delay * 1_000_000)
          }
        }
        guard !Task.isCancelled else { return }
        if full {
          frame = 6
          try? await Task.sleep(nanoseconds: 1_100_000_000)
        }
        if !Task.isCancelled {
          frame = 0
          step = -1
          active = false
        }
      }
    } label: {
      HStack(spacing: 0) {
        Group {
          if let weather = weather, !active {
            WeatherAnimation(kind: weather, pet: pet).frame(width: 200, height: 113)
              .offset(y: 1)
          } else if pet == 0, let scene = scene, !scene.isEmpty, !active {
            art(scene).aspectRatio(contentMode: .fit)
              .scaleEffect(1.40, anchor: .bottom).offset(y: size * 0.09)
          } else {
            Image(nsImage: sprite(pet, active ? frame : idleFrame)).resizable().interpolation(.none)
          }
        }.frame(width: size, height: size * 0.875)
          .scaleEffect(hover && !active ? 1.07 : 1).animation(
            .easeInOut(duration: 0.2), value: hover)
        if size > 50 { Color.clear.frame(width: 49, height: 1) }
      }.overlay(alignment: .trailing) {
        if size > 50 && (scene == nil || active) { snacks }
      }.overlay(alignment: .top) {
        if active {
          Text(
            frame == 6
              ? "嗝～"
              : size < 50
                ? "♥" : combo == 2 ? "再来！" : combo >= 3 ? "吃不下啦！" : ["啊呜！", "咔嚓！", "咻！"][pet]
          )
          .font(.system(size: 12, weight: .bold)).foregroundColor(
            size < 50 ? .pink : Color(hex: 0x241d31)
          ).padding(.horizontal, 6).padding(.vertical, 3)
          .background(Color(hex: 0xfff6d5)).cornerRadius(6).offset(x: 15, y: size < 50 ? -8 : -20)
        }
      }.contentShape(Rectangle())
    }.buttonStyle(.plain).onHover { hover = $0 }.accessibilityLabel(
      size < 50 ? "投喂左上角宠物" : "投喂概览宠物"
    ).onDisappear { task?.cancel() }
  }
  var snacks: some View {
    ZStack {
      ForEach(0..<3) { n in
        let travel = max(0, min(1, Double(step - 6 * n) / 3))
        if travel < 1 && frame != 6 {
          Text("T").font(.system(size: 10, weight: .bold, design: .monospaced)).frame(
            width: 13, height: 13
          )
          .foregroundColor(Color(hex: 0x332c23)).background(Color(hex: 0xffd65e)).cornerRadius(2)
          .shadow(color: .black, radius: 0, x: 2, y: 2).rotationEffect(
            .degrees(Double(n) * 13 - travel * 155)
          )
          .opacity(1 - Double(n) * 0.18).scaleEffect(1 - travel * 0.55)
          .offset(x: CGFloat(n * 18 - 36) - travel * CGFloat(34 + n * 18), y: CGFloat(4 - n * 6))
        }
      }
    }
  }
}
struct Dashboard: View {
  @ObservedObject var app: App
  @State private var receipt: PhaseReceiptPresentation?
  @State private var yesterdayFrom: String?
  @State private var guide: Phase?
  @State private var annualYear: String?
  private func openRecord(_ phase: Phase) {
    guide = nil
    guard let key = phase.replayDate else { return }
    let parts = key.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3,
      let date = shanghai.date(
        from: DateComponents(year: parts[0], month: parts[1], day: parts[2])), dateKey(date) == key
    else { return }
    app.change(0, key == dateKey(Date()) ? nil : date)
  }
  private let receiptSeenKey = "phase.receipt.presented-day"
  private var receiptCandidate: PhaseReceiptPresentation? {
    guard !app.settings, app.period == 0, let phase = app.report?.phase,
      phase.today, let value = phase.receipt
    else { return nil }
    return PhaseReceiptPresentation(receipt: value, day: phase.date)
  }
  private func presentReceipt(automatically: Bool) {
    guard annualYear == nil, guide == nil, receipt == nil, let candidate = receiptCandidate else { return }
    if automatically && defaults.string(forKey: receiptSeenKey) == candidate.day { return }
    defaults.set(candidate.day, forKey: receiptSeenKey)
    receipt = candidate
  }
  private func receiptDismissed() {
    guard let day = yesterdayFrom else { return }
    yesterdayFrom = nil
    guard !app.settings, app.period == 0, let phase = app.report?.phase,
      phase.today, phase.date == day
    else { return }
    app.move(-1)
  }
  var body: some View {
    VStack(spacing: 0) {
      header
      ScrollView(showsIndicators: false) {
        VStack(spacing: 17) {
          if app.settings {
            Preferences(app: app, updates: app.updates, sync: app.sync)
          } else {
            toolbar
            if !app.error.isEmpty { Text(app.error).foregroundColor(.orange) }
            if let r = app.report {
              ForEach(r.errors, id: \.self) { Text($0).foregroundColor(.orange) }
              if let notice = r.syncNotice, notice.prominent {
                Text(notice.message).foregroundColor(.orange).frame(maxWidth: .infinity, alignment: .leading)
              }
              if let daily = r.daily {
                DailyView(r: r, data: daily, pet: app.pet) { guide = r.phase }
              } else {
                Metrics(r: r, pet: app.pet, period: app.period)
              }
              Trend(r: r).id(app.period)
              Details(r: r)
              ForEach(r.notes, id: \.self) { Text($0).foregroundColor(.muted) }
            } else if app.error.isEmpty {
              ProgressView("正在读取本机统计…").padding(50)
            }
          }
        }.padding(.horizontal, 32).padding(.vertical, 18).frame(maxWidth: .infinity)
      }.id(app.settings)
    }.frame(minWidth: 800, minHeight: 510).background(Color.canvas).foregroundColor(.ink)
      .buttonStyle(.plain).font(.system(size: 14))
      .disabled(guide != nil).accessibilityHidden(guide != nil)
      .blur(radius: guide == nil ? 0 : 5)
      .overlay {
        if let phase = guide {
          PhaseGuide(phase: phase, close: { guide = nil }, replay: { openRecord(phase) })
        }
      }
      #if DASHBOARD
      .accessibilityHidden(annualYear != nil)
      .disabled(annualYear != nil)
      .overlay {
        if let year = annualYear {
          AnnualView(year: year, pet: app.pet, close: { annualYear = nil })
        }
      }
      #endif
      .onChange(of: app.settings) { _ in guide = nil; annualYear = nil }
      .onChange(of: app.report?.phase?.date) { _ in guide = nil }
      .onAppear { presentReceipt(automatically: true) }
      .onChange(of: receiptCandidate?.id) { _ in presentReceipt(automatically: true) }
      .sheet(item: $receipt, onDismiss: receiptDismissed) { value in
        PhaseReceiptCard(
          receipt: value.receipt, pet: app.pet,
          close: { receipt = nil },
          yesterday: {
            yesterdayFrom = value.day
            receipt = nil
          })
      }
  }
  var header: some View {
    GeometryReader { box in
      HStack(spacing: 10) {
        Pet(pet: app.pet, size: 38)
        Button {
          if app.mode == 0 { app.load(next: true) }
        } label: {
          HStack {
            Text("蹬糕").font(.system(size: 22, weight: .heavy))
            Text("TokGod").bold().foregroundColor(.muted)
          }
        }.padding(.trailing, 8).help("点击换一句标题")
        if app.mode == 0, let title = app.report?.titles.first, !title.isEmpty,
          box.size.width > 890
        {
          Button {
            app.load(next: true)
          } label: {
            HStack(spacing: 4) {
              Text(
                title.hasPrefix("蹬糕 TokGod — ")
                  ? String(title.dropFirst("蹬糕 TokGod — ".count)) : title
              )
              .lineLimit(1).truncationMode(.tail)
              Image(systemName: "arrow.clockwise").font(.system(size: 10))
            }.foregroundColor(.accent).font(.system(size: 12, weight: .semibold))
              .frame(width: min(265, box.size.width - 710), alignment: .leading)
              .contentShape(Rectangle())
          }.help("点击换一句：" + title).accessibilityLabel("换一句动态文案：" + title)
        }
        Button {
          app.settings = false
        } label: {
          Text("用量概览").nav(!app.settings)
        }
        Button {
          app.settings = true
        } label: {
          Text("设置").nav(app.settings)
        }
        Spacer()
        if let r = app.report {
          Text("近一小时  ").foregroundColor(.muted) + Text(r.lastHour).bold()
          Divider().frame(height: 16).padding(.horizontal, 6)
          if let scan = r.scanned {
            let date = Date(timeIntervalSince1970: scan / 1000)
            let stale = Date().timeIntervalSince(date) > 600
            let healthy = !stale && r.errors.isEmpty && r.syncNotice == nil && app.error.isEmpty
            HStack(spacing: 6) {
              Circle().fill(healthy ? Color(hex: 0x36c390) : .orange).frame(width: 7, height: 7)
              Text(
                (stale ? "更新延迟 · " : "扫描于 ")
                  + date.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits))
              ).foregroundColor(stale ? .orange : .muted)
            }.help(r.syncNotice?.message ?? (healthy ? "各来源扫描正常" : "扫描尚未完成或数据更新延迟"))
              .accessibilityElement(children: .combine)
              .accessibilityValue(r.syncNotice?.message ?? "")
          } else {
            Text("等待扫描")
          }
        }
        Button {
          app.scan(manual: true)
        } label: {
          Label(app.scanning ? "刷新中…" : "刷新", systemImage: "arrow.clockwise").padding(8)
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.line)).contentShape(Rectangle())
        }.disabled(app.scanning).padding(.leading, 6)
      }.font(.system(size: 13)).lineLimit(1).padding(.horizontal, 35).frame(height: 66).background(
        Color.panel)
    }.frame(height: 66)
  }
  var toolbar: some View {
    HStack {
      HStack(spacing: 2) {
        ForEach(0..<5) { i in
          Button {
            app.change(i, app.selected)
          } label: {
            Text(["日", "周", "月", "年", "全部"][i]).fixedSize().frame(minWidth: 22).chip(
              i == app.period)
          }
        }
      }.segments().fixedSize()
      Spacer()
      if app.period == 3 || app.period == 0 {
        Button { annualYear = String(dateKey(app.selected ?? Date()).prefix(4)) } label: {
          Text("✦ 年度蹬报").font(.system(size: 12, weight: .bold)).foregroundColor(Color(hex: 0x482c09))
            .padding(.horizontal, 9).frame(height: 30).background(Color(hex: 0xffdf91)).cornerRadius(8)
        }
      }
      if let phase = app.report?.phase, phase.replayDate != nil, !phase.king {
        Button {
          openRecord(phase)
        } label: {
          Text("✦ 蹬基回放").font(.system(size: 12, weight: .semibold)).foregroundColor(
            Color.theme(0x8a581d, 0xffdf91)
          ).padding(.horizontal, 9).frame(height: 30).segmentsButton()
        }.help(phase.replayLabel)
      }
      if receiptCandidate != nil {
        Button {
          presentReceipt(automatically: false)
        } label: {
          Text("昨日结算").font(.system(size: 12, weight: .semibold))
            .padding(.horizontal, 11).frame(height: 30).segmentsButton()
        }.help("重新查看昨日结算")
      }
      if app.period != 4 {
        Button {
          app.move(-1)
        } label: {
          Image(systemName: "chevron.left").frame(width: 30, height: 30).segmentsButton()
        }.accessibilityLabel("上一段")
        Text(app.report?.periodTitle ?? dateKey(app.selected ?? Date())).fontWeight(.bold)
          .monospacedDigit()
        Button {
          app.move(1)
        } label: {
          Image(systemName: "chevron.right").frame(width: 30, height: 30).segmentsButton()
        }.disabled(app.report?.canAdvance != true).accessibilityLabel("下一段")
        Button {
          app.change(app.period, nil)
        } label: {
          Text("今天").frame(width: 53, height: 32).segmentsButton()
        }
      }
    }
  }
}
struct Metrics: View {
  let r: Report
  let pet, period: Int
  var body: some View {
    HStack(spacing: 0) {
      VStack(alignment: .leading, spacing: 12) {
        Text(["单日", "单周", "单月", "全年", "累计"][period] + "用量 · Tokens").fontWeight(.semibold)
          .foregroundColor(.muted)
        HStack {
          VStack(alignment: .leading, spacing: 8) {
            Text(r.total).font(.system(size: 39, weight: .heavy)).lineLimit(1).minimumScaleFactor(
              0.65
            ).help(r.exact)
            if period == 0 {
              HStack(spacing: 6) {
                Text(r.rank).bold().padding(.horizontal, 7).padding(.vertical, 4).background(
                  Color(hex: 0xffd762)
                ).foregroundColor(.black).clipShape(Capsule())
                if !r.comparison.isEmpty {
                  Text(r.comparison).padding(.horizontal, 6).padding(.vertical, 3).background(
                    Color.white.opacity(0.15)
                  ).clipShape(Capsule())
                }
              }.font(.system(size: 11)).lineLimit(1).minimumScaleFactor(0.7)
            }
            Text("预估费用  ").foregroundColor(.muted) + Text(r.cost).bold()
          }
          Spacer(minLength: 0)
          Pet(pet: pet, size: 74).rotationEffect(.degrees(-7))
        }
        if period == 0 {
          Text(r.comment).font(.system(size: 13)).foregroundColor(Color(hex: 0x252139)).padding(
            .horizontal, 12
          ).frame(maxWidth: .infinity, alignment: .leading)
            .frame(minHeight: 37).background(Color(hex: 0xfff5ce)).cornerRadius(9).overlay(
              alignment: .topTrailing
            ) {
              Rectangle().fill(Color(hex: 0xfff5ce)).frame(width: 11, height: 11).rotationEffect(
                .degrees(45)
              ).offset(x: -85, y: -5)
            }.lineLimit(2).minimumScaleFactor(0.85)
        }
      }.padding(.horizontal, 24).padding(.vertical, 20).frame(
        maxWidth: 390, maxHeight: .infinity, alignment: .leading
      )
      .foregroundColor(.white).background(Polka()).environment(\.colorScheme, .dark)
      VStack(spacing: r.sources.count > 3 ? 18 : 32) {
        ForEach(r.sources, id: \.id) { s in
          HStack(spacing: 12) {
            Logo(id: s.id, size: 22).frame(width: r.sources.count > 3 ? 116 : 87, alignment: .leading)
            GeometryReader { g in
              ZStack(alignment: .leading) {
                Capsule().fill(Color.line)
                Capsule().fill(seriesColor(s.id)).frame(width: g.size.width * s.ratio)
              }
            }.frame(minWidth: 34).frame(height: 7)
            Text(s.ratio > 0 && s.ratio < 0.001 ? "<0.1%" : String(format: "%.1f%%", s.ratio * 100))
              .foregroundColor(.muted).frame(width: 53, alignment: .trailing)
            Text(s.count).bold().font(.system(size: 16)).frame(width: 77, alignment: .trailing)
            Text(s.cost).foregroundColor(.muted).frame(width: 80, alignment: .trailing)
          }.lineLimit(1).minimumScaleFactor(0.72)
        }
      }.padding(.horizontal, 22).padding(.vertical, 18).frame(maxWidth: .infinity)
    }.panel()
  }
}
struct Trend: View {
  let r: Report
  @State private var table = false
  @State private var hover: String?
  var selected: Bar? { r.bars.first { $0.key == hover } }
  var body: some View {
    VStack(spacing: 17) {
      HStack {
        Text(r.daily == nil ? "用量趋势" : "分工具小时明细").font(.system(size: 16, weight: .bold)).padding(
          .trailing, 10)
        if !r.peak.isEmpty { Text("峰值　" + r.peak).foregroundColor(.muted) }
        Spacer()
        HStack(spacing: 2) {
          ForEach(0..<2) { i in
            Button {
              table = i == 1
            } label: {
              Text(i == 0 ? "图表" : "表格").chip(table == (i == 1))
            }
          }
        }.segments().fixedSize()
      }
      if table {
        line(["时间"] + r.sources.map { $0.id.capitalized } + ["合计"], heading: true)
        ForEach(r.bars, id: \.key) { bar in line([bar.key] + bar.counts) }
      } else if r.peak.isEmpty {
        Text("这段时间暂无用量").foregroundColor(.muted).frame(height: 180)
      } else {
        plot
        legend
      }
    }.card()
  }
  var plot: some View {
    GeometryReader { g in
      let h = g.size.height - 26
      let step = (g.size.width - 68) / CGFloat(max(1, r.bars.count))
      ZStack(alignment: .topLeading) {
        ForEach(0..<5) { i in
          HStack(spacing: 9) {
            Text(r.axis[i]).frame(width: 59, alignment: .trailing)
            Rectangle().fill(Color.line).frame(height: 1)
          }.offset(y: h * CGFloat(i) / 4 - 7)
        }
        ForEach(Array(r.bars.enumerated()), id: \.element.key) { i, b in
          VStack(spacing: 0) {
            Spacer(minLength: 0)
            ForEach(r.sources.indices.reversed().map { $0 }, id: \.self) { j in
              Rectangle().fill(seriesColor(r.sources[j].id)).frame(
                height: h * b.values[j] / r.ceiling)
            }
          }.frame(width: min(38, step * 0.72), height: h).cornerRadius(3).opacity(
            hover == nil || hover == b.key ? 1 : 0.5
          )
          .frame(width: step).contentShape(Rectangle()).onHover { over in
            if over { hover = b.key } else if hover == b.key { hover = nil }
          }
          .offset(x: 68 + step * CGFloat(i))
          if i % max(1, Int(ceil(Double(r.bars.count) / 12))) == 0 {
            Text(b.label).frame(width: 58).position(x: 68 + step * (CGFloat(i) + 0.5), y: h + 16)
          }
        }
      }
    }.font(.system(size: 11)).foregroundColor(.muted).frame(height: 181).padding(.top, 5)
  }
  var legend: some View {
    HStack(spacing: 18) {
      ForEach(r.sources.indices, id: \.self) { i in
        HStack {
          Logo(id: r.sources[i].id)
          if let b = selected { Text(b.counts[i]) }
        }
        .padding(.bottom, 6).overlay(
          Rectangle().fill(seriesColor(r.sources[i].id)).frame(height: 2), alignment: .bottom)
      }
      Spacer()
      Text(selected.map { $0.label + " · 合计 " + ($0.counts.last ?? "") } ?? "悬停查看明细")
        .foregroundColor(.muted)
    }.font(.system(size: 13)).padding(.leading, 68).lineLimit(1).minimumScaleFactor(0.75)
  }
}
func line(_ values: [String], heading: Bool = false) -> some View {
  HStack(spacing: 6) {
    ForEach(values.indices, id: \.self) { i in
      Group {
        if values.count == 8 && i == 1 && !heading {
          Logo(id: values[i], size: 15)
        } else {
          Text(values[i]).help(values[i])
        }
      }.frame(minWidth: 0, maxWidth: .infinity, alignment: i == 0 ? .leading : .trailing)
        .layoutPriority(0).frame(width: i == 0 && values.count == 8 ? 182 : nil)
    }
  }.font(.system(size: 12, weight: heading ? .semibold : .regular)).foregroundColor(
    heading ? .muted : .ink
  ).lineLimit(1).minimumScaleFactor(0.8)
}
struct Details: View {
  let r: Report
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack {
        Text("模型明细").font(.system(size: 16, weight: .bold))
        Text("\(r.models.count) 条").foregroundColor(.muted)
      }
      line(["模型", "来源", "输入", "缓存读", "缓存写", "输出", "合计", "费用"], heading: true)
      ForEach(r.models.indices, id: \.self) { i in
        Divider()
        line(r.models[i])
      }
      if r.models.isEmpty { Text("暂无模型记录").foregroundColor(.muted) }
    }.card()
  }
}
extension View {
  func nav(_ active: Bool) -> some View {
    font(.system(size: 13, weight: .semibold)).foregroundColor(active ? .accent : .ink).padding(
      .horizontal, 13
    ).frame(height: 31).background(active ? Color.shade : .clear).cornerRadius(7).contentShape(
      Rectangle())
  }
  func segmentsButton() -> some View {
    background(Color.panel).cornerRadius(7).overlay(
      RoundedRectangle(cornerRadius: 7).strokeBorder(Color.line)
    ).contentShape(Rectangle())
  }
}
struct Polka: View {
  var body: some View {
    Canvas { context, size in
      for x in stride(from: size.width / 3, through: size.width, by: 13) {
        for y in stride(from: 6.0, through: size.height, by: 13) {
          context.fill(
            Path(ellipseIn: CGRect(x: x, y: y, width: 2, height: 2)),
            with: .color(Color(hex: 0x7d9afb).opacity((x / size.width - 0.33) * 0.36)))
        }
      }
    }.background(Color(hex: 0x272f48))
  }
}
