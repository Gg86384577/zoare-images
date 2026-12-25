import SwiftUI

// 接上 AI：Claude、ChatGPT、Grok、Muse 各接一次，之後它們自己來領工作；開新專案、新 Code 會自己報到，變成一個 bot。
//   link        最上面一張小樹狀圖看哪幾家接上了，下面一家一列；自己加進來的 bot 也在這裡
//   link {ai}   這一家怎麼接：一步一步照做，要貼的都有複製鈕

struct LinkPage: Decodable, Equatable {
    struct Way: Decodable, Equatable, Identifiable { var id: String, name: String, k: String, line: String, tag: Mark, ai: AiMark }
    struct Mine: Decodable, Equatable, Identifiable { var id: String, name: String, line: String, kind: String, face: Face }
    struct Faq: Decodable, Equatable { var q: String, a: String }
    struct All: Decodable, Equatable { var title: String, sub: String, chief: Face, rows: [Way], siri: Words, joined: String, joinedSub: String, none: String, mine: [Mine], more: String, sample: String, faq: [Faq] }
    struct Site: Decodable, Equatable { var label: String, url: String }
    struct Step: Decodable, Equatable, Identifiable {
        var n: Int, title: String, how: String, copy: String, key: Bool, plain: Bool, label: String, hint: String, bare: Bool, ok: Bool, can: Bool
        var site: Site?
        var id: Int { n }
    }
    struct One: Decodable, Equatable {
        var id: String, name: String, k: String, line: String, tag: Mark, ai: AiMark, title: String, url: String, live: Bool, ready: Bool, login: Bool, demo: String
        var how: String, howSub: String, names: String, keep: String, keepSub: String, fresh: String, off: String, sureFresh: Sure, sureOff: Sure
        var wait: String, fail: String, again: String, cta: String, steps: [Step]
    }
    var all: All?
    var one: One?
}

