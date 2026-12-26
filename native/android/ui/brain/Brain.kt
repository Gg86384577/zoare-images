package tw.zoare.mall.brain

import com.dokar.quickjs.QuickJs
import com.dokar.quickjs.binding.ObjectBindingScope
import com.dokar.quickjs.binding.define
import com.dokar.quickjs.evaluate
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.serializer

/** 大腦說「不行」的時候給人看的那句話 */
class BrainFault(val text: String) : Exception(text)

/** 伺服器回的 */
class Reply(val status: Int, val text: String, val heads: Map<String, String> = emptyMap(), val error: String? = null)

/** 手機要給大腦的東西：存東西、連網路、讀 app 裡帶著的檔案。安卓的在 app/，在電腦上畫畫面、測試用的在 look/ */
interface Phone {
    fun loadAll(): Map<String, String>
    fun save(key: String, value: String?)
    fun file(path: String): String?
    suspend fun http(method: String, url: String, heads: Map<String, String>, body: String?): Reply
    fun log(error: Boolean, text: String)
}

/** 畫面和大腦之間的 JSON：大腦多給一格沒關係，少給就是寫錯了 */
val json = Json { ignoreUnknownKeys = true; explicitNulls = false }
typealias Args = Map<String, Any?>
fun argsOf(vararg xs: Pair<String, Any?>): Args = mapOf(*xs)
fun jsonOf(x: Any?): JsonElement = when (x) {
    null -> kotlinx.serialization.json.JsonNull
    is JsonElement -> x
    is Boolean -> JsonPrimitive(x)
    is Number -> JsonPrimitive(x)
    is Map<*, *> -> JsonObject(x.entries.associate { (k, v) -> k.toString() to jsonOf(v) })
    is Iterable<*> -> kotlinx.serialization.json.JsonArray(x.map(::jsonOf))
    else -> JsonPrimitive(x.toString())
}

/**
 * 大腦：跟網頁版、iPhone 版同一份的規則（價格、門檻、湊單…，見 native/brain），在自己的那條線上跑，不會卡住畫面。
 * 畫面只問兩種事：view（這一頁現在要寫什麼）、act（做一件事）。跟它講話的方式和 iPhone 一模一樣（native/brain/host.js）。
 * live＝正式伺服器的網址，null 就是示範；plans＝這個 app 賣不賣會員方案；hear＝大腦主動說的話（資料變了、跳一句話、換頁）
 */
