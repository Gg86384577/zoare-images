import SwiftUI

// 「交代」這一頁從下面出來的面板：範例句、調整方案、挑一個 bot、編輯一條做法

/// 範例句；聊過之後最下面多一顆「清空這段對話」
struct SaysSheet: View {
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("give") { (g: GivePage) in
            Sheet(title: "可以這樣說") {
                SayList(list: g.says) { t in dismiss(); later { shell.toTab("give", ["say": .str(t)]) } }
                if !g.list.isEmpty {
                    Button { dismiss(); later { Task { await shell.act("chatClear") } } } label: { Label("清空這段對話", systemImage: "trash").font(.subheadline.weight(.bold)).foregroundStyle(Color.stamp).frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle()) }.buttonStyle(.card)
                }
            }
        }
        .presentationBackground(Color.paper)
    }
}

// MARK: 調整方案

/// 輕重緩急、什麼時候做、這次派誰
struct AdjustSheet: View {
    struct Time: Codable, Equatable { var mode: String, day: Int, at: String }
    struct Preset: Decodable, Equatable { var label: String; var time: Time? }
    struct Level: Decodable, Equatable, Identifiable { var id: String, name: String, note: String }
    struct Step: Decodable, Equatable, Identifiable { var id: String, module: String, who: String, sub: String; var face: Face? }
    struct Page: Decodable, Equatable { var recur: String, level: String, levels: [Level], times: [Preset], none: String, keep: String, steps: [Step]; var time: Time? }
    let id: String
    @State private var swap: [String: String] = [:]
    var body: some View {
        Load("adjust", ["id": .str(id), "swap": .dict(swap.mapValues { .str($0) })]) { (got: Page?) in
            if let p = got { AdjustBody(id: id, p: p, swap: $swap) } else { Sheet(title: "這個方案已經不在了") { Text("它可能已經開始，或是清空過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
private struct AdjustBody: View {
    let id: String, p: AdjustSheet.Page
    @Binding var swap: [String: String]
    @State private var level: String
    @State private var time: AdjustSheet.Time?
    @State private var own: Bool
    @State private var off: Set<String> = []
    @State private var change: AdjustSheet.Step?
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(id: String, p: AdjustSheet.Page, swap: Binding<[String: String]>) {
        self.id = id; self.p = p; _swap = swap
        _level = State(initialValue: p.level); _time = State(initialValue: p.time)
        _own = State(initialValue: p.time != nil && !p.times.contains { Self.same($0.time, p.time) })
    }
    private static func same(_ a: AdjustSheet.Time?, _ b: AdjustSheet.Time?) -> Bool { a?.day == b?.day && a?.at == b?.at }

    var body: some View {
        Sheet(title: "調整這件事") {
            VStack(alignment: .leading, spacing: 26) {
                if p.recur.isEmpty { levels; times } else { Box { HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: "arrow.clockwise").font(.system(size: 13, weight: .bold)); Text(p.recur).font(.subheadline).fixedSize(horizontal: false, vertical: true) } } }
                VStack(alignment: .leading, spacing: 10) {
                    Text("這次派誰").font(.subheadline.weight(.bold))
                    VStack(spacing: 0) { ForEach(p.steps) { s in row(s) }; Hair() }
                    Text("關掉＝這次跳過那一站；「換」＝這一站改給別的 bot 做。").font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                }
                HStack(spacing: 10) { Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .ghost, wide: true)); Button("套用") { apply() }.buttonStyle(ZoButton(kind: .ink, wide: true)) }
            }
        }
        .sheet(item: $change) { s in PickSheet(title: "「\(s.who)」換成誰", taken: p.steps.map(\.module)) { swap[s.id] = $0 } }
    }
    private var levels: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("輕重緩急").font(.subheadline.weight(.bold))
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 10) { ForEach(p.levels) { l in Choice(title: l.name, text: l.note, on: level == l.id) { level = l.id } } }
        }
    }
    private var times: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("什麼時候做").font(.subheadline.weight(.bold))
            Flow {
                ForEach(p.times, id: \.label) { x in Chip(text: x.label, on: !own && AdjustBody.same(x.time, time)) { own = false; time = x.time.map { AdjustSheet.Time(mode: time?.mode ?? "start", day: $0.day, at: $0.at) } } }
                Chip(text: "自己選", on: own) { own = true; time = time ?? AdjustSheet.Time(mode: "start", day: 1, at: "09:00") }
            }
            if let t = time {
                if own {
                    HStack(spacing: 12) {
                        Seg(list: [.init(id: "0", name: "今天"), .init(id: "1", name: "明天")], at: String(t.day)) { time?.day = Int($0) ?? 1 }
                        DatePicker("幾點", selection: clock, displayedComponents: .hourAndMinute).labelsHidden().fixedSize()
                    }
                }
                Seg(list: [.init(id: "start", name: "時間到才做"), .init(id: "by", name: "這之前做完")], at: t.mode) { time?.mode = $0 }
            } else { Text(p.none).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
        }
        .animation(.glide, value: own).animation(.glide, value: time)
    }
    /// 「09:30」↔ 時間選擇器
    private var clock: Binding<Date> {
        Binding {
            let n = (time?.at ?? "09:00").split(separator: ":").compactMap { Int($0) }
            return Calendar.current.date(bySettingHour: n.first ?? 9, minute: n.last ?? 0, second: 0, of: .now) ?? .now
        } set: { d in let c = Calendar.current.dateComponents([.hour, .minute], from: d); time?.at = String(format: "%02d:%02d", c.hour ?? 9, c.minute ?? 0) }
    }
    private func row(_ s: AdjustSheet.Step) -> some View {
        let out = off.contains(s.id)
        return HStack(spacing: 12) {
            if let f = s.face { BotFace(out ? f.with("off") : f, size: 44) }
            VStack(alignment: .leading, spacing: 2) { Text(s.who).font(.subheadline.weight(.bold)).strikethrough(out).foregroundStyle(out ? Color.ink2 : .ink); Text(s.sub).font(.caption).foregroundStyle(Color.ink2).lineLimit(2) }.frame(maxWidth: .infinity, alignment: .leading)
            Button("換") { change = s }.font(.subheadline.weight(.bold)).buttonStyle(.card).underline().frame(minWidth: 44, minHeight: 44).accessibilityLabel("把「\(s.who)」換成別的 bot")
            Flip(label: "這次要派「\(s.who)」", on: !out) { v in
                if !v, off.count >= p.steps.count - 1 { shell.say(p.keep, icon: "info"); return true }
                withAnimation(.glide) { if v { off.remove(s.id) } else { off.insert(s.id) } }
                return v
            }
        }
        .padding(.vertical, 9).overlay(alignment: .top) { Hair() }
    }
    private func apply() {
        var args: Args = ["id": .str(id), "level": .str(level), "off": .strings(off.sorted()), "swap": .dict(swap.mapValues { .str($0) })]
        if let t = time { args["time"] = ["mode": .str(t.mode), "day": .int(t.day), "at": .str(t.at)] }
        Task { if await shell.act("chatAdjust", args) != nil { dismiss() } }
    }
}

