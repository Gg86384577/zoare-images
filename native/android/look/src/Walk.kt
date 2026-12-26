package tw.zoare.mall

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.asSkiaBitmap
import androidx.compose.ui.semantics.*
import androidx.compose.ui.test.*
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import java.io.File
import javax.swing.SwingUtilities
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.*
import org.jetbrains.skia.EncodedImageFormat
import org.jetbrains.skia.Image
import tw.zoare.mall.brain.*

// 自己點畫面：真的按按鈕、打字、往下捲，從頭買到付款，每一步看畫面上寫的對不對。
//   java @look/build/walk.txt <出錯的時候畫面存哪> [只跑名字裡有這個的（正規表示式）]

class Off(text: String) : Exception(text)
/** 畫面的那一條執行緒（安卓的主執行緒也是這樣一件一件排） */
private object Hand : CoroutineDispatcher() { override fun dispatch(context: CoroutineContext, block: Runnable) = SwingUtilities.invokeLater(block); override fun isDispatchNeeded(context: CoroutineContext) = !SwingUtilities.isEventDispatchThread() }

/** 一個人拿著手機：看、按、打字 */
@OptIn(ExperimentalTestApi::class) internal class Walker(val t: SkikoComposeUiTest, val shell: Shell, val desk: Desk) {
    private fun words(n: SemanticsNode): List<String> = (n.config.getOrNull(SemanticsProperties.ContentDescription) ?: emptyList()) + (n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList()) + listOfNotNull(n.config.getOrNull(SemanticsProperties.EditableText)?.text)
    private fun box(n: SemanticsNode) = n.boundsInRoot
    /** 畫面上（含要往下捲才看得到的）寫著 s 的：愈剛好的排愈前面 */
    private fun find(s: String, live: Boolean = false): List<SemanticsNode> = t.onAllNodes(SemanticsMatcher(s) { n -> n.layoutInfo.isPlaced && words(n).any { s in it } && (!live || n.config.contains(SemanticsActions.OnClick) || n.config.contains(SemanticsActions.SetText)) }).fetchSemanticsNodes(false).sortedBy { n -> words(n).filter { s in it }.minOf { it.length } }
    /** 目前看得到的字，由上往下 */
    fun all(): List<String> = t.onAllNodes(SemanticsMatcher("字") { it.layoutInfo.isPlaced && words(it).isNotEmpty() }).fetchSemanticsNodes(false).filter { box(it).height > 0 }.sortedBy { box(it).top }.flatMap(::words)
    /** 整頁的字，還沒捲到的也算 */
    fun whole(): List<String> = t.onAllNodes(SemanticsMatcher("字") { it.layoutInfo.isPlaced && words(it).isNotEmpty() }).fetchSemanticsNodes(false).sortedBy { it.positionInRoot.y }.flatMap(::words)
    fun has(s: String) = find(s).isNotEmpty()
    private fun wait(what: String, secs: Int, ok: () -> Boolean) { val end = System.nanoTime() + secs * 1_000_000_000L; while (true) { t.waitForIdle(); if (ok()) return; if (System.nanoTime() > end) throw Off("$what（等了 $secs 秒）。畫面上寫的：${all().joinToString("｜").take(900)}"); t.mainClock.advanceTimeByFrame(); Thread.sleep(8) } }
    fun see(vararg s: String, secs: Int = 10) { for (x in s) wait("看不到「$x」", secs) { has(x) } }
    fun gone(s: String, secs: Int = 10) = wait("「$s」還在", secs) { !has(s) }
    fun until(what: String, secs: Int = 10, ok: () -> Boolean) = wait(what, secs, ok)
    /** 捲到手指按得到的地方 */
    private fun bring(n: SemanticsNode) {
        var up: SemanticsNode? = n.parent; while (up != null && !up.config.contains(SemanticsActions.ScrollBy)) up = up.parent
        val by = up?.config?.getOrNull(SemanticsActions.ScrollBy)?.action ?: return; val tall = up.config.contains(SemanticsProperties.VerticalScrollAxisRange); val b = n.unclippedBounds(); val area = box(up)
        if (tall) { val off = b.center.y - (area.top + area.height * 0.45f); if (b.top < 130 * K || b.bottom > H * K - 200 * K) t.runOnUiThread { by(0f, off) } } else if (b.left < area.left + 8 || b.right > area.right - 8) t.runOnUiThread { by(b.center.x - area.center.x, 0f) }
        t.waitForIdle()
    }
    private fun SemanticsNode.unclippedBounds() = Rect(positionInRoot, Size(size.width.toFloat(), size.height.toFloat()))
    private fun node(s: String, nth: Int, live: Boolean): SemanticsNode { wait("看不到可以按的「$s」", 10) { find(s, live).size > nth }; return find(s, live)[nth] }
    /** 按下去：真的一根手指碰那個位置（被別的東西蓋住就會按到別的） */
    fun tap(s: String, nth: Int = 0) { bring(node(s, nth, true)); val b = node(s, nth, true).unclippedBounds(); touch(b.center) }
    private fun touch(at: Offset) { t.onAllNodes(isRoot()).onFirst().performTouchInput { click(at) }; t.waitForIdle() }
    fun type(label: String, text: String, nth: Int = 0) { bring(node(label, nth, true)); val n = node(label, nth, true); val set = n.config.getOrNull(SemanticsActions.SetText)?.action ?: throw Off("「$label」不是可以打字的"); touch(n.unclippedBounds().center); t.runOnUiThread { set(androidx.compose.ui.text.AnnotatedString(text)) }; t.waitForIdle() }
    /** 照片存起來（出錯的時候看） */
    fun shot(f: File) { val im = t.captureToImage(); f.writeBytes(Image.makeFromBitmap(im.asSkiaBitmap()).encodeToData(EncodedImageFormat.PNG)!!.bytes) }
    fun check(ok: Boolean, what: String) { if (!ok) throw Off("$what。畫面上寫的：${all().joinToString("｜").take(900)}") }
    fun go(name: String, vararg p: Pair<String, Any?>) { t.runOnUiThread { shell.go(name, argsOf(*p)) }; until("「$name」沒有打開") { (shell.path.lastOrNull()?.name ?: shell.tab) == name } }
    fun back() { t.runOnUiThread { if (shell.path.isNotEmpty()) shell.back() }; t.waitForIdle() }
}
internal class Trip(val name: String, val run: Walker.() -> Unit)

