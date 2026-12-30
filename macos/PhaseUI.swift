import SwiftUI

struct PhaseBadge: View {
  let phase: Phase
  var body: some View {
    HStack(spacing: 5) {
      if phase.king {
        art("crown").frame(width: 22, height: 17)
      } else {
        Text("✦").font(.system(size: 19, weight: .heavy))
      }
      Text(phase.badge).font(.system(size: 12, weight: .bold))
    }.padding(.horizontal, 9).padding(.vertical, 4)
      .foregroundColor(Color(hex: phase.king ? 0x412213 : 0xffe29c))
      .background(Color(hex: phase.king ? 0xffd779 : 0x483022)).cornerRadius(6)
      .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Color(hex: 0xefb85b)))
      .accessibilityLabel(phase.badge + "，查看门槛")
  }
}

struct PhaseGuide: View {
  let phase: Phase
  let close: () -> Void
  let replay: () -> Void
  private let gold = Color.theme(0x915011, 0xffda78)
  var body: some View {
    GeometryReader { box in
      let compact = box.size.height < 700
      ZStack {
        Color(hex: 0x07091b).opacity(0.67).onTapGesture(perform: close)
        VStack(spacing: 0) {
          HStack {
            Text(phase.badge + " · " + phase.stage).font(.system(size: 16, weight: .bold))
            Spacer()
            Button(action: close) {
              Image(systemName: "xmark").font(.system(size: 13, weight: .bold))
                .frame(width: 30, height: 30).background(Color.shade).clipShape(Circle())
            }.keyboardShortcut(.cancelAction).accessibilityLabel("关闭称号说明")
          }
          ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 0) {
              Text(phase.guide.intro).font(.system(size: 13)).lineSpacing(5)
                .padding(.vertical, compact ? 7 : 13)
              ForEach(phase.guide.rows, id: \.name) { row in
                HStack {
                  Text(row.name)
                  Spacer(minLength: 8)
                  Text(row.threshold).bold().foregroundColor(row.name == phase.badge ? gold : .ink)
                }.font(.system(size: compact ? 13 : 14)).lineLimit(1).minimumScaleFactor(0.8)
                  .frame(height: compact ? 31 : 40)
                  .overlay(alignment: .bottom) {
                    Rectangle().stroke(style: StrokeStyle(lineWidth: 0.5, dash: [3, 3]))
                      .foregroundColor(Color.theme(0xd5daea, 0x41485f)).frame(height: 0.5)
                  }
              }
              Text(phase.guide.note).font(.system(size: 13)).lineSpacing(4).padding(
                .top, compact ? 9 : 15)
            }.foregroundColor(Color.theme(0x535e78, 0xc3cdeb)).fixedSize(
              horizontal: false, vertical: true)
          }
          Button(action: phase.replayDate == nil ? close : replay) {
            Text(phase.replayDate == nil ? "知道了" : phase.replayLabel)
              .font(.system(size: 16, weight: .bold)).foregroundColor(Color(hex: 0x32213a))
              .frame(maxWidth: .infinity).frame(height: 44).background(Color(hex: 0xffdb86))
              .cornerRadius(9)
          }.padding(.top, 10)
        }.padding(.horizontal, 25).padding(.vertical, compact ? 13 : 21)
          .frame(width: 448, height: min(box.size.height - 24, compact ? 558 : 654))
          .background(Color.theme(0xffffff, 0x1c2031)).cornerRadius(19)
          .overlay(RoundedRectangle(cornerRadius: 19).strokeBorder(Color.theme(0xd2d6e5, 0x655479)))
          .shadow(color: .black.opacity(0.3), radius: 26, y: 12)
          .foregroundColor(.ink).buttonStyle(.plain)
      }.frame(width: box.size.width, height: box.size.height)
    }
  }
}

