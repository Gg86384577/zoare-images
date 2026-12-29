package tw.zoare.mall

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.asSkiaBitmap
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.SoftwareKeyboardController
import androidx.compose.ui.semantics.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.v2.runSkikoComposeUiTest          // 新的這一支：等大腦回答之後，會回到畫面那一條線上再繼續，跟真的手機一樣
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import java.io.File
import javax.swing.SwingUtilities
import kotlin.coroutines.CoroutineContext
import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.*
import org.jetbrains.skia.EncodedImageFormat
import org.jetbrains.skia.Image
import tw.zoare.mall.brain.*

// 自己點畫面：真的按按鈕、打字、往下捲，從頭買到付款，每一步看畫面上寫的對不對。
//   java [-Dlive=1] @look/build/walk.txt <出錯的時候畫面存哪> [只跑名字裡有這個的（正規表示式）]
//   -Dlive=1＝動畫也開著走（跟真的手機一樣）；沒寫就是關掉動畫，比較快
//   SAY=1 java …＝每按一下都印出來：按在哪裡、按完到了哪一頁

class Off(text: String) : Exception(text)
private val RISE = intArrayOf(1, 17, 3, 8, 2, 5, 12)
/** -Dkeys=3＝鍵盤每次都分 3 格升上來 */
private var STEPS: Int? = System.getProperty("keys")?.toIntOrNull()
/** 畫面的那一條執行緒（安卓的主執行緒也是這樣一件一件排） */
private object Hand : CoroutineDispatcher() { override fun dispatch(context: CoroutineContext, block: Runnable) = SwingUtilities.invokeLater(block); override fun isDispatchNeeded(context: CoroutineContext) = !SwingUtilities.isEventDispatchThread() }