@OptIn(ExperimentalTestApi::class) fun main(a: Array<String>) {
    val to = File(a[0]).also(File::mkdirs); val only = a.getOrNull(1)?.let(::Regex); Fonts.find = Desk()::font; registerPages(); canBlur = false; var bad = 0; val list = TRIPS.filter { only == null || only.containsMatchIn(it.name) }
    for (x in list) { val t0 = System.nanoTime(); val why = trip(x, to); if (why != null) bad++; println("${if (why == null) "✓" else "✗"} ${x.name}（${(System.nanoTime() - t0) / 100_000_000 / 10.0} 秒）${why?.let { "：$it" } ?: ""}") }
    println(if (list.isEmpty()) "沒有這一趟" else if (bad == 0) "${list.size} 趟都走完了" else "$bad 趟走不完"); System.exit(if (bad == 0 && list.isNotEmpty()) 0 else 1)
}
@OptIn(ExperimentalTestApi::class) private fun trip(x: Trip, to: File): String? {
    val desk = Desk(); var fault: Throwable? = null; var said: String? = null; val scope = CoroutineScope(Hand + SupervisorJob() + CoroutineExceptionHandler { _, e -> fault = e })
    try {
        runSkikoComposeUiTest(Size(W * K, H * K), Density(K)) {
            val shell = Shell(desk, scope, TABS.map { it.first }, false) { hear -> Brain(desk, null, true, hear) }; val pics = Pics(desk, shell::picture); val w = Walker(this, shell, desk)
            setContent { CompositionLocalProvider { App(shell, pics, Edges(47.dp, 24.dp), still = true) } }
            try { x.run(w); fault?.let { throw it } } catch (e: Throwable) { said = (e as? Off)?.message ?: "$e\n${e.stackTrace.filter { "zoare" in it.className }.take(5).joinToString("\n")}"; try { w.shot(File(to, "✗${x.name}.png")) } catch (_: Throwable) {} }
            shell.brain.close()
        }
    } catch (e: Throwable) { if (said == null) said = "$e" }
    scope.cancel(); return said
}

