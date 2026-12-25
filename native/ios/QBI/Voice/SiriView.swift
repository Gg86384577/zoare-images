import AppIntents
import SwiftUI

// 「嘿 Siri」那一頁：裝好就能說的四句。點一句，看 Siri 會怎麼回 —— 照現在真的情況說，但這裡只是看看，什麼都不會動。

struct SiriPage: Decodable, Equatable {
    struct Say: Decodable, Equatable, Identifiable { var id: String, say: String, does: String }
    struct Line: Decodable, Equatable { var me: Bool, t: String }
    struct Faq: Decodable, Equatable { var q: String, a: String }
    var title: String, sub: String, name: String, says: [Say], at: String, chores: [Named], what: String, talk: [Line], note: String
    var locked: String, hard: String, aloud: Bool, eg: [Heard.Try], faq: [Faq]
}

struct SiriView: View {
    @State private var at: String
    @State private var what = "patrol"
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    init(at: String = "tell") { _at = State(initialValue: at) }
    var body: some View {
        Load("siri", ["id": .str(at), "what": .str(what)]) { (p: SiriPage) in
            Framed(title: "嘿 Siri", page: "cover") { past in top(p, past) } rest: {
                VStack(alignment: .leading, spacing: 14) {
                    VStack(spacing: 0) { ForEach(p.says) { s in line(s, p).overlay(alignment: .top) { Hair() } }; Hair() }
                    Text(p.note).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                }
                VStack(spacing: 10) { tell("lock", p.locked); tell("hand.raised", p.hard) }
                HStack(spacing: 14) {
                    VStack(alignment: .leading, spacing: 3) { Text("把回答唸出來").font(.ming(17.5, .headline)); Text("在 QBI bot 裡面講的時候，不用看畫面也知道聽懂了沒").font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }.accessibilityHidden(true)
                    Spacer(minLength: 4)
                    Flip(label: "把回答唸出來", on: p.aloud) { v in await shell.act("aloud", ["on": .bool(v)]) != nil ? v : !v }
                }
                .padding(.vertical, 15).overlay(alignment: .top) { Hair() }.overlay(alignment: .bottom) { Hair() }
                VStack(spacing: 0) { IconRow(icon: "square.grid.2x2.fill", title: "小工具", text: "放一顆麥克風在桌面，按一下就在聽") { shell.go("widgets") }; Hair() }
                Part(title: "可以這樣交代", sub: "點一句看示範，按了才會真的做") { TryList(list: p.eg) { desk.open(.voice($0, "demo", 0)) } }
                Part(title: "常見問題") {
                    VStack(spacing: 0) { ForEach(p.faq, id: \.q) { f in Fold(title: f.q) { Text(f.a).font(.subheadline).foregroundStyle(Color.ink3).lineSpacing(4).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true) } }; Hair() }
                    ShortcutsLink()          // iPhone 自己的按鈕：打開「捷徑」裡 QBI bot 的那一格
                }
            }
            .dock { Button { desk.open(.voice("", "", 0)) } label: { Label("試講一次", systemImage: "mic.fill") }.buttonStyle(.inkTall).padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8) }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func spoke(_ s: SiriPage.Say, _ p: SiriPage) -> String { s.id == "go" ? "叫 QBI bot 去\(p.chores.first { $0.id == p.what }?.name ?? "海巡")" : s.say }

