import SwiftUI

/// 首頁：logo 和搜尋 → 三區的標籤（往下滑會黏在最上面，變成玻璃）→ 選到的那一區
struct HomeView: View {
    var body: some View {
        Load("home") { (m: Home) in HomeBody(m: m) }.toolbar(.hidden, for: .navigationBar)
    }
}

private struct HomeBody: View {
    let m: Home
    @Environment(Shell.self) private var shell
    @State private var stuck = false
    @State private var safeTop: CGFloat = 0
    @State private var side: Edge = .trailing

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(spacing: 0, pinnedViews: .sectionHeaders) {
                    top.id("top").onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { y in let on = y <= safeTop + 0.5; if on != stuck { withAnimation(.easeOut(duration: 0.2)) { stuck = on } } }
                    Section {
                        zone.padding(.bottom, 40)
                    } header: {
                        LineTabs(lines: m.lines, at: m.line, joined: !stuck) { id in
                            let now = m.lines.firstIndex { $0.id == m.line } ?? 0, next = m.lines.firstIndex { $0.id == id } ?? 0
                            side = next >= now ? .trailing : .leading
                            if stuck { withAnimation(.glide) { reader.scrollTo("top", anchor: .top) } }
                            Task { await shell.act("line", ["line": .str(id)]) }
                        }
                        .padding(.horizontal, Gap.side)
                        .background { if stuck { Rectangle().fill(.ultraThinMaterial).overlay(alignment: .bottom) { Rectangle().fill(Color.ink.opacity(0.06)).frame(height: 1) }.ignoresSafeArea(edges: .top) } }
                    }
                }
            }
            .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { safeTop = $0 }
            .refreshable { await shell.act("reload") }
            .task { if Launch.scroll > 0, Launch.screen == nil { try? await Task.sleep(for: .seconds(1)); reader.scrollTo("s\(Int(Launch.scroll))", anchor: .top) } }
        }
        .background(Color.paper)
    }

    private var top: some View {
        HStack(spacing: 14) {
            Logo(width: 104)
            Button { shell.toTab("browse", ["focus": true]) } label: {
                HStack(spacing: 9) { Image(systemName: "magnifyingglass").font(.system(size: 15, weight: .semibold)); Text("找商品、角色").font(.subheadline); Spacer(minLength: 0) }
                    .foregroundStyle(Color.ink2).padding(.horizontal, 15).frame(height: 44).background { Capsule().fill(Color.shelf) }
            }
            .buttonStyle(.card).accessibilityLabel("搜尋商品、角色")
        }
        .padding(.horizontal, Gap.side).padding(.top, 6).padding(.bottom, 14)
    }

    @ViewBuilder private var zone: some View {
        Group {
            if m.missing || !m.ready { Trouble(icon: "tray", text: m.ready ? "這一區現在還沒有商品，先看看別區。" : "商品還沒準備好，等一下再打開看看。") { Task { await shell.act("reload") } } }
            else if let j = m.jp { WholesaleHome(m: j) }
            else if let d = m.daigou { ProxyHome(m: d) }
            else if let w = m.women { WomenHome(m: w) }
        }
        .id(m.line)
        .transition(.asymmetric(insertion: .move(edge: side), removal: .move(edge: side == .trailing ? .leading : .trailing)))
        VStack(spacing: Gap.s5) {
            WishRow(text: m.wish) { shell.go("wish", ["zone": .str(m.line)]) }
            ForEach(Array(m.news.enumerated()), id: \.offset) { _, n in Box { VStack(alignment: .leading, spacing: 4) { if !n.d.isEmpty { Text(n.d).font(.slim(12)).foregroundStyle(Color.ink2) }; Text(n.t).font(.subheadline) } } }
        }
        .padding(.horizontal, Gap.side).padding(.top, 44)
    }
}

