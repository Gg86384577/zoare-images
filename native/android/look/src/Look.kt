package tw.zoare.mall

import androidx.compose.runtime.*
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.platform.Font
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import java.io.File
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.decodeCertificatePem
import org.jetbrains.skia.*
import tw.zoare.mall.brain.*

// 不用手機、不用模擬器：在電腦上把每一頁畫成圖。
//   java @look/build/run.txt <照片放哪裡> [只畫名字裡有這個的（正規表示式）] [別張清單]
// 加 -Dmap=1：每一頁多存一份 名字.txt，寫每一行字、每一塊底色在哪裡、多大（Ruler.kt）
// 要畫哪幾頁跟 iPhone 用同一張清單（tools/shots.txt）：名字 | -signed -screen … -params … -do … | 往下拍幾張

internal val NATIVE = File(System.getProperty("native") ?: "..").canonicalFile
private val PACK = File(NATIVE, "ios/Packs/shop")

/** 電腦上的「手機」：檔案從資料夾讀，存東西放記憶體 */
internal class Desk(val kept: MutableMap<String, String> = HashMap(), private val site: String? = null) : Kit, Phone {
    private val net = OkHttpClient.Builder().callTimeout(120, java.util.concurrent.TimeUnit.SECONDS).apply { System.getProperty("ca")?.let { ca -> HandshakeCertificates.Builder().addTrustedCertificate(File(ca).readText().decodeCertificatePem()).build().let { sslSocketFactory(it.sslSocketFactory(), it.trustManager) } } }.build()
    /** 連了哪裡、多久、多大：走完可以看 */
    val asked = java.util.Collections.synchronizedList(ArrayList<String>())
    override fun font(name: String): FontFamily = FontFamily(Font(listOf("Common", "Zoare").map { File(NATIVE, "ios/$it/Fonts/$name.ttf") }.first(File::exists)))
    override fun asset(path: String) = File(PACK, path).takeIf(File::exists)?.readBytes()
    override fun picture(bytes: ByteArray, px: Int): ImageBitmap? {
        val im = Image.makeFromEncoded(bytes); val k = minOf(1f, px / maxOf(im.width, im.height).toFloat()); if (k == 1f) return im.toComposeImageBitmap()
        val s = Surface.makeRasterN32Premul((im.width * k).toInt(), (im.height * k).toInt()); s.canvas.drawImageRect(im, Rect.makeWH(im.width.toFloat(), im.height.toFloat()), Rect.makeWH(s.width.toFloat(), s.height.toFloat()), FilterMipmap(FilterMode.LINEAR, MipmapMode.LINEAR), null, true); return s.makeImageSnapshot().toComposeImageBitmap()
    }
    override suspend fun web(url: String, quiet: Boolean) = withContext(Dispatchers.IO) { try { net.newCall(Request.Builder().url(url).build()).execute().use { if (it.isSuccessful) it.body.bytes() else null } } catch (_: Exception) { null } }
    val copied = ArrayList<String>(); val opened = ArrayList<String>()                // 按了複製、分享、打開網頁：記下來，自己點畫面的那支會對
    override fun copy(text: String) { copied += text }; override fun share(text: String) { copied += text }; override fun open(url: String) { opened += url }
    /** 跟測試用的伺服器說一聲：/__down?ms=8000 假裝壞掉、/__who?sub=… 換一個人來登入 */
    fun poke(ask: String): String = net.newCall(Request.Builder().url("$site$ask").build()).execute().use { it.body.string() }
    /** 系統的登入視窗：假的 Google 馬上說登入好了，把帶著票的網址拿回來。closed＝客人自己關掉 */
    var closed = false
    override suspend fun login(url: String): String? { opened += url; if (site == null || closed) return null; return withContext(Dispatchers.IO) { net.newBuilder().followRedirects(false).build().newCall(Request.Builder().url(url).build()).execute().use { it.header("Location") } } }
    override suspend fun photo(kind: String, most: Int): Photo? = null
    // 大腦要的
    override fun loadAll(): Map<String, String> = kept
    override fun save(key: String, value: String?) { if (value == null) kept.remove(key) else kept[key] = value }
    override fun file(path: String): String? = File(PACK, path).takeIf(File::exists)?.readText()
    override suspend fun http(method: String, url: String, heads: Map<String, String>, body: String?): Reply {
        if (site == null) return Reply(0, "", emptyMap(), "沒有網路"); val at = System.nanoTime()
        val r = Request.Builder().url(url); for ((k, v) in heads) r.header(k, v); r.method(method, body?.toByteArray()?.toRequestBody() ?: if (method == "POST") ByteArray(0).toRequestBody() else null)
        return withContext(Dispatchers.IO) { try { net.newCall(r.build()).execute().use { Reply(it.code, it.body.string(), it.headers.toMap()).also { x -> asked += "$method ${url.removePrefix(site)} ${x.status} ${x.text.length / 1024}KB ${(System.nanoTime() - at) / 1_000_000}ms" } } } catch (e: java.io.IOException) { asked += "$method $url 連不到 ${e.message}"; Reply(0, "", emptyMap(), e.message ?: "連不到") } }
    }
    override fun log(error: Boolean, text: String) { if (error) println("  規則說：$text") }
    // 測試用：大腦說話的時候把它按住，放開之前什麼都不會回答
    @Volatile private var gate: CountDownLatch? = null; @Volatile private var there = CountDownLatch(0)
    fun jam() { there = CountDownLatch(1); gate = CountDownLatch(1) }
    fun held() = there.await(20, java.util.concurrent.TimeUnit.SECONDS)
    fun hush() { val g = gate ?: return; there.countDown(); g.await() }
    fun free() { gate?.countDown(); gate = null }
}