/** 一個人拿著手機：看、按、打字 */
@OptIn(ExperimentalTestApi::class) internal class Walker(val t: SkikoComposeUiTest, val shell: Shell, val desk: Desk) {
    /** 假的鍵盤：游標在哪一格裡，下面就升上來 300 高，跟真的手機一樣會擋住下半截 */
    var edges by mutableStateOf(Edges(47.dp, 24.dp))
    /** 鍵盤的動畫卡住：系統說會有這麼高，動畫一直停在原來的地方。平常是空的 */
    var goal by mutableStateOf<androidx.compose.ui.unit.Dp?>(null)
    /** app 知道的：跟真的手機一樣，鍵盤的高度先經過 keysHigh（MainActivity 也是） */
    @Composable fun told(): Edges = edges.copy(keys = (keysHigh((edges.keys.value * 64).toInt(), ((goal ?: edges.keys).value * 64).toInt()) / 64f).dp)
    private fun writing(): SemanticsNode? = t.onAllNodes(SemanticsMatcher("正在打字") { it.config.contains(SemanticsActions.SetText) && it.config.getOrNull(SemanticsProperties.Focused) == true && it.layoutInfo.isPlaced }).fetchSemanticsNodes(false).lastOrNull()
    private val low: Float get() = (H - (goal ?: edges.keys).value) * K
    /** 鍵盤跟真的手機一樣一格一格升上來：頁面自己在捲的時候，下面還在往上擋。手機快、慢，格數不一樣，每一次換一種 */
    private fun rise(to: androidx.compose.ui.unit.Dp, rest: Boolean = true) {
        val from = edges.keys; val n = STEPS ?: RISE[turn++ % RISE.size]; t.mainClock.autoAdvance = false
        for (i in 1..n) { val k = 1 - i / n.toFloat(); val at = from + (to - from) * (1 - k * k); t.runOnUiThread { edges = edges.copy(keys = at) }; t.mainClock.advanceTimeByFrame() }
        if (rest) { t.mainClock.autoAdvance = true; t.waitForIdle() }          // rest＝false：時間停在鍵盤剛收好的那一格，之後過多久由走的人決定
    }
    private var turn = 0
    /** 按完、打完字之後：該升起來的鍵盤升起來、該收的收，然後看打字的那一格有沒有被擋住 */
    private fun settle() {
        t.waitForIdle(); val want = if (writing() != null) 300.dp else 0.dp; if (goal != null) { if (goal != want) { goal = want; t.mainClock.advanceTimeBy(1600); t.waitForIdle() } } else if (want != edges.keys) { rise(want); if (want.value > 0) t.mainClock.advanceTimeBy(420); t.waitForIdle() }
        val n = writing() ?: return; val b = n.unclippedBounds(); if (b.bottom - minOf(b.height, 40 * K) < 47 * K || b.top + minOf(b.height, 40 * K) > low + 1) throw Off("正在打字的「${words(n).firstOrNull()}」看不到，在 ${(b.top / K).toInt()}～${(b.bottom / K).toInt()}，鍵盤上面只到 ${(low / K).toInt()}")
    }
    private fun words(n: SemanticsNode): List<String> = ((n.config.getOrNull(SemanticsProperties.ContentDescription) ?: emptyList()) + (n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList()) + listOfNotNull(n.config.getOrNull(SemanticsProperties.EditableText)?.text)).map(::bare)
    private fun box(n: SemanticsNode) = n.boundsInRoot
    /** 畫面上（含要往下捲才看得到的）寫著 s 的：愈剛好的排愈前面 */
    private fun find(s: String, live: Boolean = false): List<SemanticsNode> = t.onAllNodes(SemanticsMatcher(s) { n -> n.layoutInfo.isPlaced && words(n).any { s in it } && (!live || n.config.contains(SemanticsActions.OnClick) || n.config.contains(SemanticsActions.SetText)) }).fetchSemanticsNodes(false).sortedBy { n -> words(n).filter { s in it }.minOf { it.length } }
    /** 目前看得到的字，由上往下 */
    fun all(): List<String> = t.onAllNodes(SemanticsMatcher("字") { it.layoutInfo.isPlaced && words(it).isNotEmpty() }).fetchSemanticsNodes(false).filter { box(it).height > 0 }.sortedBy { box(it).top }.flatMap(::words)
    /** 整頁的字，還沒捲到的也算 */
    fun whole(): List<String> = t.onAllNodes(SemanticsMatcher("字") { it.layoutInfo.isPlaced && words(it).isNotEmpty() }).fetchSemanticsNodes(false).sortedBy { it.positionInRoot.y }.flatMap(::words)
    fun has(s: String) = find(s).isNotEmpty()
    /** 勾起來、選到、打開的那一種嗎 */
    fun on(s: String): Boolean = look(s).config.let { it.getOrNull(SemanticsProperties.Selected) ?: (it.getOrNull(SemanticsProperties.ToggleableState) == androidx.compose.ui.state.ToggleableState.On) }
    private fun wait(what: String, secs: Int, ok: () -> Boolean) { val end = System.nanoTime() + secs * 1_000_000_000L; while (true) { t.waitForIdle(); if (ok()) return; if (System.nanoTime() > end) throw Off("$what（等了 $secs 秒）。畫面上寫的：${all().joinToString("｜").take(900)}"); t.mainClock.advanceTimeByFrame(); Thread.sleep(8) } }
    fun see(vararg s: String, secs: Int = 10) { for (x in s) wait("看不到「$x」", secs) { has(x) } }
    fun gone(s: String, secs: Int = 10) = wait("「$s」還在", secs) { !has(s) }
    fun until(what: String, secs: Int = 10, ok: () -> Boolean) = wait(what, secs, ok)
    /** 上面固定不動的那一塊有多高（裝潢頁的兩個小店面會擋住比較多） */
    var roof = 130
    /** 捲到手指按得到的地方 */
    private fun bring(n: SemanticsNode) {
        var up: SemanticsNode? = n.parent; while (up != null && !up.config.contains(SemanticsActions.ScrollBy)) up = up.parent
        val by = up?.config?.getOrNull(SemanticsActions.ScrollBy)?.action ?: return; val tall = up.config.contains(SemanticsProperties.VerticalScrollAxisRange); val b = n.unclippedBounds(); val area = box(up)
        if (tall) { val off = b.center.y - (if (roof > 130) (roof * K + low - 110 * K) / 2 else area.top + area.height * 0.45f); if (b.top < roof * K || b.bottom > low - (if (edges.keys.value > 0) 90 else 200) * K) t.runOnUiThread { by(0f, off) } } else if (b.left < area.left + 8 || b.right > area.right - 8) t.runOnUiThread { by(b.center.x - area.center.x, 0f) }
        t.waitForIdle()
    }
    /** 這一頁往下捲這麼多（負的往上） */
    fun pan(dp: Int) { val list = t.onAllNodes(SemanticsMatcher("可以上下捲的") { it.layoutInfo.isPlaced && it.config.contains(SemanticsActions.ScrollBy) && it.config.contains(SemanticsProperties.VerticalScrollAxisRange) }).fetchSemanticsNodes(false).maxByOrNull { it.size.height } ?: throw Off("這一頁不能捲"); t.runOnUiThread { list.config[SemanticsActions.ScrollBy].action?.invoke(0f, dp * K) }; t.waitForIdle() }
    /** 從這裡一路捲到最下面，看過的字全部收起來（長長的清單，還沒捲到的不會先畫出來） */
    fun sweep(): Set<String> {
        val seen = LinkedHashSet<String>()
        repeat(20) {
            val before = whole(); seen += before; pan(480); if (whole() == before) return seen
        }
        return seen
    }
    /** 往下捲，捲到看得到 s 為止 */
    fun reach(s: String) {
        repeat(40) { if (has(s)) return; pan(240) }
        throw Off("捲到最下面，還是沒有「$s」。畫面上寫的：${all().joinToString("｜").take(900)}")
    }
    private fun SemanticsNode.unclippedBounds() = Rect(positionInRoot, Size(size.width.toFloat(), size.height.toFloat()))
    /** nth＝第幾個，-1 是最後一個（面板上的在最後面） */
    private fun node(s: String, nth: Int, live: Boolean): SemanticsNode { wait("看不到可以按的「$s」", 10) { find(s, live).size > nth.coerceAtLeast(0) }; return find(s, live).let { if (nth < 0) it.last { n -> words(n).any { x -> x == s } } else it[nth] } }
    /** 按下去：真的一根手指碰那個位置（被別的東西蓋住就會按到別的） */
    fun tap(s: String, nth: Int = 0) { bring(node(s, nth, true)); val b = node(s, nth, true).unclippedBounds(); touch(b.center, s) }
    /** 按住不放一會兒 */
    fun hold(s: String, ms: Long, nth: Int = 0) { bring(node(s, nth, true)); val at = node(s, nth, true).unclippedBounds().center; t.onAllNodes(isRoot()).onFirst().performTouchInput { down(at); advanceEventTime(ms); up() }; t.waitForIdle() }
    /** 手指按著這一條，從 from 拉到 to（0 最左、1 最右） */
    fun drag(s: String, from: Float, to: Float) {
        bring(look(s)); val b = look(s).unclippedBounds()
        fun at(k: Float) = Offset(b.left + b.width * k, b.center.y)
        t.onAllNodes(isRoot()).onFirst().performTouchInput { swipe(at(from), at(to), 400) }; t.waitForIdle()
    }
    /** 讓時間過去（計時的東西照著走） */
    fun pass(ms: Long) { t.mainClock.advanceTimeBy(ms); t.waitForIdle() }
    private fun look(s: String): SemanticsNode { wait("看不到「$s」", 10) { has(s) }; return find(s).first() }
    private fun touch(at: Offset, what: String = "") {
        if (at.y > low) throw Off("「$what」被鍵盤擋住了，按不到")
        val loud = System.getenv("SAY") != null; if (loud) println("  按「$what」在 ${(at.x / K).toInt()},${(at.y / K).toInt()}，鍵盤 ${edges.keys}，在 ${shell.path.lastOrNull()?.name ?: shell.tab}")
        t.onAllNodes(isRoot()).onFirst().performTouchInput { click(at) }; settle(); if (loud) println("      → ${shell.path.lastOrNull()?.name ?: shell.tab}，鍵盤 ${edges.keys}，跳出來的字：${shell.toast?.text}")
    }
    fun type(label: String, text: String, nth: Int = 0) { bring(node(label, nth, true)); val n = node(label, nth, true); val set = n.config.getOrNull(SemanticsActions.SetText)?.action ?: throw Off("「$label」不是可以打字的"); touch(n.unclippedBounds().center, label); t.runOnUiThread { set(androidx.compose.ui.text.AnnotatedString(text)) }; settle() }
    /** 先把這一格捲到螢幕偏下面的地方（k＝離最上面幾成），再用手指按進去：鍵盤升上來一定會擋到它，頁面要自己把它帶上來 */
    fun sink(label: String, k: Float) { place(label, H * K * k); touch(node(label, 0, true).unclippedBounds().center, label) }
    /** 鍵盤還開著（矮的那種，例如數字鍵盤），這一格的下面被下面那條切到 cut；按看得到的上半格進去打字，鍵盤再升到平常那麼高 */
    fun slip(label: String, cut: Float) {
        hush(); t.runOnUiThread { edges = edges.copy(keys = 170.dp) }; t.waitForIdle(); val end = roll(label).let { box(it).bottom }; place(label, end + cut * K); val b = node(label, 0, true).unclippedBounds()
        if (kotlin.math.abs(b.bottom - end - cut * K) > 2) throw Off("「$label」捲不到那個位置，這一次測不到"); touch(Offset(b.center.x, minOf(b.center.y, end - 4 * K)), label); if (writing() == null) throw Off("「$label」沒有按進去，這一次測不到")
    }
    /** 鍵盤的動畫卡住的那支手機：打這一格一樣要看得到；收起來，最下面那顆按鈕要回到原來的地方；之後正常的那幾次也不能壞掉 */
    fun jam(label: String, last: String) {
        val home = box(node(last, 0, true)).bottom; goal = 0.dp; sink(label, 0.78f); hush(); val back = box(node(last, 0, true)).bottom; if (kotlin.math.abs(back - home) > 2 * K) throw Off("鍵盤收了，「$last」沒有回到原來的地方（在 ${(back / K).toInt()}，原來是 ${(home / K).toInt()}）")
        goal = null; t.waitForIdle()
    }
    /** 輸入框叫鍵盤出來，真的手機上是系統在聽。這裡只記幾次，什麼時候升上來由走的人決定 */
    val board = object : SoftwareKeyboardController { override fun show() { calls++ }; override fun hide() {} }
    private var calls = 0
    /** 慢的手機：鍵盤收起來，隔 ms 又點同一格（high＝點的時候鍵盤還有多高：收到一半、還沒開始收）。鍵盤過 slow 毫秒才開始往上，這段時間游標要一直在那一格，鍵盤才出得來；上來之後也不能又被收掉 */
    fun again(label: String, ms: Long, high: Int = 0, slow: Long = 600) {
        if (writing() == null) touch(node(label, 0, true).unclippedBounds().center, label); val at = node(label, 0, true).unclippedBounds().center; if (at.y > low) throw Off("「$label」被鍵盤擋住了，這一次測不到")
        val was = calls; if (high == 0) { rise(0.dp, false); if (ms > 0) t.mainClock.advanceTimeBy(ms) } else { t.mainClock.autoAdvance = false; t.runOnUiThread { edges = edges.copy(keys = high.dp) }; t.mainClock.advanceTimeByFrame() }
        t.onAllNodes(isRoot()).onFirst().performTouchInput { click(at) }; t.mainClock.advanceTimeByFrame()
        if (high > 0) t.runOnUiThread { edges = edges.copy(keys = 0.dp) }; t.mainClock.advanceTimeBy(slow); val there = writing() != null; t.mainClock.autoAdvance = true
        if (!there) throw Off("「$label」收起來（${if (high > 0) "點的時候鍵盤還有 $high 高" else "隔 $ms 毫秒"}）又點一次，游標不見了，鍵盤出不來（輸入框又叫了 ${calls - was} 次鍵盤）")
        settle(); pass(2200); if (writing() == null || edges.keys == 0.dp) throw Off("「$label」鍵盤又上來了，過一下游標自己不見了")
    }
    /** 鍵盤收起來以後，過幾毫秒 app 才放掉游標 */
    fun lets(label: String): Long {
        if (writing() == null) touch(node(label, 0, true).unclippedBounds().center, label); pass(2600); rise(0.dp, false); var n = 0; while (n < 90 && writing() != null) { t.mainClock.advanceTimeByFrame(); n++ }
        t.mainClock.autoAdvance = true; if (n == 90) throw Off("「$label」鍵盤收起來了，游標還留在格子裡"); return n * 16L
    }
    /** 裝著這一格、可以上下捲的那一塊 */
    private fun roll(label: String): SemanticsNode { var up: SemanticsNode? = node(label, 0, true).parent; while (up != null && !(up.config.contains(SemanticsActions.ScrollBy) && up.config.contains(SemanticsProperties.VerticalScrollAxisRange))) up = up.parent; return up ?: throw Off("「$label」那一頁不能捲") }
    /** 把這一格的下緣捲到離最上面 y 的地方 */
    private fun place(label: String, y: Float) { val by = roll(label).config[SemanticsActions.ScrollBy].action ?: return; t.runOnUiThread { by(0f, node(label, 0, true).unclippedBounds().bottom - y) }; t.waitForIdle() }
    /** 按鍵盤上的「完成」，或往下撥收起來。收之前才剛又點過那一格的，app 會多等一下才放掉游標（letGo） */
    fun hush() { t.runOnUiThread { edges = edges.copy(keys = 0.dp); if (goal != null) goal = 0.dp }; pass(400); if (writing() != null) pass(2600); if (writing() != null) throw Off("鍵盤收起來了，游標還留在格子裡") }
    /** 照片存起來（出錯的時候看） */
    /** 走到一半拍一張（java -Dpics=<資料夾>；沒寫就不拍） */
    /** 真的手機打開幾秒後，有新版會跳出來的那一句（Droid.kt 的 fresh） */
    fun fresh() = t.runOnUiThread { shell.say("有新版可以更新", "download", "去更新") {} }
    /** 跳出來的那句話沒有碰到這幾顆按鈕 */
    fun clear(said: String, vararg keys: String) { val a = node(said, 0, true).unclippedBounds(); for (k in keys) { val b = node(k, 0, true).unclippedBounds(); if (a.bottom > b.top && a.top < b.bottom) throw Off("跳出來的「$said」蓋住「$k」（${(a.top / K).toInt()}～${(a.bottom / K).toInt()} 和 ${(b.top / K).toInt()}～${(b.bottom / K).toInt()}）") } }
    fun pic(name: String) { System.getProperty("pics")?.let { pass(600); shot(File(it, "$name.png")) } }
    /** 這一頁從上往下拍 n 張，拍完回到最上面 */
    fun pics(name: String, n: Int, step: Int = 640) { if (System.getProperty("pics") == null) return; for (i in 1..n) { pic("$name-$i"); if (i < n) pan(step) }; pan(-step * n) }
    fun shot(f: File) { val im = t.captureToImage(); f.writeBytes(Image.makeFromBitmap(im.asSkiaBitmap()).encodeToData(EncodedImageFormat.PNG)!!.bytes) }
    fun check(ok: Boolean, what: String) { if (!ok) throw Off("$what。畫面上寫的：${all().joinToString("｜").take(900)}") }
    fun go(name: String, vararg p: Pair<String, Any?>) { t.runOnUiThread { shell.go(name, argsOf(*p)) }; until("「$name」沒有打開") { (shell.path.lastOrNull()?.name ?: shell.tab) == name } }
    fun back() { t.runOnUiThread { if (shell.path.isNotEmpty()) shell.back() }; t.waitForIdle() }
    /** 讓大腦停住不動，到 free() 為止：這中間畫面問它的全部要等（慢的手機、商品很多的時候就是這樣） */
    fun busy() { t.runOnUiThread { desk.jam(); shell.run("noteOpen", argsOf("id" to "")) }; if (!desk.held()) throw Off("大腦停不下來，這一趟測不到") }          // 這個動作什麼都不會改，只會讓大腦說一聲「資料變了」，說的時候就停在那裡
    fun free() = desk.free()
    /** 直接叫大腦做一件事（示範資料、換身分），不是畫面上按得到的 */
    fun act(name: String) { t.runOnUiThread { shell.run(name) }; t.waitForIdle() }
}
/** 要連的伺服器（tools/live.mjs）。沒寫就是示範資料；有寫就只走 WalkLive.kt 那幾趟，手機裡存的東西一趟接一趟留著 */
internal val SITE: String? = System.getProperty("site")
private val KEPT = HashMap<String, String>()
internal class Trip(val name: String, val run: Walker.() -> Unit)

