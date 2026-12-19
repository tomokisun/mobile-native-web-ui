import UIKit
import WebKit

/// Q1 in docs/phase0-poc-plan.md: add rendered WebViews one by one and record memory,
/// until the WebContent process is killed or a memory warning arrives.
@MainActor
final class MemoryLabViewController: UIViewController, ScreenCallHandler {
    private var webViews: [PooledWebView] = []
    private let grid = UIScrollView()
    private let status = UILabel()
    private var terminations = 0
    private var memoryWarnings = 0
    private let url = "/list?n=200"

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Memory Lab"
        view.backgroundColor = .systemBackground
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in self?.close() })
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(title: "+1", primaryAction: UIAction { [weak self] _ in self?.add(1) }),
            UIBarButtonItem(title: "+4", primaryAction: UIAction { [weak self] _ in self?.add(4) }),
        ]
        status.numberOfLines = 0
        status.font = .monospacedSystemFont(ofSize: 13, weight: .regular)
        let stack = UIStackView(arrangedSubviews: [status, grid])
        stack.axis = .vertical
        stack.spacing = 8
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            stack.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                self.memoryWarnings += 1
                Metrics.shared.mark("lab.memoryWarning", ["count": self.webViews.count])
                self.refresh()
            }
        }
        refresh()
    }

    private func add(_ n: Int) {
        for _ in 0..<n {
            // Thumbnails of a screen-sized WebView: in the window, so it renders like a live screen.
            let size = view.window?.bounds.size ?? UIScreen.main.bounds.size
            let pooled = PooledWebView(frame: CGRect(origin: .zero, size: size))
            pooled.callHandler = self
            pooled.onTerminate = { [weak self] _ in
                guard let self else { return }
                self.terminations += 1
                Metrics.shared.mark("lab.terminated", ["count": self.webViews.count])
                self.refresh()
            }
            let tile = UIView(frame: tileFrame(index: webViews.count))
            tile.clipsToBounds = true
            pooled.webView.transform = CGAffineTransform(scaleX: 0.25, y: 0.25)
            pooled.webView.center = CGPoint(x: tile.bounds.midX, y: tile.bounds.midY)
            tile.addSubview(pooled.webView)
            grid.addSubview(tile)
            webViews.append(pooled)
            Task {
                await pooled.waitUntilWarm()
                _ = try? await pooled.render(url: url)
                // Let the WebContent process settle before recording (plan: wait 10s).
                try? await Task.sleep(for: .seconds(10))
                Metrics.shared.mark("lab.sample", ["count": webViews.count, "wv": pooled.id])
                refresh()
            }
        }
        grid.contentSize = CGSize(width: grid.bounds.width, height: tileFrame(index: webViews.count).maxY)
        refresh()
    }

    private func tileFrame(index: Int) -> CGRect {
        let size = UIScreen.main.bounds.size
        let w = size.width / 4, h = size.height / 4
        let perRow = max(1, Int(grid.bounds.width / (w + 4)))
        return CGRect(x: CGFloat(index % perRow) * (w + 4), y: CGFloat(index / perRow) * (h + 4), width: w, height: h)
    }

    private func refresh() {
        status.text = """
        WebViews: \(webViews.count)  terminated: \(terminations)  memory warnings: \(memoryWarnings)
        app footprint: \(Metrics.footprintMB()) MB (WebContent: use Instruments)
        """
    }

    private func close() {
        webViews.forEach { $0.dispose() }
        webViews.removeAll()
        dismiss(animated: true)
    }

    func handleCall(module: String, method: String, params: [String: Any], from: PooledWebView) async throws -> Any? {
        nil // Taps inside the lab are ignored.
    }
}