/// 找不到想要的 → 許願
struct WishRow: View {
    let text: String
    let run: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) { Text("找不到想要的？").font(.ming(18, .headline)); Text(text).font(.note).foregroundStyle(Color.ink2) }.frame(maxWidth: .infinity, alignment: .leading)
            Button(action: run) { Label("許願", systemImage: "star") }.buttonStyle(.soft)
        }
        .padding(18).overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).stroke(Color.hair, lineWidth: 1) }
    }
}

// MARK: IP批發

private struct WholesaleHome: View {
    let m: Home.Wholesale
    @Environment(Shell.self) private var shell
    private let steps = [("選商品", "每款會寫一次要買幾個"), ("付款，開始湊單", "先付款的排前面"), ("湊滿就向日本叫貨", "廠商湊滿後約 2–3 週到台灣，7-11 取貨")]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let c = m.cover { CoverBlock(c: c) }
            VStack(alignment: .leading, spacing: 44) {
                VStack(alignment: .leading, spacing: 10) {
                    Head(title: "湊單進度", more: m.belt.hint) { shell.go("pools") }
                    ForEach(m.belt.pools) { p in
                        HStack(spacing: 14) { Text(p.code).font(.slim(14)).frame(width: 26, alignment: .leading); Bar(pct: p.pct); Text("\(p.pct)%").font(.fat(20)).contentTransition(.numericText(value: Double(p.pct))).frame(width: 52, alignment: .trailing) }.frame(minHeight: 30)
                    }
                    GoRow(text: m.belt.status.text, dot: dot(m.belt.status.dot)) { m.belt.status.orders ? shell.go("orders") : shell.toTab("browse") }.padding(.top, 8)
                }
                .id("s1")
                VStack(alignment: .leading, spacing: 12) {
                    Head(title: "找角色", more: "全部 \(m.total) 款") { shell.toTab("browse", ["cat": "", "line": "jp"]) }
                    CatRail(cats: m.cats) { shell.toTab("browse", ["cat": .str($0), "line": "jp"]) }
                }
                if !m.closing.isEmpty {
                    VStack(alignment: .leading, spacing: 16) {
                        Head(title: "快結單", sub: "時間到就收單，這一批就買不到了", more: "看全部") { shell.toTab("browse", ["sort": "closing", "line": "jp"]) }
                        CardGrid(cards: m.closing, spot: "closing")
                    }
                    .id("s2")
                }
                if let s = m.clr {
                    Panel(page: "lemon", shot: s.shot) { shell.toTab("browse", ["cat": "clr", "line": "jp"]) } content: { Text("跳樓大拍賣").font(.ming(25)); Text(s.text).font(.note); GoText("進去挑").padding(.top, 6) }
                }
                VStack(alignment: .leading, spacing: 16) {
                    Head(title: m.fresh.title, sub: "\(m.fresh.n) 款", more: "看全部") { shell.toTab("browse", ["sort": "new", "line": "jp"]) }
                    CardShelf(cards: m.fresh.items, spot: "fresh")
                }
                .id("s3")
                VStack(alignment: .leading, spacing: 4) {
                    Head(title: "熱賣排行", sub: "大家最近買最多", more: "看全部") { shell.toTab("browse", ["sort": "hot", "line": "jp"]) }.padding(.bottom, 8)
                    ForEach(Array(m.hot.enumerated()), id: \.element.id) { i, c in RankRow(n: i + 1, card: c, last: i == m.hot.count - 1) }
                }
                if let v = m.vip {
                    Panel(page: "alt", shot: v.shot) { shell.go("member") } content: { Text(v.title).font(.ming(25)); Text(v.text).font(.note); Price(n: v.n, size: 32, was: v.was); GoText(v.go).padding(.top, 2) }.id("s4")
                }
                VStack(alignment: .leading, spacing: 18) {
                    Head(title: "第一次來？", more: "看圖解") { shell.go("help") }
                    ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                        HStack(alignment: .top, spacing: 14) { Num(n: i + 1, size: 34); VStack(alignment: .leading, spacing: 2) { Text(s.0).font(.ming(17, .headline)); Text(s.1).font(.note).foregroundStyle(Color.ink2) } }
                    }
                }
            }
            .padding(.horizontal, Gap.side).padding(.top, 36)
        }
    }
    private func dot(_ k: String) -> Color { switch k { case "need": shell.theme["lemon"].vivid; case "run": shell.theme["sky"].vivid; case "ok": shell.theme["alt"].vivid; default: .waiting } }
}

