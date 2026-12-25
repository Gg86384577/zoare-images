import SwiftUI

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
}
