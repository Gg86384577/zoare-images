import SwiftUI

// 調度台每一頁都會用到的零件：狀態小標、一件事的一行、上面那三格數字、AI 的標誌和用量條

/// 從下面出來的面板都掛在最外面這一個：哪一頁都叫得出來，那一頁的卡片被收走了也不會跟著不見
@MainActor @Observable final class Desk {
    var panel: Panel?
    /// 先問好面板要寫什麼再打開：一出來就是剛好的高度，不會先閃一下空白
    func open(_ p: Panel) { Task { await Shell.current?.warm(p.ask); panel = p } }
    /// 後台開過幾張確認面板：每一張一個號碼，大腦照號碼記住那時候的那張單
    @ObservationIgnored var asked = 0
    /// 面板上面還開著一張「換角色」：選好了還沒按「就用這個」，下面那張面板不能被小工具收掉。關掉的那一下，等著的那一件接著做（QBIApp.swift）
    var picking = 0
    /// 正在飛去做事的 bot（Give/BotFlight.swift）
    private(set) var hops: [Hop] = []
    /// 還沒落地的是誰：他的新位子先空著
    private(set) var air: Set<String> = []
    @ObservationIgnored let spots = Spots()
    func fly(_ who: [(Face, CGRect)], to tab: String) { hops += who.enumerated().map { i, x in Hop(face: x.0, from: x.1, to: .tab(tab), wait: Double(i) * 90) } }
    /// 在同一頁裡面換位子
    func leap(_ list: [Hop]) { let who = Set(list.map(\.bot)); hops.removeAll { who.contains($0.bot) }; hops += list; air.formUnion(who) }
    func landed(_ h: Hop) { hops.removeAll { $0.id == h.id }; if !h.bot.isEmpty { withAnimation(.slap) { _ = air.remove(h.bot) } } }
    /// 離開那一頁了：還在空中的直接到位
    func settle() { hops.removeAll { !$0.bot.isEmpty }; air = [] }
}
enum Panel: Identifiable, Hashable {
    case back(String)                   // 退回：哪一站（任務/站）
    case levels(String)                 // 輕重緩急：哪件事
    case moves(String, String)          // 改派：哪件事、哪一站
    case step(String, String)           // 一站的細節
    case done                           // 今天做完的
    case says                           // 可以這樣說
    case adjust(String)                 // 調整方案：對話裡的哪一張
    case pick(String)                   // 指定 bot：哪一張
    case skill(String)                  // 編輯一條做法
    case voice(String, String, Int)     // 用講的：話（空的就開始聽）、誰說的（Voice.from）、後面還有幾句在等
    case bot(String)                    // 看一個 bot
    case botEdit(String, String)        // 改一個 bot；空的＝加一個新的（後面是先放在哪一家 AI）
    case ai(String)                     // 看一家 AI
    case aiEdit(String)                 // 改一家 AI；空的＝加一個新的
    case chief                          // 幫調度員取名字、換角色
    case again(String)                  // 再試一次之前補一句：哪一站
    case job(String)                    // 排程那一頁點一件事：看細節、移到另一格
    case quad(String)                   // 一格裡全部的事
    case turn(String)                   // 一條固定班表
    case every(String)                  // 一件每天自動做的
    case mover(String)                  // 一個功能換人做
    case note(String)                   // 記住的一件事：改內容、換專案、刪掉
    case folder(String)                 // 改一個專案；空的＝開一個新的
    case bring(String)                  // 從別的 AI 搬進來（先選好哪一家）
    case carry(String)                  // 帶去給別的 AI：一個專案；空的＝整份
    case useTeam(String, String)        // 一個 AI 的 bot 誰做最多（哪個月）
    case useLook(String, Bool)          // 填一個 AI 的官方用量；true＝直接帶到月費那一格
    case office(Press, Int)             // 後台動手前的確認：哪一顆按鈕、第幾張
    case person(String)                 // 後台的一位客人
    case photo(Shot, String, String)    // 客人附的照片：標題、讀不到的時候寫什麼
    case said(String)                   // 做好之後要慢慢看的結果
    var id: Self { self }
    /// 裡面有正在打的字，或關掉就再也看不到的結果（said：LINE 沒傳到的是哪幾位客人）：不能自己把它收起來
    var holds: Bool {
        switch self {
        case .back, .adjust, .pick, .skill, .voice, .botEdit, .aiEdit, .chief, .again, .note, .folder, .bring, .useLook, .office, .said: true
        default: false
        }
    }
    /// 這個面板要先問大腦哪一份（參數要跟面板裡 Load 的一模一樣）
    var ask: Route {
        switch self {
        case .back(let key): Route("back", ["key": .str(key)])
        case .levels(let id): Route("levels", ["id": .str(id)])
        case .moves(let id, let step): Route("moves", ["id": .str(id), "step": .str(step)])
        case .step(let id, let step): Route("step", ["id": .str(id), "step": .str(step)])
        case .done: Route("doneList")
        case .says: Route("give")
        case .adjust(let id): Route("adjust", ["id": .str(id), "swap": [:]])
        case .pick: Route("picks", ["taken": []])
        case .skill(let id): Route("skill", ["id": .str(id)])
        case .voice: Route("mic")
        case .bot(let id): Route("bot", ["id": .str(id)])
        case .botEdit(let id, let ai): Route("botEdit", ["id": .str(id), "ai": .str(ai)])
        case .ai(let id): Route("ai", ["id": .str(id)])
        case .aiEdit(let id): Route("aiEdit", ["id": .str(id)])
        case .chief: Route("chief")
        case .again(let key): Route("again", ["key": .str(key)])
        case .job(let id): Route("job", ["id": .str(id)])
        case .quad(let id): Route("quad", ["id": .str(id)])
        case .turn(let id): Route("repeat", ["id": .str(id)])
        case .every(let id): Route("every", ["id": .str(id)])
        case .mover(let id): Route("movers", ["id": .str(id)])
        case .note(let id): Route("noteEdit", ["id": .str(id)])
        case .folder(let id): Route("projectEdit", ["id": .str(id)])
        case .bring(let ai): Route("bring", ["ai": .str(ai)])
        case .carry(let id): Route("carry", ["id": .str(id)])
        case .useTeam(let ai, let month): Route("useTeam", ["ai": .str(ai), "month": .str(month)])
        case .useLook(let ai, _): Route("useLook", ["ai": .str(ai)])
        case .office(let x, let no): Route("officeAsk", AskSheet.args(x, no))
        case .person(let uid): Route("person", ["uid": .str(uid)])
        case .photo, .said: Route("")
        }
    }
    init?(_ name: String, _ p: Args) {
        let id = p["id"]?.string ?? "", step = p["step"]?.string ?? p["key"]?.string?.split(separator: "/").last.map(String.init) ?? ""
        switch name {
        case "back": self = .back(p["key"]?.string ?? "")
        case "levels": self = .levels(id)
        case "moves": self = .moves(id, step)
        case "step": self = .step(id, step)
        case "done": self = .done
        case "says": self = .says
        case "adjust": self = .adjust(id)
        case "pick": self = .pick(id)
        case "skill": self = .skill(id)
        case "voice": self = .voice(p["text"]?.string ?? "", p["from"]?.string ?? "", p["left"]?.int ?? 0)
        case "bot": self = .bot(id)
        case "botEdit": self = .botEdit(id, p["ai"]?.string ?? "")
        case "ai": self = .ai(id)
        case "aiEdit": self = .aiEdit(id)
        case "chief": self = .chief
        case "again": self = .again(p["key"]?.string ?? "")
        case "job": self = .job(id)
        case "quad": self = .quad(id)
        case "repeat": self = .turn(id)
        case "every": self = .every(id)
        case "mover": self = .mover(id)
        case "note": self = .note(id)
        case "folder": self = .folder(id)
        case "bring": self = .bring(p["ai"]?.string ?? "")
        case "carry": self = .carry(id)
        case "useTeam": self = .useTeam(p["ai"]?.string ?? "", p["month"]?.string ?? "")
        case "useLook": self = .useLook(p["ai"]?.string ?? "", p["fee"] == .bool(true))
        case "office": self = .office(Press(ask: p["ask"]?.string ?? "", at: p["at"]?.string ?? id, more: p["more"]?.string ?? "", go: "", params: [:]), 0)
        case "person": self = .person(p["uid"]?.string ?? "")
        case "said": self = .said(p["text"]?.string ?? "")
        default: return nil
        }
    }
}
struct PanelView: View {
    let panel: Panel
    var body: some View {
        switch panel {
        case .back(let key): BackSheet(key: key)
        case .levels(let id): LevelSheet(id: id)
        case .moves(let id, let step): MoveSheet(id: id, step: step)
        case .step(let id, let step): StepSheet(id: id, step: step)
        case .done: DoneSheet()
        case .says: SaysSheet()
        case .adjust(let id): AdjustSheet(id: id)
        case .pick(let id): HandSheet(id: id)
        case .skill(let id): SkillSheet(id: id)
        case .voice(let text, let from, let left): VoiceSheet(text: text, from: from, left: left)
        case .bot(let id): BotSheet(id: id)
        case .botEdit(let id, let ai): BotEditSheet(id: id, ai: ai)
        case .ai(let id): AiSheet(id: id)
        case .aiEdit(let id): AiEditSheet(id: id)
        case .chief: ChiefSheet()
        case .again(let key): AgainSheet(key: key)
        case .job(let id): JobSheet(id: id)
        case .quad(let id): QuadSheet(id: id)
        case .turn(let id): TurnSheet(id: id)
        case .every(let id): EverySheet(id: id)
        case .mover(let id): MoverSheet(id: id)
        case .note(let id): NoteSheet(id: id)
        case .folder(let id): FolderSheet(id: id)
        case .bring(let ai): BringSheet(ai: ai)
        case .carry(let id): CarrySheet(id: id)
        case .useTeam(let ai, let month): UseTeamSheet(ai: ai, month: month)
        case .useLook(let ai, let fee): UseLookSheet(ai: ai, fee: fee)
        case .office(let x, let no): AskSheet(x: x, no: no)
        case .person(let uid): PersonSheet(uid: uid)
        case .photo(let shot, let title, let gone): PhotoSheet(shot: shot, title: title, gone: gone)
        case .said(let text): SaidSheet(text: text)
        }
    }
}

