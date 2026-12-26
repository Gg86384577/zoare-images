import SwiftUI

// bot 的面板：看一個、改它（名字、角色、哪一家 AI、負責什麼）、看一家 AI、幫調度員取名字換角色。
// 最上面一塊淡色，角色站在上面；要按的一直在最下面。

/// 身上這一套（wear）＋長什麼樣（face）、叫什麼
struct Outfit: Decodable, Hashable {
    struct Wear: Decodable, Hashable { var look: String, mat: String, color: String, pic: String }
    var wear: Wear, face: Face, name: String, sub: String
    var args: Args { ["look": .str(wear.look), "mat": .str(wear.mat), "color": .str(wear.color), "pic": .str(wear.pic)] }
}
/// 面板最上面那塊顏色
struct Stand<C: View>: View {
    var gap: CGFloat = 16
    @ViewBuilder let content: C
    @Environment(Shell.self) private var shell
    var body: some View { HStack(spacing: gap) { content }.padding(.horizontal, 18).padding(.vertical, 16).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 22, style: .continuous).fill(shell.theme.cover.soft) } }
}
/// 站在上面的角色：點他換角色，旁邊兩顆：換角色、隨機
private struct Dresser: View {
    @Binding var on: Outfit
    let id: String, name: String
    var boss = false                            // 調度員：顏色多一格「跟著主色」
    @State private var pick = Launch.value("-look") != nil
    @Environment(Shell.self) private var shell
    var body: some View {
        Stand {
            Button { pick = true } label: { BotFace(on.face, size: 104).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("換角色")
            VStack(spacing: 8) {
                Button("換角色") { pick = true }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .white.opacity(0.6)))
                Button { Task { if let o = await shell.act("dice", ["id": .str(id), "chief": .bool(boss)], as: Outfit.self) { withAnimation(.slap) { on = o } } } } label: { Label("隨機", systemImage: "dice") }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .white.opacity(0.6)))
            }
        }
        .sheet(isPresented: $pick) { LookSheet(title: "「\(name)」的角色", id: id, boss: boss, start: on) { on = $0 } }
    }
}
/// 面板裡一段的小標題
struct Labeled<C: View>: View {
    let title: String
    var gap: CGFloat = 10
    @ViewBuilder let content: C
    var body: some View { VStack(alignment: .leading, spacing: gap) { Text(title).font(.subheadline.weight(.bold)).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader); content } }
}
/// 紅字的那一顆：拿掉、刪掉
struct Drop: View {
    let text: String
    let run: () -> Void
    var body: some View { Button(action: run) { Label(text, systemImage: "trash").font(.subheadline.weight(.bold)).foregroundStyle(Color.stamp).frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle()) }.buttonStyle(.card) }
}

// MARK: 看一個 bot

