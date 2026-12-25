import SwiftUI

// 設定：要不要問你、什麼時候可以對外發、顏色。每一個開關按了馬上算數，提示上都可以復原。
// 寫什麼字、按了會怎樣，都是大腦（native/brain/desk/settings.js）說的，跟網頁同一份。

struct SettingsPage: Decodable, Equatable {
    struct Chief: Decodable, Equatable { var face: Face, kick: String, name: String, go: String }
    struct Auto: Decodable, Equatable, Identifiable { var id: String, name: String, text: String, say: String, on: Bool, lock: Bool }
    struct Asks: Decodable, Equatable { var title: String, sub: String, rows: [AskLine] }
    struct Did: Decodable, Equatable { var title: String, none: String, rows: [Overview.Feed.Row] }
    struct Way: Decodable, Equatable, Identifiable { var id: String, icon: String, title: String, text: String }
    struct Brain: Decodable, Equatable { var title: String, rows: [Way] }
    struct End: Decodable, Equatable, Identifiable { var id: String, name: String, text: String, less: Bool, more: Bool }
    struct Hours: Decodable, Equatable { var title: String, sub: String, from: Int, to: Int, can: String, ok: Bool, state: String, at: Double, now: String, say: String, note: String, quiet: String, who: String, faces: [Face], more: Int, names: String, ends: [End] }
    struct Demo: Decodable, Equatable { var title: String, sub: String, clock: String, playing: Bool, state: String, btn: String, speeds: [Named], at: String, note: String }
    struct Wipe: Decodable, Equatable { var title: String, sub: String, btn: String, text: String, bring: String }
    var title: String, sub: String, chief: Chief, autos: [Auto], lead: String, asks: Asks, did: Did, brain: Brain, hours: Hours, color: Words, wipe: Wipe
    struct Law: Decodable, Equatable { var name: String, url: String }
    var demo: Demo?                              // 正式版照真的時間走，沒有這一段
    var law: Law?                                // 隱私權政策整頁的網址；示範版沒有
}