@OptIn(ExperimentalTestApi::class) fun main(a: Array<String>) {
    val to = File(a[0]).also(File::mkdirs); val only = a.getOrNull(1)?.let(::Regex); Fonts.find = Desk()::font; registerPages(); canBlur = false; var bad = 0; val list = (if (SITE == null) TRIPS + MALLS else LIVES).filter { only == null || only.containsMatchIn(it.name) }.let { all -> val part = System.getProperty("part")?.split("/")?.map(String::toInt); if (part == null || SITE != null) all else all.filterIndexed { i, _ -> i % part[1] == part[0] - 1 } }          // part=2/3：分三組走，這是第二組
    for (x in list) { val t0 = System.nanoTime(); val why = trip(x, to); if (why != null) bad++; println("${if (why == null) "✓" else "✗"} ${x.name}（${(System.nanoTime() - t0) / 100_000_000 / 10.0} 秒）${why?.let { "：$it" } ?: ""}") }
    println(if (list.isEmpty()) "沒有這一趟" else if (bad == 0) "${list.size} 趟都走完了" else "$bad 趟走不完"); System.exit(if (bad == 0 && list.isNotEmpty()) 0 else 1)
}
@OptIn(ExperimentalTestApi::class) private fun trip(x: Trip, to: File): String? {
    val desk = if (SITE == null) Desk() else Desk(KEPT, SITE); var fault: Throwable? = null; var said: String? = null; val scope = CoroutineScope(Hand + SupervisorJob() + CoroutineExceptionHandler { _, e -> fault = e })
    try {
        runSkikoComposeUiTest(Size(W * K, H * K), Density(K), testTimeout = 5.minutes) {
            val shell = Shell(desk, scope, TABS.map { it.first }, SITE != null) { hear -> Brain(desk, SITE, true) { what, more -> desk.hush(); hear(what, more) } }; val pics = Pics(desk, shell::picture); val w = Walker(this, shell, desk)
            setContent { CompositionLocalProvider(LocalSoftwareKeyboardController provides w.board) { App(shell, pics, w.told(), still = System.getProperty("live") == null) } }
            try { x.run(w); fault?.let { throw it } } catch (e: Throwable) { said = (e as? Off)?.message ?: "$e\n${e.stackTrace.filter { "zoare" in it.className }.take(5).joinToString("\n")}"; try { w.shot(File(to, "✗${x.name}.png")) } catch (_: Throwable) {} }
            desk.free(); shell.brain.close()
        }
    } catch (e: Throwable) { if (said == null) said = "$e" }
    scope.cancel(); return said
}

