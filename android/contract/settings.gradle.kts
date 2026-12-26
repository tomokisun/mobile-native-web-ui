// Lets `gradle -p contract test` run on machines without the Android SDK.
// Ignored when this directory is part of the main build.
pluginManagement {
    repositories {
        mavenCentral()
        gradlePluginPortal()
    }
    plugins {
        id("org.jetbrains.kotlin.jvm") version "2.2.20"
        id("com.vanniktech.maven.publish") version "0.35.0"
    }
}

dependencyResolutionManagement {
    repositories {
        mavenCentral()
    }
}

rootProject.name = "contract"
