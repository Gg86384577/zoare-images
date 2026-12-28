package tw.zoare.mall

import androidx.compose.runtime.*
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import kotlinx.serialization.serializer
import tw.zoare.mall.brain.*

/** 手機給畫面用的東西：安卓的在 app/，在電腦上畫圖用的在 look/ */
interface Kit {
    fun font(name: String): FontFamily
    /** app 裡面帶著的檔案（商品照片、logo） */
    fun asset(path: String): ByteArray?
    /** 把圖解開，解開的時候就縮到長邊 px */
    fun picture(bytes: ByteArray, px: Int): ImageBitmap?
    suspend fun web(url: String, quiet: Boolean): ByteArray?
    fun copy(text: String)
    fun share(text: String)
    fun open(url: String)
    /** 系統的登入視窗（看得到網址、記得登入過的帳號）。回來的是 zoare://login?…；自己關掉是 null */
    suspend fun login(url: String): String?
    /** 從相簿選一張，縮小、壓好。null＝沒有選；空的 url＝壓不到放得下的大小 */
    suspend fun photo(kind: String, most: Int): Photo?
}
class Photo(val seen: ImageBitmap?, val url: String)

/** 一頁：叫什麼、帶什麼。zoom＝從哪張卡片點進來的（照片會從那張卡片長大成這一頁） */
@Immutable data class Route(val name: String, val params: Args = emptyMap(), val zoom: String? = null) {
    fun place(tab: String) = "$tab/$name${params.key()}"
}
/** 變成 JSON 字串（鍵照順序排，同樣的參數一定是同一串） */
fun Args.key(): String = if (isEmpty()) "{}" else jsonOf(toSortedMap()).toString()
fun Args.str(k: String): String? = when (val v = this[k]) { null, JsonNull -> null; is JsonPrimitive -> v.contentOrNull; else -> v.toString() }
fun Args.yes(k: String) = str(k) == "true"
/** 大腦給的參數 → 一般的值 */
fun JsonObject?.plain(): Args = this?.mapValues { (_, v) -> loose(v) } ?: emptyMap()
private fun loose(v: JsonElement): Any? = when (v) {
    JsonNull -> null
    is JsonPrimitive -> if (v.isString) v.content else v.booleanOrNull ?: v.longOrNull ?: v.doubleOrNull
    is JsonArray -> v.map(::loose)
    is JsonObject -> v.plain()
}

/** 跳出來的一句話 */
class Toast(val text: String, val icon: String = "check", val action: String? = null, val tap: Int? = null, val ms: Double = 2200.0, val run: (() -> Unit)? = null)
/** 去登入：哪一種，為了什麼（in 登入｜join 接在現在這個帳號上｜old 他說以前用 LINE 買過） */
data class SignIn(val way: String, val want: String = "in")

/** 整個 app 現在的樣子：在哪個分頁、每個分頁疊了幾頁、顏色、跳出來的話。畫面都看這一個。（跟 iPhone 版的 Shell.swift 一樣） */
@Stable class Shell(val kit: Kit, val scope: CoroutineScope, val tabs: List<String>, val live: Boolean, make: ((String, String) -> Unit) -> Brain) {
    sealed interface Stage { data object Opening : Stage; data class Login(val why: tw.zoare.mall.Opening) : Stage; data object Inside : Stage }

    var stage by mutableStateOf<Stage>(Stage.Opening); private set
    /** 要離開登入頁了：先讓它收一下（登入那一塊往下退）再換過去 */
    var leave: (suspend () -> Unit)? = null
    var theme by mutableStateOf(Theme.tomato); private set
    /** 資料變了幾次：每一頁看著它，變了就重新問大腦 */
    var tick by mutableIntStateOf(0); private set
    /** 下面那排每個分頁的小數字。HIDDEN＝大腦說那一個先不放（不能開商城的人沒有「我的商城」） */
    var badges by mutableStateOf<Map<String, Int>>(emptyMap()); private set
    val home = tabs[0]
    var tab by mutableStateOf(home); private set
    val paths = mutableStateMapOf<String, List<Route>>()
    var toast by mutableStateOf<Toast?>(null)
    var sign by mutableStateOf<SignIn?>(null)
    var old by mutableStateOf<Sure?>(null)
    var stop by mutableStateOf<Sure?>(null)
    var merge by mutableStateOf<JoinStep.Merge?>(null)
    /** 到「我的」之後要先打開哪一張面板（notes、ways…） */
    var panel by mutableStateOf("")
    /** 正在飛進購物車的那一樣 */
    var flight by mutableStateOf<Shot?>(null)
    /** 帶去別的分頁的東西（例如從首頁帶著分類去逛逛） */
    val parcel = mutableStateMapOf<String, Args>()
    /** 分頁現在露出來的那一頁是哪一張紙（Frame 的 Wears） */
    var wear by mutableStateOf("cover")
    /** 現在這一頁下面那條按鈕有多高（Lifts 記的）：跳出來的那句話要停在它上面 */
    val lifts = mutableStateMapOf<Any, Dp>(); val lift: Dp get() = lifts.values.maxOrNull() ?: 0.dp
    /** 每張卡片的照片現在在畫面的哪裡：點進去的時候從那裡長大 */
    val spots = HashMap<String, Rect>()