/// 最上面那一塊：最快結單的那一個。左邊字、右邊商品，加入購物車的按鈕就在這裡
private struct CoverBlock: View {
    let c: Home.Wholesale.Cover
    @Environment(Shell.self) private var shell
    @State private var added = 0
    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            VStack(alignment: .leading, spacing: 10) {
                Text(c.title).font(.ming(32, .largeTitle)).lineLimit(1).minimumScaleFactor(0.7)
                if let end = c.until { FlipClock(end: end) }
                VStack(alignment: .leading, spacing: 1) { Text(c.plain).font(.subheadline.weight(.bold)).lineLimit(2); Text(c.under).font(.note).foregroundStyle(Color.ink3) }
                if let n = c.price.n { Price(n: n, size: 52) }
                Button(c.have > 0 ? "再加 \(c.unit) 個" : "加入 \(c.unit) 個") { add() }.buttonStyle(.ink).sensoryFeedback(.success, trigger: added)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button { shell.go("product", ["id": .str(c.id)], zoom: "cover/\(c.id)") } label: { Pic(shot: c.shot, size: 260).frame(width: 178, height: 230).zoomFrom("cover/\(c.id)") }
                .buttonStyle(.card).accessibilityLabel("看 \(c.name)")
        }
        .padding(.leading, Gap.side).padding(.trailing, 8).padding(.top, 34).padding(.bottom, 34)
        .background { UnevenRoundedRectangle(bottomLeadingRadius: 28, bottomTrailingRadius: 28, style: .continuous).fill(shell.theme.cover.soft) }
    }
    private func add() {
        Task {
            guard let r = await shell.act("cartAdd", ["id": .str(c.id), "qty": .int(c.unit)], as: Added.self) else { return }
            added += 1
            shell.fly(c.shot)
            shell.say(r.text, icon: "cart", action: "去看看") { shell.toTab("cart") }
        }
    }
}
struct Added: Decodable { var total: Int, text: String }

/// 一排小圖：找角色、分類
struct CatRail: View {
    let cats: [Home.Cat]
    let pick: (String) -> Void
    var body: some View {
        ScrollView(.horizontal) {
            HStack(alignment: .top, spacing: 12) {
                ForEach(cats) { c in
                    Button { pick(c.id) } label: { VStack(spacing: 7) { Tile(shot: c.shot, side: 74, pad: 7, round: 18); Text(c.name).font(.note.weight(.medium)).lineLimit(1) }.frame(width: 76) }.buttonStyle(.card)
                }
            }
        }
        .scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side)
    }
}

