import Foundation

/// 隨便什麼 JSON：給大腦的參數、這一頁的參數都用這個（可以比較，也可以當導覽的鑰匙）
enum JSON: Hashable, Sendable {
    case null, bool(Bool), num(Double), str(String), list([JSON]), dict([String: JSON])
}
typealias Args = [String: JSON]

extension JSON: ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral, ExpressibleByBooleanLiteral, ExpressibleByNilLiteral, ExpressibleByArrayLiteral, ExpressibleByDictionaryLiteral {
    init(stringLiteral v: String) { self = .str(v) }
    init(integerLiteral v: Int) { self = .num(Double(v)) }
    init(floatLiteral v: Double) { self = .num(v) }
    init(booleanLiteral v: Bool) { self = .bool(v) }
    init(nilLiteral: ()) { self = .null }
    init(arrayLiteral v: JSON...) { self = .list(v) }
    init(dictionaryLiteral v: (String, JSON)...) { self = .dict(Dictionary(v, uniquingKeysWith: { _, b in b })) }

    static func int(_ n: Int) -> JSON { .num(Double(n)) }
    /// 沒有就是 null
    static func maybe(_ s: String?) -> JSON { s.map(JSON.str) ?? .null }
    static func strings(_ xs: [String]) -> JSON { .list(xs.map(JSON.str)) }

    var string: String? { if case .str(let s) = self { s } else { nil } }
    var int: Int? { if case .num(let n) = self, n.isFinite { Int(n) } else { nil } }
    var isTrue: Bool { self == .bool(true) }
    var object: Args? { if case .dict(let d) = self { d } else { nil } }
}

extension JSON: Codable {
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(Double.self) { self = .num(v) }
        else if let v = try? c.decode(String.self) { self = .str(v) }
        else if let v = try? c.decode([JSON].self) { self = .list(v) }
        else { self = .dict(try c.decode([String: JSON].self)) }
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let v): try c.encode(v)
        case .num(let v): if v == v.rounded(), abs(v) < 1e15 { try c.encode(Int64(v)) } else { try c.encode(v) }
        case .str(let v): try c.encode(v)
        case .list(let v): try c.encode(v)
        case .dict(let v): try c.encode(v)
        }
    }
}

extension Dictionary where Key == String, Value == JSON {
    /// 變成 JSON 字串（鍵照順序排，同樣的參數一定是同一串）
    var text: String {
        let e = JSONEncoder()
        e.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? e.encode(self)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
    }
}
