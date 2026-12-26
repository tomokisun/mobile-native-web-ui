# アプリ独自のネイティブ機能

SDKにない機能を、アプリのSwiftとKotlinで書いてReactから呼ぶ手順です。1つのTypeScriptのファイルが契約になり、そこから両OSの型を作ります。引数や結果の形が食い違えば、アプリのビルドで分かります。

例として、文章を読み上げる機能を足します。

## 1. 契約を書く

```ts
// web/src/speech.ts
export interface SpeakParams {
  text: string;
  /** 1が標準の速さ */
  rate?: number;
}

export interface SpeakResult {
  finished: boolean;
}

export interface SpeechModule {
  /** 読み終わるか、止められたときに解決する */
  speak(params: SpeakParams): SpeakResult;
  stop(): void;
}

export interface SpeechProgress {
  /** @int */
  characters: number;
}

declare module '@mnwui/bridge' {
  interface NativeModules {
    speech: SpeechModule;
  }
  interface NativeEvents {
    'speech.progress': SpeechProgress;
  }
}
```

書けるものは次のとおりです。

- メソッドの引数は1つまでです。引数、結果、イベントの中身は、名前を付けた `interface` にします。結果がないときは `void` です。
- 値の型は `string`、`number`、`boolean`、`Json`、`Record<string, Json>`、同じファイルの `interface` と文字列のユニオン、`@mnwui/bridge` の型、そしてそれらの配列です。`Json` の配列と配列の配列は使えないので、`Json` にします。
- 整数にしたい `number` には `@int` を付けます。
- イベントの名前は、モジュール名、ピリオド、キャメルケースの名前の順です。中身がないときは `@mnwui/bridge` の `EmptyPayload` を使います。
- 契約から使われない型や関数は、同じファイルに書いても生成に影響しません。

## 2. SwiftとKotlinの型を作る

```sh
npm install -D @mnwui/codegen
npx mnwui-codegen src/speech.ts \
  --swift ../ios/App/SpeechContract.swift \
  --kotlin ../android/app/src/main/kotlin/com/example/app/SpeechContract.kt --package com.example.app
```

作られたファイルはコミットします。CIで同じコマンドに `--check` を付けると、契約だけを変えて作り直し忘れたときに失敗します。

## 3. 実装してシェルに渡す

```swift
import AVFoundation
import MNWUI

final class Speech: NSObject, SpeechModule, AVSpeechSynthesizerDelegate {
    private unowned let shell: Shell
    private let synthesizer = AVSpeechSynthesizer()
    private var waiting: CheckedContinuation<Bool, Never>?

    init(shell: Shell) {
        self.shell = shell
        super.init()
        synthesizer.delegate = self
    }

    func speak(_ params: SpeakParams, from screen: ScreenHandle) async throws -> SpeakResult {
        guard waiting == nil else { throw BridgeError(code: "busy", message: "already speaking") }
        let utterance = AVSpeechUtterance(string: params.text)
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * Float(params.rate ?? 1)
        return SpeakResult(finished: await withCheckedContinuation { waiting = $0; synthesizer.speak(utterance) })
    }

    func stop(from screen: ScreenHandle) { synthesizer.stopSpeaking(at: .immediate) }

    private func end(_ finished: Bool) {
        waiting?.resume(returning: finished)
        waiting = nil
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
        Task { @MainActor in shell.send(.speechProgress(SpeechProgress(characters: range.upperBound))) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { Task { @MainActor in end(true) } }
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { Task { @MainActor in end(false) } }
}
```

```swift
configuration.extensions = { shell in [Speech(shell: shell)] }
```

Kotlinも同じ形です。生成された `SpeechModule` を実装し、イベントは `SpeechEvents.progress(...)` で作ります。

```kotlin
class Speech(private val shell: Shell) : SpeechModule {
    override suspend fun speak(params: SpeakParams, screen: ScreenHandle): SpeakResult { /* … */ }
    override suspend fun stop(screen: ScreenHandle) { /* … */ }
}
```

```kotlin
ShellConfiguration(extensions = { shell -> listOf(Speech(shell)) })
```

どちらのOSでも、メソッドはメインスレッドで呼ばれます。時間のかかる処理は別のスレッドに移してください。

## 4. Reactから呼ぶ

```tsx
import { native, supports, useNativeEvent } from '@mnwui/react';

const { finished } = await native.speech.speak({ text: 'こんにちは' });
useNativeEvent('speech.progress', ({ characters }) => setPosition(characters));
```

型は契約のファイルがそのまま使われます。importは要りません。

## 失敗を返す

`BridgeError(code:message:)`(Kotlinは `BridgeException(code, message)`)を投げると、Reactでは `code` を持つ `BridgeError` になります。それ以外の例外の `code` は `native_error` です。型の合わない引数は、実装を呼ぶ前に `bad_params` になります。

## 古いアプリとの組み合わせ

Webバンドルだけを先に更新すると、機能を持たないアプリでも新しい画面が動きます。呼ぶ前に `supports('speech.speak')` で確かめるか、`minShellVersion` でその版への配信を止めます。

メソッドの動きを変えたときは契約に `@version 2` と書き、Webでは `supports('speech.speak', 2)` で見分けます。

## 画面やファイルを扱う

| やること | iOS | Android |
|---|---|---|
| 呼んだ画面へイベントを送る | `shell.send(event, to: screen)` | `shell.send(event, screen)` |
| 全画面へイベントを送る | `shell.send(event)` | `shell.send(event)` |
| 呼んだ画面のViewを使う | `screen.viewController` | `shell.viewOf(screen)` |
| ネイティブの画面を出す | `await shell.present(controller)` | `shell.activity` |
| 画面を出して答えを待つ | `await shell.present(otherwise:)` | `shell.launch(contract, input)` |
| ファイルをWebに渡す | `shell.publishFile(data, extension:)` | `shell.newFile(ext)` に書いて `shell.urlOf(file)` |
| Webから受け取ったURLのファイルを開く | `shell.publishedFile(url)` | `shell.fileOf(url)` |

`present(otherwise:)` は、答えを出さないまま画面が消えたときに `otherwise` を返します。Reactの `await` が終わらなくなることはありません。

```swift
let photo = await shell.present(otherwise: nil) { answer in
    let picker = PhotoPicker()
    let delegate = PhotoDelegate(answer: answer)   // answer.send(photo) で答える
    picker.delegate = delegate
    return (picker, delegate)
}
```

## ブラウザとテスト

ブラウザだけで画面を開くときは、代わりの実装を渡します。アプリの中ではこのファイルは読み込まれません。

```ts
// src/native.browser.ts
import type { ShellHandlers } from '@mnwui/bridge/testing';

export default {
  speech: { speak: ({ text }) => { console.info(text); return { finished: true }; }, stop: () => {} },
} satisfies ShellHandlers;
```

```ts
void startApp({ screens, bundleVersion, browser: () => import('./native.browser') });
```

単体テストでは `installTestShell({ speech: { … } })` に同じ形で渡します。

## SDKの機能を差し替える

`alert` や `share` のようなSDKの機能を自分の実装に替えるときは、`configureModules` を使います。`extensions` にSDKと同じ名前のモジュールを渡すと、起動時に止まります。
