import XCTest

/// Reads pixels of a screenshot. Rectangles use 0...1 of the screen.
struct Pixels {
    private let width: Int
    private let height: Int
    private let data: [UInt8]

    init(_ screenshot: XCUIScreenshot) throws {
        let image = try XCTUnwrap(screenshot.image.cgImage)
        width = image.width
        height = image.height
        let context = try XCTUnwrap(CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ))
        context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        let bytes = try XCTUnwrap(context.data).assumingMemoryBound(to: UInt8.self)
        data = Array(UnsafeBufferPointer(start: bytes, count: width * height * 4))
    }

    private func luminances(in rect: CGRect) -> [Double] {
        let xs = Int(rect.minX * CGFloat(width))..<Int(rect.maxX * CGFloat(width))
        let ys = Int(rect.minY * CGFloat(height))..<Int(rect.maxY * CGFloat(height))
        return ys.flatMap { y in xs.map { x in
            let i = (y * width + x) * 4
            return (0.299 * Double(data[i]) + 0.587 * Double(data[i + 1]) + 0.114 * Double(data[i + 2])) / 255
        } }
    }

    func meanLuminance(in rect: CGRect) -> Double {
        let values = luminances(in: rect)
        return values.reduce(0, +) / Double(max(values.count, 1))
    }

    /// Share of pixels that differ clearly from the most common shade, i.e. text and pictures.
    func inkRatio(in rect: CGRect) -> Double {
        let values = luminances(in: rect).map { Int($0 * 20) }
        let background = Dictionary(grouping: values, by: { $0 }).max { $0.value.count < $1.value.count }?.key ?? 0
        return Double(values.filter { abs($0 - background) > 4 }.count) / Double(max(values.count, 1))
    }
}