private struct RankRow: View {
    let n: Int, card: Card, last: Bool
    var body: some View {
        CardLink(card: card, spot: "hot") {
            HStack(spacing: 14) {
                Text("\(n)").font(.fat(26)).frame(width: 26)
                Tile(shot: card.shot, side: 96, pad: 9).frame(width: 94).zoomFrom("hot/\(card.id)")
                VStack(alignment: .leading, spacing: 3) {
                    Text(card.name).font(.subheadline).lineLimit(2).multilineTextAlignment(.leading)
                    CostView(cost: card.price, size: 25)
                    HStack(spacing: 7) { Badge(mark: card.badge); MetaView(meta: card.meta, end: card.end) }.padding(.top, 2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.vertical, 14).overlay(alignment: .bottom) { if !last { Rectangle().fill(Color.hair).frame(height: 1) } }
        }
    }
}

// MARK: 女裝批發

private struct WomenHome: View {
    let m: Home.Women
    @Environment(Shell.self) private var shell
    @State private var only = ""
    private var priced: Int { m.items.filter(\.priced).count }
    private var shown: [Card] { m.items.filter { only == "" || (only == "priced") == $0.priced }.map { Card(id: $0.id, route: $0.route, line: $0.line, name: $0.name, series: $0.series, shot: $0.shot, price: $0.price, badge: $0.badge, meta: $0.meta, end: nil, size: $0.size, fav: $0.fav) } }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let f = m.front {
                HStack(alignment: .center, spacing: 0) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("每款 \(m.min) 件起\n可以混色").font(.ming(32, .largeTitle)).lineSpacing(4).minimumScaleFactor(0.7)
                        Text("韓國、中國現貨，付款後約 1–2 週到台灣。有標價的直接下單，沒標價的私訊問。").font(.subheadline.weight(.medium))
                        if let n = f.price.n { VStack(alignment: .leading, spacing: 0) { Price(n: n, size: 38); Text(f.name).font(.note) } }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Button { shell.go(f.route, ["id": .str(f.id)], zoom: "front/\(f.id)") } label: { Pic(shot: f.shot, size: 420).frame(width: 150, height: 400).zoomFrom("front/\(f.id)") }.buttonStyle(.card).accessibilityLabel("看 \(f.name)")
                }
                .padding(.leading, Gap.side).padding(.trailing, 14).padding(.vertical, 12)
                .background { UnevenRoundedRectangle(bottomLeadingRadius: 28, bottomTrailingRadius: 28, style: .continuous).fill(shell.theme["pink"].soft) }
            }
            VStack(alignment: .leading, spacing: 14) {
                Text("\(m.items.count) 款新款").font(.ming(23))
                HStack(spacing: 8) {
                    Chip(text: "全部 \(m.items.count)", icon: nil, on: only == "") { withAnimation(.glide) { only = "" } }
                    Chip(text: "有標價 \(priced)", icon: nil, on: only == "priced") { withAnimation(.glide) { only = "priced" } }
                    if priced < m.items.count { Chip(text: "私訊報價 \(m.items.count - priced)", icon: nil, on: only == "ask") { withAnimation(.glide) { only = "ask" } } }
                }
                CardGrid(cards: shown, spot: "women").padding(.top, 4)
            }
            .padding(.horizontal, Gap.side).padding(.top, 34)
        }
    }
}

// MARK: 各國代購

