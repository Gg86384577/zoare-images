import SwiftUI

// 每月 AI 用量：幾月＋一句結論 → 每個 AI 做了多少 → 調度員的建議 → 一個 AI 一張（用掉幾 % 是最大的字）→ 最忙的 bot → 這半年 → 這些數字怎麼來的。
// 要寫的字、長條多長，都是大腦（native/brain/desk/usage.js）說的，跟網頁同一份。

struct UsagePage: Decodable, Equatable {
    struct Word: Decodable, Equatable { var t: String, b: Bool }
    struct Head: Decodable, Equatable { var n: String, unit: String, sub: String, before: String, after: String, demo: Bool, prev: String, next: String, how: String }
    struct Empty: Decodable, Equatable { var title: String, go: String, ais: [AiMark] }
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, color: String, shape: String, jobs: String, n: Int, pct: Int, few: Bool }
    struct Share: Decodable, Equatable { var title: String, rows: [Row], bar: [Slice], nums: [Kpi], line: String }
    struct Moved: Decodable, Equatable { var title: String, text: String, tag: String, undo: String, ok: String }
    struct Tips: Decodable, Equatable { var title: String, list: [Tip]; var moved: Moved? }
    struct Fee: Decodable, Equatable { var text: String, fee: Int }
    struct Ais: Decodable, Equatable { var title: String, list: [AiUse]; var fee: Fee? }
    struct Bots: Decodable, Equatable { var title: String, sub: String, few: Int, more: String, less: String, rows: [RankRow] }
    struct Line: Decodable, Equatable { var icon: String, title: String, text: String }
    struct Btn: Decodable, Equatable { var text: String, on: Bool }
    struct Note: Decodable, Equatable { var title: String, rows: [Line]; var btn: Btn? }
    var title: String, key: String, head: Head, say: [Word], seen: String, tips: Tips, ais: Ais, bots: Bots, note: Note
    var empty: Empty?
    var share: Share?
    var trend: Trend?
}
/// 一格數字：98 小時。big＝「多 16%」那一種：數字用雜誌數字、字用明體
struct Kpi: Decodable, Equatable {
    struct Part: Decodable, Equatable { var t: String, n: Bool }
    var n: String, unit: String, text: String, big: [Part]
}
/// 官方用量的狀態：顏色之外一定有圖示和字
struct UseState: Decodable, Equatable { var k: String, icon: String, t: String }
/// 一個 bot 一列：第幾名、做了多久、幾件
struct RankRow: Decodable, Equatable, Identifiable {
    var id: String, no: Int, name: String, old: String, ais: [AiMark], pct: Int, time: String, jobs: String, mods: String
    var face: Face?
}