// MARK: 小標

/// 狀態的顏色：做事中＝天空藍、等你＝檸檬黃、卡住＝淡紅
extension Theme {
    func soft(_ k: String) -> Color { switch k { case "run": self["sky"].soft; case "need", "wait": self["lemon"].soft; case "stuck": self["alt"].soft; default: .shelf } }
    func dot(_ k: String) -> Color { switch k { case "run": self["sky"].vivid; case "need", "wait": self["lemon"].vivid; case "stuck": .stamp; case "done": .ink; default: .paper } }
}
/// 「進行中」「等你」「卡住」「完成」。white＝放在有顏色的底上
struct StateTag: View {
    let mark: Mark
    var white = false
    @Environment(Shell.self) private var shell
    var body: some View {
        let k = mark.k
        HStack(spacing: 5) {
            if k == "run" { Blink() } else if k == "done" { Image(systemName: "checkmark").font(.system(size: 9, weight: .heavy)) }
            Text(mark.t)
        }
        .font(.caption.weight(k == "need" || k == "stuck" ? .bold : .semibold)).lineLimit(1).fixedSize()
        .padding(.horizontal, 9).frame(minHeight: 23).foregroundStyle(Color.ink)
        .background { Capsule().fill(white ? .paper : k == "run" || k == "need" || k == "stuck" ? shell.theme.soft(k) : .shelf) }
        .contentTransition(.opacity)
    }
}
/// AI 的標誌：一家一種形狀＋顏色，中間兩條眼睛
struct AiMark: Decodable, Hashable { var name: String, shape: String, color: String }
struct AiBadge: View {
    let shape: String, color: String
    var scale: CGFloat = 1
    var body: some View {
        let w: CGFloat = (shape == "round" ? 18 : 20) * scale, h: CGFloat = (shape == "round" ? 18 : 16) * scale, small = 5 * scale, big = 9 * scale
        let box = UnevenRoundedRectangle(topLeadingRadius: shape == "arch" || shape == "round" ? big : small, bottomLeadingRadius: shape == "hex" || shape == "round" ? big : small, bottomTrailingRadius: shape == "hex" || shape == "round" ? big : small, topTrailingRadius: shape == "arch" || shape == "round" ? big : small, style: .continuous)
        box.fill(Color(hex: color)).frame(width: w, height: h)
            .overlay { box.strokeBorder(Color.ink.opacity(0.16), lineWidth: 1) }
            .overlay { HStack(spacing: 3 * scale) { ForEach(0..<2, id: \.self) { _ in Capsule().fill(Color.ink).frame(width: 2.5 * scale, height: 6 * scale) } } }
            .accessibilityHidden(true)
    }
}
/// 標誌＋名字
struct AiTag: View {
    let ai: AiMark
    var body: some View { HStack(spacing: 5) { AiBadge(shape: ai.shape, color: ai.color, scale: 0.8); Text(ai.name).font(.note).foregroundStyle(Color.ink2) }.accessibilityElement(children: .combine) }
}

