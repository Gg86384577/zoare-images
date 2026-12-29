package tw.zoare.mall

import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.auth.AuthTabIntent
import androidx.compose.animation.core.animate
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** 唯一的一個視窗。裡面的頁都是 ui/ 畫的；這裡只管手機的事：狀態列、鍵盤、返回手勢、別的 app 點進來的連結 */
class MainActivity : ComponentActivity() {
    private val zoare get() = application as Zoare
    private var still by mutableStateOf(false)

    override fun onCreate(saved: Bundle?) {
        // 畫到最邊邊：狀態列、下面那條都是透明的，上面的字是深色
        enableEdgeToEdge(SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT), SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT))
        super.onCreate(saved)
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        val droid = zoare.droid
        // 這兩個要在這裡登記：去選照片、去登入的時候我們被系統收掉，回來還接得到
        droid.front = Droid.Front(this, registerForActivityResult(ActivityResultContracts.PickVisualMedia(), droid::picked), AuthTabIntent.registerActivityResultLauncher(this, droid::shut))
        if (saved == null) came(intent)
        Probe.watch(this)
        setContent { Screen(intent) }
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); came(intent) }
    override fun onStart() { super.onStart(); zoare.shell.brain.awake(true); zoare.droid.fresh() }
    override fun onStop() { super.onStop(); zoare.shell.brain.awake(false) }
    override fun onResume() { super.onResume(); still = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }          // 手機設定關掉動畫的人
    override fun onDestroy() { super.onDestroy(); if (zoare.droid.front?.on === this) zoare.droid.front = null }

    /** 鍵盤現在是不是開著（正在收的不算） */
    private fun keysUp() = (ViewCompat.getRootWindowInsets(window.decorView)?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0) > 0

    /** 別的地方點了 zoare://… 的連結進來。從「最近用過的」打開的時候系統會把上次的連結再給一次，那個不算 */
    private fun came(i: Intent?) {
        val url = i?.dataString ?: return; if (i.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        if (url.startsWith("zoare://login") && zoare.droid.back(url)) return
        zoare.shell.scope.launch { zoare.shell.link(url) }
    }

    @OptIn(ExperimentalLayoutApi::class) @Composable private fun Screen(intent: Intent) {
        val shell = zoare.shell; val den = LocalDensity.current
        // 字可以跟著手機設定放大，太大會把價格擠掉，最多一倍三
        CompositionLocalProvider(LocalDensity provides Density(den.density, den.fontScale.coerceIn(0.9f, 1.3f))) {
            val bars = WindowInsets.systemBars.union(WindowInsets.displayCutout); val now = LocalDensity.current; val keys = keysHigh(WindowInsets.ime.getBottom(now), WindowInsets.imeAnimationTarget.getBottom(now)) { Probe.stuck() }
            val edges = with(now) { Edges(bars.getTop(this).toDp(), bars.getBottom(this).toDp(), keys.toDp()) }
            val layers = remember { Layers() }; val peel = remember { Peel() }; val backs = remember { Backs(shell, layers, peel) }
            var go by remember { mutableStateOf(!Probe.has(intent)) }
            LaunchedEffect(Unit) { if (!go) { Probe.before(shell, intent); go = true; snapshotFlow { shell.stage }.first { it != Shell.Stage.Opening }; Probe.after(shell, intent, zoare.pics) } }
            Box(Modifier.fillMaxSize().background(Paper), Alignment.TopCenter) { if (go) Box(Modifier.widthIn(max = 560.dp).fillMaxHeight()) { App(shell, zoare.pics, edges, still, layers, peel) } }          // 平板、摺疊機打開：放中間，不要拉得很寬
            var tried by remember { mutableStateOf(false) }; if (keys == 0 && tried) SideEffect { tried = false }
            PredictiveBackHandler(backs.on) { hand ->
                // 鍵盤開著的時候，返回是收鍵盤，平常系統自己先收。手機很忙，系統還沒接手的那一下會直接跑來這裡：一樣只收鍵盤，不離開這一頁。叫過一次還在的（有的鍵盤收不掉）就照走，不會卡住
                val typing = !tried && keysUp(); val page = backs.page && !typing
                try { hand.collect { if (page) peel.at = it.progress * 0.6f }; if (typing) { tried = true; Probe.kept(); WindowCompat.getInsetsController(window, window.decorView).hide(WindowInsetsCompat.Type.ime()) } else backs.go()
                } catch (e: CancellationException) { withContext(NonCancellable) { animate(peel.at, 0f) { v, _ -> peel.at = v } }; throw e }          // 滑到一半又放回去
            }
        }
    }
}
