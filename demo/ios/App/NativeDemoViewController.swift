import UIKit

/// Stands in for a screen that was rewritten natively while keeping its URL.
final class NativeDemoViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        title = "ネイティブ画面"
        navigationItem.largeTitleDisplayMode = .never
        view.backgroundColor = .systemBackground
        let label = UILabel()
        label.text = "ネイティブで描いた画面"
        label.font = .preferredFont(forTextStyle: .body)
        label.adjustsFontForContentSizeCategory = true
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
    }
}
