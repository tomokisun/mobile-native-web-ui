import { offline, slow, status } from '@mnwui/testing';
import { screenStory } from '@mnwui/testing/storybook';
import { loggedIn, shop } from '../test/situations';

export default { title: '商品の詳細' };

export const Basic = screenStory('/items/2', loggedIn);
export const InCart = screenStory('/items/2', { ...loggedIn, store: { cart: 3 } });
export const NotFound = screenStory('/items/2', { api: { 'GET /items/2': status(404) } });
export const Offline = screenStory('/items/2', { ...loggedIn, api: { ...shop.api, 'POST /cart': offline } });
export const Slow = screenStory('/items/2', { api: { 'GET /items/2': slow(3000, { id: '2', name: 'マグカップ', price: 2400 }) } });
