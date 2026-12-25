import Foundation
import Network

/// Lets the UI tests read shell state and trigger failures: `GET http://127.0.0.1:8788/<command>`.
/// Started only when the launch arguments ask for it, and reachable only from the device itself.
@MainActor
final class DebugServer {
    typealias Answer = @MainActor (_ command: String) async -> String?

    private var listener: NWListener?
    private let answer: Answer

    init(answer: @escaping Answer) { self.answer = answer }

    func start() throws {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: 8788)
        parameters.allowLocalEndpointReuse = true
        let listener = try NWListener(using: parameters)
        listener.newConnectionHandler = { [weak self] connection in
            connection.start(queue: .main)
            connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { data, _, _, _ in
                let request = String(decoding: data ?? Data(), as: UTF8.self)
                let path = request.split(separator: " ").dropFirst().first ?? "/"
                Task { @MainActor in
                    let body = await self?.answer(String(path.dropFirst()))
                    let text = body ?? "unknown command"
                    let head = "HTTP/1.1 \(body == nil ? "404 Not Found" : "200 OK")\r\nContent-Length: \(text.utf8.count)\r\nConnection: close\r\n\r\n"
                    connection.send(content: Data((head + text).utf8), completion: .contentProcessed { _ in connection.cancel() })
                }
            }
        }
        listener.start(queue: .main)
        self.listener = listener
    }
}
