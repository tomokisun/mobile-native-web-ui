/** What every app shows. The colours are what the driver looks for on the screen (android/driver). */
export const color = {
  home: '#ff0000',
  opened: '#ffff00',
  toDetail: '#ff00ff',
  toLong: '#00ff00',
  avatar: '#00ffff',
};

export const homeRows = Array.from({ length: 28 }, (_, i) => ({ id: i, title: `お知らせ ${i + 1}`, subtitle: `補足の文 ${i + 1}` }));
export const longRows = Array.from({ length: 1000 }, (_, i) => ({ id: i, title: `アイテム ${i + 1}`, subtitle: `補足の文 ${i + 1}` }));
export const detailText = '詳細の本文です。'.repeat(20);
export const detailRows = Array.from({ length: 10 }, (_, i) => ({ id: i, title: `項目 ${i + 1}`, value: `${(i + 1) * 100}円` }));
