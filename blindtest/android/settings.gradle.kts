pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories { google(); mavenCentral() }
}
rootProject.name = "mnwui-blindtest"
include(":app", ":contract", ":mnwui")
project(":contract").projectDir = file("../../android/contract")
project(":mnwui").projectDir = file("../../android/mnwui")
