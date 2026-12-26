import Compression
import Foundation

/// Reads what `mnwui-release` compressed. The format is described in packages/release/src/delta.ts.
enum Delta {
    /// The longest delta of a file: every copy it lists is longer than its numbers.
    static func maxSize(_ size: Int) -> Int { min(max(size, 0), Int(Int32.max)) * 2 + 64 }

    /// Undoes raw deflate. Stops at `limit`, so a small download cannot fill the memory.
    static func inflate(_ data: Data, limit: Int) throws -> Data {
        guard limit >= 0, !data.isEmpty else { throw UpdateError.broken }
        // One more byte than the limit tells a file that ends there from one that goes on.
        var out = [UInt8](repeating: 0, count: limit + 1)
        let size = data.withUnsafeBytes { source in
            compression_decode_buffer(&out, out.count, source.bindMemory(to: UInt8.self).baseAddress!, source.count, nil, COMPRESSION_ZLIB)
        }
        guard size <= limit else { throw UpdateError.broken }
        return Data(out[..<size])
    }

    static func apply(_ delta: Data, to base: Data, size: Int) throws -> Data {
        let (delta, base) = ([UInt8](delta), [UInt8](base))
        var out = Data()
        var at = 0
        var position = 0

        func number() throws -> Int {
            var value = 0
            for shift in stride(from: 0, through: 35, by: 7) {
                guard at < delta.count else { break }
                let byte = delta[at]
                at += 1
                value |= Int(byte & 0x7f) << shift
                if byte < 0x80 { return value }
            }
            throw UpdateError.broken
        }

        func copy(_ source: [UInt8], _ start: Int, _ length: Int) throws {
            guard start >= 0, start + length <= source.count, length <= size - out.count else { throw UpdateError.broken }
            out.append(contentsOf: source[start..<start + length])
        }

        while at < delta.count {
            let added = try number()
            try copy(delta, at, added)
            at += added
            let length = try number()
            let distance = try number()
            position += distance.isMultiple(of: 2) ? distance / 2 : -(distance + 1) / 2
            try copy(base, position, length)
            position += length
        }
        guard out.count == size else { throw UpdateError.broken }
        return out
    }
}
