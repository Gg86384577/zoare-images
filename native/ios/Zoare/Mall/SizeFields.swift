import SwiftUI

// 自己量尺寸：一般商品填寬深高；衣服先點要量哪裡，再一個尺寸一列填數字。打太大不會存的那一格，當場在旁邊講

/// 現在填的字。cells 的鍵是「尺寸|量哪裡」
struct Typed: Equatable {
    var dims: [String: String] = [:], cols: [String] = [], cells: [String: String] = [:]
    var args: Args { ["dims": .dict(dims.mapValues { .str($0) }), "cols": .list(cols.map { .str($0) }), "cells": .dict(cells.mapValues { .str($0) })] }
}
struct SizeFields: View {
    let wear: Bool, sizes: [String]
    @Binding var typed: Typed
    @FocusState private var at: String?
    var body: some View {
        Load("sizeForm", typed.args.merging(["wear": .bool(wear), "sizes": .list(sizes.map { .str($0) })]) { _, b in b }) { (m: SizeForm) in
            VStack(alignment: .leading, spacing: 12) { if let b = m.box { box(b) }; if let t = m.table { table(t) } }
        }
        .doneKey($at)
    }

    private func box(_ b: SizeForm.Box) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                ForEach([Named(id: "w", name: "寬"), Named(id: "d", name: "深"), Named(id: "h", name: "高")]) { k in
                    let digits = (typed.dims[k.id] ?? "").filter(\.isNumber).count
                    VStack(alignment: .leading, spacing: 6) {
                        Text(k.name).leaded(14, 19.6, .bold).accessibilityHidden(true)
                        HStack(spacing: 4) {
                            cell(text($typed.dims, k.id), key: k.id, size: digits > 4 ? 18 : digits > 3 ? 20 : 22, align: .leading).accessibilityLabel("\(k.name)，公分")
                            Text("公分").leaded(12, 16.8).foregroundStyle(Color.ink2).fixedSize().accessibilityHidden(true)
                        }
                        .padding(.leading, 10).padding(.trailing, 9).frame(height: 54).modifier(Boxed(bad: b.bad.contains(k.id), here: at == k.id)).contentShape(Rectangle()).onTapGesture { at = k.id }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            hint(b.warn, b.seen)
        }
    }
    private func table(_ t: SizeForm.Table) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text("量哪裡").leaded(14, 19.6, .bold)
                Flow(gap: 6, line: 0) { ForEach(t.places) { p in Chip(text: p.id, icon: nil, on: p.on) { flip(p) }.disabled(!p.can).opacity(p.can ? 1 : 0.4) } }.padding(.vertical, -5)
            }
            if t.cols.isEmpty { Text(t.first).remark().fixedSize(horizontal: false, vertical: true) }
            else {
                VStack(alignment: .leading, spacing: 8) {
                    VStack(spacing: 6) {
                        HStack(spacing: 6) { Text("尺寸").frame(width: 46, alignment: .leading); ForEach(t.cols, id: \.self) { Text($0).frame(maxWidth: .infinity) } }.leaded(13, 16.9).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.8)
                        ForEach(t.rows) { r in
                            HStack(spacing: 6) {
                                Text(r.name).leaded(15, 23.25, .bold).lineLimit(1).minimumScaleFactor(0.6).frame(width: 46, alignment: .leading)
                                ForEach(t.cols, id: \.self) { c in
                                    let key = "\(r.id)|\(c)"
                                    slim(text($typed.cells, key), key: key).accessibilityLabel("\(r.name)的\(c)，公分").frame(maxWidth: .infinity, minHeight: 44).modifier(Boxed(bad: t.bad.contains(key), here: at == key))
                                }
                            }
                        }
                    }
                    hint(t.warn, t.note)
                }
            }
        }
        .animation(.glide, value: t.cols).animation(.glide, value: t.rows.map(\.id))
    }
    private func flip(_ p: SizeForm.Place) { if p.on { typed.cols.removeAll { $0 == p.id } } else { typed.cols.append(p.id) } }
    private func cell(_ text: Binding<String>, key: String, size: CGFloat, align: TextAlignment) -> some View {
        TextField("—", text: text, prompt: Text("—").foregroundStyle(Color.ink2)).digits(text, places: 1).font(.fat(size)).keyboardType(.decimalPad).multilineTextAlignment(align).focused($at, equals: key).minimumScaleFactor(0.6)
    }
    private func slim(_ text: Binding<String>, key: String) -> some View {
        TextField("—", text: text, prompt: Text("—").foregroundStyle(Color.ink2)).digits(text, places: 1).font(.slim(17)).keyboardType(.decimalPad).multilineTextAlignment(.center).focused($at, equals: key).minimumScaleFactor(0.6)
    }
    private func text(_ from: Binding<[String: String]>, _ key: String) -> Binding<String> { Binding(get: { from.wrappedValue[key] ?? "" }, set: { from.wrappedValue[key] = $0.isEmpty ? nil : $0 }) }
    @ViewBuilder private func hint(_ warn: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 0) { if !warn.isEmpty { Text(warn).leaded(13, 18.85, .bold).foregroundStyle(Color.stamp) }; if !text.isEmpty { Text(text).remark() } }.fixedSize(horizontal: false, vertical: true)
    }
}