struct UsageView: View {
    @State private var month: String
    @State private var jump: String?
    @State private var how = false
    @State private var land: String              // 從 AI 的面板按「看用量」進來：直接帶到那一張
    @Environment(Shell.self) private var shell
    init(month: String, ai: String) { _month = State(initialValue: month); _land = State(initialValue: ai) }
    var body: some View {
        Load("usage", ["month": .str(month)]) { (p: UsagePage) in
            Framed(title: p.title, page: "cover", jump: $jump, jumpAt: .top) { past in top(p, past) } rest: {
                if let e = p.empty { empty(e) }
                if let s = p.share { SharePart(s: s) }
                if p.tips.moved != nil || !p.tips.list.isEmpty { TipsPart(tips: p.tips) }
                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(p.ais.title).font(.ming(23)).accessibilityAddTraits(.isHeader)
                        Spacer(minLength: 8)
                        if let f = p.ais.fee { HStack(alignment: .firstTextBaseline, spacing: 6) { Text(f.text).font(.note).foregroundStyle(Color.ink2); Price(n: f.fee, size: 20) }.fixedSize().accessibilityElement(children: .combine) }
                    }
                    ForEach(p.ais.list) { a in AiCard(a: a, month: p.key).id("ai-\(a.id)") }
                }
                if !p.bots.rows.isEmpty { RankPart(b: p.bots) }
                if let t = p.trend { TrendPart(t: t) { go($0) }.id(p.key) }
                NotePart(note: p.note, open: how).id("how-\(how)")
            }
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { show() } label: { Image(systemName: "info.circle") }.tint(.ink).accessibilityLabel(p.head.how) } }
            .task(id: p.seen) { if !p.seen.isEmpty { await shell.act("digestSeen", ["month": .str(p.seen)]) } }
            .task { if !land.isEmpty { try? await Task.sleep(for: .milliseconds(420)); jump = "ai-\(land)"; land = "" } }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func go(_ to: String) { withAnimation(.glide) { month = to } }
    private func show() { how = true; later { jump = "how-true" } }
    @ViewBuilder private func top(_ p: UsagePage, _ past: Binding<Bool>) -> some View {
        HStack(spacing: 2) {
            step("chevron.left", p.head.prev, p.head.before)
            HStack(alignment: .firstTextBaseline, spacing: 5) { Text(p.head.n).font(.fat(27)).contentTransition(.numericText()); Text(p.head.unit).font(.subheadline.weight(.bold)); Text(p.head.sub).font(.footnote) }.accessibilityElement(children: .combine)
            step("chevron.right", p.head.next, p.head.after)
            Spacer(minLength: 4)
            if p.head.demo { Button { show() } label: { Text("示範數字").font(.caption.weight(.bold)).padding(.horizontal, 9).frame(minHeight: 24).background { RoundedRectangle(cornerRadius: 7, style: .continuous).fill(Color.white.opacity(0.6)) }.frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityHint("看說明") }
        }
        .padding(.leading, -14)
        p.say.reduce(Text("")) { $0 + Text($1.t) }.font(.ming(31, .largeTitle)).lineSpacing(4).headline(past)
    }
    private func step(_ icon: String, _ say: String, _ to: String) -> some View {
        Button { go(to) } label: { Image(systemName: icon).font(.system(size: 17, weight: .semibold)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).disabled(to.isEmpty).opacity(to.isEmpty ? 0.25 : 1).accessibilityLabel(say)
    }
    private func empty(_ e: UsagePage.Empty) -> some View {
        VStack(spacing: 14) {
            HStack(spacing: 10) { ForEach(Array(e.ais.enumerated()), id: \.offset) { _, a in AiBadge(shape: a.shape, color: a.color, scale: 1.8) } }
            Text(e.title).font(.ming(20, .title3)).multilineTextAlignment(.center).lineSpacing(3)
            if !e.go.isEmpty { Button(e.go) { shell.toTab("give") }.buttonStyle(.soft) }
        }
        .frame(maxWidth: .infinity).padding(.vertical, 12)
    }
}

// MARK: 每個 AI 做了多少

private struct SharePart: View {
    let s: UsagePage.Share
    var body: some View {
        Part(title: s.title) {
            AiBar(bar: s.bar, height: 22)
            VStack(spacing: 0) {
                ForEach(s.rows) { r in
                    HStack(spacing: 10) {
                        AiFill(color: r.color, shape: r.shape).frame(width: 16, height: 16).clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                        Text(r.name).font(.body.weight(.bold)).lineLimit(1)
                        Spacer(minLength: 6)
                        Text(r.jobs).font(.note).foregroundStyle(Color.ink2).monospacedDigit()
                        (Text(r.few ? "<1" : "\(r.pct)").font(.fat(27)) + Text("%").font(.fat(15))).contentTransition(.numericText(value: Double(r.pct))).frame(minWidth: 74, alignment: .trailing)
                    }
                    .padding(.vertical, 10).overlay(alignment: .bottom) { Hair() }.accessibilityElement(children: .combine)
                }
            }
            KpiBox(list: s.nums)
            if !s.line.isEmpty { Text(s.line).font(.note).foregroundStyle(Color.ink2) }
        }
    }
}
/// 三格數字
struct KpiBox: View {
    let list: [Kpi]
    var back = Color.shelf
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(list.enumerated()), id: \.offset) { i, k in
                VStack(spacing: 5) {
                    line(k).lineLimit(1).minimumScaleFactor(0.6).contentTransition(.numericText())
                    Text(k.text).font(.caption).foregroundStyle(Color.ink2).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
                }
                .padding(.horizontal, 4).frame(maxWidth: .infinity).overlay(alignment: .leading) { if i > 0 { Rectangle().fill(Color.hair).frame(width: 1, height: 44) } }
                .accessibilityElement(children: .combine)
            }
        }
        .padding(.vertical, 15).padding(.horizontal, 4).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(back) }.animation(.slap, value: list)
    }
    private func line(_ k: Kpi) -> Text {
        if k.big.isEmpty { return Text(k.n).font(.fat(25)) + Text(k.unit.isEmpty ? "" : " \(k.unit)").font(.caption.weight(.bold)) }
        return k.big.reduce(Text("")) { $0 + Text($1.t).font($1.n ? .fat(24) : .ming(19, .title3)) }
    }
}