struct PhaseAppetite: View {
  let phase: Phase
  private var labels: [String] {
    [phase.stage == "休息" ? "休息" : "饿了", "开吃", "吃饱", "撑了"]
  }
  private var selected: Int {
    switch phase.stage {
    case "休息", "饿了": return 0
    case "开吃": return 1
    case "吃饱": return 2
    default: return 3
    }
  }
  var body: some View {
    HStack(spacing: 13) {
      (Text((phase.today ? "今天吃到" : "那天吃了") + (phase.personalized ? "平时的 " : "基准的 "))
        .foregroundColor(.muted) + Text(phase.ratio).bold().foregroundColor(.ink))
      GeometryReader { box in
        HStack(spacing: 3) {
          ForEach(0..<4) { i in
            Text(labels[i]).font(.system(size: 11, weight: i == selected ? .bold : .regular))
              .frame(maxWidth: .infinity).frame(height: 22)
              .foregroundColor(i == selected ? Color.theme(0x426117, 0xe5f7a0) : .muted)
              .background(
                i == selected
                  ? Color.theme(0xe5efcd, 0x39422e) : Color.shade)
          }
        }.cornerRadius(6)
        RoundedRectangle(cornerRadius: 2).fill(Color.theme(0x648e28, 0xccf272))
          .frame(width: 3, height: 7)
          .offset(x: max(0, box.size.width - 3) * min(1, max(0, phase.progress)), y: -3)
      }.frame(minWidth: 120).frame(height: 22)
      (Text(phase.personalized ? "平时 " : "基准 ").foregroundColor(.muted)
        + Text(phase.usual).bold().foregroundColor(.ink)
        + Text(" / 天").foregroundColor(.muted))
        .help("此前 7 个有用量日的中位数")
    }.font(.system(size: 12)).lineLimit(1).minimumScaleFactor(0.8)
      .padding(.horizontal, 3).padding(.vertical, 2).contentShape(Rectangle())
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(
        "\(phase.stage)，\(phase.today ? "今天" : "那天")吃了平时的\(phase.ratio)，平时每天\(phase.usual)。查看门槛与饭量说明"
      )
  }
}

struct PhaseRecord: View {
  let phase: Phase
  var body: some View {
    HStack(alignment: .center, spacing: 12) {
      VStack(alignment: .leading, spacing: 6) {
        Text("✦　刷新单日纪录").font(.system(size: 12, weight: .bold))
          .foregroundColor(Color.theme(0x8a581d, 0xffdf91))
        Text(phase.recordText).font(.system(size: 18, weight: .heavy)).foregroundColor(.ink)
          .lineLimit(2).minimumScaleFactor(0.75)
        Text(phase.recordGain + " · 最近 \(phase.history.count) 个活跃日").font(.system(size: 10))
          .foregroundColor(.muted)
      }.frame(maxWidth: .infinity, alignment: .leading)
      HStack(alignment: .bottom, spacing: 4) {
        let history = Array(phase.history.suffix(8))
        ForEach(history.indices, id: \.self) { i in
          RoundedRectangle(cornerRadius: 2)
            .fill(i == history.count - 1 ? Color(hex: 0xffd779) : Color(hex: 0x9a8baa))
            .frame(height: max(3, 56 * min(1, max(0, history[i]))))
        }
      }.frame(width: 126, height: 56, alignment: .bottom)
        .accessibilityLabel("最近活跃日用量对比，最后一列为当天")
    }.padding(12).background(Color.theme(0xfff6e8, 0x2b2639)).cornerRadius(12)
      .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.theme(0xead5b8, 0x554359)))
  }
}

struct PhaseReceiptPresentation: Identifiable {
  let receipt: Receipt
  let day: String
  var id: String { day + ":" + receipt.date }
}

