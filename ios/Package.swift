// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "MNWUI",
    platforms: [.iOS(.v17)],
    products: ["MNWUI", "MNWUIDevice", "MNWUIScanner", "MNWUIOrganizer"].map { .library(name: $0, targets: [$0]) },
    targets: [
        .target(name: "MNWUI", resources: [.copy("PrivacyInfo.xcprivacy")]),
        // Apart from the core, so an app only links the frameworks, and explains the permissions, of what it uses.
        .target(name: "MNWUIDevice", dependencies: ["MNWUI"]),
        .target(name: "MNWUIScanner", dependencies: ["MNWUI"]),
        .target(name: "MNWUIOrganizer", dependencies: ["MNWUI"]),
    ],
    swiftLanguageModes: [.v5]
)