// MARK: 建議

struct Tip: Decodable, Equatable, Identifiable {
    struct Side: Decodable, Equatable { var name: String; var face: Face?; var ai: AiMark? }
    struct Last: Decodable, Equatable, Identifiable { var id: String, name: String, pct: Double, text: String }
    struct Move: Decodable, Equatable { var from: Side, to: Side, gain: String, gainSay: [String], span: String, rows: [Last], how: String, room: String, lead: Bool, skip: String, swap: String }
    struct Hint: Decodable, Equatable { var icon: String, text: String, act: String, go: String, ai: String }
    var id: String, title: String, demo: String
    var move: Move?
    var hint: Hint?
}
private struct TipsPart: View {
    let tips: UsagePage.Tips
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Part(title: tips.title) {
            if let m = tips.moved { moved(m).transition(.scale(scale: 0.96).combined(with: .opacity)) }
            ForEach(tips.list) { t in Group { if let m = t.move { move(t, m) } else if let h = t.hint { hint(t, h) } }.transition(.asymmetric(insertion: .opacity, removal: .offset(x: 24).combined(with: .opacity))) }
        }
        .animation(.glide, value: tips)
    }
    private func act(_ name: String, _ args: Args = [:]) { Task { await shell.act(name, args) } }
    /// 剛剛換過去的：看得到換了什麼、可以復原
    private func moved(_ m: UsagePage.Moved) -> some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 9) {
                StateTag(mark: Mark(k: "done", t: m.tag))
                Text(m.title).font(.ming(20, .title3)).lineSpacing(3)
                Text(m.text).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(3)
                Spread { Button { act("moveBack") } label: { Label(m.undo, systemImage: "arrow.uturn.backward") }.buttonStyle(Pale(kind: .white)); Button(m.ok) { act("moveOk") }.buttonStyle(Pale(kind: .white)) }.padding(.top, 6)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
    /// 誰換給誰、多撐幾天、怎麼算的。只有最重要的那一個用黑按鈕
    private func move(_ t: Tip, _ m: Tip.Move) -> some View {
        Box(fill: shell.theme["lemon"].soft, pad: 18) {
            VStack(alignment: .leading, spacing: 14) {
                Text(t.title).font(.ming(22, .title2)).lineSpacing(3)
                HStack(spacing: 4) { side(m.from); Image(systemName: "arrow.right").font(.system(size: 17, weight: .semibold)).accessibilityLabel("換給"); side(m.to) }.padding(.vertical, 14).padding(.horizontal, 8).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.paper) }
                HStack(alignment: .firstTextBaseline, spacing: 6) { Text(m.gainSay.first ?? ""); Text(m.gain).font(.fat(40, .largeTitle)); Text(m.gainSay.last ?? "") }.font(.subheadline.weight(.bold)).accessibilityElement(children: .combine)
                VStack(alignment: .leading, spacing: 10) {
                    Text(m.span).font(.note).foregroundStyle(Color.ink2)
                    ForEach(m.rows) { r in HStack(spacing: 10) { Text(r.name).font(.footnote.weight(.bold)).frame(width: 46, alignment: .leading); Bar(pct: Int(r.pct.rounded()), height: 10, back: .white.opacity(0.75)); Text(r.text).font(.footnote.weight(.bold)).monospacedDigit().frame(minWidth: 52, alignment: .trailing) }.accessibilityElement(children: .combine) }
                }
                Label(m.room, systemImage: "checkmark").font(.footnote.weight(.bold))
                Text(t.demo.isEmpty ? m.how : "【\(t.demo)】\(m.how)").font(.note).foregroundStyle(Color.ink3).lineSpacing(3)
                Spread { Button(m.skip) { act("tipSkip", ["id": .str(t.id)]) }.buttonStyle(Pale(kind: .faint)); Button(m.swap) { act("tipDo", ["id": .str(t.id)]) }.buttonStyle(Pale(kind: m.lead ? .ink : .white)) }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
    private func side(_ s: Tip.Side) -> some View {
        VStack(spacing: 5) { if let f = s.face { BotFace(f, size: 58, calm: true) }; Text(s.name).font(.subheadline.weight(.bold)).lineLimit(1); if let a = s.ai { AiTag(ai: a) } }.frame(maxWidth: .infinity).accessibilityElement(children: .combine)
    }
    /// 其他的建議：一行講完，最多一個動作
    private func hint(_ t: Tip, _ h: Tip.Hint) -> some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 7) {
                HStack(spacing: 9) { Image(systemName: Icon.name(h.icon)).font(.system(size: 16, weight: .semibold)); Text(t.title).font(.subheadline.weight(.bold)); Spacer(minLength: 30) }
                Text(t.demo.isEmpty ? h.text : "【\(t.demo)】\(h.text)").font(.footnote).foregroundStyle(Color.ink2).lineSpacing(3)
                if !h.act.isEmpty { Button { h.go == "ease" ? shell.toTab("tree", ["face": "schedule", "view": "recur"]) : desk.open(.useLook(h.ai, false)) } label: { HStack(spacing: 4) { Text(h.act); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.font(.subheadline.weight(.bold)).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .overlay(alignment: .topTrailing) { Button { act("tipSkip", ["id": .str(t.id)]) } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.ink2).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).padding(6).accessibilityLabel("先不要：\(t.title)") }
    }
}

// MARK: 一個 AI 一張

struct AiUse: Decodable, Equatable, Identifiable {
    struct Fee: Decodable, Equatable { var ask: Bool, text: String, per: String }
    struct Stick: Decodable, Equatable { var h: Double, on: Bool }
    struct Team: Decodable, Equatable { var text: String, faces: [Face?]; var n: Int? }
    var id: String, ai: AiMark, usedSay: String, left: String, round: String, say: String, src: String, demo: String, old: String, edit: Bool, fill: String, nums: [Kpi], fee: Fee, spark: [Stick], sparkSay: String, team: Team
    var state: UseState?
    var used: Int?
    var mark: Double?
}
private struct AiCard: View {
    let a: AiUse, month: String
    @Environment(Desk.self) private var desk
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 16) {
                if a.edit { Button { desk.open(.useLook(a.id, false)) } label: { top }.buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton) } else { top.accessibilityElement(children: .combine) }
                KpiBox(list: a.nums, back: .paper)
                HStack(alignment: .center, spacing: 12) {
                    if a.fee.ask { Button { desk.open(.useLook(a.id, true)) } label: { HStack(spacing: 4) { Text(a.fee.text); Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold)) }.font(.footnote.weight(.bold)).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
                    else { VStack(alignment: .leading, spacing: 3) { Text(a.fee.text).font(.footnote); if !a.fee.per.isEmpty { Text(a.fee.per).font(.footnote.weight(.bold)) } } }
                    Spacer(minLength: 0)
                    if !a.spark.isEmpty { Sticks(list: a.spark, say: a.sparkSay) }
                }
                Button { desk.open(.useTeam(a.id, month)) } label: {
                    HStack(spacing: 10) {
                        if !a.team.faces.isEmpty { HStack(spacing: 6) { ForEach(Array(a.team.faces.enumerated()), id: \.offset) { _, f in if let f { BotFace(f, size: 34, calm: true) } } } }
                        (Text(a.team.n.map { "\($0) " } ?? "").bold() + Text(a.team.text)).font(.footnote).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                        Chev()
                    }
                    .padding(.top, 12).frame(minHeight: 50).contentShape(Rectangle()).overlay(alignment: .top) { Hair() }
                }
                .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
            }
        }
    }
    private var top: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) { AiBadge(shape: a.ai.shape, color: a.ai.color, scale: 1.15); Text(a.ai.name).font(.ming(22, .title2)).lineLimit(1); Spacer(minLength: 6); if let s = a.state { UseBadge(s: s) } }
            if let u = a.used {
                HStack(alignment: .lastTextBaseline, spacing: 6) {
                    (Text("\(u)").font(.fat(48, .largeTitle)) + Text("%").font(.fat(20))).contentTransition(.numericText(value: Double(u))); Text(a.usedSay).font(.footnote.weight(.bold))
                    Spacer(minLength: 6)
                    if !a.left.isEmpty { (Text(a.left).bold() + Text("重置").foregroundStyle(Color.ink2)).font(.footnote) }
                }
            }
            if a.used != nil || a.edit { Gauge(pct: a.used, mark: a.mark, say: a.round) }
            Text(a.say).font(.subheadline.weight(.bold)).lineSpacing(3).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            if !a.src.isEmpty || !a.old.isEmpty {
                HStack(spacing: 8) {
                    if !a.demo.isEmpty { Text(a.demo).font(.caption.weight(.bold)).padding(.horizontal, 8).frame(minHeight: 23).background { RoundedRectangle(cornerRadius: 7, style: .continuous).fill(Color.paper) } }
                    if !a.src.isEmpty { Text(a.src).font(.note).underline(a.edit, color: .ink2).foregroundStyle(Color.ink2) }
                    if !a.old.isEmpty { Text(a.old).font(.note).foregroundStyle(Color.ink2) }
                }
            }
            if !a.fill.isEmpty { Label(a.fill, systemImage: "plus").font(.subheadline.weight(.bold)).padding(.horizontal, 16).frame(minHeight: 44).background { RoundedRectangle(cornerRadius: Round.button, style: .continuous).fill(Color.paper) } }
        }
        .contentShape(Rectangle())
    }
}
/// 用量的狀態小標：快用完了、夠用…
struct UseBadge: View {
    let s: UseState
    @Environment(Shell.self) private var shell
    var body: some View {
        Label { Text(s.t) } icon: { Image(systemName: Icon.name(s.icon)).font(.system(size: 11, weight: .bold)) }.font(.caption.weight(.bold)).labelStyle(.titleAndIcon).padding(.horizontal, 9).frame(minHeight: 25)
            .background { RoundedRectangle(cornerRadius: 8, style: .continuous).fill(s.k == "stuck" ? shell.theme["tomato"].vivid : s.k == "need" ? shell.theme["lemon"].vivid : s.k == "wait" ? Color.track : .paper) }.fixedSize()
    }
}
/// 用掉多少的長條；下面那一小豎＝這一輪過到哪了，黑的超過它就是用太快
struct Gauge: View {
    let pct: Int?, mark: Double?, say: String
    var body: some View {
        VStack(spacing: 3) {
            Bar(pct: pct ?? 0, height: 12, back: .paper).opacity(pct == nil ? 0.6 : 1)
            if let mark {
                GeometryReader { g in
                    let w = g.size.width, x = Swift.min(w - 1, Swift.max(1, w * mark / 100)), right = mark < 55
                    Rectangle().fill(Color.ink).frame(width: 2, height: 17).offset(x: x - 1)
                    Text(say).font(.caption).foregroundStyle(Color.ink2).lineLimit(1).frame(width: Swift.max(0, right ? w - x - 7 : x - 7), alignment: right ? .leading : .trailing).offset(x: right ? x + 7 : 0)
                }
                .frame(height: 18)
            }
        }
        .accessibilityHidden(true)
    }
}
/// 半年的六根小長條
private struct Sticks: View {
    let list: [AiUse.Stick], say: String
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        HStack(alignment: .bottom, spacing: 4) { ForEach(Array(list.enumerated()), id: \.offset) { i, s in RoundedRectangle(cornerRadius: 3, style: .continuous).fill(s.on ? Color.ink : .ink.opacity(0.2)).frame(width: 10, height: shown || still ? Swift.max(3, 36 * s.h / 100) : 3).animation(.spring(response: 0.6, dampingFraction: 0.8).delay(Double(i) * 0.05), value: shown) } }
            .frame(height: 36, alignment: .bottom).onAppear { shown = true }.accessibilityElement().accessibilityLabel(say)
    }
}

