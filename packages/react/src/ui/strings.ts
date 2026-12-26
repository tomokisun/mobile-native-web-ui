/** Words only screen readers and native menus say. They follow the device's language, like the shell's own. */
const ja = {
  decrease: '減らす', increase: '増やす', remove: '削除',
  move: '並べ替え', up: '上へ移動', down: '下へ移動', top: '先頭へ移動', bottom: '末尾へ移動',
  moved: (position: number, count: number) => `${count}件中${position}番目に移動しました`,
};
const en: typeof ja = {
  decrease: 'Decrease', increase: 'Increase', remove: 'Remove',
  move: 'Reorder', up: 'Move up', down: 'Move down', top: 'Move to top', bottom: 'Move to bottom',
  moved: (position, count) => `Moved to ${position} of ${count}`,
};

export const strings = (): typeof ja => (navigator.language.startsWith('ja') ? ja : en);