// MARK: 用量的彩色條

struct Slice: Decodable, Equatable { var name: String, color: String, shape: String, n: Double }
/// 每個 AI 佔多少。一個 AI 一種顏色，上面再印很淡的花紋（跟標誌的形狀一對一），不靠顏色也認得出來
struct AiBar: View {
    let bar: [Slice]
    var height: CGFloat = 10
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let all = Swift.max(1, bar.reduce(0) { $0 + $1.n })
        GeometryReader { g in
            HStack(spacing: 2) { ForEach(Array(bar.enumerated()), id: \.offset) { _, s in AiFill(color: s.color, shape: s.shape).frame(width: Swift.max(6, (g.size.width - 2 * CGFloat(bar.count - 1)) * CGFloat(s.n / all))) } }
                .frame(width: g.size.width, alignment: .leading).clipShape(Capsule())
                .mask(alignment: .leading) { Rectangle().frame(width: shown || still ? g.size.width : 0) }
        }
        .frame(height: height)
        .onAppear { withAnimation(.spring(response: 0.9, dampingFraction: 0.9).delay(0.1)) { shown = true } }
        .accessibilityElement().accessibilityLabel(bar.map { "\($0.name) 百分之 \(Int(($0.n / all * 100).rounded()))" }.joined(separator: "，"))
    }
}
/// 一塊顏色＋花紋：方的沒有花紋、拱門斜線、圓的點點、六角橫線
struct AiFill: View {
    let color: String, shape: String
    var body: some View {
        Color(hex: color).overlay {
            Canvas { c, size in
                let ink = GraphicsContext.Shading.color(.ink.opacity(0.36))
                switch shape {
                case "arch": for x in stride(from: -size.height, to: size.width, by: 8) { var p = Path(); p.move(to: CGPoint(x: x, y: size.height)); p.addLine(to: CGPoint(x: x + size.height, y: 0)); c.stroke(p, with: ink, lineWidth: 1.5) }
                case "round": for x in stride(from: 3.5, to: size.width, by: 7) { for y in stride(from: size.height > 12 ? 3.5 : size.height / 2, to: size.height, by: 7) { c.fill(Path(ellipseIn: CGRect(x: x - 1.2, y: y - 1.2, width: 2.4, height: 2.4)), with: ink) } }
                case "hex": for y in stride(from: 2.0, to: size.height, by: 6) { c.fill(Path(CGRect(x: 0, y: y, width: size.width, height: 1.5)), with: ink) }
                default: break
                }
            }
        }
        .accessibilityHidden(true)
    }
}

