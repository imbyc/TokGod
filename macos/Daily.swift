import SwiftUI

struct Daily: Decodable {
  struct Tool: Decodable {
    let id, name, count, share: String
    let ratio: Double
  }
  struct Entry: Decodable {
    let name, count, share, detail: String
    let ratio: Double
  }
  struct Board: Decodable {
    let source, rest3, rest5: String
    let output: Bool
    let rows: [Entry]
  }
  let heading, digits, unit, sky: String
  let models, bags, coins: Int
  let tools: [Tool], boards: [Board]
}
// Dashboard process only; cache sprite and background loads across refreshes.
private let sceneImages = NSCache<NSString, NSImage>()
private func art(_ key: String) -> some View {
  let name = key as NSString
  let image: NSImage
  if let cached = sceneImages.object(forKey: name) {
    image = cached
  } else {
    image = NSImage(contentsOf: resources.appendingPathComponent("scenes/\(key).png")) ?? NSImage()
    sceneImages.setObject(image, forKey: name)
  }
  return Image(nsImage: image).resizable().interpolation(.none)
}
private struct Rail: View {
  let ratio: Double, color: Color
  var body: some View {
    GeometryReader { box in
      Capsule().fill(Color.line).overlay(alignment: .leading) {
        Capsule().fill(color).frame(width: box.size.width * min(1, max(0, ratio)))
      }
    }.frame(height: 7)
  }
}
struct DailyView: View {
  let r: Report, data: Daily, pet: Int
  @State private var filter = ""
  @State private var output = false
  @State private var compact = false
  @State private var detail = ""
  var body: some View {
    hero
    HStack(alignment: .top, spacing: 14) {
      ranking.frame(maxWidth: .infinity)
      VStack(spacing: 14) {
        tools
        hourly
      }.frame(minWidth: 275, idealWidth: 330, maxWidth: 390)
    }.lineLimit(1).minimumScaleFactor(0.78).monospacedDigit()
  }
  var hero: some View {
    GeometryReader { box in
      ZStack(alignment: .leading) {
        art(data.sky).frame(width: box.size.width, height: 208)
        VStack(alignment: .leading, spacing: 7) {
          HStack {
            Text(data.heading).bold().font(.system(size: 17))
            Text("全部工具 · 含缓存").font(.caption)
          }
          HStack(alignment: .lastTextBaseline, spacing: 6) {
            Text(data.digits).font(.system(size: 84, weight: .heavy)).tracking(-3)
            Text(data.unit).font(.system(size: 40, weight: .heavy))
            Text("Tokens").bold()
          }.help(r.exact + " Tokens")
          HStack {
            Text("预估费用  " + r.cost).bold()
            Text("  |  用了 \(data.models) 个模型")
          }
        }.lineLimit(1).minimumScaleFactor(0.5).frame(
          width: box.size.width * 0.48, alignment: .leading
        ).padding(.leading, 26)
        HStack(alignment: .bottom, spacing: 3) {
          if data.bags > 0 {
            art("bag").frame(width: 32, height: 30)
            if data.bags > 1 { Text("×\(data.bags)").bold().shadow(radius: 2) }
          }
          VStack(spacing: -3) {
            ForEach([7, 4, 0], id: \.self) { start in
              if data.coins > start {
                HStack(spacing: 0) {
                  ForEach(0..<min(4 - start / 3, data.coins - start), id: \.self) { _ in
                    art("coin").frame(width: 19, height: 21)
                  }
                }
              }
            }
          }
        }.help("每亿 Tokens 一枚金币，十枚换一袋").frame(
          width: box.size.width * 0.75, height: 170, alignment: .bottomTrailing
        ).frame(height: 208, alignment: .top)
        VStack(spacing: 13) {
          Text(r.comment).font(.system(size: 13, weight: .semibold)).lineLimit(2)
            .minimumScaleFactor(0.8).padding(9).foregroundColor(Color(hex: 0x241d31)).background(
              Color(hex: 0xfff3cf)
            ).cornerRadius(12)
          Pet(pet: pet, size: 100).offset(x: 16)
        }.frame(width: box.size.width * 0.32, height: 170, alignment: .bottom).frame(
          width: box.size.width, height: 208, alignment: .topTrailing)
      }.foregroundColor(.white)
    }.frame(height: 208).cornerRadius(17)
  }
  var ranking: some View {
    let source = data.tools.contains { $0.id == filter } ? filter : ""
    return VStack(alignment: .leading, spacing: 10) {
      HStack {
        Text("模型排行").font(.headline)
        Spacer()
        Picker("工具", selection: $filter) {
          Text("全部工具").tag("")
          ForEach(data.tools, id: \.id) { Text($0.name).tag($0.id) }
        }.labelsHidden().frame(width: 114)
        Picker("指标", selection: $output) {
          Text("总量").tag(false)
          Text("输出").tag(true)
        }.labelsHidden().pickerStyle(.segmented).frame(width: 96)
      }
      HStack {
        Text("名次　 模型")
        Spacer()
        Text("Tokens　　　 占比")
      }.font(.caption).foregroundColor(.muted)
      if let b = data.boards.first(where: { $0.source == source && $0.output == output }) {
        ForEach(Array(b.rows.prefix(compact ? 3 : 5).enumerated()), id: \.offset) { i, row in
          Rule()
          Button {
            detail = row.detail
          } label: {
            HStack(spacing: 7) {
              if i < 3 {
                art(["first", "second", "third"][i]).frame(width: 25, height: 27)
                  .overlay(
                    Text("\(i+1)").font(.system(size: 12, weight: .heavy)).foregroundColor(.black)
                      .offset(y: -2))
              } else {
                Text("\(i+1)").frame(width: 25)
              }
              Text(row.name).bold().frame(minWidth: 110, maxWidth: 190, alignment: .leading)
              Rail(ratio: row.ratio, color: Color(hex: 0xa59af9))
              Text(row.count).bold().frame(width: 69, alignment: .trailing)
              Text(row.share).foregroundColor(.muted).frame(width: 49, alignment: .trailing)
            }.frame(height: 29).contentShape(Rectangle())
          }.help(row.detail)
        }
        if b.rows.isEmpty {
          Text(b.rest5.isEmpty ? "暂无用量" : "暂无可单列的模型").foregroundColor(.muted).padding(.vertical, 25)
        }
        Spacer(minLength: 0)
        Text(compact ? b.rest3 : b.rest5).font(.caption).foregroundColor(.muted)
        Rule()
        HStack {
          Text(r.rank).font(.caption).bold().foregroundColor(.accent)
          Text(r.comparison).font(.caption)
          Spacer()
          if b.rows.count > 3 {
            Button(compact ? "展开前五" : "只看前三") { compact.toggle() }.foregroundColor(.accent)
          }
        }
      }
    }.padding(16).frame(minHeight: 366).panel().popover(
      isPresented: Binding(get: { !detail.isEmpty }, set: { if !$0 { detail = "" } })
    ) { Text(detail).lineLimit(nil).lineSpacing(8).padding(20).frame(maxWidth: 400) }
  }
  var tools: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack {
        Text("工具来源").font(.headline)
        Spacer()
        Text("总 Token 占比").font(.caption).foregroundColor(.muted)
      }
      ForEach(data.tools, id: \.id) { t in
        HStack(spacing: 5) {
          if let icon = logos[t.id] {
            Image(nsImage: icon).resizable().frame(width: 17, height: 17).cornerRadius(4)
          }
          Text(t.name).bold().frame(width: 76, alignment: .leading)
          Rail(ratio: t.ratio, color: seriesColor(t.id))
          Text(t.count).bold().frame(width: 60, alignment: .trailing)
          Text(t.share).foregroundColor(.muted).frame(width: 44, alignment: .trailing)
        }.font(.system(size: 13)).help(r.sources.first { $0.id == t.id }?.cost ?? "")
      }
    }.padding(16).panel()
  }
  var hourly: some View {
    let peak = r.bars.map { $0.values.reduce(0, +) }.max() ?? 0
    return VStack(spacing: 12) {
      HStack {
        Text("用量趋势").font(.headline)
        Spacer()
        if peak > 0 { Text("峰值 " + r.peak).font(.caption).foregroundColor(.muted) }
      }
      HStack(alignment: .bottom, spacing: 4) {
        ForEach(r.bars, id: \.key) { bar in
          let n = bar.values.reduce(0, +)
          RoundedRectangle(cornerRadius: 2).fill(Color(hex: n == peak ? 0xffcf6b : 0x849ffa)).frame(
            height: 100 * n / max(1, peak)
          ).help(bar.label + " · " + (bar.counts.last ?? ""))
        }
      }.frame(height: 100, alignment: .bottom)
      HStack {
        Text("00:00")
        Spacer()
        Text("12:00")
        Spacer()
        Text("24:00")
      }.font(.caption).foregroundColor(.muted)
    }.padding(16).panel()
  }
}
