import SwiftUI

/// 交代：跟調度員說一句話
struct GiveView: View {
    @State private var opened = false
    @FocusState private var typing: Bool
    @Environment(Talk.self) private var talk
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        @Bindable var talk = talk
        Load("give") { (g: GivePage) in
            let first = g.list.isEmpty && !talk.busy
            Framed(title: "交代", page: "cover", jump: $talk.jump, jumpAt: .top) { past in top(g, first, past) } rest: {
                if first { Part(title: "可以這樣說", sub: "點一句，馬上試") { SayList(list: g.says) { send($0) } } } else { chat(g) }
            }
            .dock(float: true) { Composer(text: $talk.typed, max: g.max, busy: talk.busy, typing: $typing, send: { send(talk.typed) }, mic: { typing = false; desk.open(.voice("", "", 0)) }) }
            .onChange(of: g, initial: true) { _, now in talk.page = now }
            .onAppear {                                                 // 回到聊到一半的對話：從你最後說的那一句看起
                guard !opened else { return }
                opened = true
                if let me = g.list.last(where: { $0.kind == "me" }) { Task { try? await Task.sleep(for: .milliseconds(80)); talk.jump = me.id } }
            }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { typing = false; desk.open(.says) } label: { Image(systemName: "list.bullet") }.tint(.ink).accessibilityLabel("範例句、清空對話") } }
        // 別的頁帶過來的：prefill 先放在格子裡讓你接著打、say 直接說
        .onChange(of: shell.parcel["give"], initial: true) { _, p in
            guard let p else { return }
            shell.parcel["give"] = nil
            if let t = p["say"]?.string { send(t) } else if let t = p["prefill"]?.string { talk.typed = t; typing = true }
        }
    }
    private func send(_ text: String, job: String = "") { typing = false; Task { await talk.send(text, job: job, shell, desk) } }

    private func top(_ g: GivePage, _ first: Bool, _ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                Text(first ? g.title : "交代").font(.ming(first ? 29 : 35, .largeTitle)).lineSpacing(5).fixedSize(horizontal: false, vertical: true).headline(past)
                Spacer(minLength: 4)
                BotFace(g.chief, size: first ? 84 : 72)
            }
            if first, !g.how.isEmpty { Text(g.how).font(.subheadline).foregroundStyle(Color.ink3).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
            HStack(spacing: 8) { Blink(size: 8, color: shell.theme["sky"].vivid); Text(g.disp).font(.footnote.weight(.semibold)).contentTransition(.opacity) }.accessibilityElement(children: .combine)
            SimNote(note: g.note).padding(.top, 2)
        }
    }
    private func chat(_ g: GivePage) -> some View {
        let list = talk.shown(g.list)
        return VStack(alignment: .leading, spacing: 14) {
            if !g.stamp.isEmpty { Text(g.stamp).font(.caption).foregroundStyle(Color.ink2).frame(maxWidth: .infinity) }
            ForEach(Array(list.enumerated()), id: \.element.id) { i, c in
                CardView(c: c, nth: order(c, list)) { text, job in send(text, job: job) }
                    .padding(.top, c.kind == "me" && i > 0 ? 12 : 0).id(c.id)
                    .transition(.asymmetric(insertion: .offset(y: 18).combined(with: .opacity).animation(.glide.delay(Double(order(c, list)) * 0.135)), removal: .opacity))
            }
            if talk.thinking { Thinking(face: g.chief.with("work"), words: g.think).transition(.asymmetric(insertion: .offset(y: 18).combined(with: .opacity), removal: .opacity)) }
        }
        .accessibilityElement(children: .contain).accessibilityLabel("你和\(g.name)的對話")
    }
    /// 剛出來的第幾張（一張一張接著上來）
    private func order(_ c: Card, _ list: [Card]) -> Int { talk.fresh.contains(c.id) ? list.filter { talk.fresh.contains($0.id) }.firstIndex { $0.id == c.id } ?? 0 : 0 }
}

