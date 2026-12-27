import SwiftUI

extension Color {
    /// "#ef3f23"；看不懂就是黑色
    init(hex: String) {
        let s = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        let n = s.count == 6 ? UInt32(s, radix: 16) ?? 0x14110F : 0x14110F
        self.init(red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255)
    }
    // 固定的顏色，跟網頁版 app/css/tokens.css 同一套
    static let ink = Color(hex: "#14110f"), paper = Color(hex: "#ffffff")
    static let ink2 = Color(hex: "#55504b"), ink3 = Color(hex: "#3a3531")
    static let shelf = Color(hex: "#f4f4f3"), shelf2 = Color(hex: "#e7e7e5")
    static let hair = Color(hex: "#e4e2df"), hair2 = Color(hex: "#cfccc8"), track = Color(hex: "#e9e8e6")
    static let waiting = Color(hex: "#8b8782"), stamp = Color(hex: "#d4220e"), line = Color(hex: "#06c755")
}

/// 一頁的顏色：soft 整塊底色（淡的）、vivid 小地方用的原色、ink 原色上面的字
struct Sheen: Equatable { var soft: Color, vivid: Color, ink: Color }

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
    }
    private init(id: String, pages: [String: Sheen]) { self.id = id; choices = []; self.pages = pages }

    private static let fallback = Sheen(soft: Color(hex: "#ffcec4"), vivid: Color(hex: "#ef3f23"), ink: .ink), green = Sheen(soft: Color(hex: "#b4ebc0"), vivid: Color(hex: "#27b35c"), ink: .ink)
    private static func first(_ id: String, _ cover: Sheen, _ alt: Sheen) -> Theme {
        Theme(id: id, pages: ["cover": cover, "alt": alt, "lemon": Sheen(soft: Color(hex: "#ffec97"), vivid: Color(hex: "#ffdc0a"), ink: .ink), "sky": Sheen(soft: Color(hex: "#b0e4ff"), vivid: Color(hex: "#6ec6f1"), ink: .ink), "pink": Sheen(soft: Color(hex: "#ffcbdd"), vivid: Color(hex: "#ff94be"), ink: .ink)])
    }
    /// 大腦還沒開好之前先用沒選過的那一套：商城是番茄紅、QBI bot 是綠的（跟打開那一下的底色一樣）
    static let tomato = first("tomato", fallback, green), jade = first("jade", green, fallback)
}

// MARK: 字

extension Font {
    /// 標題：明體
    static func ming(_ size: CGFloat, _ style: TextStyle = .title2) -> Font { .custom("ZOMing-Black", size: size, relativeTo: style) }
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

/// 留白，跟網頁版同一套
enum Gap { static let s1: CGFloat = 4, s2: CGFloat = 6, s3: CGFloat = 8, s4: CGFloat = 12, s5: CGFloat = 16, side: CGFloat = 20, s7: CGFloat = 28, s8: CGFloat = 40 }
enum Round { static let badge: CGFloat = 7, button: CGFloat = 12, tile: CGFloat = 16, sheet: CGFloat = 24 }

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
