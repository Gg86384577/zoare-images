import SwiftUI

// 兩個 app 都用得到的小東西：小結構、從下面出來的面板、再問一次的小視窗、照 SVG 的寫法畫線

struct Words: Decodable, Equatable { var title: String, text: String }
struct Named: Decodable, Equatable, Identifiable { var id: String, name: String }
/// 再問一次「真的要嗎」。no 是空的就只有一顆按鈕
struct Sure: Decodable, Equatable { var title: String, text: String, yes: String, no: String }

/// 面板裡的一個選項
struct OptionRow: View {
    let name: String, note: String, on: Bool
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack { VStack(alignment: .leading, spacing: 2) { Text(name).font(.ming(17, .headline)); Text(note).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 8); Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.title3).foregroundStyle(on ? Color.ink : .hair2) }
                .padding(.horizontal, 16).padding(.vertical, 12).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }
                .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.ink, lineWidth: on ? 2 : 0) }
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 從下面升上來的面板：標題＋內容，高度剛好
/// foot＝一直貼在最下面的按鈕：長的面板不用滑到底才按得到
struct Sheet<C: View, F: View>: View {
    let title: String
    @ViewBuilder let content: C
    @ViewBuilder let foot: F
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    @State private var tall: CGFloat = 320
    @State private var low: CGFloat = 0
    private var plain: Bool { F.self == EmptyView.self }
    var body: some View {
        page.overlay(alignment: .bottom) { ToastView(up: 14 + low).animation(.slap, value: shell.toast) }.hant()
            .presentationDetents([.height(min(tall + low, 640)), .large]).presentationDragIndicator(.visible).milkySheet()
    }
    @ViewBuilder private var page: some View { if plain { scroll } else { scroll.dock { SheetFoot { foot }.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { low = $0 } } } }
    private var scroll: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack { Text(title).font(.ming(22)).accessibilityAddTraits(.isHeader); Spacer(); Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).frame(width: 44, height: 44).glass(Circle(), tap: true) }.buttonStyle(.card).accessibilityLabel("關閉") }
                content
            }
            .padding(.horizontal, Gap.side).padding(.top, 20).padding(.bottom, 24)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
        }
        .scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
    }
}
extension Sheet where F == EmptyView { init(title: String, @ViewBuilder content: () -> C) { self.init(title: title, content: content, foot: { EmptyView() }) } }
/// 面板最下面那一排按鈕
struct SheetFoot<C: View>: View {
    @ViewBuilder let content: C
    var body: some View { HStack(spacing: 10) { content }.padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8).frame(maxWidth: .infinity) }
}

/// 大腦給的字（變數）跟直接寫在程式裡的字（"…"）走同一條路：系統只有走這條路的才會用正體的標點、字形。
/// 不這樣的話，手機設成英文、簡體的人看到的逗號會跑到左下角
extension Text { @_disfavoredOverload init(_ s: String) { self.init("\(s.kept)" as LocalizedStringKey) } }
extension String {
    /// 「3–4 週」中間不要斷行（只管畫面，複製出去的字不會多東西）
    var kept: String { contains("–") ? replacingOccurrences(of: "–", with: "\u{2060}–\u{2060}") : self }
}
extension Label where Title == Text, Icon == Image { @_disfavoredOverload init(_ s: String, systemImage: String) { self.init { Text(s) } icon: { Image(systemName: systemImage) } } }
extension Button where Label == Text {
    @_disfavoredOverload init(_ s: String, action: @escaping @MainActor () -> Void) { self.init(action: action) { Text(s) } }
    @_disfavoredOverload init(_ s: String, role: ButtonRole?, action: @escaping @MainActor () -> Void) { self.init(role: role, action: action) { Text(s) } }
}

extension View {
    /// 正體的斷行和行高（手機設簡體、英文的人也一樣）。分頁和面板各自是一個新的畫面，最外面設的傳不進去，每一張都要加
    func hant() -> some View { typesettingLanguage(Locale.Language(identifier: "zh-Hant-TW")) }
    /// 面板的底：白白的玻璃。系統自己的太透，後面的顏色會一塊一塊印在字的底下
    func milkySheet() -> some View { presentationBackground { Rectangle().fill(.regularMaterial).overlay { Color.paper.opacity(0.74) } } }
}

/// 再問一次的小視窗。字先記著：關掉的那一下才不會閃成空的
private struct AskAgain: ViewModifier {
    @Binding var ask: Sure?
    let role: ButtonRole?
    let yes: () -> Void
    @State private var kept: Sure?
    func body(content: Content) -> some View {
        content
            .alert(kept?.title ?? "", isPresented: Binding(get: { ask != nil && kept != nil }, set: { if !$0 { ask = nil } })) {
                Button(kept?.yes ?? "", role: role) { ask = nil; yes() }
                if let no = kept?.no, !no.isEmpty { Button(no, role: .cancel) { ask = nil } }
            } message: { Text(kept?.text ?? "") }
            .onChange(of: ask, initial: true) { _, a in if let a { kept = a } }
    }
}
extension View {
    /// .asks($sure, role: .destructive) { 真的要做的事 }
    func asks(_ ask: Binding<Sure?>, role: ButtonRole? = nil, yes: @escaping () -> Void) -> some View { modifier(AskAgain(ask: ask, role: role, yes: yes)) }
}

extension Path {
    /// 只認得 M L H V Q C Z 的絕對座標（夠畫圖示、衣服的外形用）
    init(svg d: String) {
        self.init()
        var nums: [CGFloat] = [], cmd: Character = "M", word = "", at = CGPoint.zero
        func num() { if !word.isEmpty { nums.append(CGFloat(Double(word) ?? 0)); word = "" } }
        func run(_ p: inout Path) {
            num()
            switch cmd {
            case "M": if nums.count >= 2 { at = CGPoint(x: nums[0], y: nums[1]); p.move(to: at) }
            case "L": for i in stride(from: 0, to: nums.count - 1, by: 2) { at = CGPoint(x: nums[i], y: nums[i + 1]); p.addLine(to: at) }
            case "H": for x in nums { at.x = x; p.addLine(to: at) }
            case "V": for y in nums { at.y = y; p.addLine(to: at) }
            case "C": for i in stride(from: 0, to: nums.count - 5, by: 6) { let e = CGPoint(x: nums[i + 4], y: nums[i + 5]); p.addCurve(to: e, control1: CGPoint(x: nums[i], y: nums[i + 1]), control2: CGPoint(x: nums[i + 2], y: nums[i + 3])); at = e }
            case "Q": for i in stride(from: 0, to: nums.count - 3, by: 4) { let e = CGPoint(x: nums[i + 2], y: nums[i + 3]); p.addQuadCurve(to: e, control: CGPoint(x: nums[i], y: nums[i + 1])); at = e }
            case "Z": p.closeSubpath()
            default: break
            }
            nums = []
        }
        for c in d {
            if c.isLetter, c != "e" { run(&self); cmd = c } else if c == " " || c == "," { num() } else if c == "-", !word.isEmpty, word.last != "e" { num(); word = "-" } else { word.append(c) }
        }
        run(&self)
    }
}
