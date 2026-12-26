// Lets `--write-locks` write what an app gets with the SDK, without its tests and build tools, to `gradle.lockfile`.
allprojects {
    configurations.matching { it.name == "releaseRuntimeClasspath" || it.name == "runtimeClasspath" }.configureEach {
        resolutionStrategy.activateDependencyLocking()
    }
}
