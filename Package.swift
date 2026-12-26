// swift-tools-version: 6.0
import PackageDescription

// For apps outside this repository: SwiftPM only finds a manifest at the root of a Git URL.
// Projects in here use ios/Package.swift, which keeps Xcode away from node_modules.
let package = Package(
    name: "mobile-native-web-ui",
    platforms: [.iOS(.v17)],
    products: [.library(name: "MNWUI", targets: ["MNWUI"])],
    targets: [
        .target(name: "MNWUI", path: "ios/Sources/MNWUI", resources: [.copy("PrivacyInfo.xcprivacy")]),
    ],
    swiftLanguageModes: [.v5]
)
