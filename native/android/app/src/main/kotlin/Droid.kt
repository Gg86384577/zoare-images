package tw.zoare.mall

import android.app.Activity
import android.app.Application
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.auth.AuthTabIntent
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Cache
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import tw.zoare.mall.brain.Phone
import tw.zoare.mall.brain.Reply

/** 安卓手機給規則、給畫面用的東西：檔案、網路、存資料、登入視窗、相簿、分享、打開網頁 */
class Droid(private val app: Application, private val live: String?) : Kit, Phone {
    /** 現在開著的視窗：系統的畫面（登入、相簿、分享）都要從它身上打開 */
    class Front(val on: Activity, val album: ActivityResultLauncher<PickVisualMediaRequest>, val door: ActivityResultLauncher<Intent>)
    var front: Front? = null
    private val shell get() = (app as Zoare).shell
    private val shelf = Keep(app)

    // ---------- 存東西、讀 app 裡帶著的檔案 ----------
    override fun loadAll() = shelf.all()
    override fun save(key: String, value: String?) = shelf.put(key, value)
    override fun asset(path: String): ByteArray? = try { app.assets.open("shop/$path").use { it.readBytes() } } catch (_: IOException) { null }
    override fun file(path: String) = asset(path)?.toString(Charsets.UTF_8)
    override fun font(name: String) = FontFamily(Font("fonts/$name.ttf", app.assets))
    override fun picture(bytes: ByteArray, px: Int): ImageBitmap? = decode(bytes, px)?.asImageBitmap()
    override fun log(error: Boolean, text: String) { if (BuildConfig.DEBUG) Log.println(if (error) Log.ERROR else Log.INFO, "zoare", text) }          // 正式版什麼都不寫，裡面可能有客人的資料

