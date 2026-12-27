# ネイティブの機能

`useNative()` から呼びます。どれもOSの部品がそのまま出て、結果は `await` で受け取れます。

[機能の見本](../../site/samples/src/screens/native.tsx)

ここではWebページが端末の代わりをしているので、触覚は枠の光で、現在地は決まった場所で返します。

## 選んでもらう

<!-- site/samples/src/screens/native.tsx -->
```tsx
  const alert = async () => show(await native.alert({
    title: '下書きを保存しますか？',
    buttons: [{ id: 'discard', title: '保存しない', style: 'destructive' }, { id: 'save', title: '保存' }],
  }));
```

<!-- site/samples/src/screens/native.tsx -->
```tsx
  const actionSheet = async () => show(await native.actionSheet({
    title: '写真',
    items: [{ id: 'camera', title: '写真を撮る' }, { id: 'library', title: 'ライブラリから選ぶ' }],
  }));
```

選んだ項目の `id` が返り、選ばずに閉じると `undefined` です。`menu` は `anchor` に渡した要素のそばに開きます。

日付は `Date` で受け渡します。

<!-- site/samples/src/screens/native.tsx -->
```tsx
  const datePicker = async () => {
    const date = await native.datePicker({ mode: 'date', title: '日付', value: new Date() });
    show(date?.toLocaleDateString('ja-JP'));
  };
```

## 許可の要る機能

カメラ、位置情報、通知は利用者の許可が要ります。`getPosition()` は、まだ聞いていなければ先に許可を求めます。断られると例外になるので、`try` で受けます。

<!-- site/samples/src/screens/native.tsx -->
```tsx
  const position = async () => {
    try {
      const { latitude, longitude } = await native.getPosition();
      show(`${latitude}, ${longitude}`);
    } catch {
      show('許可されていません');
    }
  };
```

前もって状態を知るには `getPermission()`、断られたあとで設定画面に案内するには `openSettings()` を使います。

使う機能に合わせて、iOSは `Info.plist` に用途の説明を、Androidはマニフェストに権限を書きます。必要な項目は[iOS](../public-api.md#ios)と[Android](../public-api.md#android)の節にあります。

## 古いアプリへの配慮

Webだけを先に更新すると、まだ機能のない版のアプリでも新しい画面が動きます。後から増えた機能は、使う前に確かめます。

```tsx
import { supports } from '@mnwui/react';

if (supports('ui.datePicker', 2)) { /* 新しい引数を使う */ }
```

関数の一覧は[公開API](../public-api.md#ネイティブの機能)にあります。
