import { List, RadioGroup, TextField, defineScreen, useNative, useNavigation, useScreenOptions, useScreenState } from '@mnwui/react';
import { useState } from 'react';
import { addReport } from '../api';

export default defineScreen({ route: '/reports/new', presentation: 'modal', options: { title: '新しい日報' }, component: NewReport });

function NewReport() {
  const nav = useNavigation();
  const native = useNative();
  const [site, setSite] = useScreenState('site', '');
  const [body, setBody] = useScreenState('body', '');
  const [weather, setWeather] = useScreenState('weather', 'sunny');
  const [saved, setSaved] = useState(false);
  const discard = async () => (await native.alert({ title: '入力を破棄しますか？', buttons: [{ id: 'keep', title: '編集を続ける', style: 'cancel' }, { id: 'discard', title: '破棄', style: 'destructive' }] })) === 'discard';
  const dirty = !saved && (site !== '' || body !== '');
  const save = async () => { setSaved(true); await addReport.send({ site, body, weather }); await nav.dismiss(site); };
  useScreenOptions({
    leftButtons: [{ id: 'close', title: '閉じる', onPress: async () => { if (!dirty || await discard()) void nav.dismiss(); } }],
    rightButtons: [{ id: 'save', title: '保存', style: 'prominent', disabled: site === '', onPress: save }],
    onBack: dirty ? discard : undefined,
  });
  return (
    <List>
      <List.Section>
        <TextField label="現場" value={site} onChange={setSite} />
        <TextField label="作業内容" value={body} onChange={setBody} multiline />
      </List.Section>
      <List.Section header="天気"><RadioGroup label="天気" value={weather} onChange={setWeather} options={[{ value: 'sunny', label: '晴れ' }, { value: 'rain', label: '雨' }]} /></List.Section>
    </List>
  );
}