private struct ProxyHome: View {
    let m: Home.Proxy
    @Environment(Shell.self) private var shell
    @State private var mine = false
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 0) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("限定、搶購款\n幫你買").font(.ming(32, .largeTitle)).lineSpacing(4).minimumScaleFactor(0.7)
                    Text("日本、韓國都可以。先付第一筆，買到後寄回台灣；到貨秤重再補運費，7-11 取貨。").font(.subheadline.weight(.medium))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let f = m.front { Button { shell.go(f.route, ["id": .str(f.id)], zoom: "front/\(f.id)") } label: { Pic(shot: f.shot, size: 300).frame(width: 172, height: 280).zoomFrom("front/\(f.id)") }.buttonStyle(.card).accessibilityLabel("看 \(f.name)") }
            }
            .padding(.leading, Gap.side).padding(.trailing, 6).padding(.vertical, 26)
            .background { UnevenRoundedRectangle(bottomLeadingRadius: 28, bottomTrailingRadius: 28, style: .continuous).fill(shell.theme["sky"].soft) }
            VStack(alignment: .leading, spacing: 44) {
                list("開放中", "現在就能下單，結單前都可以改", m.open).id("s1")
                list("即將開放", "時間到才能下單，可以先看", m.soon)
                list("已結單", "這一次的收完了", m.closed)
                VStack(alignment: .leading, spacing: 14) {
                    Head(title: "兩種買法", sub: "每個商品會寫清楚是哪一種")
                    Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 12, verticalSpacing: 0) {
                        GridRow { Text(""); Text("幫我買").font(.ming(17, .headline)); Text("我自己買").font(.ming(17, .headline)) }.padding(.vertical, 10)
                        ForEach(m.ways, id: \.self) { r in
                            Rectangle().fill(Color.hair).frame(height: 1).gridCellColumns(3)
                            GridRow { Text(r.first ?? "").font(.note).foregroundStyle(Color.ink2); ForEach(1..<3) { i in Text(i < r.count ? r[i] : "").font(.note.weight(.medium)).frame(maxWidth: .infinity, alignment: .leading) } }.padding(.vertical, 12)
                        }
                    }
                }
                .id("s2")
                VStack(alignment: .leading, spacing: 14) {
                    Head(title: "費用怎麼算", sub: "三筆加起來，就是你全部會付的錢")
                    Picker("買法", selection: $mine.animation(.glide)) { Text("幫我買").tag(false); Text("我自己買").tag(true) }.pickerStyle(.segmented)
                    HStack(spacing: 6) {
                        ForEach(Array((mine ? m.fee.`self` : m.fee.buy).enumerated()), id: \.offset) { i, f in
                            if i > 0 { Image(systemName: "plus").font(.system(size: 12, weight: .bold)) }
                            VStack(spacing: 4) { Text(f[0]).font(.ming(17, .headline)); Text(f[1]).font(.caption.weight(.semibold)).multilineTextAlignment(.center) }
                                .frame(maxWidth: .infinity, minHeight: 82).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(f[2] == "now" ? shell.theme["lemon"].soft : f[2] == "later" ? shell.theme["sky"].soft : .shelf) }
                        }
                    }
                    Text(m.fee.note).font(.note).foregroundStyle(Color.ink2)
                }
            }
            .padding(.horizontal, Gap.side).padding(.top, 36)
        }
    }
    @ViewBuilder private func list(_ title: String, _ sub: String, _ rows: [Home.Proxy.Row]) -> some View {
        if !rows.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                Head(title: title, sub: sub).padding(.bottom, 8)
                ForEach(rows) { r in ProxyRow(r: r, last: r.id == rows.last?.id) }
            }
        }
    }
}
private struct ProxyRow: View {
    let r: Home.Proxy.Row, last: Bool
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { shell.go(r.route, ["id": .str(r.id)], zoom: "row/\(r.id)") } label: {
            HStack(spacing: 16) {
                Tile(shot: r.shot, side: 124, pad: 10).frame(width: 118).zoomFrom("row/\(r.id)")
                VStack(alignment: .leading, spacing: 4) {
                    Text(r.name).font(.subheadline).lineLimit(2).multilineTextAlignment(.leading)
                    CostView(cost: r.price, size: 27)
                    Text(r.how).font(.note).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.8)
                    HStack(spacing: 6) {
                        if let t = r.closeAt { tag { Countdown(end: t) } }
                        if let t = r.openAt { tag { Countdown(end: t, word: "再 ") } }
                        ForEach(Array(r.tags.enumerated()), id: \.offset) { i, t in Badge(mark: Mark(k: i == 0 && r.closeAt == nil && r.openAt == nil && r.state != "closed" ? "pre" : "now", t: t)) }
                    }
                    .padding(.top, 2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.vertical, 18).overlay(alignment: .bottom) { if !last { Rectangle().fill(Color.hair).frame(height: 1) } }
            .opacity(r.state == "closed" ? 0.6 : 1)
        }
        .buttonStyle(.card).accessibilityElement(children: .combine)
    }
    private func tag<C: View>(@ViewBuilder _ c: () -> C) -> some View { c().font(.slim(12)).padding(.horizontal, 7).padding(.vertical, 5).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(shell.theme["lemon"].soft) } }
}