    private func top(_ p: SiriPage, _ past: Binding<Bool>) -> some View {
        let now = p.says.first { $0.id == p.at }.map { spoke($0, p) } ?? ""
        return VStack(alignment: .leading, spacing: 4) {
            Text(p.title).font(.ming(35, .largeTitle)).lineSpacing(3).minimumScaleFactor(0.7).fixedSize(horizontal: false, vertical: true).headline(past)
            Text(p.sub).font(.footnote).lineSpacing(3)
            VStack(spacing: 16) {
                Call(key: now)
                Text("「嘿 Siri，\(now)」").font(.ming(21, .title3)).lineSpacing(4).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).contentTransition(.opacity)
            }
            .frame(maxWidth: .infinity).padding(.top, 26).padding(.bottom, 6)
        }
    }
    /// 一句：點開看 Siri 怎麼回。第四句可以換成別件事
    private func line(_ s: SiriPage.Say, _ p: SiriPage) -> some View {
        let open = p.at == s.id
        return VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.glide) { at = s.id } } label: {
                HStack(alignment: .top, spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) { Text("「\(spoke(s, p))」").font(.ming(18, .headline)).lineSpacing(3); Text(s.does).font(.note).foregroundStyle(Color.ink2).lineSpacing(3) }.fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 4)
                    Image(systemName: open ? "waveform" : "play.fill").font(.system(size: open ? 15 : 12, weight: .bold)).foregroundStyle(open ? Color.ink : .ink2).frame(width: 22, height: 24).contentTransition(.symbolEffect(.replace))
                }
                .multilineTextAlignment(.leading).padding(.vertical, 15).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(open ? [.isButton, .isSelected] : .isButton).accessibilityHint("看 Siri 會怎麼回")
            if open {
                VStack(alignment: .leading, spacing: 16) {
                    if s.id == "go" { Flow { ForEach(p.chores) { c in Chip(text: c.name, on: c.id == p.what) { withAnimation(.glide) { what = c.id } } } } }
                    Script(lines: p.talk, key: "\(p.at) \(p.what)")
                }
                .padding(.bottom, 20).transition(.opacity)
            }
        }
    }
    private func tell(_ icon: String, _ text: String) -> some View {
        Box { HStack(alignment: .firstTextBaseline, spacing: 12) { Image(systemName: icon).font(.system(size: 15, weight: .semibold)).frame(width: 18); Text(text).font(.footnote).lineSpacing(4).fixedSize(horizontal: false, vertical: true) } }.accessibilityElement(children: .combine)
    }
}

/// 封面上的聲音記號：換一句就跳一下，像剛說完那一句。點了試講
private struct Call: View {
    let key: String
    @State private var talking = false
    @Environment(Desk.self) private var desk
    var body: some View {
        Button { desk.open(.voice("", "", 0)) } label: { Orb(look: .idle, size: 112, talking: talking, fill: .paper) }
            .buttonStyle(.card).accessibilityLabel("試講一次")
            .task(id: key) { talking = true; try? await Task.sleep(for: .milliseconds(1500)); talking = false }
    }
}

/// 一來一回的對話：一句一句跑出來。位置先留好，下面的字不會被推來推去
private struct Script: View {
    let lines: [SiriPage.Line], key: String
    @State private var shown = 0
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(lines.enumerated()), id: \.offset) { i, l in
                let on = still || i < shown
                says(l).opacity(on ? 1 : 0).offset(y: on ? 0 : 10).scaleEffect(on ? 1 : 0.97, anchor: l.me ? .bottomTrailing : .bottomLeading)
            }
        }
        .task(id: key) {
            shown = 0
            for i in 1...max(1, lines.count) {
                try? await Task.sleep(for: .milliseconds(i == 1 ? 160 : 620))
                guard !Task.isCancelled else { return }
                withAnimation(.slap) { shown = i }
            }
        }
    }
    private func says(_ l: SiriPage.Line) -> some View {
        HStack(alignment: .bottom, spacing: 8) {
            if l.me { Spacer(minLength: 40) } else { Circle().fill(shell.theme.cover.soft).frame(width: 28, height: 28).overlay { HStack(spacing: 1.6) { ForEach(0..<5, id: \.self) { i in Capsule().fill(Color.ink).frame(width: 1.8, height: 11 * Orb.rest[i]) } } }.accessibilityHidden(true) }
            Text(l.t).font(.subheadline).lineSpacing(4).foregroundStyle(l.me ? Color.paper : .ink).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 14).padding(.vertical, 10).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(l.me ? Color.ink : .shelf) }
            if !l.me { Spacer(minLength: 24) }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(l.me ? "你說：\(l.t)" : "Siri 回：\(l.t)")
    }
}
