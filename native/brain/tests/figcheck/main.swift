// 比對用（不在 app 裡）：讀一張「形狀」的 RGBA，照指定的材質、顏色、大小畫好，寫成檔案。
//   figcheck <形狀.rgba> <輸出> <材質> <顏色,顏色,顏色> <step>
import Foundation
let a = CommandLine.arguments
guard a.count == 6, let px = try? Data(contentsOf: URL(fileURLWithPath: a[1])), let f = Figure(rgba: [UInt8](px)) else { exit(2) }
let p = f.paint(a[3], a[4].split(separator: ",").map(String.init), step: Int(a[5]) ?? 1)
try Data(p.data).write(to: URL(fileURLWithPath: a[2]))
print(Figure.tone(p, ex: [0.42, 0.58], ey: 0.5))
