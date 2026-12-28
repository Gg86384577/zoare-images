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
            HStack { VStack(alignment: .leading, spacing: 2) { Text(name).ming(17, .headline); if !note.isEmpty { Text(note).font(.note).foregroundStyle(Color.ink2) } }; Spacer(minLength: 8); Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.title3).foregroundStyle(on ? Color.ink : .hair2) }
                .padding(.horizontal, 16).padding(.vertical, 12).background { RoundedRectangle(cornerRadius: Round.field, style: .continuous).fill(Color.shelf) }
                .overlay { RoundedRectangle(cornerRadius: Round.field, style: .continuous).stroke(Color.ink, lineWidth: on ? 2 : 0) }
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 從下面升上來的面板：標題＋內容，高度剛好
/// foot＝一直貼在最下面的按鈕：長的面板不用滑到底才按得到
struct Sheet<C: View, F: View>: View {
    let title: String
    /// 裡面有打到一半、改到一半的：從小工具、連結進來的時候也留著
    var stay = false
    @ViewBuilder let content: C
    @ViewBuilder let foot: F
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    @State private var tall: CGFloat = 320
    @State private var low: CGFloat = 0
    private var plain: Bool { F.self == EmptyView.self }
    @ViewBuilder private var name: some View { if Here.mall { Word17(text: title, size: 20, tall: 28).lineLimit(1).minimumScaleFactor(0.8) } else { Text(title).ming(22) } }
    var body: some View {
        page.environment(\.faint, Here.mall ? .ink3 : .ink2).overlay(alignment: .bottom) { ToastView(up: 14 + low).animation(.slap, value: shell.toast) }.hant()
            .presentationDetents([.height(min(tall + low, 640)), .large]).presentationDragIndicator(.visible).milkySheet().folds(stay: stay)
    }
    @ViewBuilder private var page: some View { if plain { scroll } else { scroll.dock { SheetFoot { foot }.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { low = $0 } } } }
    private var scroll: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Here.mall ? 12 : 16) {
                HStack { name.accessibilityAddTraits(.isHeader); Spacer(minLength: 8); Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).frame(width: 44, height: 44).glass(Circle(), tap: true) }.buttonStyle(.card).accessibilityLabel("關閉") }
                content
            }
            .padding(.horizontal, Gap.side).padding(.top, 20).padding(.bottom, 24)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
        }
        .scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
    }
}
extension Sheet where F == EmptyView { init(title: String, stay: Bool = false, @ViewBuilder content: () -> C) { self.init(title: title, stay: stay, content: content, foot: { EmptyView() }) } }
/// 面板最下面那一排按鈕
struct SheetFoot<C: View>: View {
    @ViewBuilder let content: C
    var body: some View { HStack(spacing: 10) { content }.padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8).frame(maxWidth: .infinity).overlay(alignment: .top) { if Here.mall { Hair(color: .ink.opacity(0.12)) } } }
}

/// 從小工具、連結進來的時候，這張面板自己收起來，才看得到要去的那一頁。stay＝留著：那一頁在它下面等，關掉就看得到
private struct Folds: ViewModifier {
    let stay: Bool
    @Environment(\.dismiss) private var dismiss
    @Environment(\.place) private var place
    @Environment(Shell.self) private var shell
    /// 這一張算進「不能收的」了沒。stay 會變（打了字才算），開著的時候跟著加、跟著減。也記在它下面那一頁的名下：連結先換到別的分頁、再換回來，那一頁才不會被清掉
    @State private var counted = false
    private func count(_ on: Bool) {
        guard on != counted else { return }
        counted = on
        shell.held += on ? 1 : -1
        shell.draft(place + Arrive.sheet, on)
    }
    func body(content: Content) -> some View {
        content.onAppear { shell.sheets += 1; count(stay) }.onDisappear { shell.sheets -= 1; count(false) }
            .onChange(of: shell.fold) { if !stay { dismiss() } }.onChange(of: stay) { _, now in count(now) }
    }
}
/// 現在在哪一頁上（Route.place）。疊上去的頁由 Frame.swift 放進來，那一頁開的面板也讀得到；分頁的第一頁是空的
private struct PlaceKey: EnvironmentKey { static let defaultValue = "" }
extension EnvironmentValues { var place: String { get { self[PlaceKey.self] } set { self[PlaceKey.self] = newValue } } }

/// 這一頁有他打到一半的字：跟 Shell 說一聲，連結、小工具要換到這個分頁的時候先留著
private struct Drafting: ViewModifier {
    let on: Bool
    @Environment(\.place) private var place
    @Environment(Shell.self) private var shell
    func body(content: Content) -> some View { content.onChange(of: on, initial: true) { _, now in shell.draft(place, now) } }
}
extension View {
    func folds(stay: Bool = false) -> some View { modifier(Folds(stay: stay)) }
    /// 打了字、還沒送出去的時候是 true。送出去了、清空了就變回 false
    func drafting(_ on: Bool) -> some View { modifier(Drafting(on: on)) }
    /// 面板的底：白白的玻璃。系統自己的太透，後面的顏色會一塊一塊印在字的底下
    func milkySheet() -> some View { presentationBackground { Rectangle().fill(.regularMaterial).overlay { Color.back.opacity(0.74) } }.presentationCornerRadius(sheetCorner) }
}
/// 面板上面兩個圓角：iOS 26 的玻璃面板跟著手機的圓角走，比較舊的商城寫 26
private var sheetCorner: CGFloat? { if #available(iOS 26, *) { return nil }; return Here.mall ? 26 : nil }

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
