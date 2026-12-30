#if DASHBOARD
  import SwiftUI
  import WebKit

  // Isolated to the dashboard process and mounted only while the report is open.
  struct AnnualView: NSViewRepresentable {
    let year: String
    let pet: Int
    let close: () -> Void
    func makeCoordinator() -> Bridge { Bridge(self) }
    func makeNSView(context: Context) -> WKWebView {
      let config = WKWebViewConfiguration()
      config.websiteDataStore = .nonPersistent()
      config.userContentController.addScriptMessageHandler(
        context.coordinator, contentWorld: .page, name: "annual")
      let view = WKWebView(frame: .zero, configuration: config)
      view.navigationDelegate = context.coordinator
      let url = resources.appendingPathComponent("annual.html")
      view.loadFileURL(url, allowingReadAccessTo: url)
      return view
    }
    func updateNSView(_ view: WKWebView, context: Context) {}
    static func dismantleNSView(_ view: WKWebView, coordinator: Bridge) {
      view.configuration.userContentController.removeAllScriptMessageHandlers()
      view.stopLoading()
    }
    final class Bridge: NSObject, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
      let report: AnnualView
      init(_ report: AnnualView) { self.report = report }
      func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        view.window?.makeFirstResponder(view)
        let year = report.year
        DispatchQueue.global(qos: .userInitiated).async { [weak view] in
          let bytes = try? execute(
            binaries.appendingPathComponent("tokgod-engine"), ["annual", year])
          DispatchQueue.main.async { [weak view] in
            guard let view = view else { return }
            guard let bytes = bytes, let data = try? JSONSerialization.jsonObject(with: bytes)
            else {
              self.fail()
              return
            }
            view.callAsyncJavaScript(
              "startAnnual(data,pet)", arguments: ["data": data, "pet": self.report.pet], in: nil,
              in: .page
            ) { result in
              if case .failure = result { self.fail() }
            }
          }
        }
      }
      func fail() {
        report.close()
        let alert = NSAlert()
        alert.messageText = "年度蹬报加载失败，请刷新后重试"
        alert.runModal()
      }
      func webView(
        _ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: Error
      ) { fail() }
      func userContentController(
        _ controller: WKUserContentController, didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
      ) {
        if message.body as? String == "close" {
          replyHandler("", nil)
          report.close()
          return
        }
        guard message.frameInfo.isMainFrame, let obj = message.body as? [String: Any],
          let url = obj["url"] as? String, url.hasPrefix("data:image/png;base64,"),
          let png = Data(base64Encoded: String(url.dropFirst(22))), let save = obj["save"] as? Bool
        else {
          replyHandler(nil, "无效图片")
          return
        }
        if !save {
          let board = NSPasteboard.general
          board.clearContents()
          replyHandler(board.setData(png, forType: .png) ? "已复制图片" : "复制失败", nil)
          return
        }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.png]
        panel.nameFieldStringValue =
          (obj["name"] as? String).map { ($0 as NSString).lastPathComponent } ?? "TokGod.png"
        guard panel.runModal() == .OK, let target = panel.url else {
          replyHandler("", nil)
          return
        }
        do {
          try png.write(to: target, options: .atomic)
          replyHandler("图片已保存", nil)
        } catch { replyHandler(nil, "保存失败") }
      }
    }
  }
#endif
