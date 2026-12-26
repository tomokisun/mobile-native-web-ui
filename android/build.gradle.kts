plugins {
    id("com.android.application") version "8.13.0" apply false
    id("com.android.library") version "8.13.0" apply false
    id("org.jetbrains.kotlin.android") version "2.2.20" apply false
    id("org.jetbrains.kotlin.jvm") version "2.2.20" apply false
    // 0.36 and later need Gradle 9.
    id("com.vanniktech.maven.publish") version "0.35.0" apply false
}

// `publishAllPublicationsToLocalRepository` writes here, so a release can be tried before it is public.
subprojects {
    plugins.withId("com.vanniktech.maven.publish") {
        extensions.configure<PublishingExtension> {
            repositories.maven(rootDir.resolve("build/maven")) { name = "local" }
        }
        extensions.configure<com.vanniktech.maven.publish.MavenPublishBaseExtension> {
            publishToMavenCentral()
            if (providers.gradleProperty("signingInMemoryKey").isPresent) signAllPublications()
        }
    }
}
