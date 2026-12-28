plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "dev.mnwui.compare.sdk"
    compileSdk = 36

    defaultConfig {
        // bench/launch installs several versions of the SDK side by side.
        applicationId = "dev.mnwui.compare.${providers.gradleProperty("variant").getOrElse("sdk")}"
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs["debug"]
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/webAssets"))
}

kotlin {
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
}

val copyWebBundle by tasks.registering(Copy::class) {
    from(rootProject.file("../sdk/dist")) { into("web") }
    into(layout.buildDirectory.dir("generated/webAssets"))
}
tasks.named("preBuild") { dependsOn(copyWebBundle) }

dependencies {
    implementation(project(":mnwui"))
    implementation("com.google.android.material:material:1.12.0")
}
