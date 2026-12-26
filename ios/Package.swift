// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "MNWUI",
    platforms: [.iOS(.v17)],
    products: [.library(name: "MNWUI", targets: ["MNWUI"])],
    targets: [
        .target(name: "MNWUI", resources: [.copy("PrivacyInfo.xcprivacy")]),
    ],
    swiftLanguageModes: [.v5]
)
