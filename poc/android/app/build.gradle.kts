plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.example.mnwui.poc"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.example.mnwui.poc"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "0.0.1"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Measured builds are release builds; the debug key keeps CI free of secrets.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { buildConfig = true }

    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/webAssets"))
}

// Bundles the shared web runtime (poc/web/dist) as assets/web/.
val copyWebRuntime by tasks.registering(Copy::class) {
    val dist = rootProject.file("../web/dist")
    doFirst {
        check(dist.resolve("index.html").exists()) { "Run 'npm ci && npm run build' in poc/web first" }
    }
    from(dist)
    into(layout.buildDirectory.dir("generated/webAssets/web"))
}
tasks.named("preBuild") { dependsOn(copyWebRuntime) }

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
