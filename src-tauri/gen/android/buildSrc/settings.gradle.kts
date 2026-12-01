// `kotlin-dsl` is published only on the Gradle Plugin Portal. Take just that
// from the portal; everything else comes from Maven Central / Google.
pluginManagement {
    repositories {
        mavenCentral()
        google()
        gradlePluginPortal {
            content {
                includeGroup("org.gradle.kotlin")
                includeGroup("org.gradle.kotlin.kotlin-dsl")
            }
        }
    }
}
