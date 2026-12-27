import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kotlin, swift } from './native.mjs';

const show = (lines) => lines.map(({ depth, code }) => '  '.repeat(depth) + code).join('\n');

test('Swift: lists what is public, and nothing inside bodies', () => {
  assert.equal(show(swift(`
    /// public var comment: Int
    @MainActor
    public final class Shell: NSObject {
      public static let version = "public { \\(a("}"))"
      public private(set) var count = 0
      var hidden: Int
      public var status: Status {
        public_()
      }
      #if DEBUG
      public func debug(
        _ a: Int, // why
        b: [String: Int] = [:]
      ) async throws -> Int { let x = { 1 }(); return x }
      #endif
      public struct Inner { public let id: String; let other: Int }
      struct Hidden { public let id: String }
    }
    public enum Kind: String { case a, b }
    public protocol Provider { func token() async -> String }
    extension Shell: Delegate { public func called() {} }
    extension Shell { func hidden() {} }
  `)), `@MainActor public final class Shell: NSObject
  public static let version = "public { \\(a("}"))"
  public private(set) var count = 0
  public var status: Status { get }
  public func debug(_ a: Int, b: [String: Int] = [:]) async throws -> Int
  public struct Inner
    public let id: String
public enum Kind: String
  case a, b
public protocol Provider
  func token() async -> String
extension Shell: Delegate
  public func called()`);
});

test('Kotlin: everything is public that does not say otherwise', () => {
  assert.equal(show(kotlin(`
    /** class Comment */
    class Shell(val activity: Activity, private val secret: Map<String, Int> = emptyMap()) : Base() {
      companion object {
        const val VERSION = "1"
        private const val KEY = "k"
      }
      var state: Int = 0
        private set
      val url: String? get() = screens.lastOrNull { it.isVisible }?.url
      internal val hidden = 1
      fun open(url: String, then: () -> Unit = {}): Result = go { fun inner() = 1 }
      suspend fun close() {
        val local = 1
      }
    }
    internal class Hidden { val a: Int = 1 }
    class Context internal constructor(val screen: Screen, val params: Map<String, String>, other: Int)
    enum class Phase { Idle, Ready }
    enum class Wire(val wire: String) { A("a"), B("b"); fun f(): Int = 1 }
    @InternalMnwuiApi
    class Marked
    class Store @InternalMnwuiApi constructor() { @InternalMnwuiApi fun a() {} fun b(): Int = 1 }
  `)), `class Shell(val activity: Activity, secret: Map<String, Int> = emptyMap()) : Base()
  companion object
    const val VERSION = "1"
  val state: Int
  val url: String?
  fun open(url: String, then: () -> Unit = {}): Result
  suspend fun close()
class Context
  val screen: Screen
  val params: Map<String, String>
enum class Phase
  Idle
  Ready
enum class Wire(val wire: String)
  A
  B
  fun f(): Int
class Store
  fun b(): Int`);
});

test('Kotlin: a public function has to say what it returns', () => {
  assert.equal(kotlin('fun a() = 1')[0].untyped, true);
  assert.ok(!kotlin('fun a(): Int = 1')[0].untyped);
});
