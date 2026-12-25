import { List, defineScreen, useNavigation } from '@mnwui/react';

export default defineScreen({
  route: '/pick',
  presentation: 'sheet',
  options: { title: '選択', sheetDetents: ['medium', 'large'] },
  component: () => {
    const nav = useNavigation();
    return <List>{['a', 'b'].map((id) => <List.Row key={id} onPress={() => void nav.dismiss(id)}>{id}</List.Row>)}</List>;
  },
});
