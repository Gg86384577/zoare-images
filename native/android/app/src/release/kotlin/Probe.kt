package tw.zoare.mall

import android.content.Intent

/** 給客人的那一版：一般打開，沒有別的（測試版的那一份在 src/debug） */
@Suppress("UNUSED_PARAMETER")
internal object Probe { fun has(i: Intent) = false; fun watch(a: android.app.Activity) {}; fun stuck() {}; fun kept() {}; fun web(url: String, from: Long, size: Int) {}; suspend fun before(shell: Shell, i: Intent) {}; suspend fun after(shell: Shell, i: Intent, pics: Pics) {} }