/// 填寫格的框：白底細線，正在打字的黑框，打太大的紅框
private struct Boxed: ViewModifier {
    let bad: Bool, here: Bool
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: Round.field, style: .continuous)
        content.background { shape.fill(Color.paper) }.overlay { shape.strokeBorder(bad ? Color.stamp : here ? .ink : .hair2, lineWidth: bad || here ? 2 : 1) }
    }
}

/// 數字格子：只留數字（和小數點），太長就不收
enum Digits {
    static func read(_ v: String, places: Int = 0, max: Int = 5, last: String = "") -> String {
        let s = (v.applyingTransform(.fullwidthToHalfwidth, reverse: false) ?? v).replacingOccurrences(of: ",", with: places > 0 ? "." : "")
        var out = "", dot = false, after = 0
        for c in s {
            if c.isASCII, c.isNumber { if dot { if after < places { out.append(c); after += 1 } } else { out.append(c) } } else if c == ".", places > 0, !dot, !out.isEmpty { dot = true; out.append(c) }
        }
        while out.count > 1, out.first == "0", out.dropFirst().first != "." { out.removeFirst() }
        return out.count > max ? last : out
    }
}
/// 這一格只收數字。先讓字打進去再改回來：直接在 Binding 裡擋的話，畫面上的字不會跟著變
private struct OnlyDigits: ViewModifier {
    @Binding var text: String
    let places: Int, max: Int
    func body(content: Content) -> some View { content.onChange(of: text) { was, now in let n = Digits.read(now, places: places, max: max, last: was); if n != now { text = n } } }
}
extension View { func digits(_ text: Binding<String>, places: Int = 0, max: Int = 5) -> some View { modifier(OnlyDigits(text: text, places: places, max: max)) } }

/// 數字鍵盤沒有「完成」，上面補一顆
struct DoneKey<K: Hashable>: ViewModifier {
    var at: FocusState<K?>.Binding
    func body(content: Content) -> some View { content.toolbar { ToolbarItemGroup(placement: .keyboard) { if at.wrappedValue != nil { Spacer(); Button("完成") { at.wrappedValue = nil }.fontWeight(.bold).tint(.ink) } } } }
}
extension View { func doneKey<K: Hashable>(_ at: FocusState<K?>.Binding) -> some View { modifier(DoneKey(at: at)) } }

/// 廠商沒給尺寸的 ZOARÉ 商品：自己量了補上去
struct MeasureSheet: View {
    let id: String
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var typed: Typed?
    var body: some View {
        Load("measure", ["id": .str(id)]) { (m: Measure) in
            Sheet(title: "自己量的尺寸", stay: typed != nil) {
                if let it = m.it {
                    Text("廠商還沒給這款的尺寸。貨到了你量一下填上去，你的客人在店面和文案就看得到。").leaded(15, 24).fixedSize(horizontal: false, vertical: true)
                    SizeFields(wear: it.wear, sizes: it.sizes, typed: Binding(get: { typed ?? Typed(dims: it.dims, cols: it.cols, cells: it.cells) }, set: { typed = $0 }))
                }
            } foot: {
                if let it = m.it {
                    if it.had { Button("拿掉") { run("measureDrop", [:], icon: "trash") }.buttonStyle(ZoButton(kind: .ghost)) }
                    Button("存起來") { run("measureSave", (typed ?? Typed(dims: it.dims, cols: it.cols, cells: it.cells)).args, icon: "check") }.buttonStyle(ZoButton(kind: .ink, wide: true))
                }
            }
        }
    }
    private func run(_ act: String, _ more: Args, icon: String) {
        Task { if let d = await shell.act(act, more.merging(["id": .str(id)]) { _, b in b }, as: Done.self) { if d.ok { dismiss() }; shell.say(d.text, icon: d.ok ? icon : "alert") } }
    }
}

/// 尺寸表：客人看到的樣子
struct SizeGrid: View {
    let t: SizeTable
    var body: some View {
        VStack(spacing: 0) {
            Hair()
            line("尺寸", t.cols, head: true)
            ForEach(t.rows, id: \.size) { r in Hair(); line(r.size, r.v, head: false) }
            Hair()
        }
    }
    private func line(_ size: String, _ v: [String], head: Bool) -> some View {
        HStack(spacing: 8) {
            Text(size).leaded(head ? 13 : 15, head ? 16.9 : 23.25, .bold).lineLimit(1).minimumScaleFactor(0.7).frame(width: 58, alignment: .leading)
            ForEach(Array(v.enumerated()), id: \.offset) { _, x in number(x, head).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity, alignment: .trailing) }
        }
        .frame(minHeight: 42).accessibilityElement(children: .combine)
    }
    @ViewBuilder private func number(_ x: String, _ head: Bool) -> some View { if head { Text(x).leaded(13, 16.9, .bold) } else { Text(x).leaded(.fat, t.cols.count > 3 ? 19 : 24, 24) } }
}
