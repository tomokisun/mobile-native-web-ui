import WebKit

/// Receives web → native messages for one WebView and sends native → web calls.
/// Envelope shape follows docs/architecture.md (ブリッジ設計).
@MainActor
protocol BridgeDelegate: AnyObject {
    func bridge(_ bridge: Bridge, didReceiveCall module: String, method: String, params: [String: Any]) async throws -> Any?
    func bridge(_ bridge: Bridge, didReceiveEvent topic: String, payload: [String: Any])
}

enum BridgeError: Error {
    case malformed
    case remote(code: String, message: String)
}

@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    static let handlerName = "bridge"

    weak var delegate: BridgeDelegate?
    weak var webView: WKWebView?
    private var seq = 0

    // MARK: web → native

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let kind = body["kind"] as? String else {
            return replyHandler(nil, "malformed envelope")
        }
        switch kind {
        case "event":
            let topic = body["topic"] as? String ?? ""
            delegate?.bridge(self, didReceiveEvent: topic, payload: body["payload"] as? [String: Any] ?? [:])
            replyHandler(nil, nil)
        case "call":
            let id = body["id"] as? String ?? ""
            let module = body["module"] as? String ?? ""
            let method = body["method"] as? String ?? ""
            let params = body["params"] as? [String: Any] ?? [:]
            Task { @MainActor in
                do {
                    let returned = try await delegate?.bridge(self, didReceiveCall: module, method: method, params: params)
                    let value: Any = returned.flatMap { $0 } ?? NSNull()
                    replyHandler(["v": 1, "kind": "result", "id": id, "ok": true, "value": value], nil)
                } catch {
                    let failure: [String: Any] = ["code": "native_error", "message": String(describing: error)]
                    replyHandler(["v": 1, "kind": "result", "id": id, "ok": false, "error": failure], nil)
                }
            }
        default:
            replyHandler(nil, "unknown kind \(kind)")
        }
    }

    // MARK: native → web

    /// Calls a handler registered with `handle()` in the web runtime and awaits its result.
    func call(_ module: String, _ method: String, _ params: [String: Any] = [:]) async throws -> [String: Any] {
        guard let webView else { throw BridgeError.malformed }
        seq += 1
        let envelope: [String: Any] = ["v": 1, "kind": "call", "id": "n\(seq)", "module": module, "method": method, "params": params]
        let reply = try await webView.callAsyncJavaScript(
            "return await window.__mnwui.receive(envelope)",
            arguments: ["envelope": envelope],
            contentWorld: .page
        )
        guard let result = reply as? [String: Any], let ok = result["ok"] as? Bool else { throw BridgeError.malformed }
        guard ok else {
            let error = result["error"] as? [String: Any] ?? [:]
            throw BridgeError.remote(code: error["code"] as? String ?? "", message: error["message"] as? String ?? "")
        }
        return result["value"] as? [String: Any] ?? [:]
    }
}
