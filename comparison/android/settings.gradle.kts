pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories { google(); mavenCentral() }
}
rootProject.name = "comparison"
include(":sdk", ":compose", ":driver", ":contract", ":mnwui")
project(":contract").projectDir = file("../../android/contract")
project(":mnwui").projectDir = file("../../android/mnwui")