// ---------- 走哪幾趟 ----------
private fun Walker.login() { see("用 LINE 登入"); tap("用 LINE 登入"); see("找商品", secs = 20) }
private fun Walker.add(id: String, times: Int) { go("product", "id" to id); see("加入（"); repeat(times) { tap("多一組") }; tap("加入（"); see("已加入") }
internal val TRIPS = listOf(
    Trip("批發買到付款") {
        login(); go("product", "id" to "p031"); see("加入（3 件）"); tap("多一組"); see("加入（6 件）"); tap("加入（6 件）"); see("已加入 6 個"); tap("去看看"); see("還差 15 件", "湊單組 F7", "拿掉 牛仔布蝴蝶結掛件")
        tap("多一組"); see("還差 12 件", "NT$1,746"); tap("少一組"); see("還差 15 件", "NT$1,164")
        tap("去結帳"); see("還差 15 件才能下單"); check(shell.path.isEmpty(), "件數不夠也進了結帳")
        tap("怎麼算"); see("要買多少才能下單？", "你現在"); tap("關閉"); gone("要買多少才能下單？")
        tap("出貨時才算"); see("運費怎麼算？", "國際運費舉例"); tap("關閉"); gone("運費怎麼算？")
        add("p079", 1); tap("購物車，2 樣"); see("可以下單", "合計・不含運費"); tap("去結帳"); see("取貨門市", "看每一樣")
        tap("看每一樣"); see("收起來", "史努比 校車造型面紙套"); type("收件人", ""); type("手機", "123"); tap("送出訂單"); see("還有 2 個欄位要補"); check(shell.path.last().name == "checkout", "欄位沒填好也送出去了")
        type("收件人", "王小美"); type("手機", "0912345678"); tap("LINE Pay"); tap("銀行轉帳"); type("備註（選填）", "麻煩包好一點"); tap("送出訂單"); see("收到了", "銀行轉帳", "要付的金額")
        tap("複製帳號"); check(desk.copied.last().any(Char::isDigit), "帳號沒有複製到"); tap("複製金額"); check(desk.copied.last().all(Char::isDigit), "複製的金額不是數字：${desk.copied.last()}")
        type("帳號後五碼", "123"); tap("回報匯款"); see("五"); check(!has("核對中"), "後五碼沒打完也回報了"); type("帳號後五碼", "12345"); tap("回報匯款"); see("後五碼", "核對中")
        tap("看訂單"); see("進度紀錄", "買了什麼", "有問題？用 LINE 問我們"); check(shell.path.last().name == "order", "沒有到訂單頁")
    },
    Trip("購物車拿掉") {
        login(); add("p031", 0); add("p079", 0); go("home"); back(); tap("購物車"); see("2 樣"); see("拿掉 牛仔布蝴蝶結掛件", "拿掉 史努比 校車造型面紙套"); tap("拿掉 牛仔布蝴蝶結掛件"); gone("拿掉 牛仔布蝴蝶結掛件"); tap("拿掉 史努比 校車造型面紙套"); see("購物車還是空的", "大家最近在買"); tap("看我的訂單"); see("訂單查詢", "待付款")
    },
    Trip("代購要先同意") {
        login(); go("dproduct", "id" to "d02"); see("先選款式和數量", "運費到貨秤重後另外補"); tap("多一個 吉伊卡哇"); see("加入代購（1 件）"); tap("多一個 吉伊卡哇"); see("這一款最多選 1 個"); check(has("加入代購（1 件）"), "限購 1 個還加得上去")
        tap("多一個 小八貓"); see("加入代購（2 件）", "2 個 × NT$71"); tap("少一個 小八貓"); see("加入代購（1 件）"); tap("加入代購（1 件）"); see("已加入代購 1 個"); check(desk.copied.isEmpty(), "沒按複製卻複製了東西"); tap("去看看"); see("Pocket 白雪公主系列 絨毛吊飾", "代購沒有門檻", "NT$71")
        tap("去結帳"); see("下單前先看", "取貨門市"); tap("送出訂單"); see("看過注意事項之後打個勾"); check(shell.path.last().name == "checkout", "還沒打勾就送出去了"); tap("我看過了，同意以上注意事項"); tap("送出訂單"); see("收到了")
        tap("關閉，回購物車"); see("購物車還是空的"); tap("看我的訂單"); see("各國代購・1 樣 1 件")
    },
    Trip("女裝混顏色") {
        login(); go("wproduct", "id" to "w09"); see("先選顏色和尺寸"); check(whole().count { it == "先選顏色和尺寸" } <= 2, "同一句話出現太多次"); tap("軍綠"); see("加 1 件：軍綠・F", "先加 1 件"); tap("加 1 件：軍綠・F"); see("還差 1 件（每款 2 件起）", "加入（1 件）")
        tap("本白"); tap("加 1 件：本白・F"); see("加入（2 件）", "2 件 × NT$2,320"); tap("多一件 本白"); see("加入（3 件）"); tap("少一件 本白"); see("加入（2 件）"); tap("加入（2 件）"); see("已加入 2 件"); tap("去看看"); see("可以下單", "NT$4,640"); check(whole().any { "本白" in it } && whole().any { "軍綠" in it }, "兩個顏色少了一個")
        tap("去結帳"); see("取貨門市"); tap("送出訂單"); see("收到了", "NT$4,640")
    },
    Trip("三區分開結帳") {
        login(); add("p031", 0); go("wproduct", "id" to "w09"); see("先選顏色和尺寸"); tap("軍綠"); repeat(2) { tap("加 1 件：軍綠・F") }; see("加入（2 件）"); tap("加入（2 件）"); see("已加入 2 件"); tap("去看看"); see("女裝批發", "IP批發", "NT$4,640"); tap("IP批發"); see("湊單組 F7", "還差 18 件"); check(!has("NT$4,640"), "女裝的錢算進批發了")
    },
    Trip("逛逛找東西") {
        login(); tap("逛逛"); see("找到 96 款"); type("搜尋商品、角色，例如 吉伊卡哇", "史努比"); gone("找到 96 款"); see("史努比 校車造型面紙套"); type("搜尋商品、角色，例如 吉伊卡哇", "沒有這個東西"); see("找到 0 款", "許願這個商品"); tap("清除搜尋"); see("找到 96 款")
        fun first() = whole().first { it.startsWith("NT$") && "VIP 價" in it }.drop(3).substringBefore("，").replace(",", "").toInt()
        val was = first(); tap("熱賣"); see("要怎麼排"); tap("價格低到高"); gone("要怎麼排"); until("排了價格，第一個沒有比較便宜") { first() < was }
        tap("現貨"); gone("找到 96 款"); val n = whole().first { it.startsWith("找到") }; tap("現貨"); see("找到 96 款"); check(n != "找到 96 款", "按了現貨沒有變少"); tap("大小"); see("關閉"); println(all().joinToString("｜"))
    },
    Trip("首頁換區") {
        login(); tap("女裝批發"); see("全部 19", "有標價 16"); tap("私訊報價 3"); see("大毛領寬版羽絨"); gone("NT$2,320"); tap("各國代購"); see("開放中", "只收代購費"); tap("IP批發"); see("最快結單"); tap("加入 3 個"); see("已加入 3 個"); until("分頁列上的數字沒有變成 1") { shell.badges["cart"] == 1 }
    },
    Trip("付運費") {
        login(); go("orders"); see("有 3 張單等你處理"); tap("付運費"); see("到台灣了"); tap("付運費"); see("運費金額（元）"); check(has("照我們通知的金額填"), "沒有說明金額怎麼填")
        tap("開運費單，去付款"); check(shell.path.size == 2, "還沒打勾就開了運費單"); tap("我看過了，同意以上說明"); type("運費金額（元）", "0"); tap("開運費單，去付款"); see("運費金額"); println(all().joinToString("｜"))
        type("運費金額（元）", "438"); tap("LINE Pay"); tap("開運費單，去付款"); see("等你付運費", "收款方", "填 LINE Pay 交易號碼最後 5 個數字"); type("帳號後五碼", "54321"); tap("回報付款"); see("核對中"); back(); see("到台灣了"); check(!has("運費金額（元）"), "開好運費單，面板沒有收起來")
    },
    Trip("選寄法") {
        login(); go("orders"); see("等你選寄法"); tap("選寄法"); see("先到的要先寄嗎？"); tap("先寄"); println(all().joinToString("｜"))
    },
    Trip("取消訂單") {
        login(); go("orders"); see("待付款"); tap("去付款"); see("等你付款"); tap("取消這張訂單"); see("還沒付款的訂單可以自己取消"); tap("先留著"); gone("先留著"); check(has("等你付款"), "按了先留著，單卻不見了")
        tap("取消這張訂單"); see("先留著"); tap("取消訂單"); gone("先留著"); see("已取消", "這張訂單取消了"); check(!has("取消這張訂單"), "取消了還能再取消一次")
    },
)
