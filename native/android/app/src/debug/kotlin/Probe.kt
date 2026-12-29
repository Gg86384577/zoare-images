package tw.zoare.mall

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Process
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import android.view.Choreographer
import android.view.View
import android.view.ViewGroup
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.node.RootForTest
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.state.ToggleableState
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import tw.zoare.mall.brain.argsOf
import tw.zoare.mall.brain.json

/** 只有測試版有：從電腦那邊打開的時候帶著「先做什麼、先去哪一頁」，好拍照（tools/droid.sh）。寫法跟 iPhone 用的 tools/shots.txt 一樣，整行先轉成 base64 放在 zo 裡面 */
internal object Probe {
    private fun words(i: Intent) = i.getStringExtra("zo")?.let { Regex("""'([^']*)'|(\S+)""").findAll(String(Base64.decode(it, Base64.DEFAULT))).map { m -> m.groupValues[1].ifEmpty { m.groupValues[2] } }.toList() }.orEmpty()
    private fun List<String>.of(k: String) = indexOf(k).takeIf { it >= 0 }?.let { getOrNull(it + 1) }
    fun has(i: Intent) = i.hasExtra("zo")
    private fun ms() = SystemClock.uptimeMillis() - Process.getStartUptimeMillis()
    private val laps = ArrayList<String>()
    private fun lap(what: String) { laps += "$what ${ms()}" }
    /** 跟伺服器拿了一樣東西：多久、多大（只記打開的那一段） */
    fun web(url: String, from: Long, size: Int) { if (laps.size < 24) synchronized(laps) { lap("〔${url.substringBefore('?').substringAfterLast('/')} ${size / 1024}KB 花 ${SystemClock.uptimeMillis() - from}〕") } }
    /** 鍵盤的動畫沒有說完，我們自己補上（Frame.kt 的 keysHigh）：記一筆，走一趟的時候才知道真的有這種事 */
    fun stuck() { Log.i("zoare-ui", "鍵盤|自己補上") }
    /** 鍵盤還開著，返回卻跑到我們這裡：只收鍵盤，記一筆 */
    fun kept() { Log.i("zoare-ui", "返回|只收鍵盤") }
    private var timed = false
    /** 從點圖示開始算（毫秒）：視窗出來、規則開好、東西都拿到了、首頁畫出來、照片到齊。慢的時候才知道慢在哪 */
    private fun time(z: Zoare) {
        if (timed) return; timed = true; lap("視窗")
        z.shell.scope.launch {
            z.shell.brain.text("theme"); lap("規則"); snapshotFlow { z.shell.stage }.first { it != Shell.Stage.Opening }; lap("進來")
            Choreographer.getInstance().postFrameCallback { Choreographer.getInstance().postFrameCallback { lap("畫好"); z.shell.scope.launch { while (z.pics.busy.get() > 0) delay(50); lap("照片"); Log.i("zoare-ui", "開機|${laps.joinToString("，")}") } } }
            var from = 0L; snapshotFlow { z.shell.stage }.collect { if (it == Shell.Stage.Opening) from = SystemClock.uptimeMillis() else if (from > 0) { Log.i("zoare-ui", "開機|登入好、重新打開 ${SystemClock.uptimeMillis() - from}"); from = 0 } }          // 登入、登出都會重新打開一次
        }
    }
    /** 電腦那邊問「現在畫面上有什麼、在哪裡」：把旁白唸得到的每一塊報出去，它就知道要按哪裡 */
    fun watch(a: Activity) { time(a.application as Zoare); listen(a) }
    private fun listen(a: Activity) = ContextCompat.registerReceiver(a, object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val n = i.getStringExtra("n") ?: return; val all = a.window.decorView; val wide = all.width.toFloat(); val high = all.height.toFloat()
            for (r in roots(all)) for (x in r.semanticsOwner.getAllSemanticsNodes(mergingEnabled = true)) {
                val b = x.boundsInWindow; if (!x.layoutInfo.isPlaced || b.width <= 0 || b.height <= 0 || b.right <= 0 || b.bottom <= 0 || b.left >= wide || b.top >= high) continue
                val c = x.config; val typed = c.getOrNull(SemanticsProperties.EditableText)?.text
                val s = (c.getOrNull(SemanticsProperties.ContentDescription).orEmpty() + c.getOrNull(SemanticsProperties.Text)?.map { it.text }.orEmpty()).joinToString(" "); if (s.isEmpty() && typed == null) continue
                // 後面跟著的：＝格子裡打了什麼　✕ 現在不能按　● 選到、打開的　▍正在打字
                val more = (typed?.let { "＝$it" } ?: "") + (if (c.contains(SemanticsProperties.Disabled)) " ✕" else "") + (if (c.getOrNull(SemanticsProperties.Selected) == true || c.getOrNull(SemanticsProperties.ToggleableState) == ToggleableState.On) " ●" else "") + if (c.getOrNull(SemanticsProperties.Focused) == true && typed != null) " ▍" else ""
                Log.i("zoare-ui", "$n|${(s + more).replace('\n', ' ').replace('|', ' ')}|${b.left.toInt()} ${b.top.toInt()} ${b.right.toInt()} ${b.bottom.toInt()}")
            }
            // 鍵盤從哪裡開始（沒有鍵盤就是最下面）
            Log.i("zoare-ui", "$n|⌨|0 ${(high - (ViewCompat.getRootWindowInsets(all)?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0)).toInt()} ${wide.toInt()} ${high.toInt()}"); Log.i("zoare-ui", "$n|圖|${(a.application as Zoare).pics.busy.get()}"); Log.i("zoare-ui", "$n|完")
        }
    }, IntentFilter("tw.zoare.LOOK"), ContextCompat.RECEIVER_EXPORTED)
    private fun roots(v: View): List<RootForTest> = (if (v is RootForTest) listOf(v) else emptyList()) + if (v is ViewGroup) (0 until v.childCount).flatMap { roots(v.getChildAt(it)) } else emptyList()
    suspend fun before(shell: Shell, i: Intent) {
        val w = words(i); val way = if ("-signed" in w) "line" else w.of("-way") ?: return
        shell.brain.boot(argsOf("start" to "")); shell.act("demoLogin", argsOf("way" to way))
    }
    suspend fun after(shell: Shell, i: Intent, pics: Pics) {
        val w = words(i)
        if (shell.stage == Shell.Stage.Inside) {
            shell.old = null
            w.of("-do")?.let { for (x in json.parseToJsonElement(it).jsonArray) shell.act(x.jsonArray[0].jsonPrimitive.content, x.jsonArray.getOrNull(1)?.jsonObject.plain()) }
            w.of("-screen")?.let { name ->
                var p = w.of("-params")?.let { json.parseToJsonElement(it).jsonObject.plain() } ?: emptyMap()
                w.of("-nth")?.let { n -> p = p + ("id" to json.parseToJsonElement(shell.brain.text("orders", argsOf("status" to "all"))).jsonObject["list"]!!.jsonArray[n.toInt()].jsonObject["id"]!!.jsonPrimitive.content) }
                shell.go(name, p)
            }
            (w.of("-open") ?: w.of("-step")?.let { "step:$it" })?.let { delay(600); shell.panel = it }
            delay(400); shell.toast = null
        }
        // 前面排著的都問完、照片都進來、安靜一秒半才算好：模擬器忙的時候固定等幾秒，會拍到還在轉的畫面
        delay(1000); var quiet = 0; for (n in 0 until 80) { shell.brain.text("theme"); delay(250); quiet = if (pics.busy.get() == 0) quiet + 1 else 0; if (quiet == 6) break }
        Log.i("zoare", "拍照好了")
    }
}
