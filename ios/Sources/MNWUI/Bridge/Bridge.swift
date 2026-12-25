import WebKit

@MainActor
protocol BridgeDelegate: AnyObject {
    func bridge(_ bridge: Bridge, call method: String, params: [String: Any]) async throws -> [String: Any]?
    func bridge(_ bridge: Bridge, event topic: String, payload: [String: Any])
}

/// Carries envelopes (docs/architecture.md ブリッジ設計) between one WebView and the shell.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    static let handlerName = "mnwuiBridge"

    weak var delegate: BridgeDelegate?
    weak var webView: WKWebView?
    private let allowedOrigin: WebOrigin
    private var sequence = 0

    init(allowedOrigin: WebOrigin) {
        self.allowedOrigin = allowedOrigin
    }

    func userContentController(
        _ controller: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard message.frameInfo.isMainFrame, allowedOrigin.matches(message.frameInfo.securityOrigin) else {
            return replyHandler(nil, "origin not allowed")
        }
        guard let body = message.body as? [String: Any], let kind = body["kind"] as? String else {
            return replyHandler(nil, "malformed envelope")
        }
        switch kind {
        case "event":
            delegate?.bridge(self, event: body["topic"] as? String ?? "", payload: body["payload"] as? [String: Any] ?? [:])
            replyHandler(nil, nil)
        case "call":
            let id = body["id"] as? String ?? ""
            let method = "\(body["module"] as? String ?? "").\(body["method"] as? String ?? "")"
            let params = body["params"] as? [String: Any] ?? [:]
            Task {
                replyHandler(await self.answer(id: id, method: method, params: params), nil)
            }
        default:
            replyHandler(nil, "unknown kind \(kind)")
        }
    }

    private func answer(id: String, method: String, params: [String: Any]) async -> [String: Any] {
        var result: [String: Any] = ["v": 1, "kind": "result", "id": id]
        do {
            guard let delegate else { throw BridgeError(code: "terminated", message: "the WebView is gone") }
            let value = try await delegate.bridge(self, call: method, params: params)
            result["ok"] = true
            result["value"] = value ?? NSNull()
        } catch {
            let failure = error as? BridgeError ?? BridgeError(code: "native_error", message: error.localizedDescription)
            result["ok"] = false
            result["error"] = ["code": failure.code, "message": failure.message]
        }
        return result
    }

    /// Calls a handler the web runtime registered and returns its result.
    @discardableResult
    func call(_ module: String, _ method: String, _ params: [String: Any] = [:]) async throws -> [String: Any] {
        guard let webView else { throw BridgeError(code: "terminated", message: "the WebView is gone") }
        sequence += 1
        let envelope: [String: Any] = ["v": 1, "kind": "call", "id": "n\(sequence)", "module": module, "method": method, "params": params]
        let reply = try await webView.callAsyncJavaScript(
            "return await window.__mnwui.receive(envelope)", arguments: ["envelope": envelope], contentWorld: .page
        )
        guard let result = reply as? [String: Any], let ok = result["ok"] as? Bool else {
            throw BridgeError(code: "bad_reply", message: "\(module).\(method)")
        }
        guard ok else {
            let error = result["error"] as? [String: Any]
            throw BridgeError(code: error?["code"] as? String ?? "error", message: error?["message"] as? String ?? "")
        }
        return result["value"] as? [String: Any] ?? [:]
    }

    func send(_ event: NativeEvent) {
        let envelope: [String: Any] = ["v": 1, "kind": "event", "topic": event.topic, "payload": event.payload]
        webView?.callAsyncJavaScript("window.__mnwui?.receive(envelope)", arguments: ["envelope": envelope], in: nil, in: .page, completionHandler: nil)
    }
}