/** 一行裡的參數：-screen order -params '{"id":"p1"}' */
private fun words(s: String): List<String> = Regex("""'([^']*)'|(\S+)""").findAll(s).map { it.groupValues[1].ifEmpty { it.groupValues[2] } }.toList()
class Shot0(val name: String, val args: List<String>, val more: String) {
    fun has(k: String) = k in args
    fun of(k: String) = args.indexOf(k).takeIf { it >= 0 }?.let { args.getOrNull(it + 1) }
}
fun list(f: File) = f.readLines().filter { it.isNotBlank() && !it.trim().startsWith("#") }.map { l -> val p = l.split("|"); val last = p.last(); Shot0(p[0].trim(), words(p.drop(1).dropLast(1).joinToString("|")), last.trim()) }

/** 畫面多大：平常是 393×852，加 -Dsize=360x740 就是小一點的手機 */
private val SIZE = (System.getProperty("size") ?: "393x852").split("x").map { it.toInt() }
val W = SIZE[0]; val H = SIZE[1]; const val K = 2f
/** 滾輪滾在螢幕多高的地方：平常正中間；上半部固定不動的頁（裝潢）用 LOW=0.7 */
private val LOW = System.getenv("LOW")?.toFloatOrNull() ?: 0.5f
fun main(a: Array<String>) {
    val to = File(a[0]).also(File::mkdirs); val only = a.getOrNull(1)?.let(::Regex); Fonts.find = Desk()::font; registerPages(); var bad = 0
    for (s in list(a.getOrNull(2)?.let(::File) ?: File(NATIVE, "tools/shots.txt"))) { if (only != null && !only.containsMatchIn(s.name)) continue; val t0 = System.nanoTime(); try { draw(s, to) } catch (e: Throwable) { bad++; println("✗ ${s.name}：$e"); e.stackTrace.take(6).forEach { println("    $it") } }; println("${s.name}  ${(System.nanoTime() - t0) / 1_000_000} 毫秒") }
    println(if (bad == 0) "都畫好了" else "$bad 頁畫不出來"); System.exit(if (bad == 0) 0 else 1)
}
@OptIn(ExperimentalCoroutinesApi::class, DelicateCoroutinesApi::class)
private fun draw(s: Shot0, to: File) {
    val desk = Desk(); val hand = newSingleThreadContext("畫面"); var fault: Throwable? = null
    val scope = CoroutineScope(hand + SupervisorJob() + CoroutineExceptionHandler { _, e -> fault = e })
    runBlocking(hand) {
        val shell = Shell(desk, scope, TABS.map { it.first }, false) { hear -> Brain(desk, null, true, hear) }; val pics = Pics(desk, shell::picture)
        if (s.has("-signed")) { shell.brain.boot(argsOf("start" to "")); shell.act("demoLogin", argsOf("way" to "line")) }
        s.of("-way")?.let { shell.brain.boot(argsOf("start" to "")); shell.act("demoLogin", argsOf("way" to it)) }
        val tables = if (System.getProperty("map") != null || s.has("-tap")) HashSet<androidx.compose.runtime.tooling.CompositionData>() else null          // 要量尺寸才記（Ruler.kt）
        val scene = ImageComposeScene((W * K).toInt(), (H * K).toInt(), Density(K), coroutineContext = hand) { if (tables != null) Ruled(tables) { App(shell, pics, Edges(47.dp, 24.dp), still = true) } else App(shell, pics, Edges(47.dp, 24.dp), still = true) }
        var t = 0L
        /** 讓畫面過 ms 毫秒（每一格 16 毫秒），中間大腦、圖片在背景跑 */
        suspend fun run(ms: Int): Image { var im = scene.render(t); val end = t + ms * 1_000_000L; while (t < end) { im.close(); t += 16_000_000; im = scene.render(t); yield(); delay(1) }; return im }
        var frames = 0
        /** 等到不動了（倒數一秒跳一次，不算）。這時候先不要模糊，畫得快很多 */
        suspend fun settle() { canBlur = false; var quiet = 0; for (i in 0 until 400) { frames++; run(16).close(); delay(2); if (!scene.hasInvalidations() && shell.stage != Shell.Stage.Opening) { if (++quiet > 12) break } else if (quiet < 6 || shell.stage == Shell.Stage.Opening) quiet = 0 }; canBlur = true }
        settle()
        if (shell.stage == Shell.Stage.Inside) {
            shell.old = null
            s.of("-do")?.let { for (x in json.parseToJsonElement(it).jsonArray) shell.act(x.jsonArray[0].jsonPrimitive.content, x.jsonArray.getOrNull(1)?.jsonObject.plain()) }
            s.of("-screen")?.let { name ->
                var p = s.of("-params")?.let { json.parseToJsonElement(it).jsonObject.plain() } ?: emptyMap()
                s.of("-nth")?.let { n -> p = p + ("id" to json.parseToJsonElement(shell.brain.text("orders", argsOf("status" to "all"))).jsonObject["list"]!!.jsonArray[n.toInt()].jsonObject["id"]!!.jsonPrimitive.content) }
                shell.go(name, p)
            }
            (s.of("-open") ?: s.of("-step")?.let { "step:$it" })?.let { settle(); shell.panel = it }; s.of("-merge")?.let { shell.merge = json.decodeFromString<JoinStep.Merge>(it) }
            shell.toast = null; settle()
            // 先按幾下再畫：↓＝往下滑一個畫面，其他的是畫面上的字（好幾個一樣的按最下面那個）
            for (w in s.of("-tap")?.split(",") ?: emptyList()) {
                if (w == "↓") scene.sendPointerEvent(PointerEventType.Scroll, Offset(W * K / 2, H * K * LOW), scrollDelta = Offset(0f, 30f))
                else {
                    val (x, y, a, b) = Regex("""x(-?[\d.]+) y(-?[\d.]+) ([\d.]+)×([\d.]+)""").find(measure(tables!!, K, 0f).lastOrNull { "「$w" in it } ?: error("畫面上沒有「$w」"))!!.destructured
                    val at = Offset((x.toFloat() + a.toFloat() / 2) * K, (y.toFloat() + b.toFloat() / 2) * K)
                    scene.sendPointerEvent(PointerEventType.Press, at, type = PointerType.Touch); run(48).close(); scene.sendPointerEvent(PointerEventType.Release, at, type = PointerType.Touch)
                }
                settle()
            }
        }
        fun save(im: Image, n: Int) { File(to, "${s.name}${if (n > 1) "-$n" else ""}.png").writeBytes(im.encodeToData(EncodedImageFormat.PNG)!!.bytes); im.close() }
        save(run(60), 1); if (System.getProperty("map") != null && tables != null) File(to, "${s.name}.txt").writeText(measure(tables, K, 47f).joinToString("\n"))
        for (n in 2..(s.more.removePrefix("x").toIntOrNull() ?: 1)) {
            // 跟 iPhone 一樣：往下滑差不多一個畫面
            scene.sendPointerEvent(PointerEventType.Scroll, Offset(W * K / 2, H * K * LOW), scrollDelta = Offset(0f, 30f)); settle(); save(run(60), n)
        }
        println("  畫了 $frames 格"); scene.close(); shell.brain.close(); fault?.let { throw it }
    }
    scope.cancel(); hand.close()
}
