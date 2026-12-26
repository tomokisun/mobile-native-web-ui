plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.example.mnwui.demo"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.example.mnwui.demo"
        minSdk = 29
        targetSdk = 36
        // CI counts up, so that a newer build installs over an older one.
        versionCode = (findProperty("demoVersionCode") as String?)?.toInt() ?: 1
        versionName = "1.0.0"
    }
    // Public on purpose: the same key on every machine lets builds replace each other. It signs only this demo.
    signingConfigs.create("demo") {
        storeFile = rootProject.file("demo.keystore")
        storePassword = "android"
        keyAlias = "demo"
        keyPassword = "android"
    }
    buildTypes.getByName("release") { signingConfig = signingConfigs.getByName("demo") }
    buildFeatures { buildConfig = true }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/webAssets"))
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
}

val copyWebBundle by tasks.registering(Copy::class) {
    val dist = rootProject.file("../web/dist")
    doFirst { check(dist.resolve("index.html").exists()) { "Run 'npm run build -w @mnwui/demo-web' first" } }
    from(dist)
    into(layout.buildDirectory.dir("generated/webAssets/web"))
}
tasks.named("preBuild") { dependsOn(copyWebBundle) }

dependencies {
    implementation(project(":mnwui"))
    implementation("com.google.android.material:material:1.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
