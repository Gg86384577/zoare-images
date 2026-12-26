import SwiftUI

// 後台｜營業額：最上面是賣了多少、賺多少；下面是每天的長條、賣最好的、會員和代購
// 後台｜收款資料、公告：客人付款時看到的帳號，和逛逛那頁的公告。改錯了客人的截圖會對不上，所以存之前再看一次

struct SalesPage: Decodable, Equatable {
    struct Num: Decodable, Equatable { var n: String, t: String }
    struct Days: Decodable, Equatable { var title: String, chart: DayBars, table: String, rows: [Pair] }
    struct Top: Decodable, Equatable, Identifiable { var no: Int, name: String, n: String; var shot: Shot?; var id: Int { no } }
    struct Best: Decodable, Equatable { var title: String, rows: [Top] }
    struct Mem: Decodable, Equatable { var title: String, rows: [Pair] }
    var title: String, periods: [Named], at: String, sold: String, rev: Int, profit: String, nums: [Num], days: Days, best: Best, mem: Mem, miss: String, note: String
}
struct SalesBox: OfficePage { var on: OfficeOn; var d: SalesPage? }

struct SalesView: View {
    @State private var period: String
    init(period: String) { _period = State(initialValue: period) }
    var body: some View {
        OfficeLoad("sales", ["period": .str(period)]) { (p: SalesBox, d: SalesPage) in
            Framed(title: d.title, page: "cover") { past in top(d, past) } rest: {
                MissBox(text: p.on.miss)
                Part(title: d.days.title) {
                    DayChart(c: d.days.chart)
                    Fold(title: d.days.table) { VStack(spacing: 0) { ForEach(d.days.rows, id: \.k) { r in KV(k: r.k, v: r.v).monospacedDigit() } } }
                    Hair().padding(.top, -14)
                }
                if !d.best.rows.isEmpty {
                    Part(title: d.best.title) { VStack(spacing: 0) { ForEach(d.best.rows) { x in best(x).overlay(alignment: .top) { Hair() } }; Hair() } }
                }
                Part(title: d.mem.title) {
                    VStack(spacing: 0) { ForEach(d.mem.rows, id: \.k) { r in KV(k: r.k, v: r.v).overlay(alignment: .top) { Hair() } }; Hair() }
                    MissBox(text: d.miss)
                    Text(d.note).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
    private func top(_ d: SalesPage, _ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(d.title).font(.ming(35, .largeTitle)).headline(past)
            Seg(list: d.periods.map { Seg.One(id: $0.id, name: $0.name) }, at: d.at, back: .white.opacity(0.55)) { period = $0 }.padding(.top, 14)
            VStack(alignment: .leading, spacing: 4) { Text(d.sold).font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink3); Price(n: d.rev, size: fit(d.rev, 320, 54)); Text(d.profit).font(.subheadline.weight(.bold)).contentTransition(.numericText()) }.padding(.top, 20)
            HStack(spacing: 0) {
                ForEach(Array(d.nums.enumerated()), id: \.offset) { i, x in
                    VStack(spacing: 4) { Text(x.n).font(.fat(23)).lineLimit(1).minimumScaleFactor(0.6).contentTransition(.numericText()); Text(x.t).font(.caption.weight(.medium)).foregroundStyle(Color.ink3) }
                        .frame(maxWidth: .infinity, minHeight: 66).overlay(alignment: .leading) { if i > 0 { Rectangle().fill(Color.ink.opacity(0.1)).frame(width: 1, height: 34) } }.accessibilityElement(children: .combine)
                }
            }
            .background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.white.opacity(0.55)) }.padding(.top, 16)
        }
    }
    private func best(_ x: SalesPage.Top) -> some View {
        HStack(spacing: 12) { Text("\(x.no)").font(.fat(20)).frame(width: 24, alignment: .leading); Thumb(shot: x.shot, side: 44); Text(x.name).font(.subheadline.weight(.bold)).lineLimit(2); Spacer(minLength: 8); Text(x.n).font(.subheadline.weight(.bold)).fixedSize() }
            .padding(.vertical, 11).frame(minHeight: 66).accessibilityElement(children: .combine)
    }
}

// MARK: 收款資料、公告

struct PaySetPage: Decodable, Equatable {
    struct Way: Decodable, Equatable, Identifiable { var id: String, label: String, hint: String, save: String, text: String }
    struct Row: Decodable, Equatable { var t: String, d: String; var press: Press? }
    struct News: Decodable, Equatable { var title: String, none: String, add: String, rows: [Row]; var press: Press? }
    var title: String, sub: String, first: String, again: String, pays: [Way]
    var miss: Words?
    var news: News?
}
struct PaySetBox: OfficePage { var on: OfficeOn; var d: PaySetPage? }

struct PaySetView: View {
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        OfficeLoad("payset") { (p: PaySetBox, d: PaySetPage) in
            Framed(title: d.title, page: "cover") { past in
                Text(d.title).font(.ming(35, .largeTitle)).headline(past)
                Text(d.sub).font(.subheadline).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            } rest: {
                MissBox(text: p.on.miss)
                if let m = d.miss { VStack(alignment: .leading, spacing: 14) { NoneBox(words: m); Button(d.again) { Task { await shell.act("officeFresh") } }.buttonStyle(.inkTall).disabled(p.on.busy) } }
                ForEach(d.pays) { w in PayEdit(w: w, first: d.first) }
                if let n = d.news { news(n) }
            }
        }
    }
    private func news(_ n: PaySetPage.News) -> some View {
        Part(title: n.title) {
            if n.none.isEmpty {
                VStack(spacing: 0) {
                    ForEach(Array(n.rows.enumerated()), id: \.offset) { _, x in
                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 2) { Text(x.t).font(.subheadline.weight(.bold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true); Text(x.d).font(.note).foregroundStyle(Color.ink2) }.frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
                            Button { desk.press(x.press, shell) } label: { Image(systemName: "trash").font(.system(size: 16, weight: .semibold)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("拿掉公告：\(x.t)")
                        }
                        .padding(.vertical, 13).overlay(alignment: .top) { Hair() }
                    }
                    Hair()
                }
            } else { NoneBox(words: Words(title: n.none, text: "")) }
            Button { desk.press(n.press, shell) } label: { Label(n.add, systemImage: "plus") }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
        }
    }
}
/// 一種收款方式：改了才能存。他正在改的時候，資料更新不會蓋掉打到一半的字
private struct PayEdit: View {
    let w: PaySetPage.Way, first: String
    @State private var text = ""
    @State private var base = ""
    @FocusState private var typing: Bool
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    private func bare(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            FieldBox(label: w.label, place: "", text: $text, hint: w.hint, max: 400, lines: 4).focused($typing)
            Button(w.save) { save() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true)).disabled(bare(text) == bare(base))
        }
        .onChange(of: w.text, initial: true) { _, now in if text == base { text = now }; base = now }
    }
    private func save() {
        if bare(text).isEmpty { typing = true; shell.say(first, icon: "info"); return }
        typing = false
        desk.press(Press(ask: "pay", at: w.id, more: text, go: "", params: [:]), shell)
    }
}
