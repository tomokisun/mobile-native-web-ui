import { screenStory } from '@mnwui/testing/storybook';
import { loggedIn, shop } from '../test/situations';

export default { title: 'アカウント' };

export const LoggedOut = screenStory('/account', shop);
export const LoggedIn = screenStory('/account', loggedIn);
