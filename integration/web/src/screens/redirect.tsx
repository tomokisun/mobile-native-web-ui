import { defineScreen, useNavigation, useRoute } from '@mnwui/react';
import { useEffect } from 'react';

/** Leaves as soon as it is drawn, as a screen that needs a login does. */
export default defineScreen({
  route: '/redirect',
  options: { title: '転送' },
  component: () => {
    const nav = useNavigation();
    const then = useRoute().query.get('then');
    useEffect(() => {
      void nav.replace('/items/7');
      if (then) void nav.push(then);
    }, [nav, then]);
    return <p>転送中</p>;
  },
});
