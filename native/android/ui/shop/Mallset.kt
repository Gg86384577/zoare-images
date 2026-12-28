package tw.zoare.mall

import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

/** 商城設定：最上面只有一件事——今天開不開店；下面一節一節往下填，改了就存 */
@Composable fun MallsetView() {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); var panel by remember { mutableStateOf("") }; var wrong by remember { mutableStateOf("") }; var ask by remember { mutableStateOf<Sure?>(null) }; var busy by remember { mutableStateOf("") }; var moved by remember { mutableStateOf<String?>(null) }
    val typed = remember { mutableStateMapOf<String, String>() }; val sent = remember { mutableStateMapOf<String, String>() }          // typed＝正在打的；sent＝送出去了、畫面還沒跟上的
    // 離開那一格就存起來；店名空的就放回原本的
    fun save(key: String) { val v = typed.remove(key) ?: return; sent[key] = v; shell.scope.launch {
        val r = if (key == "deadline") shell.ask<Done>("roundEnd", argsOf("text" to v)) else shell.ask<Done>("storeText", argsOf("key" to key, "text" to v))
        if (r != null && !r.ok) wrong = key else if (r != null && r.text.isNotEmpty()) shell.say(r.text); if (r?.ok == true) delay(200); sent.remove(key)
    } }
    DisposableEffect(Unit) { onDispose { for (k in typed.keys.toList()) save(k) } }; Opens { panel = it }
    Load<Mallset>("mallset") { m -> if (!m.has) return@Load Trouble("還沒開店\n先幫商城取個名字，才有東西可以設定。", "store", "去開店") { shell.toTab("mall") }
        @Composable fun field(key: String, now: String, label: String, place: String, hint: String, max: Int, lines: Int = 1) = FieldBox(label, place, typed[key] ?: sent[key] ?: now, { v -> typed[key] = v; if (wrong == key) wrong = "" }, hint, if (wrong == key) "店名不能空白，已經幫你放回原本的名字。" else null, max = max, lines = lines, left = { save(key) }, low = 84.dp)
        val intro = typed["intro"] ?: sent["intro"] ?: m.intro
        Framed("商城設定", "pink", end = { RoundIcon("eye", "預覽我的商城") { shell.go("storefront") } }, top = {
            T("商城設定", ming(34), mod = Modifier.headline()); T("改了就存，不用按儲存", tName.loose(1.6), Ink3, Modifier.padding(top = 6.dp))
            H(12, Modifier.fillMaxWidth().padding(top = 14.dp).round(Color.White.copy(alpha = 0.55f), 10).padding(start = 18.dp, end = 16.dp, top = 14.dp, bottom = 14.dp)) {
                V(4, Modifier.weight(1f)) { Title(m.word); T(m.text, tNote, Ink3) }
                Flip("營業中", m.open) { v -> val r = shell.ask<Turned>("setOpen", argsOf("on" to v)); if (r == null) !v else { shell.say(r.text, if (r.on) "play" else "pause"); r.on } }
            }
        }) {
            Part("商城資料", sub = "客人看得到") { V(20) {
                field("name", m.name, "店名", "", "最多 ${m.max.name} 個字。", m.max.name)
                field("lineId", m.lineId, "LINE ID", "例：@mei123", "客人私訊、喊單用，會自動放進開團公告。", m.max.lineId)
                V(6) { field("intro", m.intro, "商城介紹", "例：日本、韓國小物團購，每週開團。", "", m.max.intro, 2); Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) { T("一句話就好，客人進店第一眼看到。", tNote, Ink2, Modifier.weight(1f)); T("${intro.length}／${m.max.intro}", tNote.even, Ink2, max = 1) } }
            } }
            DecoCard(Modifier.tuck(4.dp, 0.dp).padding(bottom = 16.dp))
            Part("這次開團") { field("deadline", m.deadline, "結單時間", "例：週日 23:59", "會寫進開團公告和每一款的文案。結單後整理喊單，手上不夠的再向 ZOARÉ 叫。", m.max.deadline) }
            Part("取貨方式", sub = "運費是你跟客人收的", mod = Modifier.spot("pickup")) { Column { m.pickups.forEachIndexed { i, p -> key(p.id) { if (i > 0) Hair(); H(if (slimmer) 8 else 10, Modifier.fillMaxWidth().heightIn(min = 71.dp).padding(vertical = 10.dp)) {
                Flip("提供${p.name}", p.on) { v -> shell.act("pickup", argsOf("id" to p.id, "on" to v)); v }
                V(0, Modifier.weight(1f)) { T(p.name, if (p.on) tName.bold else tName, if (p.on) Ink else Ink2, max = 1, shrink = 0.8f); T(p.note, tNote, Ink2, max = 1, shrink = 0.8f) }
                Box(Modifier.alpha(if (p.on) 1f else 0.4f)) { NumStep(p.fee.toDouble(), 5.0, 300.0, p.say, "${p.name}的運費", on = p.on, wide = if (slimmer) 58.dp else 66.dp) { v -> shell.run("pickup", argsOf("id" to p.id, "fee" to v.toInt())) } }
            } } } } }
            Part("我在哪裡賣", sub = "點進去可以改手續費", mod = Modifier.spot("plats")) {
                Column { m.plats.forEachIndexed { i, p -> key(p.plat.id) { if (i > 0) Hair(); PlatRow(p) { panel = p.plat.id } } } }
                T("手續費是你自己的數字，照平台實際的費率填；套公式時會自動把它補進售價。", tNote, Ink2)
            }
            Part("商城守則") {
                Column { m.rules.forEachIndexed { i, t -> if (i > 0) Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 13.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) { Box(Modifier.padding(top = 1.dp)) { Num(i + 1, 20, word = 12) }; T(t, tName.loose(1.6), mod = Modifier.weight(1f)) } } }
                Btn("看客人看到的樣子", icon = "eye", wide = true) { shell.go("storefront") }
            }
            Part("換手機") { V(8) {
                Btn(if (busy == "move") "正在打包…" else "搬到別支手機", icon = "phone", wide = true, busy = busy == "move", on = busy.isEmpty()) { busy = "move"; scope.launch { shell.ask<Done>("moveOut")?.let { r -> if (r.ok) { moved = r.text; shell.say("打包好了，去新手機打開「我的商城」") } else shell.say(r.text, "info") }; busy = "" } }
                T(moved ?: m.move, tNote, Ink2)
            } }
            V(4, Modifier.spot("end")) { IconLink("refresh", if (busy == "reset") m.busy else m.reset) { if (busy.isEmpty()) ask = m.ask }; T(m.foot, tNote, Ink2) }
        }
        if (panel.isNotEmpty()) PlatSheet(panel) { panel = "" }
    }
    Asks(ask, danger = true, close = { ask = null }) { busy = "reset"; shell.scope.launch { shell.ask<Done>("mallReset")?.let { r -> if (r.ok) { shell.toTab("mall"); shell.say(r.text, "refresh") } else shell.say(r.text, "alert") }; busy = "" } }
}
@kotlinx.serialization.Serializable private data class Turned(val on: Boolean, val text: String)

