import SwiftUI

// 後台每一頁共用的：有沒有資料、右上角的重新整理、還沒連上的說明、一排小圖、按鈕按了開哪一張面板。
// 寫什麼字、哪一張單放哪裡，都是大腦（native/brain/desk/office.js）說的，跟網頁同一份；訂單不整份拿過來，按鈕上只帶編號。

/// 有沒有資料（ok｜key 還沒連上｜wait 正在拿｜err 打不開）、幾點更新的、是不是示範、這次少讀到什麼
struct OfficeOn: Decodable, Equatable { var state: String, fresh: String, busy: Bool, demo: Bool, miss: String, err: String }
/// 一顆按鈕：ask＝先開哪一張確認面板（at 哪一張單、more 再細一點）；go＝換到哪一頁
struct Press: Decodable, Hashable { var ask: String, at: String, more: String, go: String, params: Args }
/// 兩欄的一列
struct Pair: Decodable, Equatable { var k: String, v: String }

/// 後台的一頁：on＝有沒有資料，d＝內容（還沒有資料＝空的）
protocol OfficePage: Decodable, Equatable { associatedtype Inside: Decodable & Equatable; var on: OfficeOn { get }; var d: Inside? { get } }

/// 問大腦要這一頁。還沒連上、打不開、正在拿的時候，每一頁都長一樣
struct OfficeLoad<P: OfficePage, C: View>: View {
    private let name: String, args: Args
    private let content: (P, P.Inside) -> C
    @Environment(Shell.self) private var shell
    init(_ name: String, _ args: Args = [:], @ViewBuilder content: @escaping (P, P.Inside) -> C) { self.name = name; self.args = args; self.content = content }
    var body: some View {
        Load(name, args) { (p: P) in
            Group { if let d = p.d, blank == nil { content(p, d) } else { NoOffice(on: blank ?? p.on) } }.toolbar { OfficeTools(on: blank ?? p.on, home: name == "office") }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
        .refreshable { await shell.act("officeFresh") }
        .task { await shell.act("officeWake") }          // 放超過一分鐘的重新拿
    }
    /// 拍照用（-blank key｜err｜wait）：示範版一打開就有資料，看不到還沒連上、打不開的樣子
    private var blank: OfficeOn? {
        #if DEBUG
        if let s = Launch.value("-blank") { return OfficeOn(state: s, fresh: "", busy: s == "wait", demo: false, miss: "", err: "連不上網路，訂單先拿不到。") }
        #endif
        return nil
    }
}

// MARK: 右上角

struct OfficeTools: ToolbarContent {
    let on: OfficeOn, home: Bool
    var body: some ToolbarContent {
        if #available(iOS 26, *) { ToolbarItem(placement: home ? .topBarLeading : .topBarTrailing) { said }.sharedBackgroundVisibility(.hidden) } else { ToolbarItem(placement: home ? .topBarLeading : .topBarTrailing) { said } }
        ToolbarItem(placement: .topBarTrailing) { FreshButton(on: on) }
    }
    /// 是不是示範；首頁左上角再寫幾點更新的
    private var said: some View {
        HStack(spacing: 8) {
            if on.demo { Text("示範").font(.caption.weight(.bold)).padding(.horizontal, 8).frame(minHeight: 23).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(Color.white.opacity(0.62)) } }
            if home, !on.fresh.isEmpty { Text(on.fresh).font(.note).foregroundStyle(Color.ink3).contentTransition(.numericText()) }
        }
        .fixedSize().accessibilityElement(children: .combine)
    }
}
/// 重新整理：正在拿的時候一直轉，拿到了轉完那一圈才停
private struct FreshButton: View {
    let on: OfficeOn
    @State private var turn = 0.0
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        Button { Task { await shell.act("officeFresh") } } label: { Image(systemName: "arrow.clockwise").rotationEffect(.degrees(turn)) }
            .tint(.ink).disabled(on.busy).accessibilityLabel(on.busy ? "正在更新" : on.fresh.isEmpty ? "重新整理" : "重新整理，\(on.fresh)")
            .task(id: on.busy) { while on.busy, !still, !Task.isCancelled { withAnimation(.linear(duration: 0.8)) { turn += 360 }; try? await Task.sleep(for: .milliseconds(800)) } }
    }
}

