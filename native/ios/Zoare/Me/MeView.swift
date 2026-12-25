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
            HStack(alignment: .firstTextBaseline) { Text("湊單狀況").font(.ming(23)).accessibilityAddTraits(.isHeader); Spacer(minLength: 10); if m.any { UnderLink(m.all) { shell.go("pools") } } }.padding(.top, 14)
            goods
        } rest: {
            if !m.ships.isEmpty { ships.id("s1") }
            orders.id("s2")
            Part(title: "會員") { PassTicket(p: m.pass) }.id("s3")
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
            if let t = b.more { Button { panel = .notes } label: { HStack { Text(t).font(.note).foregroundStyle(Color.ink2); Spacer(); Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2) }.frame(minHeight: 48).contentShape(Rectangle()) }.buttonStyle(.card) }
        }
        .padding(.horizontal, 18).padding(.vertical, 4).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.paper) }
        .accessibilityElement(children: .contain).accessibilityLabel(b.label).padding(.top, 14)
    }

    // MARK: 湊單狀況

    private var goods: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                if let w = m.why { Text(w).font(.subheadline).padding(.vertical, 6) }
                ForEach(Array(m.pools.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { Hair().padding(.vertical, 18) }
                    Button { if let o = p.order { shell.go("order", ["id": .str(o)]) } else { shell.go("pools") } } label: { group(p) }.buttonStyle(.card)
                }
                ForEach(m.unpaid) { u in
                    Button { shell.go("order", ["id": .str(u.id)]) } label: {
                        HStack { VStack(alignment: .leading, spacing: 2) { Text(u.title).font(.ming(17, .headline)); Text(u.text).font(.note) }; Spacer(minLength: 8); Image(systemName: "chevron.right").font(.system(size: 14, weight: .bold)) }
                            .multilineTextAlignment(.leading).padding(15).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme["lemon"].soft) }
                    }
                    .buttonStyle(.card).padding(.top, 14).accessibilityElement(children: .combine)
                }
            }
            .padding(18).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.paper) }
            if let n = m.note { Text(n).font(.note).padding(.top, 14) }
            if !m.any { Button("去逛逛") { shell.toTab("browse") }.buttonStyle(WhiteButton()).padding(.top, 14) }
        }
    }
    private func group(_ p: Me.Group) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Standing(shots: p.shots, pct: p.pct)
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) { Text(p.name).font(.ming(18, .headline)); Text(p.state).font(.note).foregroundStyle(Color.ink2) }
                Spacer(minLength: 8)
                HStack(spacing: 6) { Text(p.n).font(.note); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.foregroundStyle(Color.ink2)
            }
        }
        .contentShape(Rectangle()).accessibilityElement(children: .combine)
    }

    // MARK: 什麼時候寄出

    private var ships: some View {
        Part(title: "什麼時候寄出") {
            VStack(spacing: 0) {
                ForEach(Array(m.ships.enumerated()), id: \.element.id) { i, s in
                    if i > 0 { Hair() }
                    Button { shell.go("order", ["id": .str(s.order)]) } label: { ship(s) }.buttonStyle(.card)
                }
            }
        }
    }
    private func ship(_ s: Me.Ship) -> some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                if s.need { Text(s.tag).font(.caption.weight(.bold)).padding(.horizontal, 8).padding(.vertical, 5).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(shell.theme["lemon"].vivid) } } else { Text(s.tag).font(.note).foregroundStyle(Color.ink2) }
                Text(s.when).font(s.date ? .fat(28) : .ming(21))
                Text(s.why).font(.note).foregroundStyle(Color.ink2)
                HStack(spacing: 5) { Text(s.no).font(.caption); Image(systemName: "chevron.right").font(.system(size: 9, weight: .bold)) }.foregroundStyle(Color.ink2)
            }
            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            MiniRow(minis: s.shots.map { Mini(shot: $0, word: nil) }, side: 52, most: 2)
        }
        .padding(.vertical, 16).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }

    // MARK: 訂單、會員、收藏

    private var orders: some View {
        Part(title: "訂單") {
            HStack(spacing: 0) {
                ForEach(m.stats, id: \.status) { s in
                    Button { shell.go("orders", ["status": .str(s.status)]) } label: {
                        VStack(spacing: 3) { Text("\(s.n)").font(.fat(26)).contentTransition(.numericText()); Text(s.label).font(.caption.weight(.semibold)) }
                            .frame(maxWidth: .infinity).padding(.vertical, 13).background { if s.need, s.n > 0 { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme["lemon"].soft) } }.contentShape(Rectangle())
                    }
                    .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(s.label) \(s.n) 張")
                }
            }
            .padding(6).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.shelf) }
            VStack(spacing: 0) {
                ForEach(m.rows) { r in
                    Button { shell.go(r.id, r.id == "wish" && r.dot ? ["tab": "mine"] : [:]) } label: { ListRow(title: r.title, text: r.text, hot: r.dot) }.buttonStyle(.card)
                    if r.id != m.rows.last?.id { Hair() }
                }
            }
        }
    }
    private var favs: some View {
        Part(title: "收藏", side: m.favs.isEmpty ? nil : "\(m.favs.count) 款") {
            if m.favs.isEmpty { Box { HStack(spacing: 13) { Image(systemName: "heart").font(.system(size: 19)); Text("商品頁右上角的愛心按一下，就收在這裡。").font(.note) }.frame(maxWidth: .infinity, alignment: .leading) } } else { CardShelf(cards: m.favs, spot: "fav") }
        }
    }
    /// 設定：通知、登入方式、客服、隱私權、登出、刪除帳號。有哪幾列、寫什麼由大腦決定（native/brain/shop/who.js）
    private var settings: some View {
        Part(title: "設定") {
            VStack(spacing: 0) {
                ForEach(m.settings) { r in
                    Button { if let p = Panel(rawValue: r.id) { panel = p } else if r.id == "leave" { Task { leave = try? await shell.brain.view("leave", as: Sure.self) } } } label: { ListRow(title: r.title, text: r.text) }.buttonStyle(.card)
                    if r.id != m.settings.last?.id { Hair() }
                }
            }
            if m.demo != nil { Text("商品是真的，訂單和會員是示範資料").font(.tiny).foregroundStyle(Color.ink2) }
        }
        .asks($leave) { Task { await shell.act("leave") } }
    }
    private func demo(_ d: Me.Demo) -> some View {
        Box {
            VStack(alignment: .leading, spacing: 12) {
                HStack { Text("切換身分").font(.ming(18, .headline)); Spacer(); Text("示範用").font(.caption.weight(.bold)).padding(.horizontal, 9).padding(.vertical, 5).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(shell.theme["lemon"].vivid) } }
                Seg(list: d.tiers.map { .init(id: $0.id, name: $0.name) }, at: d.at, back: .shelf2) { id in
                    struct Said: Decodable { var text: String }
                    Task { if let s = await shell.act("tier", ["id": .str(id)], as: Said?.self) ?? nil { shell.say(s.text, icon: "swap") } }
                }
                Text(d.text).font(.note).foregroundStyle(Color.ink2)
                HStack(spacing: 22) {
                    UnderLink(d.cover) { Task { await shell.act("demoCover"); shell.paths = [:]; await shell.open() } }
                    UnderLink(d.reset.row) { reset = Sure(title: d.reset.title, text: d.reset.text, yes: d.reset.yes, no: d.reset.no) }
                }
            }
        }
    }
}
/// 一列：左邊名稱、右邊小字、箭頭
struct ListRow: View {
    let title: String, text: String
    var hot = false                          // 有新消息：小字變成黃底
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(spacing: 10) {
            Text(title).font(.body.weight(.bold))
            Spacer(minLength: 8)
            if hot { Text(text).font(.caption.weight(.bold)).padding(.horizontal, 9).padding(.vertical, 5).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(shell.theme["lemon"].vivid) } } else { Text(text).font(.note).foregroundStyle(Color.ink2) }
            Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2)
        }
        .frame(minHeight: 58).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}