/** 一個平台：記號、名字、收多少手續費 */
@Composable private fun PlatRow(p: Mallset.Side, run: () -> Unit) { val on = p.plat.on; val lead = "手續費 "; val cut = on && p.say.startsWith(lead) && p.say.endsWith("%")
    H(14, Modifier.fillMaxWidth().press(run = run).heightIn(min = 67.dp).padding(vertical = 10.dp).semantics(mergeDescendants = true) {}) { PlatDot(p.plat, 44.dp, on); T(p.plat.name, if (on) tName.bold else tName, if (on) Ink else Ink2, Modifier.weight(1f), max = 1)
        if (cut) H(6) { T("手續費", tNote, Ink2, max = 1); T(p.say.drop(lead.length), tName.bold.even, max = 1) } else T(p.say, tNote.even, Ink2, max = 1); Ico("chev-r", 18, Ink2)
    }
}
/** 去裝潢：貼著自己店面的縮小照 */
@Composable fun DecoCard(mod: Modifier = Modifier) { val shell = LocalShell.current
    H(15, mod.fillMaxWidth().press { shell.go("decorate") }.round(shell.theme["lemon"].soft).padding(start = 20.dp, end = 16.dp, top = 22.dp, bottom = 22.dp)) {
        Column(Modifier.weight(1f)) { Title("裝潢我的商城"); T("風格、顏色、招牌、封面、商品怎麼排", tNote, mod = Modifier.padding(top = 8.dp)); H(1, Modifier.padding(top = 12.dp)) { T("去裝潢", tName.bold, max = 1); Ico("chev-r", 14) } }
        Box(Modifier.size(117.dp, 146.dp).clearAndSetSemantics {}) { Load<Store>("face", argsOf("peek" to true, "samples" to true)) { s -> MiniProof(s, 0.3f, 146.dp) } }
    }
}
