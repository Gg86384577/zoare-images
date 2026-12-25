import SwiftUI

/// 用講的交代：一整張的面板。對著中間那顆圓說話，字一個一個浮出來；聽懂了圓就縮到旁邊，把聽懂的事說回來
struct VoiceSheet: View {
    let text: String, from: String
    var left = 0
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("mic") { (m: MicPage) in VoiceBody(v: Voice(mic: m, shell: shell, desk: desk, left: left), text: text, from: from) }
            .background(Color.paper).hant().presentationDetents([.large]).presentationDragIndicator(.visible).presentationBackground(Color.paper).presentationCornerRadius(32)
    }
}

private struct VoiceBody: View {
    @State var v: Voice
    let text: String, from: String
    @FocusState private var typing: Bool
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scene
    private var side: Bool { if v.phase == .type { return true }; guard v.phase == .page, let p = v.page?.phase else { return false }; return !["half", "done", "kept"].contains(p) }
    private var look: Orb.Look {
        switch v.phase {
        case .listen: v.permit ? .idle : v.paused ? .pause : .listen
        case .think: .think
        case .type: .idle
        case .page: switch v.page?.phase ?? "" { case "done", "kept": .done; case "half": .half; case "deaf": .deaf; default: .idle }
        }
    }
    var body: some View {
        VStack(spacing: 0) { head; middle; foot }
            .overlay(alignment: .bottom) { ToastView(up: 90).animation(.slap, value: shell.toast) }
            .task { Pocket.voice = v; v.begin(text, from) }
            .onDisappear { v.leave(); if Pocket.voice === v { Pocket.voice = nil } }
            .onChange(of: scene) { _, now in if now == .background { v.away() } }
            .onReceive(NotificationCenter.default.publisher(for: Pocket.listen)) { _ in if v.free { v.hear() } }
            .onChange(of: shell.tick) { v.refresh() }
            .onChange(of: v.phase) { _, now in typing = now == .type }
            .sheet(isPresented: $v.pick) { PickSheet(title: "指定 bot") { v.hand($0) } }
    }

    private var head: some View {
        HStack(spacing: 4) {
            VStack(alignment: .leading, spacing: 1) {
                Text(v.mic.name).font(.ming(20, .title3)).lineLimit(1).accessibilityAddTraits(.isHeader)
                Text(v.now).font(.footnote.weight(.medium)).foregroundStyle(Color.ink2).contentTransition(.opacity).animation(.linear(duration: 0.2), value: v.now).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            Button { v.toggleAloud() } label: {
                Label(v.aloud ? "會唸出來" : "不出聲", systemImage: v.aloud ? "speaker.wave.2.fill" : "speaker.slash.fill").font(.footnote.weight(.semibold)).contentTransition(.symbolEffect(.replace))
                    .foregroundStyle(v.aloud ? Color.ink : .ink2).padding(.horizontal, 13).frame(minHeight: 36).background { Capsule().fill(Color.shelf) }.frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityLabel("把回答唸出來").accessibilityValue(v.aloud ? "開" : "關")
            Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("關閉")
        }
        .padding(.leading, Gap.side).padding(.trailing, 8).padding(.top, 20).padding(.bottom, 6)
    }

    // MARK: 中間

    private var middle: some View {
        GeometryReader { g in
            ScrollView {
                VStack(spacing: 0) {
                    if v.phase == .type { Color.clear.frame(height: 12) } else { Spacer(minLength: 0); Spacer(minLength: 0) }
                    content
                    Spacer(minLength: 0); Spacer(minLength: 0); Spacer(minLength: 0)
                }
                .padding(.horizontal, Gap.side).padding(.vertical, 16).frame(minHeight: g.size.height)
            }
            .scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
        }
    }
    private var content: some View {
        let lay = side ? AnyLayout(HStackLayout(alignment: .top, spacing: 16)) : AnyLayout(VStackLayout(alignment: .center, spacing: 60))
        return VStack(alignment: side ? .leading : .center, spacing: 0) {
            if v.phase == .page, v.page?.said == true { saidPart.padding(.bottom, 20).transition(.opacity) }
            lay {
                Button { v.tap() } label: { Orb(look: look, size: side ? 56 : 156, talking: v.talking, power: v.power).contentShape(Circle()) }
                    .buttonStyle(.plain).padding(.top, side ? 2 : 40).accessibilityLabel(hint)
                words.frame(maxWidth: .infinity, alignment: side ? .leading : .center).multilineTextAlignment(side ? .leading : .center)
            }
            more.padding(.top, side ? 20 : 16)
        }
        .frame(maxWidth: .infinity)
    }
    private var hint: String {
        switch v.phase { case .listen: v.demo ? "直接看結果" : "說完了"; case .think: "正在想"; case .type: "再說一次"; case .page: v.page?.hint ?? "再說一次" }
    }

    /// 最上面：你剛剛說的那句，和它下面三顆小的
    private var saidPart: some View {
        VStack(alignment: .trailing, spacing: 2) {
            ForEach(v.warn, id: \.text) { note($0.icon, $0.text) }
            if v.cut || v.full { note("info", v.full ? v.mic.full : v.mic.cut) }
            MyWords(text: v.said, lines: v.said.count > 90 ? 3 : nil)
            HStack(spacing: 18) {
                if v.page?.redo == true { small("再說一次", "mic") { v.hear() } }
                if !v.demo, !v.full, v.page?.phase != "deaf" { small("接著說", "plus") { v.hear(keep: true) } }
                small("改用打字", "edit") { v.type() }
            }
        }
    }
    private func note(_ icon: String, _ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: Icon.name(icon)).font(.system(size: 13, weight: .bold)); Text(text).font(.footnote.weight(.semibold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
            .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme["lemon"].soft) }.padding(.bottom, 10)
    }
    private func small(_ t: String, _ icon: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) { Label(t, systemImage: Icon.name(icon)).font(.footnote.weight(.semibold)).foregroundStyle(Color.ink2).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card)
    }