// MARK: 最忙的 bot

private struct RankPart: View {
    let b: UsagePage.Bots
    @State private var all = false
    var body: some View {
        Part(title: b.title, sub: b.sub) {
            RankList(rows: all ? b.rows : Array(b.rows.prefix(b.few)))
            if b.rows.count > b.few { Button { withAnimation(.glide) { all.toggle() } } label: { HStack(spacing: 6) { Text(all ? b.less : b.more); Image(systemName: all ? "chevron.up" : "chevron.down").font(.system(size: 11, weight: .bold)) } }.buttonStyle(.softWide) }
        }
    }
}
struct RankList: View {
    let rows: [RankRow]
    var body: some View {
        VStack(spacing: 0) {
            ForEach(rows) { r in
                HStack(spacing: 12) {
                    Text("\(r.no)").font(.fat(19)).frame(width: 24)
                    if let f = r.face { BotFace(f, size: 40, calm: true) }
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 6) { Text(r.name).font(.subheadline.weight(.bold)).lineLimit(1); ForEach(Array(r.ais.enumerated()), id: \.offset) { _, a in AiBadge(shape: a.shape, color: a.color, scale: 0.85) }; if !r.old.isEmpty { Text(r.old).font(.caption).foregroundStyle(Color.ink2).lineLimit(1) } }
                        Bar(pct: r.pct, height: 6)
                        if !r.mods.isEmpty { Text(r.mods).font(.caption).foregroundStyle(Color.ink2).lineLimit(2) }
                    }
                    VStack(alignment: .trailing, spacing: 2) { Text(r.time).font(.subheadline.weight(.bold)).monospacedDigit(); Text(r.jobs).font(.note).foregroundStyle(Color.ink2).monospacedDigit() }.lineLimit(1).fixedSize().frame(minWidth: 62, alignment: .trailing)
                }
                .padding(.vertical, 11).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine)
            }
            Hair()
        }
    }
}

