import SwiftUI
import UIKit

extension Color {
    /// "#ef3f23"；看不懂就是黑色
    init(hex: String) {
        let s = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        let n = s.count == 6 ? UInt32(s, radix: 16) ?? 0x14110F : 0x14110F
        self.init(red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255)
    }
    /// 商城是暖的紙色，QBI bot 是中性的灰
    private static func two(_ mall: String, _ desk: String) -> Color { Color(hex: Here.mall ? mall : desk) }
    // 固定的顏色，跟網頁版 app/css/tokens.css 同一套
    static let ink = Color(hex: "#14110f"), paper = Color(hex: "#ffffff")
    static let ink2 = two("#5b5049", "#55504b"), ink3 = Color(hex: "#3a3531")
    static let back = two("#fdfbf8", "#ffffff"), words = two("#241712", "#14110f")          // 頁面的底、紙上的字
    static let shelf = two("#f4f0ea", "#f4f4f3"), shelf2 = two("#eae3da", "#e7e7e5")
    static let hair = two("#e6ded5", "#e4e2df"), hair2 = two("#d3c9be", "#cfccc8"), track = two("#ebe3dc", "#e9e8e6")
    static let waiting = Color(hex: "#8b8782"), stamp = Color(hex: "#d4220e"), line = Color(hex: "#06c755")
    // 只有商城用的：說明的小字、很細的線、VIP 價、快來不及了、代購費、顏色尺寸那一行、衣服照片的底、加減數量的底
    static let soft = Color(hex: "#5b463d"), fine = Color(hex: "#dccfc6")
    static let bark = Color(hex: "#795438"), late = Color(hex: "#a43328"), fee = Color(hex: "#224b68")
    static let dusk = Color(hex: "#6b5f55"), cloth = Color(hex: "#f1eee9"), cup = Color(hex: "#f3eee7")
}

/// 一頁的顏色：soft 最上面那一塊（商城是一張紙）、vivid 小地方用的原色、ink 原色上面的字；text 紙上的字、deep 同一色深的（選到的圓圈）、tint 同一色很淡的底
struct Sheen: Equatable { var soft: Color, vivid: Color, ink: Color, text = Color.words, deep = Color.ink, tint = Color.shelf }

/// 客人選的那一套顏色。大腦（app/js/data/palette.js）配好五頁，這裡只是換成 SwiftUI 的顏色
struct Theme: Equatable {
    struct Choice: Decodable, Equatable, Identifiable { var id: String, name: String, bg: String, ink: String }
    /// sheets：商城三區各一張紙（QBI bot 沒有）
    struct Raw: Decodable { var id: String, choices: [Choice], v: [String: String], sheets: [String: [String: String]]? }

    var id: String, choices: [Choice]
    private var pages: [String: Sheen]

    subscript(_ page: String) -> Sheen { pages[page] ?? pages["cover"] ?? Self.fallback }
    /// 自己選的那個封面色
    var cover: Sheen { self["cover"] }

    init(_ r: Raw) {
        id = r.id
        choices = r.choices
        pages = [:]
        for p in ["cover", "lemon", "sky", "pink", "alt"] {
            pages[p] = Sheen(soft: Color(hex: r.v["--\(p)-pg"] ?? "#ffcec4"), vivid: Color(hex: r.v["--\(p)"] ?? "#ef3f23"), ink: Color(hex: r.v["--\(p)-ink"] ?? "#14110f"))
        }
        guard Here.mall else { return }
        // 商城三區各一張紙：哪一頁在講哪一區，就穿哪一張。頁面用區的名字（women）或顏色的名字（pink）叫都可以
        for (zone, p) in ["jp": "cover", "women": "pink", "daigou": "sky"] {
            let s = r.sheets?[zone] ?? [:], was = pages[p] ?? Self.fallback
            let sheet = Sheen(soft: Color(hex: s["paper"] ?? r.v["--\(p)-pg"] ?? "#e8cbc2"), vivid: was.vivid, ink: was.ink, text: Color(hex: s["text"] ?? "#241712"), deep: Color(hex: s["ink"] ?? "#14110f"), tint: Color(hex: s["tint"] ?? "#f4f0ea"))
            pages[zone] = sheet
            pages[p] = sheet
        }
        pages["paper"] = Sheen(soft: .paper, vivid: .hair2, ink: .ink)
    }
    private init(id: String, pages: [String: Sheen]) { self.id = id; choices = []; self.pages = pages }