struct SettingsView: View {
    @Environment(Shell.self) private var shell
    @Environment(\.openURL) private var openURL
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("cset") { (p: SettingsPage) in
            Framed(title: p.title, page: "cover") { past in
                Text(p.title).font(.ming(35, .largeTitle)).headline(past)
                Text(p.sub).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
                chief(p.chief).padding(.top, 18)
            } rest: {
                VStack(alignment: .leading, spacing: 14) { AutoBox(list: p.autos); Text(p.lead).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
                Part(title: p.asks.title, sub: p.asks.sub) { AskList(list: p.asks.rows) }
                Part(title: p.did.title) { did(p.did) }
                Part(title: p.brain.title) { VStack(spacing: 0) { ForEach(p.brain.rows) { r in IconRow(icon: Icon.name(r.icon), title: r.title, text: r.text) { go(r.id) } }; IconRow(icon: "square.grid.2x2.fill", title: "小工具", text: "放在桌面、鎖定畫面，按一下就在聽") { shell.go("widgets") }; Hair() } }
                HoursPart(h: p.hours)
                Part(title: p.color.title, sub: p.color.text) { ColorPick(list: shell.theme.choices, at: shell.theme.id) { id in Task { await shell.act("color", ["id": .str(id)]) } } }
                if let d = p.demo { DemoPart(d: d, w: p.wipe) } else { Part(title: p.wipe.title, sub: p.wipe.sub) { WipeBox(w: p.wipe) } }
                if let l = p.law, let u = URL(string: l.url) { UnderLink(l.name) { openURL(u) }.accessibilityAddTraits(.isLink) }
            }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func go(_ id: String) {
        switch id {
        case "every": shell.toTab("tree", ["face": "schedule", "view": "recur"])
        case "modules": shell.go("modules", ["tab": "skills"])
        default: shell.go(id)
        }
    }
    /// 幫你派工的那一位：點了取名字、換角色
    private func chief(_ c: SettingsPage.Chief) -> some View {
        Button { desk.open(.chief) } label: {
            HStack(spacing: 14) {
                BotFace(c.face, size: 58)
                VStack(alignment: .leading, spacing: 2) { Text(c.kick).font(.note).foregroundStyle(Color.ink3); Text(c.name).font(.ming(20, .title3)).lineLimit(1).minimumScaleFactor(0.7) }
                Spacer(minLength: 6)
                HStack(spacing: 4) { Text(c.go).font(.footnote.weight(.semibold)); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.fixedSize()
            }
            .padding(.leading, 12).padding(.trailing, 16).padding(.vertical, 12).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.white.opacity(0.55)) }.contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    @ViewBuilder private func did(_ d: SettingsPage.Did) -> some View {
        if d.rows.isEmpty { Text(d.none).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
        else { VStack(spacing: 0) { ForEach(d.rows) { r in FeedLine(r: r).overlay(alignment: .top) { Hair() }.transition(.move(edge: .top).combined(with: .opacity)) }; Hair() } }
    }
}

// MARK: 開關

/// 自動執行和下面三個：打開「自動執行」整塊變成天空藍，另外兩個就跟著鎖在「開」
private struct AutoBox: View {
    let list: [SettingsPage.Auto]
    @Environment(Shell.self) private var shell
    var body: some View {
        Box(fill: list.first?.on == true ? shell.theme["sky"].soft : .shelf, pad: 18) {
            VStack(spacing: 0) {
                ForEach(Array(list.enumerated()), id: \.element.id) { i, x in
                    HStack(spacing: 14) {
                        VStack(alignment: .leading, spacing: 3) { Text(x.name).font(.ming(i == 0 ? 23 : 17.5, i == 0 ? .title2 : .headline)); Text(x.text).font(.note).foregroundStyle(Color.ink3).lineSpacing(2).contentTransition(.opacity) }
                            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityHidden(true)
                        Flip(label: x.say, on: x.on) { v in await shell.act("auto", ["id": .str(x.id), "on": .bool(v)], as: Bool.self) ?? !v }.disabled(x.lock).accessibilityHint(x.text)
                    }
                    .padding(.top, i == 0 ? 0 : 14).padding(.bottom, i == list.count - 1 ? 0 : 14).overlay(alignment: .top) { if i > 0 { Hair(color: .ink.opacity(0.1)) } }
                }
            }
        }
        .animation(.glide, value: list)
    }
}
/// 「這一種事直接做，還是先問你」：一列一個開關（每個功能那一頁也用）
struct AskLine: Decodable, Equatable, Identifiable { var id: String, name: String, text: String, on: Bool }
struct AskList: View {
    let list: [AskLine]
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(spacing: 0) {
            ForEach(list) { a in
                HStack(spacing: 14) {
                    VStack(alignment: .leading, spacing: 2) { Text(a.name).font(.ming(17, .headline)); Text(a.text).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).contentTransition(.opacity) }
                        .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityHidden(true)
                    Flip(label: "\(a.name)：直接做，不問我", on: a.on) { v in await shell.act("askOn", ["id": .str(a.id), "on": .bool(v)], as: Bool.self) ?? !v }.accessibilityHint(a.text)
                }
                .padding(.vertical, 12).frame(minHeight: 60).overlay(alignment: .top) { Hair() }
            }
            Hair()
        }
    }
}

// MARK: 對外發送的時段

private struct HoursPart: View {
    let h: SettingsPage.Hours
    @Environment(Shell.self) private var shell
    var body: some View {
        Part(title: h.title, sub: h.sub) {
            Box(pad: 18) {
                VStack(alignment: .leading, spacing: 44) {
                    HStack(alignment: .top, spacing: 12) { ForEach(h.ends) { e in end(e) } }
                    GeometryReader { g in day(g.size.width) }.frame(height: 62).accessibilityElement(children: .ignore).accessibilityLabel(h.say).accessibilityValue(h.now)
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                StateTag(mark: Mark(k: h.ok ? "run" : "", t: h.state))
                Text(h.quiet).lineSpacing(3)
                Text(h.note).lineSpacing(3).contentTransition(.opacity)
            }
            .font(.footnote).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 8) { Text(h.who).font(.footnote.weight(.bold)); HStack(spacing: 10) { Faces(list: h.faces, more: h.more, size: 30); Text(h.names).font(.footnote).foregroundStyle(Color.ink2) } }.accessibilityElement(children: .combine)
        }
    }
    /// 幾點開始、幾點結束：大字是現在的，下面早一小時、晚一小時
    private func end(_ e: SettingsPage.End) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(e.name).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
            Text(e.text).font(.fat(33)).contentTransition(.numericText()).animation(.slap, value: e.text)
            HStack(spacing: 0) { step("minus", e.less, e.id, -1); Rectangle().fill(Color.hair).frame(width: 1, height: 22); step("plus", e.more, e.id, 1) }
                .frame(height: 46).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.paper) }.sensoryFeedback(.selection, trigger: e.text)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore).accessibilityLabel(e.name).accessibilityValue(e.text)
        .accessibilityAdjustableAction { d in if d == .increment, e.more { move(e.id, 1) } else if d == .decrement, e.less { move(e.id, -1) } }
    }
    private func step(_ icon: String, _ can: Bool, _ id: String, _ by: Int) -> some View {
        Button { move(id, by) } label: { Image(systemName: icon).font(.system(size: 15, weight: .bold)).frame(maxWidth: .infinity, maxHeight: .infinity).contentShape(Rectangle()) }.buttonStyle(.card).disabled(!can).opacity(can ? 1 : 0.3)
    }
    private func move(_ id: String, _ by: Int) { Task { await shell.act("hour", ["id": .str(id), "by": .int(by)]) } }
    /// 一天 24 小時：可以發的那一段上顏色，黑線是現在
    private func day(_ w: CGFloat) -> some View {
        let one = w / 24, x = w * h.at, box = RoundedRectangle(cornerRadius: 12, style: .continuous)
        return ZStack(alignment: .topLeading) {
            box.fill(Color.paper).frame(width: w, height: 40)
            box.fill(shell.theme.cover.soft).overlay { Text(h.can).font(.footnote.weight(.bold)) }.frame(width: one * CGFloat(h.to - h.from), height: 40).offset(x: one * CGFloat(h.from))
            RoundedRectangle(cornerRadius: 1).fill(Color.ink).frame(width: 2, height: 50).offset(x: x - 1, y: -6)
            Text(h.now).font(.caption2.weight(.semibold)).foregroundStyle(Color.paper).fixedSize().padding(.horizontal, 9).frame(height: 21).background { Capsule().fill(Color.ink) }.position(x: Swift.min(Swift.max(36, x), w - 36), y: -16)
            ForEach([0, 6, 12, 18, 24], id: \.self) { n in
                Text("\(n)").font(.caption2.weight(.medium)).foregroundStyle(Color.ink2).fixedSize().frame(width: 30, alignment: n == 0 ? .leading : n == 24 ? .trailing : .center).offset(x: one * CGFloat(n) - (n == 0 ? 0 : n == 24 ? 30 : 15), y: 46)
            }
        }
        .frame(width: w, alignment: .topLeading).animation(.glide, value: h)
    }
}

