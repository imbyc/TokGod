import SwiftUI

struct WeatherCity: Codable, Equatable {
  let label, coords: String
}
struct Conditions: Decodable {
  let kind: String
  var title: String {
    ["rain": "下雨", "sun": "晴天", "wind": "大风", "fog": "起雾", "snow": "下雪", "cloud": "多云"][kind] ?? ""
  }
  var line: String? {
    [
      "rain": "快来伞下，给你留了位置！", "sun": "扇子摇得快，脑子还在烧。", "wind": "风好大，饭碗要飞啦！", "fog": "咦？我的饭碗呢？",
      "snow": "等一下，头上有点重……", "cloud": "那朵云好像一块糕！",
    ][kind]
  }
}
final class WeatherStore: ObservableObject {
  static let shared = WeatherStore()
  @Published var enabled = defaults.string(forKey: "weatherEnabled") != "off"
  @Published var city = defaults.data(forKey: "weatherCity").flatMap {
    try? JSONDecoder().decode(WeatherCity.self, from: $0)
  }
  @Published var current: Conditions?
  @Published var status = ""
  private var next = Date.distantPast
  private var generation = 0
  func update(_ on: Bool, _ place: WeatherCity?) {
    generation += 1
    enabled = on
    city = place
    defaults.set(on ? "on" : "off", forKey: "weatherEnabled")
    defaults.set(place.flatMap { try? JSONEncoder().encode($0) }, forKey: "weatherCity")
    next = .distantPast
    current = nil
    status = ""
    refresh()
  }
  func refresh() {
    guard enabled, let place = city, Date() >= next else { return }
    next = Date().addingTimeInterval(1800)
    let id = generation
    status = "查询中…"
    engine(["weather", "current", place.coords]) { (result: Conditions?) in
      guard id == self.generation else { return }
      self.current = result
      self.status = result?.title ?? "天气暂不可用，已恢复时段背景"
    }
  }
}
struct WeatherSettings: View {
  @ObservedObject var store = WeatherStore.shared
  @State private var name = ""
  @State private var items: [WeatherCity] = []
  @State private var hint = ""
  @State private var request = UUID()
  var query: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
  func reset() {
    request = UUID()
    items = []
    hint = ""
  }
  func search() {
    guard (2...64).contains(query.count), hint != "搜索中…" else { return }
    reset()
    let id = request
    hint = "搜索中…"
    engine(["weather", "search", query]) { (results: [WeatherCity]?) in
      guard request == id, store.enabled else { return }
      items = results ?? []
      hint = results == nil ? "搜索失败，请稍后重试" : items.isEmpty ? "没找到，请换个城市名" : "请选择城市"
    }
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Toggle(
        "随天气变化，让宠物互动",
        isOn: Binding(
          get: { store.enabled },
          set: {
            reset()
            store.update($0, store.city)
          }))
      Text("不读取定位，不用 IP 猜城市。搜索时发送城市名，选定后仅用城市中心坐标查询天气。服务商可见请求 IP。").hint().fixedSize(
        horizontal: false, vertical: true)
      if let city = store.city {
        HStack {
          Text(city.label)
          Text(store.enabled ? store.status : "已关闭").hint()
          Spacer()
          Button("清除城市") {
            reset()
            store.update(store.enabled, nil)
          }
        }
      }
      if store.enabled {
        HStack {
          TextField("选城市后生效，如上海", text: $name).textFieldStyle(.roundedBorder).onSubmit(search)
            .onChange(of: name) { _ in reset() }
          Button("搜索城市", action: search).disabled(!(2...64).contains(query.count) || hint == "搜索中…")
        }
        if !hint.isEmpty { Text(hint).hint() }
        ForEach(items.indices, id: \.self) { i in
          Button(items[i].label) {
            store.update(true, items[i])
            name = ""
            reset()
          }
        }
      }
      Text("天气：Open-Meteo.com · 城市：GeoNames · CC BY 4.0").hint()
    }.onAppear { store.refresh() }
  }
}
// Each atlas has 8 columns × 4 rows. Keep the 8 fps clock local to the artwork.
struct WeatherAnimation: View {
  let kind: String
  var pet: Int? = nil
  @State private var start = Date()
  @Environment(\.accessibilityReduceMotion) var reduce
  var body: some View {
    TimelineView(.animation(minimumInterval: 0.125, paused: reduce)) { tick in
      let frame = reduce ? 0 : max(0, Int(tick.date.timeIntervalSince(start) * 8)) % 32
      GeometryReader { box in
        let w = box.size.width
        let h = box.size.height
        art("weather-\(kind)-\(pet.map(String.init) ?? "sky")").frame(width: w * 8, height: h * 4)
          .offset(x: -CGFloat(frame % 8) * w, y: -CGFloat(frame / 8) * h)
      }.clipped()
    }.allowsHitTesting(false).accessibilityHidden(true)
  }
}
struct WeatherSky: View {
  let kind: String
  var body: some View {
    GeometryReader { box in
      ZStack(alignment: .trailing) {
        if kind == "rain" {
          Color(hex: 0x0b284a).opacity(0.55)
        } else if kind == "cloud" || kind == "wind" {
          Color(hex: 0x485b78).opacity(0.46)
        } else if kind == "fog" {
          Color(hex: 0xa4cced).opacity(0.33)
        } else {
          Color.clear
        }
        WeatherAnimation(kind: kind).frame(width: box.size.width * 0.64)
      }.mask(
        LinearGradient(
          stops: [.init(color: .clear, location: 0.32), .init(color: .white, location: 0.53)],
          startPoint: .leading, endPoint: .trailing))
    }.allowsHitTesting(false)
  }
}
