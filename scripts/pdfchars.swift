// PDF の文字を位置つきで出力する(macOS の PDFKit を使う)。
// 使い方: pdfchars <pdf>  出力: [[ [文字, 左端, 下端, 高さ], ... ページごと ]]
import Foundation
import PDFKit

guard let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else { fatalError("PDF を開けません") }
var pages: [[[Any]]] = []
for i in 0..<doc.pageCount {
  let page = doc.page(at: i)!
  let text = (page.string ?? "") as NSString
  var chars: [[Any]] = []
  var at = 0
  while at < text.length {
    let range = text.rangeOfComposedCharacterSequence(at: at)
    let c = text.substring(with: range)
    // characterBounds(at:) は改行の数え方がずれるため、選択範囲から位置を得る。
    let b = page.selection(for: range)?.bounds(for: page) ?? .zero
    if !c.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { chars.append([c, Double(b.minX), Double(b.minY), Double(b.height)]) }
    at += range.length
  }
  pages.append(chars)
}
print(String(data: try JSONSerialization.data(withJSONObject: pages), encoding: .utf8)!)
