import { List, defineScreen, format, useLocale } from '@mnwui/react';

export default defineScreen({ route: '/language', options: { title: '言語' }, component: Language });

/** Drawn again from the start when the language changes. */
function Language() {
  const { locale, direction, chosen, setLocale } = useLocale();
  return (
    <List>
      <List.Section>
        <List.Row detail={<span id="locale">{`${locale} ${direction} ${chosen ?? 'device'}`}</span>}>useLocale</List.Row>
        <List.Row detail={<span id="date">{format.date(new Date(2026, 11, 26, 14, 30), { dateStyle: 'long', timeStyle: 'short' })}</span>}>format</List.Row>
      </List.Section>
      <List.Section>
        <List.Row onPress={() => void setLocale('ar')}>العربية</List.Row>
        <List.Row onPress={() => void setLocale()}>端末に合わせる</List.Row>
        <List.Row to="/items/1">アイテム 1</List.Row>
      </List.Section>
    </List>
  );
}
