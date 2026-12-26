import { defineScreen, useNavigation, useRoute } from '@mnwui/react';
import { useAtom } from 'jotai';
import { Provider, useDispatch, useSelector } from 'react-redux';
import { counter, redux, themeAtom, useAlone, useCart } from './stores.ts';

export default defineScreen({ route: '/stores/:id', component: () => <Provider store={redux}><Counters /></Provider> });

function Counters() {
  const cart = useCart();
  const alone = useAlone();
  const [theme, setTheme] = useAtom(themeAtom);
  const { counter: { count } } = useSelector((state: { counter: { count: number } }) => state);
  const dispatch = useDispatch();
  const nav = useNavigation();
  const { id } = useRoute().params;
  return <div><h1>screen {id}</h1><button onClick={cart.add}>zustand {cart.count}</button><button onClick={cart.toggleUser}>user {cart.user ?? 'none'}</button>
    <button onClick={() => dispatch(counter.actions.add())}>redux {count}</button><button onClick={() => setTheme(theme + 1)}>jotai {theme}</button>
    <button onClick={alone.add}>alone {alone.count}</button><button onClick={() => void nav.push('/stores/2')}>next</button></div>;
}
