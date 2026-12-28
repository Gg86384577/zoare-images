import SwiftUI

/// 我的：湊單狀況 → 什麼時候寄出 → 訂單 → 會員 → 收藏 → 顏色 → 設定
struct MeView: View {
    @State private var line: Ask?
    var body: some View {
        Load("me") { (m: Me) in MeBody(m: m) }
            .toolbar {
                LogoItem()
                ToolbarItem(placement: .topBarTrailing) { Button { line = Self.ask } label: { Image(systemName: "message") }.accessibilityLabel("用 LINE 問我們") }
            }
            .sheet(item: $line) { LineSheet(ask: $0) }
    }
    static let ask = Ask(title: "用 LINE 找我們", lead: "訂單、商品、運費都可以問。", message: "你好，我想問：", zone: "")
}

private struct MeBody: View {
    let m: Me
    @Environment(Shell.self) private var shell
    @State private var panel: Panel?
    @State private var reset: Sure?
    @State private var leave: Sure?
    /// 設定裡打開的面板
    enum Panel: String, Identifiable { case notes, ways, line, privacy, gone; var id: String { rawValue } }
    var body: some View {
        Paged(title: "我的", page: "alt") {
            if let n = m.notes { board(n) }
            HStack(spacing: 10) { Text("湊單狀況").topic().accessibilityAddTraits(.isHeader); Spacer(minLength: 0); if m.any { UnderLink(m.all, line: .dark) { shell.go("pools") } } }.frame(minHeight: 44).padding(.top, 14)
            goods
        } rest: {
            if !m.ships.isEmpty { ships.id("s1") }
            orders.id("s2")
            if let p = m.pass { Part(title: "會員") { PassTicket(p: p) }.id("s3") }
            favs
            Colors().id("s4")
            if let d = m.demo { demo(d) }
            settings.id("s5")
        }
        .refreshable { await shell.act("reload") }
        .sheet(item: $panel) { p in
            switch p {
            case .notes: NotesSheet()
            case .ways: WaysSheet()
            case .line: LineSheet(ask: MeView.ask)
            case .privacy: PrivacySheet()
            case .gone: GoodbyeSheet()
            }
        }
        .onAppear { if panel == nil, let p = Launch.value("-open") { panel = Panel(rawValue: p) } }
        .asks($reset, role: .destructive) { Task { await shell.act("demoReset"); shell.paths = [:]; await shell.open(); if let d = m.demo { shell.say(d.reset.done, icon: "undo") } } }
        .task(id: m.notes) { guard m.notes != nil else { return }; try? await Task.sleep(for: .seconds(1.2)); if !Task.isCancelled { await shell.act("noteSeen") } }          // 這一頁看得到的都算看過了
    }

    // MARK: 還沒看的通知（只用 Google、Apple 登入的客人收不到 LINE，放在最前面）

    private func board(_ b: NoteBoard) -> some View {
        VStack(spacing: 0) {
            ForEach(b.list) { n in NoteRow(n: n); if n.id != b.list.last?.id || b.more != nil { Hair() } }
            if let t = b.more { Button { panel = .notes } label: { HStack(spacing: 10) { Text(t).remark(); Spacer(minLength: 0); Onward().foregroundStyle(Color.ink2) }.frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
        }
        .padding(.horizontal, 18).padding(.vertical, 2).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.paper) }
        .accessibilityElement(children: .contain).accessibilityLabel(b.label).padding(.top, 14)
    }

    // MARK: 湊單狀況