// MARK: 沒有資料的時候

struct OfficeKey: Decodable, Equatable { var title: String, text: String, steps: [String], line: String, url: String, paste: String, label: String, only: String, oops: String, again: String, wait: String }

/// 打不開：寫為什麼、再試一次。正在拿：先放幾塊灰的。還沒連上：教他去 LINE 拿連結
struct NoOffice: View {
    let on: OfficeOn
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("officeKey") { (k: OfficeKey) in
            switch on.state {
            case "key": KeyPage(k: k)
            case "err":
                Framed(title: k.oops, page: "cover") { past in Text(k.oops).font(.ming(35, .largeTitle)).headline(past); Text(on.err).font(.subheadline).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 6) } rest: {
                    Button(k.again) { Task { await shell.act("officeFresh") } }.buttonStyle(.inkTall).disabled(on.busy)
                }
            default: Waiting(word: k.wait)
            }
        }
    }
}
/// 灰灰的幾塊，一閃一閃：資料正在路上
struct Waiting: View {
    let word: String
    @State private var pale = false
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        Framed(title: "", page: "cover") { _ in
            VStack(alignment: .leading, spacing: 14) { gray(150, 34, .white.opacity(0.5)); gray(250, 18, .white.opacity(0.5)) }.padding(.vertical, 12)
        } rest: { VStack(spacing: 14) { ForEach(0..<3, id: \.self) { _ in RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.shelf).frame(height: 76) } } }
        .opacity(pale ? 0.55 : 1).onAppear { if !still { withAnimation(.easeInOut(duration: 0.9).repeatForever()) { pale = true } } }
        .accessibilityElement(children: .ignore).accessibilityLabel(word)
    }
    private func gray(_ w: CGFloat, _ h: CGFloat, _ c: Color) -> some View { RoundedRectangle(cornerRadius: h / 2, style: .continuous).fill(c).frame(width: w, height: h) }
}
/// 還沒連上：到 LINE 傳「後台」，把那一則回覆貼上來
struct KeyPage: View {
    let k: OfficeKey
    @State private var bad = ""
    @State private var typed = ""
    @State private var oops = 0
    @Environment(Shell.self) private var shell
    @Environment(\.openURL) private var openURL
    var body: some View {
        Framed(title: k.title, page: "cover") { past in
            Text(k.title).font(.ming(35, .largeTitle)).headline(past)
            Text(k.text).font(.subheadline).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 6)
        } rest: {
            VStack(spacing: 0) {
                ForEach(Array(k.steps.enumerated()), id: \.offset) { i, s in
                    HStack(spacing: 14) { Num(n: i + 1, size: 30, on: true); Text(s).font(.body).lineSpacing(3).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0) }
                        .padding(.vertical, 15).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine)
                }
                Hair()
            }
            VStack(alignment: .leading, spacing: 12) {
                Button { if let u = URL(string: k.url) { openURL(u) } } label: { Label(k.line, systemImage: "message.fill") }.buttonStyle(ZoButton(kind: .line, tall: true, wide: true)).disabled(k.url.isEmpty)
                // 系統的貼上鈕：他按了才拿得到剪貼簿，不會每次都跳出來問
                PasteButton(payloadType: String.self) { list in Task { @MainActor in await enter(list.first ?? "") } }.labelStyle(.titleAndIcon).buttonBorderShape(.roundedRectangle(radius: 16)).controlSize(.large).tint(.ink).frame(maxWidth: .infinity, minHeight: 54)
                // 貼上鈕沒有反應的話，自己長按貼進這一格也可以
                FieldBox(label: k.label, place: "", text: $typed, hint: k.only, bad: bad.isEmpty ? nil : bad, max: 2000, keys: .URL).padding(.top, 10).onChange(of: typed) { _, t in if t.count > 20 { Task { await enter(t) } } else { bad = "" } }
            }
        }
        .sensoryFeedback(.error, trigger: oops)
    }
    /// 連上了整個 app 會重新打開一次：原本那邊交代過的事也搬過來
    private func enter(_ text: String) async {
        struct Got: Decodable { var ok: Bool, why: String }
        guard let r = await shell.act("officeLink", ["text": .str(text)], as: Got.self) else { return }
        withAnimation(.slap) { bad = r.why }
        if !r.ok { oops += 1 }
    }
}