// MARK: 上面那三格數字

struct Three: Decodable, Equatable, Identifiable { var id: String, k: String, label: String, n: Int }
/// 幾件在做、幾件等你、幾件卡住。at＝現在只看哪一種（白的那一格）
struct ThreeBox: View {
    let list: [Three]
    var at: String?, off = false                 // off＝沒有的那一格不能按
    let pick: (String) -> Void
    @Environment(Shell.self) private var shell
    @Namespace private var space
    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(list.enumerated()), id: \.element.id) { i, t in
                Button { pick(t.id) } label: {
                    VStack(spacing: 6) {
                        Text("\(t.n)").font(.fat(27)).contentTransition(.numericText(value: Double(t.n))).animation(.slap, value: t.n)
                        HStack(spacing: 5) {
                            if !t.k.isEmpty { Circle().fill(shell.theme.dot(t.k)).frame(width: 7, height: 7).overlay { if t.k == "need" { Circle().stroke(Color.ink.opacity(0.3), lineWidth: 1) } } }
                            Text(t.label).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                        }
                    }
                    .frame(maxWidth: .infinity, minHeight: 68).contentShape(Rectangle())
                    .background { if at == t.id { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color.paper).shadow(color: .ink.opacity(0.12), radius: 6, y: 2).matchedGeometryEffect(id: "on", in: space) } }
                    .overlay(alignment: .leading) { if i > 0, at != t.id, at != list[i - 1].id { Rectangle().fill(Color.ink.opacity(0.1)).frame(width: 1, height: 34) } }
                }
                .buttonStyle(.card).disabled(off && t.n == 0).foregroundStyle(off && t.n == 0 ? Color.ink2 : .ink)
                .accessibilityElement(children: .ignore).accessibilityLabel("\(t.n) \(t.label)").accessibilityAddTraits(at == t.id ? [.isButton, .isSelected] : .isButton)
            }
        }
        .padding(5).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.white.opacity(0.55)) }
        .animation(.glide, value: at).sensoryFeedback(.selection, trigger: at)
    }
}