    private static let fallback = Here.mall ? Sheen(soft: Color(hex: "#e8cbc2"), vivid: Color(hex: "#ef3f23"), ink: .ink, text: Color(hex: "#2b130e"), deep: Color(hex: "#c43c2b"), tint: Color(hex: "#f9efeb")) : Sheen(soft: Color(hex: "#ffcec4"), vivid: Color(hex: "#ef3f23"), ink: .ink)
    private static let green = Sheen(soft: Color(hex: "#b4ebc0"), vivid: Color(hex: "#27b35c"), ink: .ink)
    private static func first(_ id: String, _ cover: Sheen, _ alt: Sheen) -> Theme {
        Theme(id: id, pages: ["cover": cover, "alt": alt, "lemon": Sheen(soft: Color(hex: "#ffec97"), vivid: Color(hex: "#ffdc0a"), ink: .ink), "sky": Sheen(soft: Color(hex: "#b0e4ff"), vivid: Color(hex: "#6ec6f1"), ink: .ink), "pink": Sheen(soft: Color(hex: "#ffcbdd"), vivid: Color(hex: "#ff94be"), ink: .ink)])
    }
    /// 大腦還沒開好之前先用沒選過的那一套：商城是番茄紅、QBI bot 是綠的（跟打開那一下的底色一樣）
    static let jade = first("jade", green, fallback)
    static let tomato = Theme(Raw(id: "tomato", choices: [], v: ["--cover-pg": "#e8cbc2", "--cover": "#ef3f23", "--lemon-pg": "#e8e0b7", "--lemon": "#ffdc0a", "--sky-pg": "#c3cfd8", "--sky": "#6ec6f1", "--pink-pg": "#e5dbd0", "--pink": "#ff94be", "--alt-pg": "#c5d7c8", "--alt": "#27b35c"],
                                  sheets: ["jp": ["ink": "#c43c2b", "tint": "#f9efeb", "text": "#2b130e"], "women": ["ink": "#8b552f", "tint": "#f6f0e9", "text": "#2b1a0e"], "daigou": ["ink": "#255a83", "tint": "#edf2f6", "text": "#0f1d29"]]))
}

// MARK: 字

extension Font {
    /// 標題：明體。商城的細一點（小工具裡沒有放那一套，就用原本的）
    static func ming(_ size: CGFloat, _ style: TextStyle = .title2) -> Font { .custom(head, size: size, relativeTo: style) }
    private static let head = Here.mall && UIFont(name: "ZOSong-Bold", size: 12) != nil ? "ZOSong-Bold" : "ZOMing-Black"
    /// 女裝那一區的標題和數字：更細（老闆 12/27：女裝不要又黑又重的字）。平常不用自己挑，寫 .ming()、.fat() 會照 \.light 換
    static func song(_ size: CGFloat, _ style: TextStyle = .title2) -> Font { .custom("ZOSong-Medium", size: size, relativeTo: style) }
    static func play(_ size: CGFloat, _ style: TextStyle = .title3) -> Font { .custom("ZOPlay-Medium", size: size, relativeTo: style) }
    /// 價格、百分比、倒數：粗胖的雜誌數字
    static func fat(_ size: CGFloat, _ style: TextStyle = .title3) -> Font { .custom("ZOFat-Regular", size: size, relativeTo: style) }
    /// NT$、代號、小數字：窄窄的
    static func slim(_ size: CGFloat, _ style: TextStyle = .caption) -> Font { .custom("ZOSlim-Bold", size: size, relativeTo: style) }
    /// 店面上的字：大小固定（店面照 390 寬排好再縮放，不跟「文字大小」變）。id 是字型的名字：ming、retro、round、kai、hei、fat、slim、tall
    static func cut(_ id: String, _ size: CGFloat) -> Font { .custom(cuts[id] ?? "ZOHei-Black", fixedSize: size) }
    private static let cuts = ["ming": "ZOMing-Black", "retro": "ZORetro-Regular", "round": "ZORound-Regular", "kai": "ZOKai-Bold", "hei": "ZOHei-Black", "fat": "ZOFat-Regular", "slim": "ZOSlim-Bold", "tall": "ZOTall-Black"]
    /// 內文用手機本來的字（會跟著「文字大小」變）
    static let word = Font.subheadline, wordBold = Font.subheadline.weight(.semibold)
    static let note = Font.footnote, tiny = Font.caption
}