struct PhaseReceiptCard: View {
  let receipt: Receipt
  let pet: Int
  let close: () -> Void
  let yesterday: () -> Void
  var body: some View {
    VStack(spacing: 0) {
      ZStack(alignment: .topTrailing) {
        HStack(alignment: .center, spacing: 12) {
          VStack(alignment: .leading, spacing: 8) {
            Text(receipt.title).font(.system(size: 15, weight: .bold))
              .foregroundColor(Color(hex: 0xffe39a)).lineLimit(2)
            Text(receipt.total).font(.system(size: 44, weight: .heavy)).tracking(-2)
              .lineLimit(1).minimumScaleFactor(0.6)
            Text(receipt.rank).font(.system(size: 13)).foregroundColor(Color(hex: 0xd4c9ef))
          }.frame(maxWidth: .infinity, alignment: .leading)
          Group {
            if pet == 0 {
              art(receipt.art).aspectRatio(contentMode: .fit)
            } else {
              Image(nsImage: sprite(pet, receipt.petFrame)).resizable().interpolation(.none)
                .aspectRatio(
                  contentMode: .fit)
            }
          }.frame(width: 124, height: 88).padding(.top, 16)
        }.padding(24).foregroundColor(.white)
          .background(
            LinearGradient(
              colors: [Color(hex: 0x31254c), Color(hex: 0x543779)],
              startPoint: .leading, endPoint: .trailing))
        Button(action: close) {
          Image(systemName: "xmark").font(.system(size: 12, weight: .bold))
            .frame(width: 28, height: 28).foregroundColor(.white)
            .background(Color.black.opacity(0.35)).clipShape(Circle())
        }.buttonStyle(.plain).padding(12).accessibilityLabel("关闭昨日结算")
          .keyboardShortcut(.cancelAction)
      }
      VStack(alignment: .leading, spacing: 14) {
        ScrollView {
          VStack(spacing: 0) {
            ForEach(receipt.rows.indices, id: \.self) { i in
              let row = receipt.rows[i]
              if row.count == 2 {
                HStack(alignment: .top, spacing: 14) {
                  Text(row[0]).foregroundColor(.muted)
                  Spacer(minLength: 0)
                  Text(row[1]).bold().multilineTextAlignment(.trailing)
                    .foregroundColor(row[0] == "昨日战绩" ? Color.theme(0x8a581d, 0xffda78) : .ink)
                }.font(.system(size: 13)).padding(.vertical, 10)
                Rule()
              }
            }
            Text(receipt.comment).font(.system(size: 13)).foregroundColor(.muted)
              .lineSpacing(5).fixedSize(horizontal: false, vertical: true)
              .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 14)
          }
        }.frame(maxHeight: 224)
        Button(action: yesterday) {
          Text("查看昨天的完整排行").font(.system(size: 14, weight: .bold))
            .foregroundColor(Color(hex: 0x32213a)).frame(maxWidth: .infinity)
            .padding(.vertical, 12).background(Color(hex: 0xffdb86)).cornerRadius(9)
        }.buttonStyle(.plain)
      }.padding(.horizontal, 24).padding(.top, 12).padding(.bottom, 22)
    }.frame(width: 448).foregroundColor(.ink).background(Color.panel)
  }
}

// These finite, cancellable effects keep the idle dashboard free of animation timers.
struct PhaseCrown: View {
  let replay: Int
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var landed = false
  var body: some View {
    art("crown").offset(y: landed ? 0 : -65).opacity(landed ? 1 : 0)
      .task(id: replay) {
        landed = reduceMotion
        guard !reduceMotion else { return }
        try? await Task.sleep(nanoseconds: 30_000_000)
        guard !Task.isCancelled else { return }
        withAnimation(.interpolatingSpring(stiffness: 180, damping: 12)) { landed = true }
      }
      .onChange(of: reduceMotion) { if $0 { landed = true } }
  }
}

struct PhaseFireworks: View {
  let replay: Int
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var start = Date()
  @State private var active = false
  var body: some View {
    ZStack {
      Color.clear
      if active && !reduceMotion {
        TimelineView(.animation(minimumInterval: 1.0 / 24)) { tick in
          Canvas { context, size in
            let elapsed = tick.date.timeIntervalSince(start)
            let bursts: [(Double, Double, Double)] = [
              (0.46, 0.34, 0), (0.68, 0.25, 0.3), (0.56, 0.49, 0.65),
              (0.40, 0.25, 1.1), (0.72, 0.42, 1.4),
            ]
            let colors = [0xffde78, 0xfff4ab, 0xfc97ac, 0xe2b6ff]
            for (x, y, delay) in bursts {
              let t = (elapsed - delay) / 1.4
              if t >= 0 && t <= 1 {
                let alpha = t < 0.15 ? t / 0.15 : min(1, (1 - t) / 0.3)
                for i in 0..<24 {
                  let angle = Double(i) * .pi / 12
                  let radius =
                    min(size.width * 0.07, 58) * min(1, t / 0.7)
                    * (i % 2 == 0 ? 1 : 0.57)
                  let point = CGRect(
                    x: size.width * x + cos(angle) * radius,
                    y: size.height * y + sin(angle) * radius + 22 * t * t,
                    width: 4, height: 4)
                  context.fill(Path(point), with: .color(Color(hex: colors[i % 4]).opacity(alpha)))
                }
              }
            }
          }
        }
      }
    }.allowsHitTesting(false).accessibilityHidden(true)
      .task(id: replay) {
        active = false
        guard !reduceMotion else { return }
        start = Date()
        active = true
        try? await Task.sleep(nanoseconds: 3_000_000_000)
        guard !Task.isCancelled else { return }
        active = false
      }
      .onDisappear { active = false }
      .onChange(of: reduceMotion) { if $0 { active = false } }
  }
}
