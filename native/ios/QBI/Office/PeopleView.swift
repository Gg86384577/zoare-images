import SwiftUI

// 後台｜客人：名單（買了多少、什麼會員）和購物車還沒結帳的。點一位看他的訂單、改會員。
// 後台｜客人的許願：最重要的是「大概幾個、什麼時候訂」，放在商品下面、粗體；跟廠商談的時候用得到。

struct PeoplePage: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var uid: String, name: String, tier: String, vip: Bool, text: String, sum: String; var id: String { uid } }
    struct Cart: Decodable, Equatable, Identifiable { var uid: String, name: String, sum: String, when: String, n: String, text: String, off: Bool, btn: String; var press: Press?; var id: String { uid } }
    struct Due: Decodable, Equatable { var label: String; var press: Press? }
    var title: String, tabs: [String], find: String, rows: [Row], more: String, carts: [Cart], none: String
    var due: Due?
}
struct PeopleBox: OfficePage { var on: OfficeOn; var d: PeoplePage? }

struct PeopleView: View {
    @State private var tab: String               // 空的＝名單｜carts＝還沒結帳
    @State private var find = ""
    @State private var shown = 0
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    init(tab: String) { _tab = State(initialValue: tab) }
    static func ask(_ tab: String, _ find: String, _ shown: Int) -> Args { ["tab": .str(tab), "q": .str(find), "shown": .int(shown)] }
    var body: some View {
        OfficeLoad("people", Self.ask(tab, find, shown)) { (p: PeopleBox, d: PeoplePage) in
            Framed(title: d.title, page: "cover") { past in
                Text(d.title).font(.ming(35, .largeTitle)).headline(past)
                Seg(list: d.tabs.enumerated().map { Seg.One(id: $0.offset == 0 ? "" : "carts", name: $0.element) }, at: tab, back: .white.opacity(0.55)) { tab = $0; shown = 0 }.padding(.top, 14)
                if tab.isEmpty { FindBox(place: d.find, text: $find).padding(.top, 10).transition(.opacity) }
            } rest: {
                VStack(alignment: .leading, spacing: 16) {
                    MissBox(text: p.on.miss)
                    if let x = d.due { Button { desk.press(x.press, shell) } label: { Label(x.label, systemImage: "bell.fill") }.buttonStyle(.inkTall) }
                    if !d.rows.isEmpty { VStack(spacing: 0) { ForEach(Array(d.rows.enumerated()), id: \.element.id) { i, r in one(r).overlay(alignment: .top) { if i > 0 { Hair() } } }; Hair() }.padding(.top, -16) }
                    if !d.carts.isEmpty { VStack(spacing: 0) { ForEach(d.carts) { c in cart(c).overlay(alignment: .top) { Hair() } }; Hair() } }
                    if !d.none.isEmpty { NoneBox(words: Words(title: d.none, text: "")) }
                    MoreButton(text: d.more) { shown = d.rows.count + 40 }
                }
            }
        }
        .onChange(of: find) { _, _ in shown = 0 }
    }
    private func one(_ r: PeoplePage.Row) -> some View {
        Button { desk.open(.person(r.uid)) } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 8) { Text(r.name).font(.ming(17.5, .headline)).lineLimit(1); if !r.tier.isEmpty { TierTag(text: r.tier, vip: r.vip) } }
                    Text(r.text).font(.note).foregroundStyle(Color.ink2)
                }
                Spacer(minLength: 6)
                Text(r.sum).font(.subheadline.weight(.bold)).fixedSize()
            }
            .padding(.vertical, 14).frame(minHeight: 70).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    /// 放在購物車裡還沒結帳的：放了什麼、多久了、提醒他
    private func cart(_ c: PeoplePage.Cart) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack { Text(c.name).font(.ming(17.5, .headline)).lineLimit(1); Spacer(minLength: 8); Text(c.sum).font(.subheadline.weight(.bold)).fixedSize() }
            Text("\(c.when)・\(c.n)").font(.note).foregroundStyle(Color.ink2)
            HStack(spacing: 14) { Text(c.text).font(.note).foregroundStyle(Color.ink2).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading); Button(c.btn) { desk.press(c.press, shell) }.buttonStyle(.soft).fixedSize().disabled(c.off).accessibilityLabel(c.off ? "\(c.name)，\(c.btn)" : "提醒\(c.name)結帳") }
        }
        .padding(.vertical, 17)
    }
}
/// 會員小標：VIP 是黑的
struct TierTag: View {
    let text: String, vip: Bool
    var body: some View { Text(text).font(.caption.weight(.semibold)).lineLimit(1).fixedSize().padding(.horizontal, 8).frame(minHeight: 22).foregroundStyle(vip ? Color.paper : .ink).background { Capsule().fill(vip ? Color.ink : .shelf) } }
}

