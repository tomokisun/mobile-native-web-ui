plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.example.mnwui.chat"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.example.mnwui.chat"
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }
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
    doFirst { check(dist.resolve("index.html").exists()) { "Run 'npm run build -w @mnwui/example-chat-web' first" } }
    from(dist)
    into(layout.buildDirectory.dir("generated/webAssets/web"))
}
tasks.named("preBuild") { dependsOn(copyWebBundle) }

dependencies {
    implementation(project(":mnwui"))
    implementation(project(":device"))
    implementation("com.google.android.material:material:1.12.0")
}
