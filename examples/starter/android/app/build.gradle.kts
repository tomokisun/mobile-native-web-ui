plugins {
    id("com.android.application")
}

android {
    namespace = "com.example.starter"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.example.starter"
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }
    buildFeatures { buildConfig = true }
    buildTypes {
        debug {
            val devServer = providers.gradleProperty("devServer").orNull
            buildConfigField("String", "DEV_SERVER", devServer?.let { "\"$it\"" } ?: "null")
        }
        release {
            buildConfigField("String", "DEV_SERVER", "null")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // Replace with your own key before you ship.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

dependencies {
    implementation("io.github.tomokisun:mnwui:0.1.0")
    implementation("com.google.android.material:material:1.12.0")
}

/** Puts the Vite build output into the APK as `assets/web`. */
abstract class WebAssets : DefaultTask() {
    @get:InputDirectory
    abstract val dist: DirectoryProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @get:Inject
    abstract val files: FileSystemOperations

    @TaskAction
    fun copy() {
        files.sync {
            from(dist)
            into(output.dir("web"))
        }
    }
}

androidComponents {
    onVariants { variant ->
        val webAssets = tasks.register<WebAssets>("${variant.name}WebAssets") {
            dist = layout.projectDirectory.dir("../../web/dist")
        }
        variant.sources.assets?.addGeneratedSourceDirectory(webAssets, WebAssets::output)
    }
}
