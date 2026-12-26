package tw.zoare.mall

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

/** 在最上面再往下拉：重新拿一次資料。拉到底會震一下，放手就開始轉 */
@Composable fun Refresh(run: suspend () -> Unit, content: @Composable () -> Unit) {
    val den = LocalDensity.current; val full = with(den) { 84.dp.toPx() }; val pull = remember { Animatable(0f) }; val scope = rememberCoroutineScope(); var busy by remember { mutableStateOf(false) }; val go = buzz(); val now by rememberUpdatedState(run); val top = LocalEdges.current.top
    val link = remember { object : NestedScrollConnection {
        private fun move(dy: Float): Float { val next = (pull.value + dy).coerceIn(0f, full * 1.4f); val used = next - pull.value; if (pull.value < full && next >= full) go(HapticFeedbackType.GestureThresholdActivate); scope.launch { pull.snapTo(next) }; return used }
        override fun onPreScroll(available: Offset, source: NestedScrollSource) = if (!busy && available.y < 0 && pull.value > 0) Offset(0f, move(available.y)) else Offset.Zero
        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset { if (!busy && available.y > 0 && source == NestedScrollSource.UserInput) { move(available.y * 0.5f); return Offset(0f, available.y) }; return Offset.Zero }
        override suspend fun onPreFling(available: Velocity): Velocity { if (busy || pull.value <= 0) return Velocity.Zero; val on = pull.value >= full; scope.launch { if (on) { busy = true; pull.animateTo(full * 0.8f, glide()); try { now() } finally { busy = false; pull.animateTo(0f, glide()) } } else pull.animateTo(0f, glide()) }; return available }
    } }
    Box(Modifier.fillMaxSize().nestedScroll(link)) {
        Box(Modifier.fillMaxSize().graphicsLayer { translationY = pull.value * 0.55f }) { content() }
        if (pull.value > 1f) Box(Modifier.align(Alignment.TopCenter).padding(top = top + 4.dp).graphicsLayer { val t = (pull.value / full).coerceIn(0f, 1f); alpha = t; scaleX = 0.6f + 0.4f * t; scaleY = scaleX; translationY = pull.value * 0.4f; rotationZ = if (busy) 0f else t * 270 }.size(40.dp).glass(CircleShape), Alignment.Center) { if (busy) Spin(20) else Ico("refresh", 19, bold = true) }
    }
}
