plugins {
    id("org.jetbrains.kotlin.jvm")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("org.jetbrains.compose")
}
dependencies {
    implementation(compose.desktop.currentOs)
    implementation("io.github.dokar3:quickjs-kt-jvm:1.1.4")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")
    implementation("com.squareup.okhttp3:okhttp-tls:5.5.1")
    implementation("org.jetbrains.compose.ui:ui-test:1.13.0")          // 自己點畫面的那支（Walk.kt）
}
kotlin {
    jvmToolchain(21)
    sourceSets.main { kotlin.srcDirs("src", "../ui") }
}
// 直接用 java 跑比較快：java @look/build/run.txt <要做的事>。（不用 installDist：不同來源的檔名一樣，會互相蓋掉）
tasks.register("ready") {
    val paths = sourceSets.main.get().runtimeClasspath
    val to = mapOf("run.txt" to "LookKt", "walk.txt" to "WalkKt").mapKeys { layout.buildDirectory.file(it.key) }          // run＝畫圖、walk＝自己點畫面走一遍
    inputs.files(paths); outputs.files(to.keys)
    doLast { for ((f, main) in to) f.get().asFile.writeText("-Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8 -Djava.awt.headless=true -Xss8m -Xmx3g -cp \"${paths.asPath}\" tw.zoare.mall.$main") }
}
