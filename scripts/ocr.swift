// PDF から「収支の総括表」のあるページだけを文字認識する(macOS の PDFKit と Vision を使う)。
// 使い方: ocr <pdf>
// 出力: {"page": 番号, "lines": [[文字, 左端, 上からの位置, 幅], ...]}  見つからなければ page は null。
import Foundation
import PDFKit
import Vision

func render(_ page: PDFPage, scale: CGFloat) -> CGImage {
  let box = page.bounds(for: .mediaBox)
  let swap = page.rotation % 180 != 0
  let size = CGSize(width: (swap ? box.height : box.width) * scale, height: (swap ? box.width : box.height) * scale)
  let ctx = CGContext(data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
                      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
  ctx.fill(CGRect(origin: .zero, size: size))
  ctx.scaleBy(x: scale, y: scale)
  page.draw(with: .mediaBox, to: ctx)
  return ctx.makeImage()!
}

// region は左下を原点とする割合。返す座標はページ全体に対する割合(上が 0)。
func recognize(_ image: CGImage, region: CGRect) throws -> [[Any]] {
  let request = VNRecognizeTextRequest()
  request.recognitionLanguages = ["ja-JP"]
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  request.regionOfInterest = region
  try VNImageRequestHandler(cgImage: image).perform([request])
  return (request.results ?? []).compactMap { o in
    guard let text = o.topCandidates(1).first?.string else { return nil }
    let b = o.boundingBox
    return [text, Double(region.minX + b.minX * region.width),
            Double(1 - (region.minY + b.midY * region.height)), Double(b.width * region.width)]
  }
}

guard let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else { fatalError("PDF を開けません") }
var found: [String: Any] = ["page": NSNull(), "lines": []]
for i in 0..<min(doc.pageCount, 5) {
  let image = render(doc.page(at: i)!, scale: 2.5)
  let lines = try recognize(image, region: CGRect(x: 0, y: 0, width: 1, height: 1))
  let text = lines.map { $0[0] as! String }.joined().replacingOccurrences(of: " ", with: "")
  if text.contains("総括表") && text.contains("支出") {
    // 項目名のある行ごとに金額欄だけを拡大して読み直すと、読み落としが減る。
    let large = render(doc.page(at: i)!, scale: 4)
    var extra: [[Any]] = []
    for line in lines where (line[1] as! Double) < 0.36 {
      let label = (line[0] as! String).replacingOccurrences(of: " ", with: "")
      if !["総", "繰越", "収入額", "寄", "小計"].contains(where: { label.contains($0) }) { continue }
      let bottom = max(0, 1 - (line[2] as! Double) - 0.019)
      // 総括表の金額は右端、寄附の金額は中央寄りの欄にある。
      for (x, width) in [(0.62, 0.38), (0.36, 0.33)] {
        extra += try recognize(large, region: CGRect(x: x, y: bottom, width: width, height: min(0.038, 1 - bottom)))
      }
    }
    found = ["page": i + 1, "lines": lines, "amounts": extra]
    break
  }
}
print(String(data: try JSONSerialization.data(withJSONObject: found), encoding: .utf8)!)
