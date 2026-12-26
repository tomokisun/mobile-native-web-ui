import { List, defineScreen, useNavigation } from '@mnwui/react';

export default defineScreen({
  route: '/navigation/color',
  presentation: 'sheet',
  options: { title: '色', sheetDetents: ['medium'], sheetGrabber: true },
  component: Color,
});

const COLORS = [{ name: '青', value: '#007aff' }, { name: '緑', value: '#34c759' }, { name: 'オレンジ', value: '#ff9500' }];

function Color() {
  const nav = useNavigation();
  return (
    <List>
      <List.Section>
        {COLORS.map(({ name, value }) => (
          <List.Row key={value} leading={<span className="dot" style={{ background: value }} />} onPress={() => void nav.dismiss(value)}>{name}</List.Row>
        ))}
      </List.Section>
    </List>
  );
}
