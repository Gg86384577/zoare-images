import Foundation

// 客人看到的店：預覽、商品介紹、下單、分享（大腦 native/brain/shop/storefront.js 給的）

struct Front: Decodable, Equatable {
    struct Strip: Decodable, Equatable { var title: String, text: String, go: String, word: String? }
    var demo: Bool
    var face: Store?
    var strip: Strip?
}
/// 店裡的商品介紹。gone＝現在沒有在賣
struct StoreItem: Decodable, Equatable {
    struct Fact: Decodable, Equatable { var icon: String, text: String }
    struct Size: Decodable, Equatable { var size: String, v: [String] }
    struct Chart: Decodable, Equatable { var cols: [String], rows: [Size], note: String }
    struct Kind: Decodable, Equatable { var label: String, options: [String] }
    struct Way: Decodable, Equatable, Identifiable { var id: String, name: String, fee: Int }
    struct It: Decodable, Equatable { var goods: Goods, facts: [Fact], kinds: [Kind], out: Bool, open: Bool, max: Int, store: String, lineId: String, ways: [Way], fine: String, ask: String, demo: Bool, board: SizeBlock.Board?, chart: Chart? }
    var gone: String?
    var it: It?
}
/// 送出一張單：field＝哪一格要改；order＝收到了
struct StoreSent: Decodable, Equatable {
    struct One: Decodable, Equatable { var id: String, name: String, pick: String, qty: Int, total: Int, how: String, fee: Int, sum: Int }
    var field: String, text: String, order: One?
}
struct Guest: Decodable, Equatable { var name: String, contact: String }
struct Reasons: Decodable, Equatable { var list: [String], store: String }

/// 連結那一塊：網址、現在能不能用。take＝網路上放的是別支手機的那一份，問他要不要換成這一份
struct MallLink: Decodable, Equatable { var url: String, real: Bool, text: String, warn: Bool, copied: String, take: Sure? }
/// 分享給客人：排好的文字
struct ShareSay: Decodable, Equatable { var kinds: [Named], which: String, text: String, note: String, link: MallLink }
