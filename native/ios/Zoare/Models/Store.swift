import Foundation

/// 客人看到的店面：印哪些字、放哪些商品、用什麼顏色（大腦 native/brain/shop/face.js 給的）。怎麼排在 Mall/StoreFace.swift
struct Store: Decodable, Equatable {
    /// 賣家選一個顏色，大腦配好整套（c 紙、c2 大字的油墨、cT 圖案、pale 淡的、board 黑板、chalk 粉筆、pop 貼紙；cW、c2W 是放在白底上也看得清楚的）
    struct Ink: Decodable, Equatable { var c: String, cInk: String, c2: String, c2Ink: String, cW: String, c2W: String, cT: String, pale: String, board: String, pop: String, chalk: String }
    struct Info: Decodable, Equatable { var k: String, v: String }
    struct Word: Decodable, Equatable { var id: String, name: String, short: String }
    struct Cover: Decodable, Equatable { var id: String, art: [ArtPen], photo: String? }
    struct Code: Decodable, Equatable { var text: String, bars: [[Double]] }
    /// 小誌、雜誌的封面人物：w、h 商品多大，lap 蓋住店名多少，fs、rows 直排的字，tall 整塊多高，top 商品往下放多少
    struct Star: Decodable, Equatable { var goods: Goods, cells: [String], w: Double, h: Double, lap: Double, fs: Double, rows: Int, tall: Double, top: Double }
    struct Bunch: Decodable, Equatable { var cards: [Goods], name: String? }
    struct Part: Decodable, Equatable, Identifiable { var id: String, title: String, search: Bool, note: String?, text: String?, cats: [String]?, cat: String?, steps: [String]?, groups: [Bunch]?, none: String? }

    var id: String, sign: String, layout: String, name: String, rows: [String], fs: Double, month: String, count: Int
    var ink: Ink, mark: Mono, cover: Cover, word: Word
    var info: [Info], parts: [Part], foot: [String]
    var shut: Bool, peek: Bool
    var intro: String?
    var code: Code?
    var star: Star?
}
/// 店裡的一款商品。act：buy 可以喊｜ask 賣完了、問補貨｜shut 休息中；long＝價格四位數以上（字要小一點）
struct Goods: Decodable, Equatable, Identifiable {
    struct Edge: Decodable, Equatable { var d: String, w: Double, h: Double }
    var id: String, item: String, name: String, shot: Shot, wear: Bool, from: String, few: String, out: Bool, price: Int, long: Bool, when: String, said: String, marks: Int, act: String
    var edge: Edge?
}
/// 招牌：自己的圖，或用店名的字畫一個；shape 外框的形狀
struct Mono: Decodable, Equatable {
    struct Rim: Decodable, Equatable { var d: String, box: [Double], round: Double }
    var text: String, shape: String, sign: String, fill: String, ink: String
    var photo: String?
    var rim: Rim?
}
