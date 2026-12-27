plugins {
    id("org.jetbrains.kotlin.jvm")
    id("com.vanniktech.maven.publish")
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    compilerOptions.optIn.add("dev.mnwui.contract.InternalMnwuiApi")
}

dependencies {
    // Android ships org.json itself; tests on the JVM bring their own copy.
    compileOnly("org.json:json:20240303")
    api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.9.0")
    testImplementation("org.json:json:20240303")
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
}

tasks.test {
    useJUnitPlatform()
    systemProperty("fixtures", layout.projectDirectory.dir("../../packages/bridge/fixtures").asFile.path)
}
