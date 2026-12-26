import { defineScreen, useNavigation } from '@mnwui/react';
import { useEffect } from 'react';

/** Leaves as soon as it is drawn, as a screen that needs a login does. */
export default defineScreen({
  route: '/redirect',
  options: { title: '転送' },
  component: () => {
    const nav = useNavigation();
    useEffect(() => void nav.replace('/items/7'), [nav]);
    return <p>転送中</p>;
  },
});