    val brain: Brain = make { name, data -> scope.launch { heard(name, data) } }
    private val warmed = HashMap<String, String>()
    private var start = ""

    // ---------- 打開、登入 ----------
    private var opening: Job? = null
    /** 打開。正在開的時候又叫一次，就等同一次 */
    suspend fun open() {
        opening?.let { return it.join() }
        val go = scope.launch { begin() }
        opening = go; go.join(); opening = null
    }
    private suspend fun begin() {
        val asked = start
        try {
            val o = brain.decode(serializer<Opening>(), brain.boot(argsOf("start" to asked)))
            paint()
            if (o.login) { warm(Route("cover", cover(o))); stage = Stage.Login(o); return }
            warm(Route(home)); leave?.invoke(); stage = Stage.Inside
            val late = if (start == asked) "" else start; start = ""          // 還在開的時候又點了一個連結：去後面那一個
            if (late.isEmpty()) { o.go?.say?.let { say(it, "alert") }; o.go?.route?.let { go(it, o.go.params.plain(), soft = true) } } else land(late)
            if (o.join) join() else o.old?.let { delay(900); old = it }
        } catch (e: CancellationException) { throw e
        } catch (e: Exception) { stage = Stage.Login(Opening(true, "", (e as? BrainFault)?.text ?: "打不開，請再試一次。", "")) }
    }
    fun cover(o: Opening) = argsOf("why" to o.why, "say" to o.say, "offline" to o.offline)
    /** 有人點了連結（https://…/app/?p=商品，或 zoare://…） */
    suspend fun link(url: String) {
        if (url.startsWith("zoare://login")) return signedIn(argsOf("url" to url))
        val q = url.substringAfter('?', "").substringBefore('#').ifEmpty { return }
        if (stage != Stage.Inside) { start = "?$q"; if (stage is Stage.Login) open(); return }
        land("?$q")
    }
    private var landing = 0
    /** 連著點兩個：去後面那一個，前面那個還在等的就不去了 */
    private suspend fun land(query: String) {
        val mine = ++landing
        val go = try { brain.ask<Opening.Go?>("land", argsOf("query" to query)) } catch (e: BrainFault) { null } ?: return
        if (mine != landing) return
        go.say?.let { say(it, "alert") }
        val r = go.route ?: return
        if (sheets > 0) { fold++; delay(420) }                                // 面板不收起來，會擋住要去的那一頁
        if (mine == landing) go(r, go.params.plain(), soft = true)
    }
    /** 變了就是「開著的面板先收起來」；現在開著幾張、其中幾張不能自己收（裡面有打到一半的字） */
    var fold by mutableIntStateOf(0); private set
    var sheets = 0; var held = 0
    private val drafts = HashSet<String>()
    /** 那一頁上有打到一半的字：連結要換到那個分頁的時候先留著 */
    fun draft(place: String, on: Boolean) { if (on) drafts += place else drafts -= place }

