import SwiftUI

/// logo 一定用圖檔，不重打
struct Logo: View {
    var width: CGFloat = 104
    var body: some View {
        Group { if let i = UIImage(contentsOfFile: Pack.file("media/logo-cat.png").path) { Image(uiImage: i).resizable().scaledToFit() } }
            .frame(width: width).accessibilityElement().accessibilityLabel("ZOARÉ").accessibilityAddTraits(.isImage)
    }
}
extension View {
    /// 分頁最外面那一頁（購物車、我的、我的商城）左上角的 logo。
    /// iOS 26 放在頁面上，不放進最上面那一條：放進去的話，去下一頁的時候系統會拿它變成返回鍵，圓的後面閃一塊方的。位置一樣：那一條高 54，前 44 是放東西的
    @ViewBuilder func logoTop() -> some View {
        if #available(iOS 26, *) {
            overlay(alignment: .topLeading) { Logo(width: 104.5).frame(height: 44).padding(.leading, 20).offset(y: -54).allowsHitTesting(false) }
                .toolbar(.visible, for: .navigationBar)
        } else { toolbar { ToolbarItem(placement: .topBarLeading) { Logo(width: 104.5) } } }
    }
}
