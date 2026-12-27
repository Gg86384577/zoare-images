package tw.zoare.mall

import android.app.Application
import android.content.ComponentCallbacks2
import android.os.Build
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.Brain

/** 整個 app 只有一份的東西：規則（大腦）、現在在哪一頁、用過的圖。畫面被系統收掉再打開，還是接著同一份 */
class Zoare : Application() {
    lateinit var droid: Droid; private set
    lateinit var shell: Shell; private set
    lateinit var pics: Pics; private set

    override fun onCreate() {
        super.onCreate()
        val live = BuildConfig.LIVE.takeIf { it.startsWith("https://") }          // 正式伺服器的網址；空的就是示範資料
        droid = Droid(this, live); Fonts.find = droid::font; registerPages()
        canBlur = Build.VERSION.SDK_INT >= 31
        // 哪裡沒想到出了錯：說一聲、留在原地，不要整個 app 不見
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate + CoroutineExceptionHandler { _, e -> droid.log(true, e.stackTraceToString()); shell.say("剛剛那一下沒有成功，請再試一次", "alert") })
        // 安卓版不在 Google Play 上，會員方案、開團素材包照網頁版一樣賣
        shell = Shell(droid, scope, TABS.map { it.first }, live != null) { hear -> Brain(droid, live, true, hear) }
        pics = Pics(droid, shell::picture); scope.launch { pics.early() }
    }
    /** 手機記憶體不夠、我們又在背後：先把圖放掉，才不會整個被關掉 */
    override fun onTrimMemory(level: Int) { super.onTrimMemory(level); if (level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) pics.drop() }
}
