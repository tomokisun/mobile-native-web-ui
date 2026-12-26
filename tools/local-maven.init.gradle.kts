// Makes an app find a release that is not public yet: `gradlew -I <this file> -PlocalMaven=<directory>`.
settingsEvaluated {
    dependencyResolutionManagement.repositories {
        maven(providers.gradleProperty("localMaven").get()) {
            content { includeGroup("io.github.tomokisun") }
        }
    }
}
