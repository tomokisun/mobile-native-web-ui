plugins {
    id("com.android.test")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.example.mnwui.demo.uitests"
    compileSdk = 35
    targetProjectPath = ":app"
    // Tests run in their own process so they can stop and relaunch the app.
    experimentalProperties["android.experimental.self-instrumenting"] = true

    defaultConfig {
        minSdk = 29
        targetSdk = 35
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].assets.srcDir("../../foreign-page")
}

dependencies {
    implementation("androidx.test:core-ktx:1.6.1")
    implementation("androidx.test:runner:1.6.2")
    implementation("androidx.test.ext:junit-ktx:1.2.1")
    implementation("androidx.test.uiautomator:uiautomator:2.3.0")
}
