// 安卓版的商城。兩個模組共用 ui/（畫面）：
//   app   真的安卓 app。電腦上有 Android SDK 才編（雲端那台有）
//   look  在一般電腦上把每一頁畫成圖片、跑測試用的，不會給客人
pluginManagement {
    repositories { gradlePluginPortal(); google(); mavenCentral() }
    plugins {
        val kotlin = "2.5.0"
        id("com.android.application") version "9.5.3"
        id("org.jetbrains.kotlin.jvm") version kotlin
        id("org.jetbrains.kotlin.plugin.compose") version kotlin
        id("org.jetbrains.kotlin.plugin.serialization") version kotlin
        id("org.jetbrains.compose") version "1.13.0"
    }
}
dependencyResolutionManagement {
    // 前面那個是 Google 的 Maven Central 鏡像：雲端的電腦很多人一起用，直接連 Maven Central 常被擋「太頻繁」
    repositories { maven("https://maven-central.storage-download.googleapis.com/maven2/"); google(); mavenCentral() }
}
rootProject.name = "zoare"
include(":look")
if (System.getenv("ANDROID_HOME") != null || file("local.properties").exists()) include(":app")