    // ---------- 換頁 ----------
    var path: List<Route> get() = paths[tab] ?: emptyList(); set(v) { paths[tab] = v }
    /** 打開一頁：先問好這一頁要寫什麼再推進去，一進去就是滿的，不會先閃一下空白 */
    fun push(r: Route, soft: Boolean = false) = scope.launch {
        warm(r)
        val top = path.lastOrNull()
        if (!onTop(top, r, soft && top != null && top.place(tab) in drafts)) path = path + r
        tellPlace()
    }
    fun go(name: String, params: Args = emptyMap(), zoom: String? = null, soft: Boolean = false) { if (name in tabs) toTab(name, params, soft) else push(Route(name, params, zoom), soft) }
    /** 換到那個分頁的第一頁。soft：那個分頁上有他打到一半的字就留著，回來還在 */
    fun toTab(want: String, with: Args = emptyMap(), soft: Boolean = false) {
        if (badges[want] != HIDDEN) return turn(want, with, soft)
        // 那個分頁現在沒有：說不定是剛剛才有的（變成 VIP 的那一下，分頁還沒長出來），再問大腦一次，真的沒有才回首頁
        scope.launch { count(); if (badges[want] == HIDDEN) turn(home, emptyMap(), soft) else turn(want, with, soft) }
    }
    /** 每個分頁上的小數字重拿一次 */
    private suspend fun count() { try { badges = brain.view<Map<String, Int>>("tabs") } catch (e: CancellationException) { throw e } catch (_: Exception) {} }
    private fun turn(name: String, params: Args, soft: Boolean) {
        if (params.isNotEmpty()) parcel[name] = params
        val keep = soft && ((paths[name] ?: emptyList()).any { it.name in forms || it.place(name) in drafts || it.place(name) + "+" in drafts } || (name == tab && held > 0))
        if (!keep) paths[name] = emptyList()
        tab = name; tellPlace()
    }
    /** 下面那排按了哪個。再按一次同一個：回到那一區的第一頁；已經在第一頁，就回到最上面 */
    fun pick(name: String) { if (name == tab) { if (path.isEmpty()) rise[name] = (rise[name] ?: 0) + 1; paths[name] = emptyList() }; tab = name; tellPlace() }
    /** 每個分頁各被「再按一次」幾次（Rises 看著它） */
    val rise = mutableStateMapOf<String, Int>()
    /** 換成另一頁（同款的另一款），上一頁還是原本的上一頁 */
    fun swap(r: Route) = scope.launch { warm(r); path = path.dropLast(1) + r.copy(zoom = null); tellPlace() }
    fun back() { val h = hold; if (h != null) return h(); if (path.isNotEmpty()) { path = path.dropLast(1); tellPlace() } }
    /** 這一頁填了還沒存：按返回先問它，頁上的返回鍵和手機的返回手勢都一樣（Holding 記的） */
    var hold by mutableStateOf<(() -> Unit)?>(null)
    fun tellPlace() { val r = path.lastOrNull() ?: Route(tab); brain.stand(r.name, r.params, path.size + 1) }

    /** 先把那一頁的內容問好放著 */
    suspend fun warm(r: Route) {
        val page = pages[r.name] ?: return
        for (v in page.also) ready(v, emptyMap())
        ready(page.view, page.args(r.params))
    }
    suspend fun ready(view: String, args: Args = emptyMap()) { try { warmed[view + args.key()] = brain.text(view, args) } catch (_: BrainFault) {} }
    fun <T> peek(how: DeserializationStrategy<T>, view: String, args: Args): T? = warmed[view + args.key()]?.let { try { json.decodeFromString(how, it) } catch (_: Exception) { null } }
    fun forget(view: String, args: Args) { if (warmed.isNotEmpty()) warmed.remove(view + args.key()) }
    /** 每一頁問大腦哪一個 view（also＝這一頁外面還包著的那一層） */
    class Page(val view: String, val also: List<String> = emptyList(), val args: (Args) -> Args = { it })

    /** 大腦手上的照片（自己拍的商品、店的招牌）：平常只給代號，真的要畫了才來拿整張 */
    suspend fun picture(ref: String): String? = try { brain.view<Got>("picture", argsOf("ref" to ref)).src } catch (_: BrainFault) { null }
    @Serializable private class Got(val src: String)

    // ---------- 說話、做事 ----------
    fun say(text: String, icon: String = "check", action: String? = null, run: (() -> Unit)? = null) { toast = Toast(text, icon, action, ms = if (action == null) 2400.0 else 5000.0, run = run) }
    /** 做一件事，不行的話把大腦說的原因跳出來。回傳大腦說的（沒做成是 null） */
    suspend fun act(name: String, args: Args = emptyMap()): String? = try { brain.act(name, args) } catch (e: BrainFault) { say(e.text, "alert"); null }
    suspend inline fun <reified T> ask(name: String, args: Args = emptyMap()): T? = act(name, args)?.let { try { json.decodeFromString<T>(it) } catch (_: Exception) { null } }
    /** 做一件事；不行的話原因交給那一頁自己寫在旁邊 */
    suspend inline fun <reified T> attempt(name: String, args: Args = emptyMap()): Pair<T?, String?> = try { brain.ask<T>(name, args) to null } catch (e: BrainFault) { null to e.text } catch (e: CancellationException) { throw e } catch (_: Exception) { null to "這件事沒做成，請再試一次。" }
    fun run(name: String, args: Args = emptyMap()) = scope.launch { act(name, args) }
    fun tapToast(t: Toast) { toast = null; if (t.run != null) t.run.invoke() else t.tap?.let { run("toastTap", argsOf("id" to it)) } }
    fun copy(text: String, say: String = "已複製") { kit.copy(text); say(say, "copy") }