// MARK: 挑一個 bot

/// 一格一個功能，坐著負責的 bot。關著的、已經在用的不能選
struct PickSheet: View {
    struct Mod: Decodable, Equatable, Identifiable { var id: String, name: String, sub: String, off: Bool; var face: Face? }
    struct Lane: Decodable, Equatable, Identifiable { var id: String, name: String, mods: [Mod] }
    struct Page: Decodable, Equatable { var lanes: [Lane] }
    var title = "交給誰做"
    var taken: [String] = []
    let pick: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("picks", ["taken": .strings(taken)]) { (p: Page) in
            Sheet(title: title) {
                ForEach(p.lanes) { l in
                    VStack(alignment: .leading, spacing: 10) {
                        Text(l.name).font(.ming(19, .title3)).accessibilityAddTraits(.isHeader)
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8, alignment: .top), count: 3), spacing: 8) { ForEach(l.mods) { m in cell(m) } }
                    }
                    .padding(.top, 6)
                }
            }
        }
        .presentationBackground(Color.paper)
    }
    private func cell(_ m: Mod) -> some View {
        Button { dismiss(); pick(m.id) } label: {
            VStack(spacing: 5) {
                if let f = m.face { BotFace(f, size: 50, calm: true) }
                Text(m.name).font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8)
                Text(m.sub).font(.caption).foregroundStyle(Color.ink2).lineLimit(2).multilineTextAlignment(.center)
            }
            .padding(.horizontal, 6).padding(.vertical, 12).frame(maxWidth: .infinity, minHeight: 122, alignment: .top).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }.opacity(m.off ? 0.5 : 1)
        }
        .buttonStyle(.card).disabled(m.off)
    }
}
/// 聽不出要給誰的那一張：挑好就開始
struct HandSheet: View {
    let id: String
    @Environment(Talk.self) private var talk
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View { PickSheet { m in later { Task { await talk.hand(id, m, shell, desk) } } } }
}

