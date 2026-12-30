import Foundation
import Vision
let request = VNClassifyImageRequest()
try VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[1]), options: [:]).perform([request])
for label in (request.results ?? []).prefix(12) where label.confidence >= 0.18 {
    print(label.identifier)
}
