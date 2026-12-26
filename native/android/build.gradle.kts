// 安卓的外掛自己帶著一個比較舊的 Kotlin：在最外面寫清楚，全部用同一版
plugins {
    id("com.android.application") apply false
    id("org.jetbrains.kotlin.jvm") apply false
    id("org.jetbrains.kotlin.plugin.compose") apply false
    id("org.jetbrains.kotlin.plugin.serialization") apply false
}
