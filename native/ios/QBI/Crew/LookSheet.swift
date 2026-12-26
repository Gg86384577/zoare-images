import SwiftUI

/// 換角色：50 種造型、5 種材質、18 色（或自己調），可以隨機，也可以放自己的圖。
/// 上面一塊淡色站著現在這隻，下面一格一格挑，選到的那格有黑框。按「就用這個」才算數。
struct LookSheet: View {
    private struct Book: Decodable, Equatable {
        struct One: Decodable, Equatable, Identifiable { var id: String, name: String, face: Face }
        struct Kind: Decodable, Equatable, Identifiable { var id: String, name: String, list: [One] }
        struct Ink: Decodable, Equatable { var id: String, name: String, fig: [String] }
        var tabs: [Named], own: Words, kinds: [Kind], mats: [Named], colors: [Ink]
    }
    let title: String, id: String, boss: Bool
    let done: (Outfit) -> Void
    @State private var on: Outfit
    @State private var at = Launch.value("-look") ?? "look"
    @State private var act = 0
    @State private var turn = 0
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.dismiss) private var dismiss
    private static let acts = ["idle", "work", "wait", "done"]          // 點上面那隻：看它做事、等你、做完的樣子

    init(title: String, id: String, boss: Bool, start: Outfit, done: @escaping (Outfit) -> Void) { self.title = title; self.id = id; self.boss = boss; self.done = done; _on = State(initialValue: start) }

    var body: some View {
        Load("looks", ["chief": .bool(boss)]) { (b: Book) in
            VStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 14) {
                    HStack { Text(title).font(.ming(22)).lineLimit(1).minimumScaleFactor(0.8).accessibilityAddTraits(.isHeader); Spacer(); Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).frame(width: 44, height: 44).glass(Circle(), tap: true) }.buttonStyle(.plain).accessibilityLabel("關閉") }
                    stage
                    Seg(list: b.tabs.map { Seg.One(id: $0.id, name: $0.name) }, at: at) { at = $0 }
                }
                .padding(.horizontal, Gap.side).padding(.top, 20).padding(.bottom, 6)
                ScrollView {
                    Group { switch at { case "mat": mats(b); case "color": colors(b); default: looks(b) } }.padding(.horizontal, Gap.side).padding(.top, 14).padding(.bottom, 24)
                }
                .scrollIndicators(.hidden).id(at)
            }
            .dock { SheetFoot { Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true)); Button("就用這個") { done(on); dismiss() }.buttonStyle(.inkTall) } }
        }
        .overlay(alignment: .bottom) { ToastView(up: 90).animation(.slap, value: shell.toast) }.hant()
        .onAppear { desk.picking += 1 }.onDisappear { desk.picking -= 1 }
        .presentationDetents([.large]).presentationDragIndicator(.visible).presentationBackground(Color.paper)
    }

    /// 換一樣：上面那隻馬上跟著變。連著點好幾個，只算最後一個
    private func wear(_ change: Args) {
        turn += 1
        let mine = turn
        Task {
            guard let o = try? await shell.brain.view("wearing", on.args.merging(change) { _, new in new }.merging(["id": .str(id)]) { _, new in new }, as: Outfit.self), mine == turn else { return }
            withAnimation(.slap) { on = o }
        }
    }
    private var stage: some View {
        Stand(gap: 14) {
            Button { act = (act + 1) % Self.acts.count } label: { BotFace(on.face.with(Self.acts[act]), size: 116).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("看它做事的樣子")
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) { Text(on.name).font(.ming(23, .title2)); if !on.sub.isEmpty { Text(on.sub).font(.note).foregroundStyle(Color.ink3) } }.contentTransition(.opacity)
                Button { turn += 1; Task { if let o = await shell.act("dice", ["id": .str(id), "chief": .bool(boss)], as: Outfit.self) { withAnimation(.slap) { on = o } } } } label: { Label("隨機", systemImage: "dice") }.buttonStyle(ZoButton(kind: .soft, back: .white.opacity(0.6)))
            }
        }
    }
    private func dressed(_ f: Face, mat: String? = nil) -> Face { var x = f; x.mat = mat ?? on.wear.mat; x.fig = on.face.fig; x.pic = ""; return x }
    private var own: Bool { !on.wear.pic.isEmpty }

    // MARK: 角色

    private func looks(_ b: Book) -> some View {
        LazyVStack(alignment: .leading, spacing: 26) {
            ForEach(b.kinds) { k in
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .firstTextBaseline, spacing: 7) { Text(k.name).font(.ming(19, .title3)); Text("\(k.list.count)").font(.slim(16)).foregroundStyle(Color.ink2) }.accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 4), spacing: 4) { ForEach(k.list) { l in cell(l) } }
                }
            }
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 3) { Text(b.own.title).font(.ming(18, .headline)); Text(b.own.text).font(.note).foregroundStyle(Color.ink2) }.fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                PhotoButton(kind: .bot, label: "選一張") { wear(["pic": .str($0.url)]) }
            }
            .padding(.top, 18).overlay(alignment: .top) { Hair() }
        }
    }
    private func cell(_ l: Book.One) -> some View {
        let here = !own && l.id == on.wear.look
        return Button { wear(["look": .str(l.id), "pic": ""]) } label: {
            VStack(spacing: 2) { BotFace(dressed(l.face), size: 66, calm: true); Text(l.name).font(.caption2.weight(.semibold)).lineLimit(1) }
                .frame(maxWidth: .infinity).padding(.top, 7).padding(.bottom, 9).background { frame(here) }.contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityLabel(l.name).accessibilityAddTraits(here ? .isSelected : [])
    }
    private func frame(_ here: Bool) -> some View { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(here ? Color.shelf : .clear).overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Color.ink, lineWidth: here ? 2 : 0) } }

    // MARK: 材質、顏色

    private func mats(_ b: Book) -> some View {
        Even(per: 2, gap: 8) {
            ForEach(b.mats) { m in
                let here = !own && m.id == on.wear.mat
                Button { wear(["mat": .str(m.id), "pic": ""]) } label: {
                    HStack(spacing: 10) { BotFace(dressed(on.face, mat: m.id), size: 76, calm: true); Text(m.name).font(.subheadline.weight(.bold)); Spacer(minLength: 0) }.padding(.horizontal, 10).padding(.vertical, 8).background { frame(here) }.contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityLabel(m.name).accessibilityAddTraits(here ? .isSelected : [])
            }
        }
    }
    private func colors(_ b: Book) -> some View {
        ColorPick(list: b.colors.map { c in ColorPick.Cell(id: c.id, name: c.name, a: c.fig.first ?? "", b: c.fig.count > 1 ? c.fig[1] : "", ink: "#14142a") }, at: on.wear.color, mode: "dark") { wear(["color": .str($0)]) }
    }
}
