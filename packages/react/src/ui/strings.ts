/** Words only screen readers and native menus say. They follow the device's language, like the shell's own. */
const ja = { decrease: '減らす', increase: '増やす', remove: '削除' };
const en: typeof ja = { decrease: 'Decrease', increase: 'Increase', remove: 'Remove' };

export const strings = (): typeof ja => (navigator.language.startsWith('ja') ? ja : en);