struct BotSheet: View {
    struct Page: Decodable, Equatable {
        struct Job: Decodable, Equatable { var task: String, inbox: Bool, k: String, label: String, text: String, sub: String }
        struct Mod: Decodable, Equatable, Identifiable { var id: String, name: String, desc: String, on: Bool }
        struct Place: Decodable, Equatable, Identifiable { var id: String, icon: String, name: String, text: String }
        var id: String, name: String, face: Face, ai: AiMark, duty: String, say: String, held: String, mods: [Mod], places: [Place], on: Outfit
        var kind: String, facts: [Fact], call: String          // 自己報到的專案、Code：是哪一種、在做什麼、「交代「它」」那一顆寫什麼
        var job: Job?
    }
    let id: String
    @State private var dress = false
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("bot", ["id": .str(id)]) { (got: Page?) in
            if let b = got { sheet(b) } else { Sheet(title: "這個 bot 已經不在名單上了") { Text("它可能拿掉了，或是復原過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
    private func leave(_ run: @escaping @MainActor () -> Void) { dismiss(); later(run) }
    private func sheet(_ b: Page) -> some View {
        Sheet(title: "bot") {
            VStack(alignment: .leading, spacing: 22) {
                Stand {
                    Button { dress = true } label: { BotFace(b.face, size: 104).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("換角色")
                    VStack(alignment: .leading, spacing: 6) { Text(b.name).font(.ming(23, .title2)); if b.ai.name != b.name || !b.kind.isEmpty { HStack(spacing: 8) { AiTag(ai: b.ai); if !b.kind.isEmpty { StateTag(mark: Mark(k: "", t: b.kind), white: true) } } }; Text(b.duty).font(.note).fixedSize(horizontal: false, vertical: true) }
                }
                if let j = b.job { job(j) } else { Text(b.say).font(.subheadline).fixedSize(horizontal: false, vertical: true) }
                if !b.facts.isEmpty { VStack(spacing: 0) { ForEach(b.facts, id: \.k) { f in SpecRow(k: f.k) { Text(f.v).fixedSize(horizontal: false, vertical: true) } }; Hair() } }
                if !b.held.isEmpty { Label(b.held, systemImage: "exclamationmark.triangle.fill").font(.note.weight(.medium)).padding(14).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme["lemon"].soft) } }
                if !b.mods.isEmpty { Labeled(title: "它負責的功能") { VStack(spacing: 0) { ForEach(b.mods) { m in mod(m) }; Hair() } } }
                if !b.places.isEmpty { Labeled(title: "開工前先看哪裡", gap: 6) { VStack(spacing: 0) { ForEach(b.places) { p in IconRow(icon: Icon.name(p.icon), title: p.name, text: p.text) { leave { shell.go("project", ["id": .str(p.id)]) } } }; Hair() } } }
            }
        } foot: {
            if b.call.isEmpty { Button("改它") { leave { desk.open(.botEdit(id, "")) } }.buttonStyle(.inkTall) }
            else {
                Button("改它") { leave { desk.open(.botEdit(id, "")) } }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
                Button(b.call) { leave { shell.toTab("give", ["prefill": .str("叫\(b.name)")]) } }.buttonStyle(.inkTall)
            }
        }
        .sheet(isPresented: $dress) { LookSheet(title: "「\(b.name)」的角色", id: id, boss: false, start: b.on) { o in Task { await shell.act("botWear", o.args.merging(["id": .str(id)]) { _, new in new }) } } }
    }
    private func job(_ j: Page.Job) -> some View {
        TapBox(fill: j.k.isEmpty ? .shelf : shell.theme.soft(j.k)) { leave { if j.inbox { shell.go("inbox") } else { shell.go("task", ["id": .str(j.task)]) } } } content: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 3) { Text(j.label).font(.note).foregroundStyle(Color.ink3); Text(j.text).font(.ming(18, .headline)).lineLimit(2); Text(j.sub).font(.note).foregroundStyle(Color.ink3).lineSpacing(2) }
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                Chev()
            }
        }
    }
    private func mod(_ m: Page.Mod) -> some View {
        HStack(spacing: 12) {
            Button { leave { shell.go("module", ["id": .str(m.id)]) } } label: { VStack(alignment: .leading, spacing: 2) { Text(m.name).font(.subheadline.weight(.bold)); Text(m.desc).font(.note).foregroundStyle(Color.ink2).lineLimit(1) }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle()) }
                .buttonStyle(.card).accessibilityElement(children: .combine)
            Flip(label: "\(m.name)開著", on: m.on) { v in await shell.act("duty", ["id": .str(m.id), "on": .bool(v)]) != nil ? v : !v }
        }
        .padding(.vertical, 10).overlay(alignment: .top) { Hair() }
    }
}

// MARK: 改一個 bot、加一個

