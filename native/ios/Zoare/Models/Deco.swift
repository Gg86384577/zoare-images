import Foundation

// 裝潢我的商城（大腦 native/brain/shop/decorate.js 給的）。五頁只給正在看的那一頁

struct Deco: Decodable, Equatable {
    struct Style: Decodable, Equatable { var at: String, list: [Option] }
    struct Paint: Decodable, Equatable { var at: String, list: [Theme.Choice] }
    struct Sign: Decodable, Equatable, Identifiable { var id: String, name: String, cut: String }
    struct Rim: Decodable, Equatable, Identifiable { var id: String, name: String, mark: Mono }
    struct Pattern: Decodable, Equatable, Identifiable { var id: String, name: String, art: [ArtPen] }
    /// 用做的（字、圖案）還是用自己的照片
    struct Own: Decodable, Equatable { var mode: String, note: String, pic: String? }
    struct Front: Decodable, Equatable {
        var name: String, max: Int, letters: String, sign: String, signs: [Sign], logo: Own, mono: String, monoMax: Int, monoPlace: String, shape: String, shapes: [Rim], cover: Own, pattern: String, paper: String, patterns: [Pattern]
        var rays: String?                                          // 特賣傳單的「色塊」是放射線，不是圖案
    }
    struct Pick: Decodable, Equatable, Identifiable { var item: String, name: String, shot: Shot, say: String; var id: String { item } }
    struct Sale: Decodable, Equatable { var layout: String, layouts: [Option], word: String, words: [Option], most: Int, picks: [Pick], can: [Pick] }
    struct Most: Decodable, Equatable { var intro: Int, notice: Int, about: Int, lineId: Int }
    struct Piece: Decodable, Equatable, Identifiable { var id: String, name: String, note: String, warn: Bool, on: Bool, must: Bool, first: Bool, last: Bool }
    struct Says: Decodable, Equatable { var intro: String, notice: String, about: String, lineId: String, max: Most, parts: [Piece] }

    var has: Bool, tabs: [Named], at: String, see: String
    var style: Style?
    var color: Paint?
    var front: Front?
    var goods: Sale?
    var text: Says?
}
struct DecoFace: Decodable, Equatable { var face: Store? }
