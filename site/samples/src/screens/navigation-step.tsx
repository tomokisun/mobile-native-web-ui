import { List, defineScreen, useNavigation, useRoute, useScreenOptions } from '@mnwui/react';

export default defineScreen({
  route: '/navigation/steps/:n',
  component: Step,
});

function Step() {
  const nav = useNavigation();
  const { params } = useRoute<{ n: string }>();
  const n = Number(params.n);
  useScreenOptions({ title: `${n}枚目` });
  return (
    <List>
      <List.Section>
        <List.Row to={`/navigation/steps/${n + 1}`}>次へ</List.Row>
        <List.Row onPress={() => void nav.replace(`/navigation/steps/${n + 1}`)}>この画面を差し替える</List.Row>
        <List.Row onPress={() => void nav.pop()}>戻る</List.Row>
        <List.Row onPress={() => void nav.popToRoot()}>最初の画面まで戻る</List.Row>
        <List.Row onPress={() => void nav.dismiss()}>モーダルを閉じる</List.Row>
      </List.Section>
    </List>
  );
}
