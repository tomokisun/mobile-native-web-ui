pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories { google(); mavenCentral() }
}
rootProject.name = "mnwui-demo"
include(":app", ":uitests", ":contract", ":mnwui")
project(":contract").projectDir = file("../../android/contract")
project(":mnwui").projectDir = file("../../android/mnwui")