// MARK: 一件事的一行

struct Job: Decodable, Equatable, Identifiable {
    var id: String, lead: String, eta: String, title: String, sub: String, segs: [String], st: String
    var tag: Mark?
    var face: Face?
}
/// 多急・預計幾分鐘後｜狀態、交代了什麼、幾個 bot 在做、走到第幾站。open＝樹狀圖那一頁：箭頭往下，攤開了轉上去
struct JobLine: View {
    let j: Job
    var open: Bool?
    var body: some View {
        HStack(spacing: 14) {
            if let f = j.face { BotFace(f, size: 48) }
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) {
                    Text([j.lead, j.eta].filter { !$0.isEmpty }.joined(separator: "・")).font(.note).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.85)
                    Spacer(minLength: 2)
                    if let t = j.tag { StateTag(mark: t) }
                }
                Text(j.title).font(.ming(17.5, .headline)).lineSpacing(3).lineLimit(3).fixedSize(horizontal: false, vertical: true)
                if !j.sub.isEmpty { Text(j.sub).font(.note).foregroundStyle(Color.ink2).lineLimit(2) }
                Segs(list: j.segs).padding(.top, 6)
            }
            .multilineTextAlignment(.leading)
            Image(systemName: open == nil ? "chevron.right" : "chevron.down").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2).rotationEffect(.degrees(open == true ? 180 : 0))
        }
        .padding(.vertical, 16).contentShape(Rectangle())
    }
}
/// 走到第幾站：一站一格
struct Segs: View {
    let list: [String]
    var height: CGFloat = 4, back = Color.track
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(spacing: 4) { ForEach(Array(list.enumerated()), id: \.offset) { _, s in Capsule().fill(s == "todo" ? back : shell.theme.dot(s)).overlay { if s == "run" { Sweep() } }.frame(height: height) } }
            .animation(.smooth, value: list).accessibilityHidden(true)
    }
}
// MARK: 其他小東西

