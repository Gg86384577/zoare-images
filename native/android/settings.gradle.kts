// 安卓版的商城。這裡編的是真的安卓 app（app/）；畫面都在 ui/。
// 在一般電腦上把每一頁畫成圖片、自己點一遍的那支是另外一個專案（look/），一樣用 ui/，不用裝安卓的工具。
pluginManagement {
    repositories { gradlePluginPortal(); google(); mavenCentral() }
    plugins {
        id("com.android.application") version "9.5.3"
        id("org.jetbrains.kotlin.jvm") version "2.5.0"
        id("org.jetbrains.kotlin.plugin.compose") version "2.5.0"
        id("org.jetbrains.kotlin.plugin.serialization") version "2.5.0"
    }
}
dependencyResolutionManagement {
    // 前面那個是 Google 的 Maven Central 鏡像：雲端的電腦很多人一起用，直接連 Maven Central 常被擋「太頻繁」
    repositories { google(); maven("https://maven-central.storage-download.googleapis.com/maven2/"); mavenCentral() }
}
rootProject.name = "zoare"
include(":app")