    private var goods: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let w = m.why { Text(w).leaded(15, 24).fixedSize(horizontal: false, vertical: true).padding(.top, 10) }
            if !m.pools.isEmpty || !m.unpaid.isEmpty { list.padding(.top, 10) }
            if let n = m.note { Text(n).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true).padding(.top, 14) }
            if !m.any { Button("去逛逛") { shell.toTab("browse") }.buttonStyle(.inkTall).padding(.top, 14) }
        }
    }
    private var list: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(m.pools.enumerated()), id: \.element.id) { i, p in
                if i > 0 { Hair().padding(.vertical, 18) }
                Button { if let o = p.order { shell.go("order", ["id": .str(o)]) } else { shell.go("pools") } } label: { VStack(alignment: .leading, spacing: 10) { Standing(shots: p.shots, pct: p.pct); PoolLine(name: p.name, state: p.state, n: p.n) }.contentShape(Rectangle()).accessibilityElement(children: .combine) }.buttonStyle(.card)
            }
            ForEach(Array(m.unpaid.enumerated()), id: \.element.id) { i, u in Button { shell.go("order", ["id": .str(u.id)]) } label: { owe(u) }.buttonStyle(.card).padding(.top, i > 0 ? 8 : m.pools.isEmpty ? -6 : 18) }
        }
        .padding(18).padding(.bottom, m.unpaid.isEmpty ? 0 : -6).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.paper) }
    }
    /// 還沒付款的：比裡面寬一點，貼近白紙的邊
    private func owe(_ u: Me.Owe) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 0) { Word17(text: u.title); Text(u.text).leaded(13, 18.85).foregroundStyle(Color.ink3) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            Onward(box: 24)
        }
        .padding(EdgeInsets(top: 12, leading: 16, bottom: 12, trailing: 10)).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme["lemon"].soft) }
        .contentShape(Rectangle()).padding(.horizontal, -6).accessibilityElement(children: .combine)
    }

    // MARK: 什麼時候寄出

    private var ships: some View {
        Part(title: "什麼時候寄出", gap: 4) {
            VStack(spacing: 0) {
                ForEach(Array(m.ships.enumerated()), id: \.element.id) { i, s in
                    if i > 0 { Hair() }
                    Button { shell.go("order", ["id": .str(s.order)]) } label: { ship(s).padding(.top, 18).padding(.bottom, i == m.ships.count - 1 ? 0 : 18).contentShape(Rectangle()) }.buttonStyle(.card)
                }
            }
        }
    }
    private func ship(_ s: Me.Ship) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 8) {
                    if s.need { Slip(text: s.tag, tall: 24) } else { Text(s.tag).remark() }
                    if s.date { Text(s.when).leaded(.fat, 29, 23.2).tracking(-0.35) } else { Word17(text: s.when, size: 20, tall: 26) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                MiniRow(minis: s.shots.map { Mini(shot: $0, word: nil) }, side: 52, most: 2, room: 120)
            }
            Text(s.why).remark().padding(.top, 8)
            HStack(spacing: 3) { Text(s.no).leaded(12, 16.8); Onward(box: 14) }.foregroundStyle(Color.ink2).padding(.top, 3)
        }
        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }

    // MARK: 訂單、會員、收藏

    private var orders: some View {
        Part(title: "訂單") {
            HStack(spacing: 4) {
                ForEach(m.stats, id: \.status) { s in
                    let hot = s.need && s.n > 0
                    Button { shell.go("orders", ["status": .str(s.status)]) } label: {
                        VStack(spacing: 10) { Text("\(s.n)").leaded(.fat, 26, 20.8).contentTransition(.numericText()); Text(s.label).leaded(12, 15.6, hot ? .semibold : .medium).foregroundStyle(hot ? Color.ink : .ink2).lineLimit(1).minimumScaleFactor(0.85) }
                            .frame(maxWidth: .infinity).padding(.top, 16).padding(.bottom, 12).background { if hot { RoundedRectangle(cornerRadius: 7, style: .continuous).fill(shell.theme["lemon"].soft) } }.contentShape(Rectangle())
                    }
                    .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(s.label) \(s.n) 張")
                }
            }
            .padding(6).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            VStack(spacing: 0) {
                ForEach(m.rows) { r in
                    Button { shell.go(r.id, r.id == "wish" && r.dot ? ["tab": "mine"] : [:]) } label: { ListRow(title: r.title, text: r.text, hot: r.dot) }.buttonStyle(.card)
                    if r.id != m.rows.last?.id { Hair() }
                }
            }
            .padding(.top, -8)
        }
    }
    private var favs: some View {
        Part(title: "收藏", side: m.favs.isEmpty ? nil : "\(m.favs.count) 款") {
            if m.favs.isEmpty { Box(pad: 18) { HStack(spacing: 14) { Image(systemName: "heart").font(.system(size: 21)).foregroundStyle(Color.ink2).frame(width: 26, height: 26); Text("商品頁右上角的愛心按一下，就收在這裡。").leaded(13, 18.85) } } } else { CardShelf(cards: m.favs, spot: "fav") }
        }
    }
    /// 設定：小工具、通知、登入方式、客服、隱私權、登出、刪除帳號。有哪幾列、寫什麼由大腦決定（native/brain/shop/who.js）
    private var settings: some View {
        Part(title: "設定") {
            VStack(spacing: 0) {
                ForEach(m.settings) { r in
                    Button { if let p = Panel(rawValue: r.id) { panel = p } else if r.id == "widgets" { shell.go("widgets") } else if r.id == "leave" { Task { leave = try? await shell.brain.view("leave", as: Sure.self) } } } label: { ListRow(title: r.title, text: r.text, under: true) }.buttonStyle(.card)
                    if r.id != m.settings.last?.id { Hair() }
                }
            }
            if m.demo != nil { Text("商品是真的，訂單和會員是示範資料").leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2) }
        }
        .asks($leave) { Task { await shell.act("leave") } }
    }
    private func demo(_ d: Me.Demo) -> some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 10) { Word17(text: "切換身分"); Spacer(minLength: 0); Slip(text: "示範用") }
                Seg(list: d.tiers.map { .init(id: $0.id, name: $0.name) }, at: d.at, back: .ink.opacity(0.06)) { id in
                    struct Said: Decodable { var text: String }
                    Task { if let s = await shell.act("tier", ["id": .str(id)], as: Said?.self) ?? nil { shell.say(s.text, icon: "swap") } }
                }
                Text(d.text).remark().fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: 2) {
                    UnderLink(d.cover, size: 14) { Task { await shell.act("demoCover"); shell.paths = [:]; await shell.open() } }
                    UnderLink(d.reset.row, size: 14) { reset = Sure(title: d.reset.title, text: d.reset.text, yes: d.reset.yes, no: d.reset.no) }
                }
                .padding(.top, -4).padding(.bottom, -6)
            }
        }
    }
}
/// 一組的名字、狀態，右邊幾件。wait＝還沒付款，名字旁邊貼一張小標籤
struct PoolLine: View {
    let name: String, state: String?, n: String
    var wait = false
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                HStack(spacing: 7) { Word17(text: name).lineLimit(1); if wait { Slip(text: "等你付款") } }.frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 3) { Text(n).remark(); Onward(box: 14).foregroundStyle(Color.ink2) }.fixedSize()
            }
            if let state { Text(state).remark() }
        }
        .multilineTextAlignment(.leading)
    }
}
/// 一列：左邊名稱、右邊小字、箭頭。hot＝有新消息：小字變成黃底；under＝小字放在名稱下面
struct ListRow: View {
    let title: String, text: String
    var hot = false, under = false
    var body: some View {
        HStack(spacing: 12) {
            if under { VStack(alignment: .leading, spacing: 0) { Text(title).leaded(15, 24, .bold); if !text.isEmpty { Text(text).remark() } }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading) }
            else {
                Text(title).leaded(15, 24, .bold)
                Group { if hot { Slip(text: text) } else { Text(text).remark().multilineTextAlignment(.trailing) } }.frame(maxWidth: .infinity, alignment: .trailing)
            }
            Onward().foregroundStyle(Color.ink2)
        }
        .padding(.vertical, 11).frame(minHeight: 57).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}