// MARK: 示範時間、重新開始

private struct DemoPart: View {
    let d: SettingsPage.Demo, w: SettingsPage.Wipe
    @Environment(Shell.self) private var shell
    var body: some View {
        Part(title: d.title, sub: d.sub) {
            Box(pad: 18) {
                VStack(alignment: .leading, spacing: 18) {
                    HStack(alignment: .bottom, spacing: 12) {
                        VStack(alignment: .leading, spacing: 8) { Text(d.state).font(.note).foregroundStyle(Color.ink2).contentTransition(.opacity); NowClock(at: d.clock, size: 32, back: .paper) }.accessibilityElement(children: .ignore).accessibilityLabel(d.state).accessibilityValue(d.clock)
                        Spacer(minLength: 4)
                        Button { Task { await shell.act("play", ["on": .bool(!d.playing)]) } } label: { Label(d.btn, systemImage: d.playing ? "pause.fill" : "play.fill").contentTransition(.symbolEffect(.replace)) }.buttonStyle(ZoButton(kind: .soft, back: .paper)).fixedSize()
                    }
                    Seg(list: d.speeds.map { Seg.One(id: $0.id, name: $0.name) }, at: d.at, back: .shelf2) { id in Task { await shell.act("speed", ["id": .str(id)]) } }.accessibilityElement(children: .contain).accessibilityLabel("示範時間的速度")
                    Text(d.note).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
                }
            }
            WipeBox(w: w)
        }
    }
}
/// 重設示範資料（正式版：清空 bot 的事）。按了就做，提示留久一點；關掉 app 之前都拿得回來
private struct WipeBox: View {
    let w: SettingsPage.Wipe
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { Task { await shell.act("wipe") } } label: { Label(w.btn, systemImage: "arrow.clockwise") }.buttonStyle(.softWide)
            Text(w.text).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
            if !w.bring.isEmpty { Button { Task { await shell.act("bring") } } label: { Label(w.bring, systemImage: "arrow.uturn.backward") }.buttonStyle(ZoButton(kind: .ghost, wide: true)).transition(.opacity.combined(with: .offset(y: -8))) }
        }
        .animation(.glide, value: w)
    }
}
