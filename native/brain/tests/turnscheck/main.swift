// 測試用（不在 app 裡）：讀進「現在、每一個結單的時間」（1970 年起的秒數），印出「快結單」什麼時候換一張、什麼時候再排下一輪。
import Foundation

struct Ask: Decodable { var now: Double, ends: [Double] }
struct Told: Encodable { var at: [Double], next: Double }
let asks = try JSONDecoder().decode([Ask].self, from: FileHandle.standardInput.readDataToEndOfFile())
let told = asks.map { a in
    let x = Turns.soon(a.ends.map { Date(timeIntervalSince1970: $0) }, now: Date(timeIntervalSince1970: a.now))
    return Told(at: x.at.map(\.timeIntervalSince1970), next: x.next.timeIntervalSince1970)
}
print(String(data: try JSONEncoder().encode(told), encoding: .utf8)!)
