import { defineScreen, List } from '@mnwui/react';

export default defineScreen({
  route: '/lab',
  presentation: 'tab-root',
  options: { title: 'ラボ', largeTitle: true },
  component: Lab,
});

const ROWS: [label: string, url: string][] = [
  ['ネイティブ機能', '/lab/native'],
  ['文字とジェスチャー', '/lab/text'],
  ['入力フォーム', '/lab/form'],
  ['ナビバー', '/lab/bar'],
  ['UIキット', '/lab/kit'],
  ['入力の部品', '/lab/kit-inputs'],
  ['行の操作', '/lab/kit-rows'],
  ['ライフサイクル', '/lab/lifecycle'],
  ['ブリッジ', '/lab/bridge'],
  ['遅い画面', '/items/1/reviews?delay=10000'],
  ['お知らせ', '/lab/news'],
  ['ネイティブ画面', '/lab/native-screen'],
  ['存在しない画面', '/missing'],
  ['アカウントへ', '/account'],
  ['タッチの位置', '/lab/touch'],
];

function Lab() {
  return <List>{ROWS.map(([label, url]) => <List.Row key={url} to={url}>{label}</List.Row>)}</List>;
}