/// 圖示右上角一個數字（等你處理幾件）
struct CountIcon: View {
    let icon: String, n: Int
    var body: some View {
        Image(systemName: icon).overlay(alignment: .topTrailing) {
            if n > 0 { Text("\(n)").font(.slim(11)).foregroundStyle(.white).padding(.horizontal, 5).frame(minWidth: 16, minHeight: 16).background { Capsule().fill(Color.ink) }.offset(x: 5, y: -5).transition(.scale)          // 再往外就會被圓形的玻璃切掉
                    .contentTransition(.numericText(value: Double(n))) }
        }
        .animation(.slap, value: n)
    }
}
/// 右上角那一顆「等你處理」
struct InboxButton: View {
    let n: Int
    @Environment(Shell.self) private var shell
    var body: some View { Button { shell.go("inbox") } label: { CountIcon(icon: "tray", n: n) }.tint(.ink).accessibilityLabel(n > 0 ? "等你處理 \(n) 件" : "等你處理") }
}
/// 示範時間：點一下暫停、繼續（正式版的時間就是真的時間，沒有這一顆）
struct ClockButton: View {
    let clock: String, playing: Bool
    @Environment(Shell.self) private var shell
    var body: some View {
        if !clock.isEmpty {
            Button { Task { await shell.act("play", ["on": .bool(!playing)]) } } label: {
                HStack(spacing: 5) { Image(systemName: playing ? "pause.fill" : "play.fill").font(.system(size: 9)).contentTransition(.symbolEffect(.replace)); Text("示範時間"); Text(clock).font(.slim(13)).foregroundStyle(Color.ink).contentTransition(.numericText()) }
                    .font(.note).foregroundStyle(Color.ink2).lineLimit(1).fixedSize().frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityLabel("示範時間 \(clock)，\(playing ? "快轉中，點一下暫停" : "暫停中，點一下繼續")")
        }
    }
}
/// 正式版才有的提醒：還沒有 AI 接上、很久沒人來領工作、別支手機在分配。旁邊一顆帶他去處理；沒事就什麼都沒有
struct Notice: Decodable, Equatable { var b: String, t: String, go: String, label: String }
struct SimNote: View {
    let note: Notice?
    @State private var busy = false
    @Environment(Shell.self) private var shell
    var body: some View {
        if let n = note {
            HStack(spacing: 10) {
                Image(systemName: n.go == "mine" ? "iphone" : "info.circle").font(.system(size: 15, weight: .semibold))
                (Text(n.b).bold() + Text(n.t)).font(.footnote).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Button(n.label) { if n.go == "mine" { busy = true; Task { await shell.act("linkMine"); busy = false } } else { shell.go("link") } }.buttonStyle(ZoButton(kind: .soft, back: .shelf)).fixedSize().disabled(busy)
            }
            .padding(.leading, 14).padding(.trailing, 8).padding(.vertical, 8).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(Color.hair, lineWidth: 1) }
        }
    }
}
/// 還沒有東西的時候：一句話＋一條路
struct EmptyBox: View {
    let words: Words
    var go = "交代一件事", big = false
    var run: (() -> Void)?
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 8) {
                Text(words.title).font(.ming(big ? 23 : 18, .headline))
                Text(words.text).font(big ? .subheadline : .note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                if let run { Button(go, action: run).buttonStyle(ZoButton(kind: big ? .ink : .soft, back: .paper)).padding(.top, 6) }
            }
        }
    }
}
/// 一整塊可以按的灰底
struct TapBox<C: View>: View {
    var fill = Color.shelf
    let run: () -> Void
    @ViewBuilder let content: C
    var body: some View { Button(action: run) { Box(fill: fill, pad: 18) { content } }.buttonStyle(.card) }
}
struct Chev: View { var body: some View { Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2) } }

/// 一排按鈕：照字的長短分，剩下的平均加上去；字放大、真的排不下就一顆一行
struct Spread: Layout {
    var gap: CGFloat = 8
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let own = subviews.map { $0.sizeThatFits(.unspecified) }, need = own.reduce(0) { $0 + $1.width } + gap * CGFloat(own.count - 1), wide = proposal.width ?? need
        let tall = own.map(\.height)
        return CGSize(width: wide, height: need <= wide + 24 ? tall.max() ?? 0 : tall.reduce(0, +) + gap * CGFloat(own.count - 1))
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let own = subviews.map { $0.sizeThatFits(.unspecified) }, need = own.reduce(0) { $0 + $1.width } + gap * CGFloat(own.count - 1)
        if need <= b.width + 24 {                       // 差一點點的話字會自己縮小一點
            let more = (b.width - need) / CGFloat(own.count)
            var x = b.minX
            for (v, s) in zip(subviews, own) { v.place(at: CGPoint(x: x, y: b.minY), proposal: ProposedViewSize(width: s.width + more, height: s.height)); x += s.width + more + gap }
        } else {
            var y = b.minY
            for (v, s) in zip(subviews, own).reversed() { v.place(at: CGPoint(x: b.minX, y: y), proposal: ProposedViewSize(width: b.width, height: s.height)); y += s.height + gap }
        }
    }
}
