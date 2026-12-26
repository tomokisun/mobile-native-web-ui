import { defineScreen, Link } from '@mnwui/react';
export default defineScreen({ route: '/', presentation: 'tab-root', options: { title: 'Home' }, component: () => <Link to="/plain/7?tab=a#top">plain</Link> });