    // ---------- 大腦說的話 ----------
    @Serializable private class Nav(val how: String, val route: String? = null, val tab: String? = null, val params: JsonObject? = null)
    @Serializable private class Said(val id: Int, val text: String, val icon: String? = null, val action: String? = null, val ms: Double? = null)
    private suspend fun heard(name: String, data: String) {
        when (name) {
            "changed" -> repaint()
            "restart" -> { paths.clear(); parcel.clear(); warmed.clear(); opening?.join(); open() }          // 正在開的那一次用的是換之前的資料，等它開完再開一次
            "toast" -> json.decodeFromString<Said>(data).let { toast = Toast(it.text, it.icon ?: "check", it.action, it.id, it.ms ?: 2400.0) }
            "nav" -> json.decodeFromString<Nav>(data).let { n ->
                when (n.how) {
                    "push" -> n.route?.let { go(it, n.params.plain()) }
                    "replace" -> n.route?.let { swap(Route(it, n.params.plain())) }
                    "tab" -> n.tab?.let { toTab(it, n.params.plain()) }
                    "back" -> back()
                    else -> tick++
                }
            }
        }
    }
    /** 做一件事常常一口氣改好幾樣，大腦就連著說好幾次「變了」。正在問的時候又說，記著，問完再問一次就好 */
    private suspend fun repaint() {
        stale = true
        if (painting) return
        painting = true
        try { while (stale) { stale = false; paint() } } finally { painting = false }
    }
    private var painting = false; private var stale = false
    /** 顏色、分頁上的數字重拿一次，然後叫每一頁重新問 */
    private suspend fun paint() {
        try { theme = Theme.of(brain.view<Theme.Raw>("theme")) } catch (e: CancellationException) { throw e } catch (_: Exception) {}
        count()
        if (badges[tab] == HIDDEN) toTab(home)                                 // 人在那個分頁上的時候它不見了（VIP 到期）：回首頁
        tick++
    }

    // ---------- 登入 ----------
    @Serializable private class Trip(val open: String? = null, val nonce: String? = null, val say: String? = null)
    @Serializable private class Back(val open: Boolean? = null, val join: Boolean? = null, val say: String? = null)
    /** 哪一頁要登入都設 sign；密碼、憑證都不經過我們的畫面，登入完拿回來的網址交給大腦去換 */
    suspend fun door(s: SignIn) {
        val t = ask<Trip>("signIn", argsOf("way" to s.way, "want" to s.want)) ?: return
        if (t.say != null) return say(t.say, "info")
        val back = try { kit.login(t.open ?: return) } catch (e: CancellationException) { throw e } catch (e: Exception) { signedIn(argsOf("stop" to true)); return say("登入視窗打不開，請再試一次", "alert") }
        signedIn(if (back == null) argsOf("stop" to true) else argsOf("url" to back))
    }
    suspend fun signedIn(back: Args) {
        val o = ask<Back?>("signBack", back) ?: return
        // 去登入的時候 app 被系統收掉、回來才重新打開的話，這時候可能正在開：那一次還沒看到登入帶回來的票，等它開完再開一次
        if (o.open == true) { opening?.join(); open() } else if (o.join == true) join() else o.say?.let { say(it, "alert") }
    }
    /** 剛登入的那一個，跟現在這個帳號合在一起：先看會變怎樣，要問的才問 */
    suspend fun join() { ask<JoinStep>("joinLook")?.let(::heard) }
    /** 合之前那一張按了「合在一起」。回傳不行的話要寫在上面的那一句 */
    suspend fun joinGo(): String? { val o = ask<JoinStep>("joinGo") ?: return null; if (o.again != null) return o.again; merge = null; heard(o); return null }
    private fun heard(o: JoinStep) {
        o.say?.let { merge = it }; o.said?.let { say(it) }; o.stop?.let { stop = it }
        o.again?.let { say(it, "alert", o.label ?: "再試一次") { scope.launch { join() } } }
    }

    companion object {
        const val HIDDEN = -1
        /** 這幾頁整頁都在填：連結要換到那個分頁的時候，疊著的頁留著不清掉 */
        var forms: Set<String> = emptySet()
        var pages: Map<String, Page> = emptyMap()
        private fun filled(a: Args) = a.filterValues { it != null && it != "" }
        /** 最上面已經是這一頁了：不再疊一張。typing＝上面有他打到一半的字，不疊一張空的蓋住它 */
        fun onTop(top: Route?, next: Route, typing: Boolean): Boolean = top != null && top.name == next.name && (filled(top.params).key() == filled(next.params).key() || (typing && top.params.str("id").orEmpty() == next.params.str("id").orEmpty()))
    }
}