/// 一位客人：什麼會員、買過多少、他的訂單
struct PersonPage: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, text: String }
    var name: String, kv: [Pair], rows: [Row], none: String, btn: String
    var press: Press?
}
struct PersonSheet: View {
    let uid: String
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("person", ["uid": .str(uid)]) { (got: PersonPage?) in
            if let p = got {
                Sheet(title: p.name) {
                    PairList(rows: p.kv)
                    if !p.none.isEmpty { Text(p.none).font(.subheadline).foregroundStyle(Color.ink2) }
                    VStack(spacing: 0) {
                        ForEach(p.rows) { r in
                            Button { dismiss(); later { shell.go("order", ["id": .str(r.id)]) } } label: {
                                HStack { VStack(alignment: .leading, spacing: 2) { Text(r.name).font(.subheadline.weight(.bold)); Text(r.text).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading); Spacer(minLength: 8); Chev() }.padding(.vertical, 13).contentShape(Rectangle())
                            }
                            .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
                        }
                        if !p.rows.isEmpty { Hair() }
                    }
                } foot: { Button(p.btn) { dismiss(); later { desk.press(p.press, shell) } }.buttonStyle(.inkTall) }
            } else { Sheet(title: "找不到這位客人") { Text("名單可能剛剛更新過，回上一頁再點一次。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
/// 面板裡兩欄的小表
struct PairList: View {
    let rows: [Pair]
    var body: some View {
        if !rows.isEmpty { VStack(spacing: 0) { ForEach(rows, id: \.k) { r in SpecRow(k: r.k) { Text(r.v).fontWeight(.semibold) } }; Hair() } }
    }
}

// MARK: 許願

struct WishesPage: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, tag: String, fresh: Bool, sub: String, text: String, plan: String, said: String, btn: String, url: String, host: String; var shot: Shot?; var press: Press? }
    var title: String, sub: String, tabs: [String], note: String, more: String, lost: String, gone: String, rows: [Row]
    var none: Words?
}
struct WishesBox: OfficePage { var on: OfficeOn; var d: WishesPage? }

struct WishesView: View {
    @State private var tab: String               // 空的＝還沒有結果｜done＝回過的
    @State private var shown = 0
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.openURL) private var openURL
    init(tab: String) { _tab = State(initialValue: tab) }
    static func ask(_ tab: String, _ shown: Int) -> Args { ["tab": .str(tab), "shown": .int(shown)] }
    var body: some View {
        OfficeLoad("wishes", Self.ask(tab, shown)) { (p: WishesBox, d: WishesPage) in
            Framed(title: d.title, page: "cover") { past in
                Text(d.title).font(.ming(35, .largeTitle)).headline(past)
                Text(d.sub).font(.subheadline).lineSpacing(3).padding(.top, 4)
                Seg(list: d.tabs.enumerated().map { Seg.One(id: $0.offset == 0 ? "" : "done", name: $0.element) }, at: tab, back: .white.opacity(0.55)) { tab = $0; shown = 0 }.padding(.top, 14)
            } rest: {
                VStack(alignment: .leading, spacing: 16) {
                    MissBox(text: p.on.miss)
                    if !d.rows.isEmpty { VStack(spacing: 0) { ForEach(d.rows) { w in wish(w, d).overlay(alignment: .top) { Hair() } }; Hair() } }
                    if let n = d.none { NoneBox(words: n) }
                    MoreButton(text: d.more) { shown = d.rows.count + 30 }
                    if !d.note.isEmpty { Text(d.note).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
                }
            }
        }
    }
    /// 一筆：誰、哪一區、想要什麼、大概幾個什麼時候訂、連結、照片、回過什麼
    private func wish(_ w: WishesPage.Row, _ d: WishesPage) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) { Text(w.name).font(.ming(17.5, .headline)).lineLimit(1); Spacer(minLength: 8); Text(w.tag).font(.caption.weight(.bold)).padding(.horizontal, 9).frame(minHeight: 23).background { Capsule().fill(w.fresh ? shell.theme["lemon"].soft : .shelf) }.fixedSize() }
            Text(w.sub).font(.note).foregroundStyle(Color.ink2)
            HStack(alignment: .top, spacing: 14) {
                VStack(alignment: .leading, spacing: 5) { Text(w.text).font(.subheadline).lineSpacing(3); Text(w.plan).font(.subheadline.weight(.bold)) }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                if let s = w.shot { Button { desk.open(.photo(s, "\(w.name)附的照片", d.gone)) } label: { GuestPhoto(shot: s, side: 68, lost: d.lost) }.buttonStyle(.card).accessibilityLabel("看\(w.name)附的照片") }
            }
            .padding(.top, 4)
            if let u = URL(string: w.url), !w.url.isEmpty {
                Button { openURL(u) } label: { HStack(spacing: 6) { Image(systemName: "link").font(.system(size: 13, weight: .semibold)); Text(verbatim: w.host).underline().lineLimit(1); Image(systemName: "arrow.up.right").font(.system(size: 11, weight: .bold)) }.font(.note.weight(.semibold)).frame(minHeight: 44).contentShape(Rectangle()) }
                    .buttonStyle(.card).accessibilityLabel("打開客人給的參考連結，\(w.host)")
            }
            HStack(spacing: 14) { Text(w.said).font(.note).foregroundStyle(Color.ink2).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading); Button(w.btn) { desk.press(w.press, shell) }.buttonStyle(.soft).fixedSize().accessibilityLabel("\(w.btn)\(w.name)的許願") }
        }
        .padding(.vertical, 17)
    }
}
/// 客人附的照片：整張放得進去、不切邊。讀不到（過期、客人拿掉了）就寫一句，不放破圖
struct GuestPhoto: View {
    let shot: Shot
    var side: CGFloat = 68, lost: String, big = false
    @State private var image: UIImage?
    @State private var gone = false
    var body: some View {
        let px = big ? 1600 : 320, shape = RoundedRectangle(cornerRadius: big ? 18 : 14, style: .continuous)
        Group {
            if gone { Text(lost).font(big ? .subheadline : .tiny).foregroundStyle(Color.ink2).lineSpacing(3).multilineTextAlignment(big ? .leading : .center).fixedSize(horizontal: false, vertical: big).frame(width: big ? nil : side, height: big ? nil : side).frame(maxWidth: big ? .infinity : nil, alignment: .leading) }
            else if big { shape.fill(Color.shelf).aspectRatio(image.map { $0.size.width / max(1, $0.size.height) } ?? 1, contentMode: .fit).overlay { photo }.clipShape(shape) }
            else { shape.fill(Color.shelf).frame(width: side, height: side).overlay { photo }.clipShape(shape) }
        }
        .task(id: shot) { let got = await Pics.shared.load(shot.src, px); guard !Task.isCancelled else { return }; withAnimation(.easeOut(duration: 0.18)) { image = got; gone = got == nil } }
    }
    @ViewBuilder private var photo: some View { if let i = image { Image(uiImage: i).resizable().interpolation(.high).aspectRatio(contentMode: .fit) } else { ProgressView().tint(.ink2) } }
}
struct PhotoSheet: View {
    let shot: Shot, title: String, gone: String
    var body: some View { Sheet(title: title) { GuestPhoto(shot: shot, lost: gone, big: true).accessibilityElement().accessibilityLabel(title) }.presentationBackground(Color.paper) }
}
