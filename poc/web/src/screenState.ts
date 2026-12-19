/** State the shell stores when a screen goes dormant and hands back on restore. */
export type ScreenState = { scrollY: number; input: string };
export const screenState: ScreenState = { scrollY: 0, input: '' };
