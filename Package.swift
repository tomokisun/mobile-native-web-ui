// swift-tools-version: 6.0
import PackageDescription

// For apps outside this repository: SwiftPM only finds a manifest at the root of a Git URL.
// Projects in here use ios/Package.swift, which keeps Xcode away from node_modules.
let package = Package(
    name: "mobile-native-web-ui",
    platforms: [.iOS(.v17)],
    products: ["MNWUI", "MNWUIDevice", "MNWUIScanner", "MNWUIOrganizer"].map { .library(name: $0, targets: [$0]) },
    targets: [
        .target(name: "MNWUI", path: "ios/Sources/MNWUI", resources: [.copy("PrivacyInfo.xcprivacy")]),
        // Apart from the core, so an app only links the frameworks, and explains the permissions, of what it uses.
        .target(name: "MNWUIDevice", dependencies: ["MNWUI"], path: "ios/Sources/MNWUIDevice"),
        .target(name: "MNWUIScanner", dependencies: ["MNWUI"], path: "ios/Sources/MNWUIScanner"),
        .target(name: "MNWUIOrganizer", dependencies: ["MNWUI"], path: "ios/Sources/MNWUIOrganizer"),
    ],
    swiftLanguageModes: [.v5]
)
