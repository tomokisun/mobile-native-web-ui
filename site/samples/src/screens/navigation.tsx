import { List, defineScreen, useNavigation } from '@mnwui/react';
import { useState } from 'react';

export default defineScreen({
  route: '/navigation',
  options: { title: '画面遷移' },
  component: NavigationSample,
});

function NavigationSample() {
  const nav = useNavigation();
  const [color, setColor] = useState('#007aff');

  const pickColor = async () => {
    const picked = await nav.push<string>('/navigation/color');
    if (picked) setColor(picked);
  };

  return (
    <List>
      <List.Section>
        <List.Row to="/navigation/steps/1">次の画面へ進む</List.Row>
        <List.Row onPress={() => void nav.present('/navigation/steps/1')}>モーダルで開く</List.Row>
        <List.Row onPress={() => void nav.push('/help')}>アプリ内ブラウザで開く</List.Row>
      </List.Section>
      <List.Section>
        <List.Row onPress={pickColor} accessory={<span className="dot" style={{ background: color }} />}>色を選ぶ</List.Row>
      </List.Section>
    </List>
  );
}