// MARK: 這半年

struct Trend: Decodable, Equatable {
    struct Tick: Decodable, Equatable { var n: String, y: Double }
    struct Fill: Decodable, Equatable { var color: String, shape: String, n: Int }
    struct Key: Decodable, Equatable { var color: String, shape: String, name: String, n: String }
    struct Col: Decodable, Equatable, Identifiable { var id: String, name: String, h: Double, ghost: Double, on: Bool, say: String, parts: [Fill], n: String, go: String, keys: [Key], hope: String }
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, list: [String], sum: String }
    var title: String, chart: String, table: String, pick: String, ticks: [Tick], cols: [Col], heads: [AiMark], sum: String, rows: [Row]
}
private struct TrendPart: View {
    let t: Trend
    let go: (String) -> Void
    @State private var at = ""
    @State private var table = false
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var still
    private let tall: CGFloat = 190
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack { Text(t.title).font(.ming(23)).accessibilityAddTraits(.isHeader); Spacer(minLength: 8); Button(table ? t.chart : t.table) { withAnimation(.glide) { table.toggle() } }.font(.note.weight(.medium)).foregroundStyle(Color.ink2).frame(minHeight: 44).buttonStyle(.plain) }
            if table { sheet.transition(.opacity) } else { chart.transition(.opacity); if let c = t.cols.first(where: { $0.id == (at.isEmpty ? t.pick : at) }) { read(c) } }
        }
        .onAppear { shown = true }
    }
    private var chart: some View {
        VStack(spacing: 8) {
            ZStack(alignment: .bottom) {
                ForEach(Array(t.ticks.enumerated()), id: \.offset) { _, k in
                    HStack(spacing: 8) { Text(k.n).font(.slim(12)).foregroundStyle(Color.ink2).frame(width: 30, alignment: .trailing); Rectangle().fill(Color.hair).frame(height: 1) }.frame(height: 14).offset(y: 7 - tall * k.y / 100)
                }
                HStack(alignment: .bottom, spacing: 10) { ForEach(t.cols) { c in column(c) } }.padding(.leading, 40)
            }
            .frame(height: tall + 8, alignment: .bottom)
            HStack(spacing: 10) { ForEach(t.cols) { c in Text(c.name).font(.caption.weight(on(c) ? .bold : .regular)).foregroundStyle(on(c) ? Color.ink : .ink2).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity) } }.padding(.leading, 40).accessibilityHidden(true)
        }
        .sensoryFeedback(.selection, trigger: at)
    }
    private func on(_ c: Trend.Col) -> Bool { c.id == (at.isEmpty ? t.pick : at) }
    private func column(_ c: Trend.Col) -> some View {
        let h = tall * (shown || still ? c.h : 0) / 100
        return Button { withAnimation(.glide) { at = c.id } } label: {
            VStack(spacing: 2) {
                Spacer(minLength: 0)
                if c.ghost > 0 { UnevenRoundedRectangle(topLeadingRadius: 6, topTrailingRadius: 6, style: .continuous).strokeBorder(Color.ink2, style: StrokeStyle(lineWidth: 1, dash: [4, 3])).frame(height: Swift.max(4, tall * c.ghost / 100)) }
                VStack(spacing: 2) { ForEach(Array(c.parts.reversed().enumerated()), id: \.offset) { _, p in AiFill(color: p.color, shape: p.shape).frame(height: Swift.max(2, (h - 2 * CGFloat(c.parts.count - 1)) * CGFloat(p.n) / CGFloat(Swift.max(1, c.parts.reduce(0) { $0 + $1.n })))) } }
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: 6, topTrailingRadius: 6, style: .continuous)).animation(.spring(response: 0.7, dampingFraction: 0.86), value: shown)
            }
            .frame(maxWidth: .infinity, minHeight: tall, maxHeight: tall, alignment: .bottom).opacity(on(c) ? 1 : 0.55).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(!c.on).accessibilityLabel(c.say).accessibilityAddTraits(on(c) ? .isSelected : [])
    }
    private func read(_ c: Trend.Col) -> some View {
        Box(pad: 16) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(c.name).bold(); Text(t.sum); Text(c.n).font(.fat(25)).contentTransition(.numericText()); Text("件")
                    Spacer(minLength: 6)
                    if !c.go.isEmpty { Button { go(c.id) } label: { HStack(spacing: 3) { Text(c.go); Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold)) }.font(.footnote.weight(.bold)).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain) }
                }
                .font(.subheadline)
                if !c.keys.isEmpty { Flow(gap: 16, line: 8) { ForEach(Array(c.keys.enumerated()), id: \.offset) { _, k in HStack(spacing: 6) { AiFill(color: k.color, shape: k.shape).frame(width: 13, height: 13).clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous)); Text(k.name).font(.footnote); Text(k.n).font(.footnote.weight(.bold)).monospacedDigit() } } } }
                if !c.hope.isEmpty { Text(c.hope).font(.note).foregroundStyle(Color.ink2) }
            }
        }
    }
    /// 同一張圖的數字版
    private var sheet: some View {
        Grid(alignment: .trailing, horizontalSpacing: 8, verticalSpacing: 0) {
            GridRow { Text("").gridColumnAlignment(.leading); ForEach(Array(t.heads.enumerated()), id: \.offset) { _, a in VStack(spacing: 4) { AiBadge(shape: a.shape, color: a.color, scale: 0.9); Text(a.name).font(.caption2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.6) } }; Text(t.sum).font(.caption2.weight(.bold)) }.padding(.vertical, 9)
            ForEach(t.rows) { r in
                Rectangle().fill(Color.hair).frame(height: 1).gridCellColumns(t.heads.count + 2)
                GridRow { Text(r.name).font(.footnote.weight(.bold)); ForEach(Array(r.list.enumerated()), id: \.offset) { _, n in Text(n).font(.footnote).monospacedDigit() }; Text(r.sum).font(.footnote.weight(.bold)).monospacedDigit() }.padding(.vertical, 12)
            }
        }
    }
}

// MARK: 這些數字怎麼來的

private struct NotePart: View {
    let note: UsagePage.Note, open: Bool
    @Environment(Shell.self) private var shell
    var body: some View {
        Fold(title: note.title, open: open) {
            VStack(alignment: .leading, spacing: 18) {
                ForEach(Array(note.rows.enumerated()), id: \.offset) { _, r in
                    HStack(alignment: .top, spacing: 14) { Image(systemName: Icon.name(r.icon)).font(.system(size: 15, weight: .semibold)).frame(width: 20); VStack(alignment: .leading, spacing: 3) { Text(r.title).font(.subheadline.weight(.bold)); Text(r.text).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(3) } }.fixedSize(horizontal: false, vertical: true)
                }
                if let b = note.btn { Button { Task { await shell.act("demoShow", ["on": .bool(!b.on)]) } } label: { Label(b.text, systemImage: "eye") }.buttonStyle(.softWide) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
