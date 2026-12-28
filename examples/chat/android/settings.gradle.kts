pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories { google(); mavenCentral() }
}
rootProject.name = "chat"
include(":app", ":uitests", ":contract", ":mnwui", ":device")
project(":contract").projectDir = file("../../../android/contract")
project(":mnwui").projectDir = file("../../../android/mnwui")
project(":device").projectDir = file("../../../android/device")