// ---------- 走哪幾趟 ----------
internal fun Walker.login() { see("用 LINE 登入"); tap("用 LINE 登入"); see("找商品", secs = 20) }
private val NAMES = mapOf("p031" to "牛仔布蝴蝶結掛件", "p079" to "校車造型面紙套")
private fun Walker.add(id: String, times: Int) { go("product", "id" to id); until("換到「$id」那一頁") { all().any { NAMES.getValue(id) in it } }; pass(600); see("加入（"); repeat(times) { tap("多一組") }; tap("加入（"); see("已加入") }
internal val TRIPS = listOf(
    Trip("批發買到付款") {
        login(); go("product", "id" to "p031"); see("加入（3 件）"); tap("多一組"); see("加入（6 件）"); tap("加入（6 件）"); see("已加入 6 個"); tap("去看看"); see("還差 15 件", "湊單組 F7", "拿掉 牛仔布蝴蝶結掛件")
        tap("多一組"); see("還差 12 件", "NT$1,746"); tap("少一組"); see("還差 15 件", "NT$1,164")
        gone("去結帳"); tap("再挑 15 件"); see("找到 100 款"); check(shell.tab == "browse" && shell.path.isEmpty(), "還沒到門檻：這一顆要帶他去逛逛"); tap("購物車，1"); see("還差 15 件")
        tap("怎麼算"); see("要買多少才能下單？", "你現在"); tap("關閉"); gone("要買多少才能下單？")
        tap("出貨時才算"); see("運費怎麼算？", "國際運費舉例"); tap("關閉"); gone("運費怎麼算？")
        add("p079", 1); tap("購物車，2 樣"); see("可以下單", "合計・不含運費"); tap("去結帳"); see("取貨門市", "看每一樣")
        gone("史努比 校車造型面紙套"); tap("看每一樣"); see("史努比 校車造型面紙套"); type("收件人", ""); type("手機", "123"); tap("送出訂單"); see("還有 2 個欄位要補"); check(shell.path.last().name == "checkout", "欄位沒填好也送出去了")
        type("收件人", "王小美"); type("手機", "0912345678"); see("送出訂單後會看到付款連結"); check(!has("銀行轉帳"), "還看得到銀行轉帳"); type("備註（選填）", "麻煩包好一點"); tap("送出訂單"); see("收到了", "LINE Pay", "要付的金額", "打開付款頁")
        tap("複製金額"); check(desk.copied.last().all(Char::isDigit), "複製的金額不是數字：${desk.copied.last()}")
        type("後五碼，五個數字", "123"); tap("回報付款"); see("五"); check(!has("核對中"), "後五碼沒打完也回報了"); type("後五碼，五個數字", "12345"); tap("回報付款"); see("後五碼", "核對中"); see("付好了", "已付金額", secs = 30)          // 示範的店過幾秒就會確認收到
        tap("看訂單"); see("進度紀錄", "買了什麼", "有問題？用 LINE 問我們"); check(shell.path.last().name == "order", "沒有到訂單頁")
    },
    // 鍵盤升上來，正在打字的那一格一定要看得到：不管它原本在哪、手機快還是慢（鍵盤分幾格升上來）
    Trip("打字的格子不會被鍵盤蓋住") {
        login(); add("p079", 2); go("checkout", "line" to "jp"); see("取貨門市"); var bad = 0
        for (k in listOf(0.72f, 0.78f)) for (f in listOf("收件人", "手機", "7-11 取貨門市", "備註（選填）")) for (n in listOf(1, 4, 13)) { STEPS = n; try { sink(f, k); hush() } catch (e: Off) { if (bad++ < 12) println("   ✗ $k、分 $n 格：${e.message?.take(90)}"); hush() } }
        for (cut in listOf(4f, 22f)) for (f in listOf("手機", "7-11 取貨門市", "備註（選填）")) for (n in listOf(1, 13)) { STEPS = n; try { slip(f, cut); hush() } catch (e: Off) { if (bad++ < 12) println("   ✗ 切到 $cut、分 $n 格：${e.message?.take(90)}"); hush() } }
        STEPS = null; check(bad == 0, "36 次裡面有 $bad 次被擋住")
    },
    Trip("鍵盤收起來馬上再點同一格") {
        login(); add("p079", 2); go("checkout", "line" to "jp"); see("取貨門市")
        for (f in listOf("7-11 取貨門市", "收件人")) { for (ms in listOf(0L, 120L, 240L, 400L)) again(f, ms); val last = lets(f); for (ms in listOf(48L, 32L, 16L, 0L)) again(f, last - ms); for (h in listOf(150, 300)) again(f, 0, high = h); again(f, 120, slow = 2000); hush() }          // last：剛好在 app 要放掉游標的那一刻點的。最後真的收起來：游標一樣要放掉
    },
    Trip("鍵盤的動畫卡住") { login(); add("p079", 2); go("checkout", "line" to "jp"); see("取貨門市"); for (f in listOf("7-11 取貨門市", "手機")) { jam(f, "送出訂單"); sink(f, 0.78f); hush() } },
    // 按得比大腦回得快：加的要是手指最後按到的數量；兩款接著按，先按的那一款不能不見
    Trip("手機很忙的時候連按") {
        login(); go("product", "id" to "p031"); see("加入（3 件）"); busy(); tap("多一組"); tap("多一組"); check(has("加入（3 件）"), "大腦沒有停住，這一趟測不到"); tap("加入（3 件）"); free(); see("已加入 9 個", secs = 20)
        go("dproduct", "id" to "d02"); see("先選款式和數量"); busy(); tap("多一個 吉伊卡哇"); tap("多一個 小八貓"); tap("多一個 小八貓"); check(has("先選款式和數量"), "大腦沒有停住，這一趟測不到"); free(); see("加入代購（2 件）", secs = 20)          // 每款限 1 個：多按的那一下會收回來
        // 很快連按兩下「加入」，只放一次
        go("dproduct", "id" to "d05"); see("加入代購（1 件）"); busy(); tap("加入代購（1 件）"); tap("加入代購（1 件）"); free(); see("已加入代購 1 個", secs = 20); tap("去看看"); see("1 樣・1 件")
        go("wproduct", "id" to "w01"); tap("藍・S，加 1 件"); tap("藍・S，已選 1 件"); see("加入（2 件）"); busy(); tap("加入（2 件）"); tap("加入（2 件）"); free(); see("已加入 2 件", secs = 20); tap("去看看"); see("1 樣・2 件")
    },
    Trip("購物車拿掉") {
        login(); add("p031", 0); add("p079", 0); go("home"); back(); tap("購物車"); see("2 樣"); see("拿掉 牛仔布蝴蝶結掛件", "拿掉 史努比 校車造型面紙套"); tap("拿掉 牛仔布蝴蝶結掛件"); see("1 樣・12 件"); gone("拿掉 牛仔布蝴蝶結掛件"); gone("湊單組 F7"); tap("拿掉 史努比 校車造型面紙套"); see("購物車還是空的", "大家最近在買"); tap("看我的訂單"); see("訂單查詢", "待付款")
    },
    Trip("代購要先同意") {
        login(); go("dproduct", "id" to "d02"); see("先選款式和數量"); tap("多一個 吉伊卡哇"); see("加入代購（1 件）", "運費到貨後再補"); tap("多一個 吉伊卡哇"); see("這一款最多選 1 個"); check(has("加入代購（1 件）"), "限購 1 個還加得上去")
        tap("多一個 小八貓"); see("加入代購（2 件）", "2 個 × NT$71"); tap("少一個 小八貓"); see("加入代購（1 件）"); tap("加入代購（1 件）"); see("已加入代購 1 個"); check(desk.copied.isEmpty(), "沒按複製卻複製了東西"); tap("去看看"); see("Pocket 白雪公主系列 絨毛吊飾", "代購沒有門檻", "NT$71")
        tap("去結帳"); see("下單前先看", "取貨門市"); tap("送出訂單"); see("看過注意事項之後打個勾"); check(shell.path.last().name == "checkout", "還沒打勾就送出去了"); tap("我看過了，同意以上注意事項"); tap("送出訂單"); see("收到了")
        tap("關閉，回購物車"); see("購物車還是空的"); tap("看我的訂單"); see("各國代購・1 樣 1 件")
    },
    // 一個尺寸、好幾個顏色的：一列一個顏色直接加減。還沒滿 2 件，那顆按鈕是帶他去選，不會加進車裡
    Trip("女裝混顏色") {
        login(); go("wproduct", "id" to "w09"); see("先選顏色", "每款 2 件起，可以混顏色", "NT$2,320"); tap("先選顏色"); pass(1200); check(shell.path.last().name == "wproduct" && shell.badges["cart"] != 1, "還沒選就加進去了")
        tap("多一件 軍綠・F"); see("還差 1 件", "已選 1 件"); tap("還差 1 件"); pass(1200); check(!has("已加入"), "只有 1 件也加進去了")
        tap("多一件 本白・F"); see("加入（2 件）", "已選 2 件", "NT$4,640"); tap("多一件 本白・F"); see("加入（3 件）"); tap("少一件 本白・F"); see("加入（2 件）"); tap("加入（2 件）"); see("已加入 2 件"); tap("去看看"); see("可以下單", "NT$4,640"); check(whole().any { "本白" in it } && whole().any { "軍綠" in it }, "兩個顏色少了一個")
        tap("去結帳"); see("取貨門市"); tap("送出訂單"); see("收到了", "NT$4,640")
    },
    // 顏色 × 尺寸的表：按一下加 1 件，下面多一列可以減。車裡只剩 1 件的，那顆按鈕帶他回去補
    Trip("女裝點表格") {
        login(); go("wproduct", "id" to "w01"); see("先選顏色和尺寸"); tap("藍・S，加 1 件"); see("還差 1 件"); tap("黑・M，加 1 件"); see("加入（2 件）"); tap("黑・M，已選 1 件"); see("加入（3 件）", "NT$3,030"); pic("選好了"); tap("少一件 藍・S"); see("加入（2 件）", "藍・S，加 1 件"); gone("少一件 藍・S")
        tap("加入（2 件）"); see("已加入 2 件"); tap("去看看"); see("黑・M・NT$1,010／件", "可以下單"); tap("少一件 冬季加絨高腰喇叭牛仔褲"); see("還有 1 款沒滿 2 件"); tap("補到 2 件"); until("沒有帶他回去補") { shell.path.lastOrNull()?.name == "wproduct" }; see("先選顏色和尺寸")
    },
    Trip("三區分開結帳") {
        login(); add("p031", 0); go("wproduct", "id" to "w09"); see("先選顏色"); repeat(2) { tap("多一件 軍綠・F") }; see("加入（2 件）"); tap("加入（2 件）"); see("已加入 2 件"); tap("去看看"); see("女裝批發", "IP批發", "NT$4,640"); tap("IP批發"); see("湊單組 F7", "還差 18 件"); check(!has("NT$4,640"), "女裝的錢算進批發了")
    },
    Trip("逛逛找東西") {
        login(); tap("逛逛"); see("找到 100 款"); type("搜尋商品", "史努比"); gone("找到 100 款"); see("史努比 校車造型面紙套"); type("搜尋商品", "沒有這個東西"); see("找到 0 款", "找不到", "大家常找", "許願"); tap("看全部商品"); until("按了看全部商品，商品沒有回來") { !has("找不到") && has("牛仔布蝴蝶結掛件") }; type("搜尋商品", "沒有這個東西"); see("找不到"); tap("清除搜尋"); until("清掉打的字，商品沒有回來") { !has("找不到") && has("牛仔布蝴蝶結掛件") }; hush(); tap("逛逛"); see("找到 100 款")
        fun first() = whole().first { it.startsWith("NT$") && "VIP 價" in it }.drop(3).substringBefore("，").replace(",", "").toInt()
        val was = first(); tap("怎麼排：熱賣"); see("要怎麼排"); tap("價格低到高"); gone("要怎麼排"); until("排了價格，第一個沒有比較便宜") { first() < was }
        // 分類按一下、再按一下就拿掉
        tap("吉伊卡哇"); see("找到 11 款"); tap("吉伊卡哇"); see("找到 100 款")
    },
    // 篩選：選了馬上算出還有幾款；關掉以後選了什麼寫在上面，按一下就拿掉。三區各記各的條件
    Trip("篩選、換一區") {
        login(); tap("逛逛"); see("找到 100 款"); tap("篩選"); see("哪一種東西", "從哪裡出貨", "看 100 款"); tap("絨毛娃娃"); see("看 33 款"); tap("韓國"); until("選了兩個條件，款數沒有變少") { !has("看 33 款") && whole().any { it.startsWith("看 ") } }
        val n = whole().first { it.startsWith("看 ") }.filter(Char::isDigit).toInt(); tap("看 $n 款"); gone("哪一種東西"); see("找到 $n 款", "不要只看「絨毛娃娃」", "全部拿掉", "篩選，已經選了 2 個"); tap("不要只看「韓國出貨」"); see("找到 33 款")
        tap("女裝批發"); see("全部女裝", "找到 19 款"); tap("褲裝"); see("找到 3 款"); tap("各國代購"); see("找到 5 款"); tap("女裝批發"); see("找到 3 款"); tap("IP批發"); see("找到 33 款"); tap("不要只看「絨毛娃娃」"); see("找到 100 款"); check(!has("不要只看"), "條件都拿掉了，那一排還在")
        // 滑到最下面：小貓那一塊可以許願；再按一次「逛逛」回到最上面
        tap("女裝批發"); see("找到 3 款"); sweep(); see("想要的？"); check("找到 3 款" !in all(), "沒有滑到最下面"); tap("逛逛"); until("再按一次逛逛，沒有回到最上面") { "找到 3 款" in all() }; sweep(); tap("許願"); see("哪一區的商品？")
    },
    Trip("首頁換區") {
        // 封面：點小圖換一個、往旁邊滑換下一個、加進購物車、點商品進去看
        login(); see("找商品、IP", "三麗鷗 貓咪套裝美樂蒂 13cm 玩偶（韓國正版），NT$207，看商品", "加入 1 個", "新品 8 款"); tap("史努比 寶特瓶套 600ml 校車"); see("史努比 寶特瓶套 600ml 校車，NT$252，看商品", "加入 36 個"); pass(900); gone("貓咪套裝美樂蒂 13cm"); tap("加入 36 個"); see("已加入 36 個"); until("分頁列上的數字沒有變成 1") { shell.badges["cart"] == 1 }
        pass(4000); drag("NT$252，看商品", 0.9f, 0.1f); see("NT$207，看商品"); pass(900); drag("NT$207，看商品", 0.45f, 0.55f); pass(900); check(has("貓咪套裝美樂蒂 13cm"), "只拖一點點就換掉了"); tap("NT$207，看商品"); until("點封面的商品，沒有打開") { shell.path.lastOrNull()?.name == "product" }; back(); see("找商品、IP")
        // 往下：訂單、湊單、找 IP、拍賣、排行、第一次來，最後是小貓
        reach("找 IP"); see("史努比", "全部 100 款"); tap("酷洛米"); see("找到 9 款"); tap("首頁"); reach("跳樓大拍賣"); see("進去挑"); tap("進去挑"); see("找到 6 款"); tap("首頁"); reach("第一次來？"); see("看圖解"); val words = sweep(); check(words.any { "找不到" in it }, "最下面沒有小貓那一塊")
        tap("首頁"); until("再按一次首頁，沒有回到最上面") { "NT$207，看商品" in all().joinToString() }
    },
    Trip("首頁：女裝、代購") {
        login(); // 女裝：換一種款式、瀏覽全部、沒標價的
        tap("女裝批發"); see("找衣服、款式", "選款式"); reach("可混色、混尺寸"); reach("短版"); tap("褲裝"); reach("褲裝全部 3 款"); check(!has("瀏覽全部 19 款"), "換了款式，下面還是全部的"); tap("褲裝全部 3 款"); see("找到 3 款"); tap("首頁"); see("褲裝全部 3 款"); reach("私訊報價"); tap("還有 3 款沒標價"); see("找到 3 款"); tap("首頁")
        // 代購：費用怎麼算會捲到下面，兩種買法可以換；再換回 IP，剛剛加的還在
        tap("各國代購"); see("找商品、品牌", "看商品"); reach("費用怎麼算"); tap("費用怎麼算"); see("兩種買法", "已含在內"); tap("我自己買"); gone("已含在內"); reach("想要的？"); tap("許願"); see("哪一區的商品？"); check(on("各國代購"), "從代購的小貓進來，許願沒有先選好代購"); back(); tap("IP批發"); see("找商品、IP", "NT$207，看商品"); 
    },
    Trip("付運費") {
        login(); go("orders"); see("有 3 張單等你處理"); tap("付運費"); see("到台灣了"); tap("付運費"); see("運費金額"); check(has("照我們通知的金額填"), "沒有說明金額怎麼填")
        tap("開運費單，去付款"); check(shell.path.size == 2, "還沒打勾就開了運費單"); tap("我看過了，同意以上說明"); type("運費金額", "0"); tap("開運費單，去付款"); see("運費金額")
        type("運費金額", "438"); see("LINE Pay"); tap("開運費單，去付款"); see("等你付運費", "收款方", "填 LINE Pay 交易號碼最後 5 個數字"); type("後五碼，五個數字", "54321"); tap("回報付款"); see("核對中"); back(); see("到台灣了"); check(!has("運費金額"), "開好運費單，面板沒有收起來")
    },
    Trip("選寄法") {
        login(); go("orders"); see("等你選寄法"); tap("選寄法"); see("先到的要先寄嗎？"); tap("先寄"); see("會先寄出"); tap("等齊再寄"); gone("會先寄出"); back();
    },
    Trip("取消訂單") {
        login(); go("orders"); see("待付款"); tap("去付款"); see("等你付款"); tap("取消這張訂單"); see("還沒付款的訂單可以自己取消"); tap("先留著"); gone("先留著"); check(has("等你付款"), "按了先留著，單卻不見了")
        tap("取消這張訂單"); see("先留著"); tap("取消訂單"); gone("先留著"); see("已取消", "這張訂單取消了"); check(!has("取消這張訂單"), "取消了還能再取消一次")
    },
    Trip("按住一直加") {
        login(); go("product", "id" to "p031"); see("加入（3 件）"); hold("多一組", 1600); val n = whole().first { it.startsWith("加入（") }.filter(Char::isDigit).toInt(); check(n >= 12 && n % 3 == 0, "按住不放只加到 $n 件"); Thread.sleep(300); pass(1500); see("加入（$n 件）")
    },
    Trip("湊單進度") {
        login(); tap("我的"); see("湊單狀況", "湊單組 E3"); tap("看每一組"); see("日本廠商要整批訂", "你的單在這幾組", "其他湊單組", "少量叫貨"); tap("湊單組 E3"); see("湊單中 91%・湊滿後約 2–3 週", "湊滿約 NT$30,000", "寶可夢 全明星系列 耿鬼"); tap("寶可夢 全明星系列 耿鬼"); until("沒有打開商品") { shell.path.lastOrNull()?.name == "product" }; gone("關閉")
        back(); see("其他湊單組"); tap("湊單組 H8"); see("72%", "史努比 盲盒方形收納包 史努比＆貝兒"); check(!has("其他湊單組"), "面板打開了，旁白還念得到後面那一頁"); tap("關閉"); gone("72%", 5); see("其他湊單組")
    },
    Trip("會員方案") {
        login(); tap("我的"); tap("會員方案"); see("你現在是一般會員。", "每個月買幾件", "NT$1,500"); drag("每個月買幾件", 0.31f, 0.62f); gone("NT$1,500"); see("NT$1,000", "VIP")
        tap("一般會員・續約一個月"); see("一般會員", "NT$100"); tap("包月"); see("一般會員＋素材包", "NT$499"); tap("加入購物車"); see("已在購物車", "去購物車結帳"); tap("去購物車結帳"); until("沒有到購物車") { shell.tab == "cart" }; see("一般會員", "素材包")
    },
    Trip("許願") {
        login(); go("wish"); see("哪一區的商品？", "例如 30"); tap("送出許願"); see("請填大概想批幾個"); check(shell.path.last().name == "wish", "沒填好就送出去了"); tap("各國代購"); see("想從哪一國買？", "大概想買幾個？"); tap("韓國"); tap("5 個"); gone("請填大概想批幾個"); tap("這個月內"); type("想要什麼商品？", "韓國 便利商店 限定小熊"); tap("送出許願"); see("我的許願（4）", "韓國 便利商店 限定小熊", "大概 5 個・這個月內訂")
        tap("拿掉"); see("拿掉這個許願？"); tap("留著"); gone("拿掉這個許願？"); see("韓國 便利商店 限定小熊"); tap("拿掉"); see("拿掉這個許願？"); tap("拿掉", -1); gone("韓國 便利商店 限定小熊"); see("我的許願（3）"); tap("再許一個願"); see("例如 30"); check(!has("韓國 便利商店 限定小熊"), "上一次打的字還在")
    },
    Trip("怎麼買") {
        login(); go("help"); see("買一次東西，會經過四步", "選商品"); tap("各國代購"); see("先付第一筆"); tap("運費"); see("運費到貨才知道"); tap("5"); see("NT$1,538"); tap("4"); see("NT$1,638"); tap("找我們"); see("還是不確定？直接問"); tap("會員"); see("你現在")
    },
    Trip("換顏色") {
        login(); tap("我的"); see("現在是 番茄紅"); val was = shell.theme.id; tap("檸檬黃"); see("現在是 檸檬黃"); check(shell.theme.id != was, "顏色沒有換"); tap("自己調"); see("左右滑選顏色"); drag("顏色", 0.2f, 0.7f); until("自己調的顏色沒有換上去") { shell.theme.id.startsWith("c:") }; val mine = shell.theme.id; tap("沉穩"); until("濃淡沒有換") { shell.theme.id != mine && shell.theme.id.endsWith("deep") }; tap("番茄紅"); see("現在是 番茄紅")
    },
    Trip("登入方式") {
        login(); tap("我的"); tap("登入方式"); see("主要的登入方式", "加上 Apple", "加上 Google"); tap("加上 Apple"); gone("主要的登入方式"); see("示範：正式版會去 Apple 登入"); pass(4000); gone("示範：正式版會去 Apple 登入"); tap("登入方式"); see("主要的登入方式", "拿掉 Apple"); tap("拿掉 Apple"); see("拿掉 Apple？", "會是另一個新的帳號"); tap("先不要"); see("加上 Google"); tap("拿掉 Apple"); see("先不要"); tap("拿掉", -1); gone("主要的登入方式"); see("Apple"); pass(5000); tap("登入方式"); see("加上 Apple"); check(!has("拿掉 Apple"), "拿掉了還在")
    },
    Trip("分頁上的數字") {
        // 用 Google 登入的客人收不到 LINE：有還沒看的通知，「我的」上面寫幾則；進去看過就不見。逛到別頁再回來，那幾則還在
        tap("用 Google 登入"); see("以前用 LINE 買過嗎？", secs = 20); tap("沒有，直接逛"); gone("以前用 LINE 買過嗎？"); tap("我的，3"); see("訂單到台灣了", "你許願的商品找到了", "訂單寄出了"); gone("我的，3"); tap("首頁"); see("找商品"); tap("我的"); see("訂單到台灣了")
    },
    Trip("刪除帳號") {
        login(); tap("我的"); tap("刪除帳號"); see("正式版會永久刪除你的帳號和資料"); tap("先不要"); gone("正式版會永久刪除你的帳號和資料"); check(shell.stage == Shell.Stage.Inside, "按了先不要，卻登出了"); tap("刪除帳號"); see("正式版會永久刪除你的帳號和資料"); tap("刪除帳號", -1); see("再按一次，確定刪除"); check(shell.stage == Shell.Stage.Inside, "只按一次就刪掉了"); tap("再按一次，確定刪除"); see("用 LINE 登入", secs = 20)
    },
    Trip("換身分、重設、看封面") {
        login(); tap("我的"); see("切換身分"); tap("VIP", -1); see("現在用「VIP」看", "已切換成VIP"); tap("重設示範資料"); see("重設示範資料？"); tap("重設"); see("已重設", "現在用「一般會員」看"); tap("看還沒登入的封面"); see("用 LINE 登入")
        // 有新版的那句話會在登入頁跳出來：停在登入那張卡上面，三顆按鈕都按得到
        pass(3000); fresh(); see("有新版可以更新"); pass(900); clear("去更新", "用 LINE 登入", "用 Google 登入", "用 Apple 登入"); pic("login-said")
    },
)