struct LinkView: View {
    let ai: String                               // 空的＝每一家現在怎樣
    var body: some View {
        Load("link", ["ai": .str(ai)]) { (p: LinkPage) in
            if let a = p.all { AllWays(a: a) } else if let o = p.one { OneWay(o: o) }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
}
/// AI 的標誌放在一格裡；還沒接上的只有一圈線
private struct MarkTile: View {
    let ai: AiMark
    var on = true, back = Color.paper
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        AiBadge(shape: ai.shape, color: ai.color, scale: 1.3).frame(width: 46, height: 46).background { if on { shape.fill(back) } }.overlay { if !on { shape.strokeBorder(Color.ink.opacity(0.4), lineWidth: 1.5) } }
    }
}

// MARK: 每一家現在怎樣

private struct AllWays: View {
    let a: LinkPage.All
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Framed(title: a.title, page: "cover") { past in
            Text(a.title).font(.ming(35, .largeTitle)).lineSpacing(3).minimumScaleFactor(0.7).fixedSize(horizontal: false, vertical: true).headline(past)
            Text(a.sub).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            WayMap(chief: a.chief, rows: Array(a.rows.prefix(5))).padding(.top, 20)
        } rest: {
            VStack(spacing: 0) { ForEach(a.rows) { r in way(r).overlay(alignment: .top) { Hair() } }; siri.overlay(alignment: .top) { Hair() }; Hair() }
            Part(title: a.joined, sub: a.joinedSub) {
                if a.mine.isEmpty { Text(a.none).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
                else { VStack(spacing: 0) { ForEach(a.mine) { m in mine(m).overlay(alignment: .top) { Hair() }.transition(.asymmetric(insertion: .opacity.combined(with: .scale(scale: 0.96)), removal: .opacity)) }; Hair() } }
                if !a.more.isEmpty { UnderLink(a.more) { shell.toTab("bots", ["view": "all"]) } }
                if !a.sample.isEmpty { Button { Task { await shell.act("linkTry") } } label: { Label(a.sample, systemImage: "plus") }.buttonStyle(.soft) }
            }
            Part(title: "常見問題") { VStack(spacing: 0) { ForEach(a.faq, id: \.q) { f in Fold(title: f.q) { Text(f.a).font(.subheadline).foregroundStyle(Color.ink3).lineSpacing(4).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true) } }; Hair() } }
        }
    }
    private func way(_ r: LinkPage.Way) -> some View {
        Button { shell.go("link", ["ai": .str(r.id)]) } label: {
            HStack(spacing: 14) {
                MarkTile(ai: r.ai, back: .shelf)
                VStack(alignment: .leading, spacing: 3) { Text(r.name).font(.ming(17.5, .headline)); Text(r.line).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
                Spacer(minLength: 4); StateTag(mark: r.tag); Chev()
            }
            .padding(.vertical, 13).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    /// Siri 不用接：它是你的嘴巴，不是來領工作的
    private var siri: some View {
        Button { shell.go("siri") } label: {
            HStack(spacing: 14) {
                Image(systemName: "waveform").font(.system(size: 19, weight: .semibold)).frame(width: 46, height: 46).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }
                VStack(alignment: .leading, spacing: 3) { Text(a.siri.title).font(.ming(17.5, .headline)); Text(a.siri.text).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
                Spacer(minLength: 4); Chev()
            }
            .padding(.vertical, 13).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    private func mine(_ m: LinkPage.Mine) -> some View {
        Button { desk.open(.bot(m.id)) } label: {
            HStack(spacing: 14) {
                BotFace(m.face, size: 46)
                VStack(alignment: .leading, spacing: 3) { Text(m.name).font(.ming(17.5, .headline)).lineLimit(1); Text(m.line).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading)
                Spacer(minLength: 4); StateTag(mark: Mark(k: "", t: m.kind)); Chev()
            }
            .padding(.vertical, 12).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}
/// 調度員在上面，一家一條線接下來：接上的是實線、有工作在往下送的會流動，還沒接的是虛線
private struct WayMap: View {
    let chief: Face, rows: [LinkPage.Way]
    @State private var grown = false
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        VStack(spacing: 2) {
            BotFace(chief, size: 84)
            GeometryReader { g in ZStack { ForEach(Array(rows.enumerated()), id: \.element.id) { i, r in line(r.k, from: g.size.width / 2, to: g.size.width / CGFloat(rows.count) * (CGFloat(i) + 0.5), tall: g.size.height) } } }.frame(height: 46)
            HStack(alignment: .top, spacing: 0) {
                ForEach(rows) { r in VStack(spacing: 7) { MarkTile(ai: r.ai, on: r.k != "none"); Text(r.name).font(.footnote.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(r.k == "none" ? Color.ink3 : .ink) }.padding(.horizontal, 2).frame(maxWidth: .infinity) }
            }
        }
        .frame(maxWidth: CGFloat(rows.count) * 96).frame(maxWidth: .infinity).accessibilityHidden(true)
        .onAppear { withAnimation(.easeOut(duration: 0.7).delay(0.15)) { grown = true } }
    }
    @ViewBuilder private func line(_ k: String, from a: CGFloat, to b: CGFloat, tall: CGFloat) -> some View {
        let draw: (inout Path) -> Void = { p in p.move(to: CGPoint(x: a, y: 0)); p.addCurve(to: CGPoint(x: b, y: tall), control1: CGPoint(x: a, y: tall * 0.65), control2: CGPoint(x: b, y: tall * 0.35)) }
        if k == "on", grown || still { Flowing(live: !still, draw).transition(.opacity) }
        else if k == "none" { Path(draw).stroke(Color.ink.opacity(0.45), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [0.5, 6])) }
        else { Path(draw).trim(from: 0, to: grown || still ? 1 : 0).stroke(Color.ink, style: StrokeStyle(lineWidth: 2, lineCap: .round)) }
    }
}

// MARK: 這一家怎麼接

private struct OneWay: View {
    let o: LinkPage.One
    @State private var busy = false              // 正在看接上了沒
    @State private var bad = false               // 網址沒拿到
    @State private var ask: Sure?
    @State private var off = false               // 正在問的是哪一個：先不要接｜換一個新的網址
    @Environment(Shell.self) private var shell
    var body: some View {
        Framed(title: o.title, page: "cover") { past in
            HStack(spacing: 12) { MarkTile(ai: o.ai); StateTag(mark: o.tag, white: true) }
            Text(o.title).font(.ming(35, .largeTitle)).lineSpacing(3).minimumScaleFactor(0.7).fixedSize(horizontal: false, vertical: true).headline(past).padding(.top, 14)
            Text(o.line).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).contentTransition(.opacity).padding(.top, 4)
        } rest: {
            if !o.demo.isEmpty { Box { HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: "info.circle").font(.system(size: 15, weight: .semibold)); Text(o.demo).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true) } }.accessibilityElement(children: .combine).padding(.top, -10) }
            VStack(alignment: .leading, spacing: 16) {
                Part(title: o.how, sub: o.howSub) { VStack(spacing: 0) { ForEach(o.steps) { s in StepRow(s: s, o: o, bad: bad, again: fetch).overlay(alignment: .top) { Hair() } }; Hair() } }
                Text(o.names).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
            }
            if o.live, o.ready {
                Part(title: o.keep, sub: o.keepSub) {
                    HStack(spacing: 8) {
                        Button { off = false; ask = o.sureFresh } label: { Label(o.fresh, systemImage: "lock") }.buttonStyle(.soft)
                        Button(o.off) { off = true; ask = o.sureOff }.buttonStyle(.ghost)
                    }
                }
            }
        }
        .dock { if !o.cta.isEmpty { Button { look() } label: { Label(o.cta, systemImage: "arrow.clockwise") }.buttonStyle(.inkTall).disabled(busy).padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8) } }
        .asks($ask, role: .destructive) { sure() }
        .task { if o.live, !o.ready { fetch() } }
        .task(id: o.k) { await wait() }
        .onChange(of: o.k) { was, now in if was == "none", now != "none", !busy { shell.say("\(o.name) 接上了") } }          // 他在別的地方貼好，這裡自己看到的
    }
    /// 先把這一家的網址準備好。登入過期了就帶他去後台
    private func fetch() {
        if bad, o.login { shell.toTab("office"); return }
        bad = false
        Task { bad = await shell.act("linkUrl", ["ai": .str(o.id)], as: Bool.self) != true }
    }
    private func look() { busy = true; Task { await shell.act("linkCheck", ["ai": .str(o.id)]); busy = false } }
    /// 等它接上的時候，二十秒看一次
    private func wait() async {
        while o.live, o.k == "none" || o.k == "idle" {
            try? await Task.sleep(for: .seconds(20))
            guard !Task.isCancelled else { return }
            await shell.act("linkLook")
        }
    }
    private func sure() {
        let stop = off
        Task { if await shell.act(stop ? "linkOff" : "linkFresh", ["ai": .str(o.id)]) != nil, stop { shell.back() } }
    }
}
/// 一步：號碼（做到了變成勾）、一句怎麼做、要貼的那一段和複製鈕
private struct StepRow: View {
    let s: LinkPage.Step, o: LinkPage.One, bad: Bool
    let again: () -> Void
    @Environment(Shell.self) private var shell
    @Environment(\.openURL) private var openURL
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            ZStack { Circle().fill(Color.ink); if s.ok { Image(systemName: "checkmark").font(.system(size: 13, weight: .heavy)).transition(.scale) } else { Text("\(s.n)").font(.slim(14)) } }.foregroundStyle(Color.paper).frame(width: 30, height: 30).animation(.slap, value: s.ok)
                .accessibilityElement(children: .ignore).accessibilityLabel(s.ok ? "第 \(s.n) 步，做好了" : "第 \(s.n) 步")
            VStack(alignment: .leading, spacing: 8) {
                Text(s.title).font(.headline).lineSpacing(3).padding(.top, 3).accessibilityAddTraits(.isHeader)
                Text(s.how).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(4)
                if !s.copy.isEmpty { if s.key, !o.ready { missing } else { paste } }
                if !s.hint.isEmpty { Text(s.hint).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(4).padding(.leading, 13).overlay(alignment: .leading) { Capsule().fill(Color.hair2).frame(width: 2) }.padding(.top, 4) }
            }
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 20)
    }
    /// 網址還沒拿到：正在準備，或沒拿到、再試一次
    private var missing: some View {
        VStack(alignment: .leading, spacing: 10) {
            block { HStack(spacing: 10) { if !bad { ProgressView().tint(.ink2) }; Text(bad ? o.fail : o.wait).font(.subheadline).foregroundStyle(Color.ink2) } }
            if bad { Button(o.again, action: again).buttonStyle(.soft) }
        }
        .padding(.top, 4)
    }
    private var paste: some View {
        VStack(alignment: .leading, spacing: 10) {
            block { Text(verbatim: s.copy).font(.subheadline).lineSpacing(5).textSelection(.enabled) }
            Flow(gap: 8, line: 8) {
                if s.can { Button { copy(s.copy, shell, say: "複製好了") } label: { Label(s.label, systemImage: "doc.on.doc") }.buttonStyle(.soft) }
                if let w = s.site, let u = URL(string: w.url) { Button { openURL(u) } label: { HStack(spacing: 6) { Text(w.label); Image(systemName: "arrow.up.right").font(.system(size: 12, weight: .bold)) } }.buttonStyle(.ghost) }
                if s.bare, s.can { Button("只複製網址") { copy(o.url, shell, say: "網址複製好了") }.buttonStyle(.ghost) }
            }
        }
        .padding(.top, 4)
    }
    private func block<C: View>(@ViewBuilder _ content: () -> C) -> some View { content().padding(16).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color.shelf) } }
}