// MARK: 編輯一條做法

struct SkillSheet: View {
    struct Page: Decodable, Equatable { var id: String, name: String, when: String, then: String, effect: String, scope: [String], period: String, always: String, effects: [AdjustSheet.Level], mods: [Named], eg: String, hint: String }
    let id: String
    var body: some View {
        Load("skill", ["id": .str(id)]) { (got: Page?) in
            if let p = got { SkillBody(p: p) } else { Sheet(title: "這條做法已經不在了") { Text("它可能刪掉了，或是復原過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
private struct SkillBody: View {
    let p: SkillSheet.Page
    @State private var name: String
    @State private var when: String
    @State private var then: String
    @State private var effect: String
    @State private var scope: Set<String>
    @State private var always = false
    @State private var bad: String?
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(p: SkillSheet.Page) {
        self.p = p
        _name = State(initialValue: p.name); _when = State(initialValue: p.when); _then = State(initialValue: p.then); _effect = State(initialValue: p.effect); _scope = State(initialValue: Set(p.scope))
    }
    var body: some View {
        Sheet(title: "編輯技能") {
            VStack(alignment: .leading, spacing: 24) {
                FieldBox(label: "名字", place: "", text: $name, max: 24)
                VStack(alignment: .leading, spacing: 10) {
                    FieldBox(label: "什麼時候", place: p.eg, text: $when, max: 40)
                    if !p.period.isEmpty { HStack { Text(always ? p.always : p.period).font(.subheadline); Spacer(minLength: 8); if !always { Button("改成一直都算") { withAnimation(.glide) { always = true } }.buttonStyle(.soft) } } }
                }
                FieldBox(label: "怎麼做", place: "", text: $then, hint: p.hint, bad: bad, max: 80, lines: 2).onChange(of: then) { bad = nil }
                VStack(alignment: .leading, spacing: 10) {
                    Text("會改變什麼").font(.subheadline.weight(.bold))
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 10) { ForEach(p.effects) { e in Choice(title: e.name, text: e.note, on: effect == e.id) { effect = e.id } } }
                }
                VStack(alignment: .leading, spacing: 10) {
                    Text("管到哪些功能").font(.subheadline.weight(.bold))
                    Flow {
                        Chip(text: "全部功能", on: scope.isEmpty) { scope = [] }
                        ForEach(p.mods) { m in Chip(text: m.name, on: scope.contains(m.id)) { if scope.contains(m.id) { scope.remove(m.id) } else { scope.insert(m.id) } } }
                    }
                }
                HStack(spacing: 10) { Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .ghost, wide: true)); Button("存好") { save() }.buttonStyle(ZoButton(kind: .ink, wide: true)) }
                Button { dismiss(); later { Task { await shell.act("skillDrop", ["id": .str(p.id)]) } } } label: { Label("刪除這條技能", systemImage: "trash").font(.subheadline.weight(.bold)).foregroundStyle(Color.stamp).frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle()) }.buttonStyle(.card)
            }
        }
    }
    private func save() {
        Task {
            struct None: Decodable {}
            let args: Args = ["id": .str(p.id), "name": .str(name), "when": .str(when), "then": .str(then), "effect": .str(effect), "scope": .strings(scope.sorted()), "always": .bool(always)]
            let got = await shell.attempt("skillSave", args, as: None?.self)
            if let why = got.why { withAnimation { bad = why } } else { dismiss() }
        }
    }
}
