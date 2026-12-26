import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { color, detailRows, detailText, homeRows, longRows } from '../content/content';

const Stack = createNativeStackNavigator();

const Band = ({ color }: { color: string }) => <View style={{ height: 40, backgroundColor: color }} />;

function Row({ mark, title, subtitle, to }: { mark: string; title: string; subtitle: string; to: string }) {
  const navigation = useNavigation<any>();
  return (
    <Pressable style={styles.row} android_ripple={{ color: '#0002' }} onPress={() => navigation.navigate(to)}>
      <View style={{ width: 40, height: 40, backgroundColor: mark }} />
      <View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

const Home = () => (
  <ScrollView style={styles.page} contentInsetAdjustmentBehavior="automatic">
    <Band color={color.home} />
    <Row mark={color.toDetail} title="詳細" subtitle="補足の文" to="Detail" />
    <Row mark={color.toLong} title="長い一覧" subtitle="補足の文" to="Long" />
    {homeRows.map((row) => <Row key={row.id} mark="#ccc" title={row.title} subtitle={row.subtitle} to="Detail" />)}
  </ScrollView>
);

const Detail = () => (
  <ScrollView style={styles.page}>
    <Band color={color.opened} />
    <Text style={styles.text}>{detailText}</Text>
    {detailRows.map((row) => (
      <View key={row.id} style={styles.detail}>
        <Text style={styles.title}>{row.title}</Text>
        <Text style={styles.subtitle}>{row.value}</Text>
      </View>
    ))}
  </ScrollView>
);

const ROW_HEIGHT = 64;
const HEADER_HEIGHT = 40;

const Long = () => (
  <FlatList
    style={styles.page}
    data={longRows}
    keyExtractor={(row) => String(row.id)}
    getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: HEADER_HEIGHT + ROW_HEIGHT * index, index })}
    ListHeaderComponent={<Band color={color.opened} />}
    renderItem={({ item }) => <Row mark={color.avatar} title={item.title} subtitle={item.subtitle} to="Detail" />}
  />
);

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Home" component={Home} options={{ title: 'ホーム' }} />
        <Stack.Screen name="Detail" component={Detail} options={{ title: '詳細' }} />
        <Stack.Screen name="Long" component={Long} options={{ title: '長い一覧' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#fff' },
  row: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16 },
  detail: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  title: { fontSize: 16, color: '#1d1b20' },
  subtitle: { fontSize: 14, color: '#49454f' },
  text: { margin: 16, fontSize: 16, color: '#1d1b20' },
});