/// 會員票：等級、券、還有幾天
struct PassTicket: View {
    let p: Me.Pass
    @Environment(Shell.self) private var shell
    var body: some View {
        let vip = p.tier == "vip"
        Button { shell.go("member") } label: {
            Ticket(fill: vip ? .ink : shell.theme["cover"].soft, stub: 98) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(p.who).font(.note)
                    Text(p.name).font(.ming(27)).padding(.top, 2)
                    Text(p.rule).font(.note).padding(.top, 2)
                    HStack(alignment: .lastTextBaseline, spacing: 14) { stat("\(p.dom)", "國內運費券"); stat("\(p.intl)", "國際運費券"); stat(nt(p.money), "購物金") }.padding(.top, 14)
                    Hair(color: (vip ? Color.paper : .ink).opacity(0.18)).padding(.vertical, 12)
                    Text(p.more).font(.note.weight(.semibold))
                }
                .multilineTextAlignment(.leading)
            } side: {
                VStack(spacing: 3) {
                    if p.tier == "none" { Text("還沒\n加入會員").font(.caption) }
                    else if let d = p.days { Text("有效到").font(.caption); Text(p.until ?? "").font(.fat(22)); Text("還有 \(d) 天").font(.caption) }
                    else { Text("已到期").font(.caption); Text(p.until ?? "").font(.fat(22)) }
                    Text("看方案").font(.note.weight(.bold)).underline().padding(.top, 12)
                }
                .multilineTextAlignment(.center)
            }
            .foregroundStyle(vip ? Color.paper : .ink)
        }
        .buttonStyle(.card).accessibilityElement(children: .combine)
    }
    private func stat(_ n: String, _ k: String) -> some View { VStack(alignment: .leading, spacing: 1) { Text(n).font(.fat(22)).lineLimit(1).minimumScaleFactor(0.6); Text(k).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8) } }
}

/// 這個 app 的顏色：點一下整個 app 就換
struct Colors: View {
    @Environment(Shell.self) private var shell
    private static let cols = Array(repeating: GridItem(.flexible(), spacing: 10, alignment: .top), count: 6)
    var body: some View {
        Part(title: "顏色", sub: "現在是\(shell.theme.choices.first { $0.id == shell.theme.id }?.name ?? "自己調的")") {
            LazyVGrid(columns: Self.cols, spacing: 14) {
                ForEach(shell.theme.choices) { c in
                    let on = c.id == shell.theme.id
                    Button { Task { await shell.act("color", ["id": .str(c.id)]) } } label: {
                        VStack(spacing: 6) {
                            RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color(hex: c.bg)).aspectRatio(1, contentMode: .fit)
                                .overlay { if on { Image(systemName: "checkmark").font(.system(size: 17, weight: .heavy)).foregroundStyle(Color(hex: c.ink)).transition(.scale) } }
                                .padding(on ? 3 : 0).overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Color.ink, lineWidth: on ? 2 : 0) }
                            Text(c.name).font(.caption2.weight(on ? .bold : .medium)).lineLimit(1).minimumScaleFactor(0.7)
                        }
                    }
                    .buttonStyle(.card).accessibilityLabel(c.name).accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .animation(.slap, value: shell.theme.id).sensoryFeedback(.selection, trigger: shell.theme.id)
        }
    }
}
