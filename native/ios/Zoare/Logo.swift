import SwiftUI

/// logo 一定用圖檔，不重打
struct Logo: View {
    var width: CGFloat = 104
    var body: some View {
        Group { if let i = UIImage(contentsOfFile: Pack.file("media/logo-cat.png").path) { Image(uiImage: i).resizable().scaledToFit() } }
            .frame(width: width).accessibilityElement().accessibilityLabel("ZOARÉ").accessibilityAddTraits(.isImage)
    }
}
/// 分頁最外面那一頁（購物車、我的）左上角的 logo；iOS 26 的玻璃不包它
struct LogoItem: ToolbarContent {
    var body: some ToolbarContent {
        if #available(iOS 26, *) { ToolbarItem(placement: .topBarLeading) { Logo(width: 104.5) }.sharedBackgroundVisibility(.hidden) }
        else { ToolbarItem(placement: .topBarLeading) { Logo(width: 104.5) } }
    }
}
