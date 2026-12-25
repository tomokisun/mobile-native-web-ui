import { defineScreen } from '@mnwui/react';

export default defineScreen({ route: '/about', native: 'about', options: { title: 'このアプリについて' }, component: () => <p>web</p> });
