import { defineScreen, useNavigation, useRoute, useScreenOptions } from '@mnwui/react';
import { server } from '../server.ts';

export default defineScreen({
  route: '/picture',
  presentation: 'modal',
  options: { title: '写真', backgroundColor: '#000000' },
  component: PictureScreen,
});

function PictureScreen() {
  const { query } = useRoute();
  const nav = useNavigation();
  useScreenOptions({ leftButtons: [{ id: 'close', systemIcon: 'xmark', accessibilityLabel: '閉じる', onPress: () => void nav.dismiss() }] });
  return <img className="full-picture" alt="写真" src={server.urlOf({ url: query.get('url')!, width: 0, height: 0 })} />;
}