// MARK: 小零件

/// 有幾項這次沒讀到：每一頁最上面都寫，少了幾張單不能讓他以為都處理完了
struct MissBox: View {
    let text: String
    @Environment(Shell.self) private var shell
    var body: some View {
        if !text.isEmpty {
            HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 14, weight: .semibold)); Text(text).font(.footnote.weight(.semibold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
                .padding(15).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme["lemon"].soft) }.accessibilityElement(children: .combine)
        }
    }
}
/// 一段的標題＋右邊一顆「複製」
struct CopyHead: View {
    let title: String, text: String, said: String
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack {
            Text(title).font(.ming(23)).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            Button { copy(text, shell, say: said) } label: { Label("複製", systemImage: "doc.on.doc").font(.note.weight(.semibold)).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("複製\(title)")
        }
    }
}
/// 商品小圖；沒有照片的放一個圖示
struct Thumb: View {
    let shot: Shot?
    var side: CGFloat = 52, fill = Color.shelf, icon = "box"
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: side * 0.24, style: .continuous)
        shape.fill(fill).frame(width: side, height: side)
            .overlay { if let s = shot { Pic(shot: s, size: side, shadow: false).padding(s.cut ? side * 0.1 : 0) } else { Image(systemName: Icon.name(icon)).font(.system(size: side * 0.36)).foregroundStyle(Color.ink2) } }
            .clipShape(shape).accessibilityHidden(true)
    }
}
/// 一排小圖；放不下的寫 +3
struct ThumbRow: View {
    let pics: [Shot], more: Int
    var body: some View {
        if !pics.isEmpty {
            HStack(spacing: 6) {
                ForEach(Array(pics.enumerated()), id: \.offset) { _, s in Thumb(shot: s, side: 44) }
                if more > 0 { Text("+\(more)").font(.slim(14)).frame(width: 44, height: 44).background { RoundedRectangle(cornerRadius: 11, style: .continuous).fill(Color.shelf) } }
            }
            .accessibilityHidden(true)
        }
    }
}
/// 沒有東西的時候：灰底的兩行字
struct NoneBox: View {
    let words: Words
    var body: some View { Box(pad: 18) { VStack(alignment: .leading, spacing: 6) { Text(words.title).font(.ming(18, .headline)); if !words.text.isEmpty { Text(words.text).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) } } }.accessibilityElement(children: .combine) }
}
/// 找東西的那一格：白的、圓的，打了字右邊有叉
struct FindBox: View {
    let place: String
    @Binding var text: String
    @FocusState private var typing: Bool
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").font(.system(size: 16, weight: .semibold))
            TextField(place, text: $text).font(.body).focused($typing).submitLabel(.search).autocorrectionDisabled().textInputAutocapitalization(.never).accessibilityLabel(place)
            if !text.isEmpty { Button { text = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.ink2).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("清掉") }
        }
        .padding(.leading, 17).padding(.trailing, text.isEmpty ? 17 : 4).frame(minHeight: 48).background { Capsule().fill(Color.paper) }.contentShape(Capsule()).onTapGesture { typing = true }
    }
}
/// 還有幾筆沒放出來
struct MoreButton: View {
    let text: String
    let run: () -> Void
    var body: some View { if !text.isEmpty { Button(text, action: run).buttonStyle(ZoButton(kind: .soft, tall: true, wide: true)) } }
}

extension Desk {
    /// 按了一顆按鈕：會動到訂單的先開一張面板寫清楚，其他的直接換頁
    func press(_ x: Press?, _ shell: Shell) {
        guard let x else { return }
        if x.ask.isEmpty { shell.go(x.go, x.params) } else { asked += 1; open(.office(x, asked)) }
    }
}
