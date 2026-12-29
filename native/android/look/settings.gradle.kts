// 在一般電腦上把安卓版的每一頁畫成圖片、自己點一遍（不用手機、不用模擬器、不用安卓的工具）。畫面跟真的 app 是同一份：../ui
pluginManagement {
    repositories { gradlePluginPortal(); google(); mavenCentral() }
    plugins {
        id("org.jetbrains.kotlin.jvm") version "2.5.0"
        id("org.jetbrains.kotlin.plugin.compose") version "2.5.0"
        id("org.jetbrains.kotlin.plugin.serialization") version "2.5.0"
        id("org.jetbrains.compose") version "1.13.0"
    }
}
dependencyResolutionManagement { repositories { maven("https://maven-central.storage-download.googleapis.com/maven2/"); google(); mavenCentral() } }
rootProject.name = "look"