    // ---------- 網路 ----------
    // 等多久是規則那邊算的（app/js/live，最長 90 秒），時間到會自己取消；這裡只是保險，一定要比它久。商品清單好幾 MB，伺服器說可以留幾分鐘的就留著
    private val net = OkHttpClient.Builder().connectTimeout(30, TimeUnit.SECONDS).readTimeout(120, TimeUnit.SECONDS).writeTimeout(120, TimeUnit.SECONDS).callTimeout(120, TimeUnit.SECONDS).cache(Cache(File(app.cacheDir, "net"), 60L shl 20)).build()
    private val photos = net.newBuilder().callTimeout(25, TimeUnit.SECONDS).cache(Cache(File(app.cacheDir, "photos"), 200L shl 20)).build().apply { dispatcher.maxRequestsPerHost = 10 }
    private val quiet = photos.newBuilder().cache(null).build()
    /** 送出去、整個收完才算好；中間不等了就真的停掉 */
    private suspend fun <T> OkHttpClient.ask(r: Request, read: (Response) -> T): T = suspendCancellableCoroutine { go ->
        val call = newCall(r); go.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (go.isActive) go.resumeWithException(e) }
            override fun onResponse(call: Call, response: Response) { try { val got = response.use(read); if (go.isActive) go.resume(got) } catch (e: Exception) { if (go.isActive) go.resumeWithException(e) } }
        })
    }
    override suspend fun http(method: String, url: String, heads: Map<String, String>, body: String?): Reply {
        val r = Request.Builder().url(url).header("User-Agent", "ZOARE-Android/${BuildConfig.VERSION_NAME}"); for ((k, v) in heads) r.header(k, v)
        r.method(method, body?.toByteArray()?.toRequestBody() ?: if (method == "POST" || method == "PUT" || method == "PATCH") ByteArray(0).toRequestBody() else null)
        val from = android.os.SystemClock.uptimeMillis()
        return net.ask(r.build()) { Reply(it.code, it.body.string(), it.headers.toMap()) }.also { Probe.web(url, from, it.text.length) }
    }
    override suspend fun web(url: String, quiet: Boolean): ByteArray? = try { (if (quiet) this.quiet else photos).ask(Request.Builder().url(url).build()) { if (it.isSuccessful) it.body.bytes() else null } } catch (_: IOException) { null }

    // ---------- 複製、分享、打開網頁 ----------
    override fun copy(text: String) { app.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText("ZOARÉ", text)) }
    override fun share(text: String) { front?.on?.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)) }
    /** 那個網址有自己的 app（LINE、賣貨便…）就開它；沒有、或是我們自己的網頁，就在 app 上面開一個瀏覽器的分頁 */
    override fun open(url: String) {
        val on = front?.on ?: return; val to = Uri.parse(url)
        val web = to.scheme == "https" || to.scheme == "http"; val ours = live != null && to.host == Uri.parse(live).host
        if (!ours && start(on, to, web)) return
        val tint = CustomTabColorSchemeParams.Builder().setToolbarColor(android.graphics.Color.WHITE).build()
        try { if (web) return CustomTabsIntent.Builder().setShowTitle(true).setDefaultColorSchemeParams(tint).build().launchUrl(on, to) } catch (_: ActivityNotFoundException) {}
        shell.say("這支手機打不開這個連結", "alert")
    }
    private fun start(on: Activity, to: Uri, web: Boolean): Boolean {
        val i = Intent(Intent.ACTION_VIEW, to).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (web) { if (Build.VERSION.SDK_INT >= 30) i.addFlags(Intent.FLAG_ACTIVITY_REQUIRE_NON_BROWSER) else if (to.host?.endsWith("line.me") == true) i.setPackage("jp.naver.line.android") else return false }
        return try { on.startActivity(i); true } catch (_: ActivityNotFoundException) { false }
    }

    // ---------- 登入 ----------
    private var door: CompletableDeferred<String?>? = null
    /** 用手機的瀏覽器登入（看得到網址、記得登入過的帳號），密碼不經過我們。回來的是 zoare://login?…；自己關掉是 null */
    override suspend fun login(url: String): String? {
        val f = front ?: return null; val mine = CompletableDeferred<String?>(); door?.complete(null); door = mine
        try { AuthTabIntent.Builder().build().launch(f.door, Uri.parse(url), "zoare") } catch (_: ActivityNotFoundException) { door = null; shell.say("這支手機沒有瀏覽器，打不開登入的畫面", "alert"); return null }
        return try { mine.await() } finally { if (door === mine) door = null }
    }
    /** 登入完回來的網址。沒有人在等（去登入的時候 app 被系統關掉過）回 false，當成一般的連結處理 */
    fun back(url: String): Boolean = door?.complete(url) ?: false
    /** 登入視窗關掉了。比較舊的瀏覽器：「關掉」和「帶著網址回來」是分開的兩件事，先等一下網址 */
    fun shut(r: AuthTabIntent.AuthResult) {
        val url = r.resultUri?.toString()
        if (r.resultCode == AuthTabIntent.RESULT_OK && url != null) { if (!back(url)) shell.scope.launch { shell.link(url) } } else { val mine = door ?: return; shell.scope.launch { delay(900); mine.complete(null) } }
    }

    // ---------- 相簿 ----------
    private var album: CompletableDeferred<Uri?>? = null
    fun picked(at: Uri?) { album?.complete(at) }
    override suspend fun photo(kind: String, most: Int): Photo? {
        val f = front ?: return null; val mine = CompletableDeferred<Uri?>(); album?.complete(null); album = mine
        try { f.album.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) } catch (_: ActivityNotFoundException) { shell.say("這支手機打不開相簿", "alert"); return null }
        val at = mine.await() ?: return null
        return withContext(Dispatchers.IO) {
            shrink(app.contentResolver.openInputStream(at)?.use { it.readBytes() }?.let { decode(it, 2000) } ?: throw IOException("讀不出來"), kind, most)          // 讀不出來：按鈕那邊會說
        }
    }

    // ---------- 有沒有新版 ----------
    private var asked = 0L
    /** 不是從 Google Play 裝的，手機不會自己更新：打開的時候看一下有沒有新的，有就說一聲，按了到下載頁（半天看一次；伺服器的 app-droid.js） */
    fun fresh() {
        val site = live ?: return; val now = System.currentTimeMillis(); if (now - asked < 12 * 3600_000L) return; asked = now
        shell.scope.launch {
            delay(6000)
            val new = try { quiet.ask(Request.Builder().url("$site/app/android.json").build()) { if (it.isSuccessful) it.body.string() else null }?.let { tw.zoare.mall.brain.json.decodeFromString<Newer>(it) } } catch (_: Exception) { null } ?: return@launch
            if (new.code > BuildConfig.VERSION_CODE && new.url.startsWith("https://")) shell.toast = Toast("有新版可以更新", "download", "去更新", ms = 9000.0) { open(new.url) }
        }
    }
    @kotlinx.serialization.Serializable private class Newer(val code: Int = 0, val url: String = "")
}
