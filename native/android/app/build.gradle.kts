import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

/** 編的時候才給的東西（雲端用環境變數）：正式伺服器的網址（空的＝示範資料）、第幾次編、簽名用的鑰匙 */
fun env(name: String) = providers.environmentVariable(name).orNull?.takeIf { it.isNotBlank() }

android {
    namespace = "tw.zoare.mall"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig {
        applicationId = "tw.zoare.mall"
        minSdk = 26          // 安卓 8 以上
        targetSdk = 36
        versionCode = env("ZO_BUILD")?.toInt() ?: 1
        versionName = env("ZO_VERSION") ?: "1.0"
        buildConfigField("String", "LIVE", "\"${env("ZO_LIVE") ?: ""}\"")
        // 手機真的在用的兩種；電腦上的模擬器是另外一種，測試版才帶（下面）
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }
    // 簽名的鑰匙不在這裡，也不在公開的地方：沒有給就編不簽名的（裝不起來，只能看編不編得過）
    val key = env("ZO_KEY_FILE")?.let(::file)
    signingConfigs { if (key != null) create("zoare") { storeFile = key; storePassword = env("ZO_KEY_PASS"); keyAlias = env("ZO_KEY_NAME") ?: "zoare"; keyPassword = env("ZO_KEY_PASS") } }
    buildTypes {
        debug { applicationIdSuffix = ".test"; ndk { abiFilters += "x86_64" } }
        release {
            isMinifyEnabled = true; isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "keep.pro")
            signingConfig = signingConfigs.findByName("zoare")
        }
        /** 交出去之前在模擬器上真的走一趟的那一版（tools/droid.sh 連線）：跟 release 一樣縮過，只多了「報告畫面上有什麼」和相信測試用的憑證 */
        create("trial") { initWith(getByName("release")); applicationIdSuffix = ".test"; signingConfig = signingConfigs.getByName("debug"); matchingFallbacks += "release"; ndk { abiFilters += "x86_64" } }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    sourceSets.named("main") { kotlin.directories += "../ui" }
    sourceSets.named("trial") { kotlin.directories += "src/debug/kotlin"; res.directories += "src/debug/res"; manifest.srcFile("src/debug/AndroidManifest.xml") }
    packaging { resources.excludes += setOf("META-INF/{AL2.0,LGPL2.1}", "META-INF/versions/**", "DebugProbesKt.bin", "kotlin/**") }
    lint { checkReleaseBuilds = false }
}
kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_17 } }

/** 規則、商品照片、字型：跟 iPhone 版用同一份（先跑 native 的 npm run build） */
abstract class Packs : DefaultTask() {
    @get:InputDirectory abstract val shop: DirectoryProperty
    @get:InputFiles abstract val fonts: ConfigurableFileCollection
    @get:OutputDirectory abstract val to: DirectoryProperty
    @get:Inject abstract val files: FileSystemOperations
    @TaskAction fun go() { files.sync { into(to); from(shop) { into("shop") }; from(fonts) { into("fonts"); include("*.ttf") } } }
}
val packs = tasks.register<Packs>("packs") {
    val ios = rootDir.resolve("../ios")
    shop = ios.resolve("Packs/shop"); fonts.from(fileTree(ios.resolve("Common/Fonts")), fileTree(ios.resolve("Zoare/Fonts")))
}
androidComponents { onVariants { v -> v.sources.assets?.addGeneratedSourceDirectory(packs, Packs::to) } }

dependencies {
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.browser:browser:1.10.0")
    implementation("androidx.compose.animation:animation:1.13.1")
    implementation("androidx.compose.foundation:foundation:1.13.1")
    implementation("io.github.dokar3:quickjs-kt-android:1.1.4")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")
}