struct BotEditSheet: View {
    struct Page: Decodable, Equatable {
        struct Maker: Decodable, Equatable, Identifiable { var id: String, ai: AiMark }
        struct Lane: Decodable, Equatable, Identifiable { var id: String, name: String, mods: [Named] }
        var id: String, old: Bool, name: String, ai: String, mods: [String], on: Outfit, ais: [Maker], can: Bool, lanes: [Lane], home: String, hint: String
    }
    let id: String, ai: String
    var body: some View {
        Load("botEdit", ["id": .str(id), "ai": .str(ai)]) { (got: Page?) in
            if let p = got { BotForm(p: p) } else { Sheet(title: "這個 bot 已經不在名單上了") { Text("它可能拿掉了，或是復原過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
private struct BotForm: View {
    let p: BotEditSheet.Page
    @State private var name: String
    @State private var ai: String
    @State private var mods: Set<String>
    @State private var on: Outfit
    @State private var bad: String?
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(p: BotEditSheet.Page) { self.p = p; _name = State(initialValue: p.name); _ai = State(initialValue: p.ai); _mods = State(initialValue: Set(p.mods)); _on = State(initialValue: p.on) }
    private var called: String { let n = name.trimmingCharacters(in: .whitespaces); return n.isEmpty ? "新的 bot" : n }
    /// 照名單上的順序交出去
    private var picked: [String] { p.lanes.flatMap(\.mods).map(\.id).filter { mods.contains($0) } }
    var body: some View {
        ScrollViewReader { reader in
            Sheet(title: p.old ? "改這個 bot" : "加一個 bot") {
                VStack(alignment: .leading, spacing: 24) {
                    Dresser(on: $on, id: p.id, name: called).id("top")
                    FieldBox(label: "名字", place: "例如：設計總監", text: $name, hint: p.hint, bad: bad, max: 12).onChange(of: name) { bad = nil }
                    if p.home.isEmpty { Labeled(title: "它是哪一家的") { Flow { ForEach(p.ais) { a in home(a) } } } } else { Text(p.home).font(.subheadline).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
                    Labeled(title: "負責什麼（可以選好幾個，也可以先不選）", gap: 14) {
                        ForEach(p.lanes) { l in
                            VStack(alignment: .leading, spacing: 6) {
                                Text(l.name).font(.note).foregroundStyle(Color.ink2)
                                Flow { ForEach(l.mods) { m in Chip(text: m.name, on: mods.contains(m.id)) { if mods.contains(m.id) { mods.remove(m.id) } else { mods.insert(m.id) } } } }
                            }
                        }
                        Load("duties", ["id": .str(p.id), "mods": .strings(picked)]) { (list: [String]) in VStack(alignment: .leading, spacing: 5) { ForEach(list, id: \.self) { Text($0).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } } }
                    }
                    if p.can { Drop(text: "拿掉這個 bot") { dismiss(); later { Task { await shell.act("botDrop", ["id": .str(p.id)]) } } } }
                }
            } foot: {
                Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
                Button(p.old ? "存好" : "加進來") { save(reader) }.buttonStyle(.inkTall)
            }
        }
    }
    private func home(_ a: BotEditSheet.Page.Maker) -> some View {
        let at = ai == a.id
        return Button { ai = a.id } label: {
            HStack(spacing: 7) { AiBadge(shape: a.ai.shape, color: a.ai.color); Text(a.ai.name).font(.subheadline.weight(.semibold)).lineLimit(1) }
                .padding(.horizontal, 14).frame(minHeight: 44).foregroundStyle(at ? Color.paper : .ink).background { Capsule().fill(at ? Color.ink : .shelf) }.contentShape(Capsule())
        }
        .buttonStyle(.card).accessibilityAddTraits(at ? .isSelected : []).sensoryFeedback(.selection, trigger: at)
    }
    private func save(_ reader: ScrollViewProxy) {
        Task {
            let more: Args = ["id": .str(p.id), "name": .str(name), "ai": .str(ai), "mods": .strings(picked)]
            let got = await shell.attempt("botSave", on.args.merging(more) { _, new in new }, as: String.self)
            if let why = got.why { withAnimation(.glide) { bad = why; reader.scrollTo("top", anchor: .top) } } else { dismiss() }
        }
    }
}

// MARK: 看一家 AI

struct AiSheet: View {
    private struct Page: Decodable, Equatable { struct Way: Decodable, Equatable { var line: String, tag: Mark }; var id: String, ai: AiMark, n: Int, say: String, hint: String, seats: [BotSeat], link: Way }
    let id: String
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.dismiss) private var dismiss
    private func leave(_ run: @escaping @MainActor () -> Void) { dismiss(); later(run) }
    var body: some View {
        Load("ai", ["id": .str(id)]) { (got: Page?) in
            if let a = got {
                Sheet(title: a.ai.name) {
                    VStack(alignment: .leading, spacing: 22) {
                        Stand(gap: 14) {
                            Text("\(a.n)").font(.fat(52, .largeTitle))
                            VStack(alignment: .leading, spacing: 2) { Text("個 bot").font(.ming(18, .headline)); Text(a.say).font(.note) }
                            Spacer(minLength: 0)
                            AiBadge(shape: a.ai.shape, color: a.ai.color, scale: 2.6)
                        }
                        .accessibilityElement(children: .combine)
                        if !a.hint.isEmpty { Text(a.hint).font(.subheadline).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
                        Button { leave { shell.go("link", ["ai": .str(id)]) } } label: {
                            HStack(spacing: 13) {
                                Image(systemName: "link").font(.system(size: 17, weight: .semibold)).frame(width: 42, height: 42).background { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.shelf) }
                                VStack(alignment: .leading, spacing: 2) { Text("怎麼接上").font(.ming(17, .headline)); Text(a.link.line).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading)
                                Spacer(minLength: 6); StateTag(mark: a.link.tag); Chev()
                            }
                            .padding(.vertical, 13).contentShape(Rectangle()).overlay(alignment: .top) { Hair() }.overlay(alignment: .bottom) { Hair() }
                        }
                        .buttonStyle(.card).accessibilityElement(children: .combine)
                        SeatGrid(list: a.seats, pick: { b in leave { desk.open(.bot(b)) } }, add: { leave { desk.open(.botEdit("", id)) } })
                    }
                } foot: {
                    Button("改名字、顏色") { leave { desk.open(.aiEdit(id)) } }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
                    Button("看這個月用量") { leave { shell.go("usage", ["ai": .str(id)]) } }.buttonStyle(.inkTall)
                }
            } else { Sheet(title: "這家 AI 已經不在了") { Text("它可能拿掉了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}

// MARK: 改一家 AI、加一家

struct AiEditSheet: View {
    struct Page: Decodable, Equatable {
        struct Dot: Decodable, Equatable, Identifiable { var id: String, name: String, color: String }
        var id: String, old: Bool, name: String, shape: String, color: String, shapes: [Named], dots: [Dot], can: Bool
    }
    let id: String
    var body: some View {
        Load("aiEdit", ["id": .str(id)]) { (got: Page?) in
            if let p = got { AiForm(p: p) } else { Sheet(title: "這家 AI 已經不在了") { Text("它可能拿掉了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
private struct AiForm: View {
    let p: AiEditSheet.Page
    @State private var name: String
    @State private var shape: String
    @State private var color: String
    @State private var bad: String?
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.dismiss) private var dismiss
    init(p: AiEditSheet.Page) { self.p = p; _name = State(initialValue: p.name); _shape = State(initialValue: p.shape); _color = State(initialValue: p.color) }
    var body: some View {
        Sheet(title: p.old ? "改「\(p.name)」" : "加一個 AI") {
            VStack(alignment: .leading, spacing: 24) {
                Stand { AiBadge(shape: shape, color: p.dots.first { $0.id == color }?.color ?? "#eef1f8", scale: 2.6).frame(maxWidth: .infinity, minHeight: 84).animation(.slap, value: shape).animation(.smooth, value: color) }
                FieldBox(label: "名字", place: "例如：Gemini", text: $name, hint: "最多 12 個字", bad: bad, max: 12).onChange(of: name) { bad = nil }
                Labeled(title: "標誌的形狀") { Flow { ForEach(p.shapes) { x in Chip(text: x.name, on: shape == x.id) { shape = x.id } } } }
                Labeled(title: "顏色（用量圖也用這個顏色）", gap: 12) {
                    Even(per: 6, gap: 8) { ForEach(p.dots) { d in PickCell(name: "", on: d.id == color, ink: "#14110f", say: d.name) { Color(hex: d.color) } run: { color = d.id } } }.animation(.slap, value: color).sensoryFeedback(.selection, trigger: color)
                }
                if p.can { Drop(text: "拿掉這個 AI") { drop() } }
            }
        } foot: {
            Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
            Button(p.old ? "存好" : "下一步：加 bot") { save() }.buttonStyle(.inkTall)
        }
    }
    private func save() {
        Task {
            let got = await shell.attempt("aiSave", ["id": .str(p.id), "name": .str(name), "shape": .str(shape), "color": .str(color)], as: String.self)
            guard let made = got.ok else { withAnimation(.glide) { bad = got.why ?? "沒有成功，請再試一次。" }; return }
            dismiss()
            if !p.old { later { desk.open(.botEdit("", made)) } }
        }
    }
    /// 底下還有 bot 的不能拿掉：大腦會說為什麼
    private func drop() { Task { if await shell.act("aiDrop", ["id": .str(p.id)]) != nil { dismiss() } } }
}

// MARK: 調度員

struct ChiefSheet: View {
    fileprivate struct Page: Decodable, Equatable { var name: String, place: String, named: Bool, say: String, ideas: [String], on: Outfit }
    var body: some View { Load("chief") { (p: Page) in ChiefForm(p: p) }.presentationBackground(Color.paper) }
}
private struct ChiefForm: View {
    let p: ChiefSheet.Page
    @State private var name: String
    @State private var on: Outfit
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(p: ChiefSheet.Page) { self.p = p; _name = State(initialValue: p.name); _on = State(initialValue: p.on) }
    var body: some View {
        let now = name.trimmingCharacters(in: .whitespaces)
        Sheet(title: "你的調度員") {
            VStack(alignment: .leading, spacing: 22) {
                Dresser(on: $on, id: "chief", name: now.isEmpty ? p.place : now, boss: true)
                Text(p.say).font(.subheadline).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: 14) {
                    FieldBox(label: "名字", place: p.place, text: $name, hint: "最多 8 個字，隨時可以改", max: 8).submitLabel(.done).onSubmit { save(name) }
                    Flow { ForEach(p.ideas, id: \.self) { n in Chip(text: n, on: now == n) { name = n } } }
                }
                if p.named { Button { save("") } label: { Label("改回「\(p.place)」", systemImage: "arrow.uturn.backward").font(.subheadline.weight(.bold)).frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle()) }.buttonStyle(.card) }
            }
        } foot: {
            Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
            Button("存好") { save(name) }.buttonStyle(.inkTall)
        }
    }
    private func save(_ n: String) { Task { if await shell.act("chiefSave", on.args.merging(["name": .str(n)]) { _, new in new }) != nil { dismiss() } } }
}
