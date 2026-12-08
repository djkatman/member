// PDF の1ページ目の上部を文字認識する(選挙公報の題字で、投票日と選挙区を確かめる)。
// 使い方: head <pdf>  出力: 読み取った文字
import Foundation
import PDFKit
import Vision

guard let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])), let page = doc.page(at: 0) else { exit(1) }
let box = page.bounds(for: .mediaBox)
let swap = page.rotation % 180 != 0
let width = swap ? box.height : box.width, height = swap ? box.width : box.height
let scale = 2400 / width
let ctx = CGContext(data: nil, width: Int(width * scale), height: Int(height * scale), bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
ctx.fill(CGRect(x: 0, y: 0, width: width * scale, height: height * scale))
ctx.scaleBy(x: scale, y: scale)
page.draw(with: .mediaBox, to: ctx)
let request = VNRecognizeTextRequest()
request.recognitionLanguages = ["ja-JP"]
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
request.regionOfInterest = CGRect(x: 0, y: 0.8, width: 1, height: 0.2)
try VNImageRequestHandler(cgImage: ctx.makeImage()!).perform([request])
print((request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " "))