/// 會員票：等級、券、還有幾天。沒有 go 的就只是給你看，按了不會去別頁
struct PassTicket: View {
    let p: Me.Pass
    @Environment(Shell.self) private var shell
    private var vip: Bool { p.tier == "vip" }
    private var soft: Color { vip ? Color(hex: "#d2cec9") : .ink3 }
    var body: some View {
        Button { shell.go("member") } label: {
            Ticket(fill: vip ? .ink : shell.theme["cover"].soft, stub: Room.slim ? 88 : 98, pad: 0, line: vip ? .paper : .dark) {
                VStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(p.who).leaded(13, 18.85).foregroundStyle(soft)
                        Word17(text: p.name, size: 25, tall: 32.5)
                        Text(p.rule).leaded(13, 18.85).foregroundStyle(soft).fixedSize(horizontal: false, vertical: true)
                        HStack(alignment: .bottom, spacing: Room.slim ? 11 : 16) {
                            stat("國內運費券") { Text("\(p.dom)").leaded(.fat, 24, 19.2) }
                            stat("國際運費券") { Text("\(p.intl)").leaded(.fat, 24, 19.2) }
                            stat("購物金") { Yen(p.money, 24 * Yen.k(p.money), sign: 11, foot: true) }
                        }
                        .padding(.top, 14)
                    }
                    .padding(EdgeInsets(top: 18, leading: Room.slim ? 16 : 18, bottom: 16, trailing: 10))
                    if !p.more.isEmpty { VStack(alignment: .leading, spacing: 0) { Hair(color: vip ? Color(hex: "#6b6661") : .ink.opacity(0.14)); Text(p.more).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true).padding(.top, 11).padding(.bottom, 14) }.padding(.leading, 18).padding(.trailing, 14) }
                }
                .multilineTextAlignment(.leading)
            } side: {
                VStack(spacing: 7) {
                    if let t = p.none { Text(t).leaded(13, 18.85) }
                    else { Text(p.days == nil ? "已到期" : "有效到").leaded(13, 18.85); Text(p.until ?? "").leaded(.fat, 26, 20.8); if let d = p.days { Text("還有 \(d) 天").leaded(13, 18.85) } }
                    if let go = p.go { Ruled(text: go, line: vip ? .paper : .dark).padding(.top, 10) }
                }
                .multilineTextAlignment(.center).padding(.horizontal, 6).padding(.vertical, 14)
            }
            .foregroundStyle(vip ? Color.paper : .ink)
        }
        .buttonStyle(.card).disabled(p.go == nil).accessibilityElement(children: .combine)
    }
    private func stat<N: View>(_ k: String, @ViewBuilder _ n: () -> N) -> some View { VStack(alignment: .leading, spacing: 7) { n().lineLimit(1); Text(k).leaded(12, 15.6).foregroundStyle(soft).lineLimit(1).minimumScaleFactor(0.8) } }
}

/// 這個 app 的顏色：點一下整個 app 就換
struct Colors: View {
    @Environment(Shell.self) private var shell
    var body: some View {
        Part(title: "顏色") {
            ColorPick(list: shell.theme.choices, at: shell.theme.id) { id in Task { await shell.act("color", ["id": .str(id)]) } }
        }
    }
}