/// 範例句：這句是什麼（急件、每天、先問你…）、會怎樣、那一句話
struct SayList: View {
    let list: [GivePage.Say]
    let pick: (String) -> Void
    var body: some View {
        VStack(spacing: 0) {
            ForEach(list, id: \.text) { s in
                Button { pick(s.text) } label: {
                    HStack(spacing: 14) {
                        VStack(alignment: .leading, spacing: 7) {
                            HStack(spacing: 8) { Text(s.tag).font(.caption.weight(.semibold)).padding(.horizontal, 9).frame(minHeight: 23).background { Capsule().fill(Color.shelf) }; Text(s.note).font(.note).foregroundStyle(Color.ink2) }
                            Text(s.text).font(.ming(17.5, .headline)).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                        }
                        .multilineTextAlignment(.leading)
                        Spacer(minLength: 4)
                        Image(systemName: "arrow.up.right").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.ink2)
                    }
                    .padding(.vertical, 15).contentShape(Rectangle())
                }
                .buttonStyle(.card).overlay(alignment: .top) { Hair() }
            }
            Hair()
        }
    }
}

/// 打字的那一格：浮在分頁列上面的一片玻璃，跟著字數長高
struct Composer: View {
    @Binding var text: String
    let max: Int, busy: Bool
    var typing: FocusState<Bool>.Binding
    let send: () -> Void, mic: () -> Void
    private var ready: Bool { !busy && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var body: some View {
        HStack(alignment: .bottom, spacing: 0) {
            TextField("交代一件事", text: $text, prompt: Text("交代一件事，或說「以後都…」").foregroundStyle(Color.ink2), axis: .vertical)
                .lineLimit(1...5).font(.body.weight(.medium)).focused(typing).submitLabel(.send).padding(.vertical, 16).padding(.leading, 20)
            Button(action: mic) { Image(systemName: "mic").font(.system(size: 18, weight: .semibold)).frame(width: 48, height: 54).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("用說的")
            Button(action: send) { Image(systemName: "arrow.up").font(.system(size: 18, weight: .bold)).foregroundStyle(ready ? Color.paper : .ink2).frame(width: 42, height: 42).background { Circle().fill(ready ? Color.ink : .shelf2) }.padding(6).contentShape(Rectangle()) }
                .buttonStyle(.card).disabled(!ready).animation(.slap, value: ready).accessibilityLabel("送出")
        }
        .glass(RoundedRectangle(cornerRadius: 27, style: .continuous)).padding(.horizontal, 14).padding(.top, 6).padding(.bottom, 8)
        .onChange(of: text) { was, now in
            // 鍵盤上的「送出」：直的輸入框按下去是多一個換行，拿掉、送出；貼進來的好幾行就接成一行
            if now.count == was.count + 1, now.last == "\n", now.dropLast() == was { text = was; if ready { send() } }
            else if now.contains("\n") { text = String(now.replacingOccurrences(of: "\n", with: " ").prefix(max)) }
            else if now.count > max { text = String(now.prefix(max)) }
        }
        .sensoryFeedback(.impact(weight: .medium), trigger: busy) { _, on in on }
    }
}

/// 調度員在想：三句話在換，下面的線一條一條長出來
private struct Thinking: View {
    let face: Face, words: [String]
    @State private var i = 0
    @State private var grown = 0
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        Box {
            HStack(spacing: 14) {
                BotFace(face, size: 48)
                VStack(alignment: .leading, spacing: 9) {
                    Text(words.indices.contains(i) ? words[i] : "").font(.ming(17.5, .headline)).contentTransition(.opacity)
                    VStack(alignment: .leading, spacing: 7) { ForEach(0..<3, id: \.self) { n in line(n) } }
                }
            }
        }
        .task {
            for n in 0..<3 {
                withAnimation(.linear(duration: 0.3)) { grown = n + 1 }
                if n > 0 { withAnimation(.smooth(duration: 0.2)) { i = n } }
                try? await Task.sleep(for: .milliseconds(380))
            }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(words.first ?? "")
    }
    private func line(_ n: Int) -> some View {
        GeometryReader { g in Capsule().fill(Color.hair2).frame(width: g.size.width * [0.88, 1, 0.56][n]).scaleEffect(x: still || grown > n ? 1 : 0.001, anchor: .leading) }.frame(height: 6)
    }
}
