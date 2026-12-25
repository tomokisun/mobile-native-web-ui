// Lets `gradle -p contract test` run on machines without the Android SDK.
// Ignored when this directory is part of the main build.
pluginManagement {
    plugins {
        id("org.jetbrains.kotlin.jvm") version "2.2.20"
    }
}

dependencyResolutionManagement {
    repositories {
        mavenCentral()
    }
}

rootProject.name = "contract"
