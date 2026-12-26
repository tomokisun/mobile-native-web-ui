import { mnwui, type MnwuiFixtures } from '@mnwui/testing/playwright';
import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';
export const test = base.extend<MnwuiFixtures>(mnwui);