    /// 圓旁邊的字：在聽的時候是他說的話，想好了是要說回去的話
    @ViewBuilder private var words: some View {
        if v.phase == .listen || v.phase == .think || v.page?.phase == "half" {
            let none = v.said.isEmpty, long = v.said.count > 40
            Text(none ? (v.demo ? "…" : v.permit ? v.mic.words.allow : v.mic.words.empty) : v.said + (v.page?.phase == "half" ? "…" : ""))
                .font(.ming(long ? 20 : 26, .title)).lineSpacing(long ? 6 : 8).foregroundStyle(none ? Color.ink2 : .ink).contentTransition(.opacity)
                .frame(minHeight: 80, alignment: .top).fixedSize(horizontal: false, vertical: true).transition(.opacity)
        } else if let p = v.page {
            let big = p.phase == "done" || p.phase == "kept"
            VStack(alignment: side ? .leading : .center, spacing: big ? 9 : 5) {
                if !p.kick.isEmpty { HStack(spacing: 8) { Text(p.kick).font(.footnote.weight(.medium)).foregroundStyle(Color.ink2); if let l = p.level { StateTag(mark: l) } } }
                Text(p.title).font(.ming(big ? 32 : 24, .title)).lineSpacing(6).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                if !p.note.isEmpty { Text(p.note).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
                if v.offer { Button { v.speak(again: true) } label: { Label("唸給我聽", systemImage: "speaker.wave.2.fill") }.buttonStyle(.soft).padding(.top, 8).transition(.opacity) }
            }
            .id(p.title + p.phase).transition(.opacity)
        }
    }

    /// 下面的內容：派誰做、記住了什麼、可以怎麼說
    @ViewBuilder private var more: some View {
        if v.phase == .listen, !v.demo {
            Text(v.said.isEmpty ? v.mic.words.tip : v.mic.words.more).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(4).multilineTextAlignment(.center).opacity(v.said.isEmpty ? 1 : 0)
        } else if v.phase == .type, let p = v.page { writing(p) }
        else if v.phase == .page, let p = v.page {
            VStack(alignment: side ? .leading : .center, spacing: 22) {
                if !p.tip.isEmpty { Text(p.tip).font(.subheadline).foregroundStyle(Color.ink2).multilineTextAlignment(.center) }
                if let x = p.paper { paper(x) }
                if let t = p.tries { tries(t) }
                if !p.lines.isEmpty { VStack(spacing: 7) { ForEach(p.lines, id: \.self) { Text($0).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(3).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true) } } }
                if let a = p.also { also(a) }
                if !p.asides.isEmpty { VStack(alignment: side ? .leading : .center, spacing: 0) { ForEach(p.asides, id: \.text) { a in aside(a) } } }
            }
            .id(p.phase + p.title).transition(.opacity.combined(with: .offset(y: 14)))
        }
    }
    private func aside(_ a: Heard.Act) -> some View {
        Button { v.run(a) } label: { HStack(spacing: 7) { if !a.icon.isEmpty { Image(systemName: Icon.name(a.icon)).font(.system(size: 13, weight: .bold)) }; Text(a.text).underline().multilineTextAlignment(.leading) }.font(.subheadline.weight(.bold)).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card)
    }
    /// 說回來的那一塊：樹（誰先誰後）、哪裡會先問你、幾點好
    private func paper(_ x: Heard.Paper) -> some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 16) {
                if let t = x.tree { StepTree(b: t) }
                if !x.team.isEmpty { Flow(gap: 10) { Text(x.team).font(.caption.weight(.semibold)); ForEach(x.ais, id: \.ai.name) { a in HStack(spacing: 5) { AiBadge(shape: a.ai.shape, color: a.ai.color, scale: 0.8); Text(a.n > 0 ? "\(a.ai.name) \(a.n)" : a.ai.name).font(.note).foregroundStyle(Color.ink2) } } } }
                if let f = x.skill { FactRows(f: f) }
                if !x.facts.isEmpty {
                    if x.tree != nil { Hair() }
                    VStack(alignment: .leading, spacing: 14) { ForEach(x.facts, id: \.text) { fact($0) } }
                }
            }
        }
        .accessibilityElement(children: .contain).accessibilityLabel(x.label)
    }
    private func fact(_ f: Heard.Fact) -> some View {
        HStack(spacing: 12) {
            Image(systemName: Icon.name(f.icon)).font(.system(size: 14, weight: .bold)).frame(width: 36, height: 36)
                .background { Circle().fill(f.tone == "need" ? shell.theme["lemon"].soft : f.tone == "hot" ? shell.theme["alt"].soft : .paper) }.accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(f.text).font(.subheadline.weight(.bold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                if !f.hint.isEmpty { Text(f.hint).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true) }
            }
        }
        .accessibilityElement(children: .combine)
    }
    private func tries(_ t: Heard.Tries) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) { Text(t.title).font(.subheadline.weight(.bold)); Text("示範").font(.caption.weight(.semibold)).padding(.horizontal, 9).frame(minHeight: 23).background { Capsule().fill(Color.shelf) } }
            TryList(list: t.list) { v.play($0) }
        }
    }
    private func also(_ a: Heard.Also) -> some View {
        Box { VStack(alignment: .leading, spacing: 5) { Text(a.kick).font(.footnote).foregroundStyle(Color.ink2); Text(a.title).font(.ming(17.5, .headline)).lineSpacing(4); if !a.note.isEmpty { Text(a.note).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(3) } }.frame(maxWidth: .infinity, alignment: .leading) }
    }
    /// 改用打字：按鈕放在輸入框正下方，鍵盤才不會蓋住
    private func writing(_ p: Heard) -> some View {
        VStack(spacing: 14) {
            TextField("要交代的事", text: $v.typed, prompt: Text(v.mic.eg).foregroundStyle(Color.ink2), axis: .vertical).lineLimit(4...8).font(.body.weight(.medium)).lineSpacing(4).focused($typing).submitLabel(.done)
                .padding(16).overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(typing ? Color.ink : .hair2, lineWidth: typing ? 2 : 1) }
                .onChange(of: v.typed) { was, now in
                    if now.count == was.count + 1, now.last == "\n", now.dropLast() == was { v.typed = was; v.done() }
                    else if now.contains("\n") { v.typed = String(now.replacingOccurrences(of: "\n", with: " ").prefix(v.mic.max)) }
                    else if now.count > v.mic.max { v.typed = String(now.prefix(v.mic.max)) }
                }
            HStack(spacing: 10) { ForEach(p.acts, id: \.text) { act($0) } }
        }
    }

    // MARK: 最下面的按鈕

    @ViewBuilder private var foot: some View {
        HStack(spacing: 10) {
            switch v.phase {
            case .listen:
                if v.demo { Button("直接看結果") { v.jump() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true)) }
                else {
                    Button { v.type() } label: { Label("改用打字", systemImage: "pencil") }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
                    if !v.said.isEmpty { Button { v.stop() } label: { Label("說完了", systemImage: "checkmark") }.buttonStyle(ZoButton(kind: .ink, tall: true, wide: true)).transition(.scale(scale: 0.8).combined(with: .opacity)) }
                }
            case .page: if let p = v.page { ForEach(p.acts, id: \.text) { act($0) } }
            default: EmptyView()
            }
        }
        .animation(.slap, value: v.said.isEmpty).animation(.smooth(duration: 0.3), value: v.page?.acts)
        .padding(.horizontal, Gap.side).padding(.top, 10).padding(.bottom, 8)
    }
    private func act(_ a: Heard.Act) -> some View {
        Button { v.run(a) } label: { HStack(spacing: 7) { if !a.icon.isEmpty { Image(systemName: a.run == "go" || a.run == "done" ? "checkmark" : Icon.name(a.icon)).font(.system(size: 14, weight: .bold)) }; Text(a.text) } }
            .buttonStyle(ZoButton(kind: a.kind == "ink" ? .ink : .soft, tall: true, wide: true))
    }
}

/// 示範句：點了就像真的在說一樣跑一遍（「嘿 Siri」那一頁也用）
struct TryList: View {
    let list: [Heard.Try]
    let run: (String) -> Void
    var body: some View {
        VStack(spacing: 0) {
            ForEach(list, id: \.text) { x in
                Button { run(x.text) } label: {
                    HStack(spacing: 14) {
                        VStack(alignment: .leading, spacing: 4) { Text(x.note).font(.note).foregroundStyle(Color.ink2); Text(x.text).font(.ming(17, .headline)).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
                        Spacer(minLength: 4)
                        Image(systemName: "play.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2)
                    }
                    .padding(.vertical, 14).contentShape(Rectangle())
                }
                .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityLabel("示範：\(x.text)")
            }
            Hair()
        }
    }
}