class Brain(private val phone: Phone, live: String?, plans: Boolean, private val hear: (String, String) -> Unit) {
    // 規則有的地方一層包一層：這條線的空間給大一點，引擎自己的上限比它小，不會撞到底
    private val thread = Executors.newSingleThreadExecutor { Thread(null, it, "brain", 24L shl 20) }
    private val line = thread.asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + line)
    private val conf = jsonOf(mapOf("live" to live, "web" to live, "plans" to plans, "phone" to "droid")).toString()

    // 下面這些只在 line 上碰
    private lateinit var js: QuickJs
    private val clocks = HashMap<Int, Job>()
    private val calls = HashMap<Int, Job>()
    private val waits = HashMap<String, CompletableDeferred<String>>()
    private val inbox = ConcurrentHashMap<Int, Reply>()
    private var seq = 0
    private val ready = scope.launch { open() }

    /* ---------- 給畫面用的 ---------- */

    /** 這一頁現在要顯示什麼 */
    suspend fun text(name: String, args: Args = emptyMap()): String = withContext(line) {
        ready.join()
        val out = run("ZO_VIEW(${quote(name)},${quote(jsonOf(args).toString())})") ?: ""
        if (out.isEmpty()) throw BrainFault("這一頁打不開，請再試一次。")
        if (out.startsWith("{\"!\"")) throw BrainFault(json.parseToJsonElement(out).jsonObject["!"]?.jsonPrimitive?.content ?: "這一頁打不開，請再試一次。")
        out
    }
    suspend inline fun <reified T> view(name: String, args: Args = emptyMap()): T = decode(serializer<T>(), text(name, args))
    /** 做一件事：加入購物車、送出訂單… */
    suspend fun act(name: String, args: Args = emptyMap()): String = wait { id -> "ZO_ACT(${quote(id)},${quote(name)},${quote(jsonOf(args).toString())})" }
    suspend inline fun <reified T> ask(name: String, args: Args = emptyMap()): T = decode(serializer<T>(), act(name, args))
    suspend fun boot(args: Args = emptyMap()): String = wait { id -> "ZO_BOOT(${quote(id)},${quote(jsonOf(args).toString())})" }
    /** 換了一頁：規則會看現在在哪（看訂單的時候更新得勤一點） */
    fun stand(route: String, params: Args, depth: Int) { scope.launch { ready.join(); run("ZO_STAND(${quote(jsonOf(mapOf("route" to route, "params" to params, "depth" to depth)).toString())})") } }
    /** app 到背後去／回到前面 */
    fun awake(on: Boolean) { scope.launch { ready.join(); run("ZO_AWAKE($on)") } }
    fun close() { scope.launch { js.close() }.invokeOnCompletion { scope.cancel(); thread.shutdown() } }

    suspend fun <T> decode(how: DeserializationStrategy<T>, text: String): T = withContext(Dispatchers.Default) { json.decodeFromString(how, text) }
    /** 規則做完會叫 done。連叫都叫不起來（檔案壞了、規則出錯）就直接說不行，不要一直等下去 */
    private suspend fun wait(code: (String) -> String): String {
        val got = CompletableDeferred<String>()
        withContext(line) { ready.join(); val id = "s${++seq}"; waits[id] = got; if (!go(code(id))) waits.remove(id)?.completeExceptionally(BrainFault("這件事做不了，請把 app 關掉再打開一次。")) }
        return got.await()
    }

    /* ---------- 打開大腦 ---------- */

    private fun quote(s: String) = JsonPrimitive(s).toString()
    private suspend fun run(code: String): String? { var out: String? = null; go(code) { out = it as? String }; return out }
    private suspend fun go(code: String, got: (Any?) -> Unit = {}): Boolean = try { got(js.evaluate<Any?>(code)); true } catch (e: CancellationException) { throw e } catch (e: Exception) { phone.log(true, "大腦出錯：${e.message}"); false }

    private suspend fun open() {
        js = QuickJs.create(line).apply { maxStackSize = 12L shl 20 }
        js.define("NATIVE") { give() }
        val code = phone.file("brain.js") ?: return phone.log(true, "找不到 brain.js")
        run(code)
    }

    private fun ObjectBindingScope.give() {
        fun int(x: Any?) = (x as Number).toInt()
        function("conf") { conf }
        function("load") { jsonOf(phone.loadAll()).toString() }
        function("save") { phone.save(it[0] as String, it[1] as String?) }
        function("timer") { clock(int(it[0]), (it[1] as Number).toDouble(), it[2] as Boolean) }
        function("untimer") { clocks.remove(int(it[0]))?.cancel(); Unit }
        function("http") { fetch(int(it[0]), it[1] as String, it[2] as String, it[3] as String, it[4] as String?) }
        function("unhttp") { calls.remove(int(it[0]))?.cancel(); Unit }
        // 回來的內容可能有好幾 MB：不塞進程式碼裡，讓大腦自己來拿
        function("text") { inbox[int(it[0])]?.text ?: "" }
        function("random") { ByteArray(maxOf(0, int(it[0]))).also(SecureRandom()::nextBytes).map { b -> b.toInt() and 255 } }
        function("sha256") { a -> MessageDigest.getInstance("SHA-256").digest((a[0] as Iterable<*>).map { int(it).toByte() }.toByteArray()).map { it.toInt() and 255 } }
        function("host") { java.net.IDN.toUnicode(it[0] as String) }
        function("log") { phone.log(it[0] == "error", it[1] as String) }
        function("emit") { hear(it[0] as String, it[1] as String) }
        function("done") {
            val go = waits.remove(it[0] as String); val bad = it[2] as String?
            if (bad == null) go?.complete(it[1] as String? ?: "null") else go?.completeExceptionally(BrainFault(bad))
        }
    }

    /* ---------- 大腦要用手機的東西 ---------- */

    private fun clock(id: Int, ms: Double, again: Boolean) {
        val pause = ms.coerceIn(0.0, 2_000_000_000.0).toLong()
        clocks[id] = scope.launch {
            do { delay(pause); if (!again) clocks.remove(id); run("ZO_FIRE($id)") } while (again && isActive)
        }
    }

    private fun fetch(id: Int, method: String, url: String, heads: String, body: String?) {
        calls[id] = scope.launch {
            val got = withContext(Dispatchers.IO) {
                when {
                    "://" !in url -> phone.file(url).let { Reply(if (it == null) 404 else 200, it ?: "") }      // app 裡面帶著的檔案
                    !url.startsWith("https://") -> Reply(0, "", error = "只能連 https")
                    else -> try { phone.http(method, url, json.decodeFromString(heads), body) } catch (e: CancellationException) { throw e } catch (e: Exception) { Reply(0, "", error = "連不上網路") }
                }
            }
            calls.remove(id); inbox[id] = got
            run("ZO_HTTP($id,${got.status},NATIVE.text($id),${got.error?.let(::quote)},${quote(jsonOf(got.heads).toString())})"); inbox.remove(id)
        }
    }
}