private struct LightKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    /// 女裝那一區：標題、數字都細一點。購物車、結帳、訂單看的是女裝的時候也一樣
    var light: Bool { get { self[LightKey.self] } set { self[LightKey.self] = newValue } }
}
private struct Heading: ViewModifier {
    let size: CGFloat, style: Font.TextStyle
    @Environment(\.light) private var light
    func body(content: Content) -> some View { content.font(light ? .song(size, style) : .ming(size, style)).tracking(Here.mall ? size * (light ? 0.035 : 0.01) : 0) }
}
private struct Figures: ViewModifier {
    let size: CGFloat, style: Font.TextStyle
    @Environment(\.light) private var light
    func body(content: Content) -> some View { content.font(light ? .play(size, style) : .fat(size, style)) }
}
/// 手機本來的字，要幾點就幾點（一樣會跟著「文字大小」變）
private struct Plain: ViewModifier {
    let weight: Font.Weight
    @ScaledMetric private var size: CGFloat
    init(_ size: CGFloat, _ weight: Font.Weight) { self.weight = weight; _size = ScaledMetric(wrappedValue: size, relativeTo: .body) }
    func body(content: Content) -> some View { content.font(.system(size: size, weight: weight)) }
}
extension View {
    /// 標題：明體。在女裝那一區自動換成細的
    func ming(_ size: CGFloat, _ style: Font.TextStyle = .title2) -> some View { modifier(Heading(size: size, style: style)) }
    /// 價格、百分比：粗胖的雜誌數字。在女裝那一區自動換成細的
    func fat(_ size: CGFloat, _ style: Font.TextStyle = .title3) -> some View { modifier(Figures(size: size, style: style)) }
    func plain(_ size: CGFloat, _ weight: Font.Weight = .regular) -> some View { modifier(Plain(size, weight)) }
}

/// 留白，跟網頁版同一套
enum Gap { static let s1: CGFloat = 4, s2: CGFloat = 6, s3: CGFloat = 8, s4: CGFloat = 12, s5: CGFloat = 16, side: CGFloat = 20, s7: CGFloat = 28, s8: CGFloat = 40 }
/// 圓角。商城：紙角是直的（格子只有一點點圓），按鈕和浮起來的玻璃才是圓的（100＝整顆圓）
enum Round {
    private static func two(_ mall: CGFloat, _ desk: CGFloat) -> CGFloat { Here.mall ? mall : desk }
    static let badge = two(5, 7), tile = two(6, 16), sheet = two(6, 24), box = two(10, 16)          // 徽章、格子、整塊的橫幅、灰底的一塊
    static let button = two(100, 12), tall = two(100, 16), field = two(10, 14), five = two(10, 13)          // 按鈕、大的按鈕、要填的格子、後五碼
}

/// 1,234
func comma(_ n: Int) -> String {
    var out = "", left = String(abs(n))
    while left.count > 3 { out = "," + left.suffix(3) + out; left = String(left.dropLast(3)) }
    return (n < 0 ? "-" : "") + left + out
}
/// 錢：NT$1,234
func nt(_ n: Int) -> String { "NT$" + comma(n) }

extension Animation {
    /// 到位時彈一下（貼貼紙、數字變了）
    static let slap = Animation.spring(response: 0.36, dampingFraction: 0.62)
    static let glide = Animation.spring(response: 0.42, dampingFraction: 0.86)
}
