import com.vanniktech.maven.publish.AndroidSingleVariantLibrary

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("com.vanniktech.maven.publish")
}

android {
    namespace = "dev.mnwui.fcm"
    compileSdk = 36

    defaultConfig { minSdk = 29 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
}

dependencies {
    api(project(":mnwui"))
    api("com.google.firebase:firebase-messaging:26.0.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}

mavenPublishing {
    configure(AndroidSingleVariantLibrary("release", sourcesJar = true, publishJavadocJar = false))
}

// As in :mnwui, Maven Central wants a javadoc jar.
val emptyJavadocJar by tasks.registering(Jar::class) { archiveClassifier = "javadoc" }
publishing.publications.withType<MavenPublication>().configureEach { artifact(emptyJavadocJar) }
