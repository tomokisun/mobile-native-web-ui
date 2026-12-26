plugins {
    id("com.android.application") version "8.13.0" apply false
    id("com.android.library") version "8.13.0" apply false
    id("com.android.test") version "8.13.0" apply false
    id("org.jetbrains.kotlin.android") version "2.2.20" apply false
    id("org.jetbrains.kotlin.jvm") version "2.2.20" apply false
    // The SDK modules publish themselves with this. Same version as in android/build.gradle.kts.
    id("com.vanniktech.maven.publish") version "0.35.0" apply false
}
