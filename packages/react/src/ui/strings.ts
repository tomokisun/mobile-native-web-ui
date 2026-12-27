import { shell } from '@mnwui/bridge';

/**
 * Words only screen readers and native menus say, in the language of the app or, when it declares
 * none, of the device, like the shell's own. Each is a function, so a part brings only its own words.
 */
type Words = Record<'en' | 'ar' | 'de' | 'es' | 'fa' | 'fr' | 'he' | 'hi' | 'id' | 'it' | 'ja' | 'ko' | 'nl' | 'pl' | 'pt' | 'ru' | 'th' | 'tr' | 'uk' | 'vi' | 'zh-Hans' | 'zh-Hant', string>;

function say(words: Words): string {
  const locale = new Intl.Locale(shell().language?.locale ?? navigator.language).maximize();
  const key = locale.language === 'zh' ? `zh-${locale.script}` : locale.language;
  return words[key as keyof Words] ?? words.en;
}

export const decrease = () => say({
  en: 'Decrease', ar: 'تقليل', de: 'Verringern', es: 'Reducir', fa: 'کاهش', fr: 'Diminuer', he: 'הקטנה', hi: 'घटाएँ',
  id: 'Kurangi', it: 'Riduci', ja: '減らす', ko: '줄이기', nl: 'Verlaag', pl: 'Zmniejsz', pt: 'Diminuir', ru: 'Уменьшить',
  th: 'ลด', tr: 'Azalt', uk: 'Зменшити', vi: 'Giảm', 'zh-Hans': '减少', 'zh-Hant': '減少',
});

export const increase = () => say({
  en: 'Increase', ar: 'زيادة', de: 'Erhöhen', es: 'Aumentar', fa: 'افزایش', fr: 'Augmenter', he: 'הגדלה', hi: 'बढ़ाएँ',
  id: 'Tambah', it: 'Aumenta', ja: '増やす', ko: '늘리기', nl: 'Verhoog', pl: 'Zwiększ', pt: 'Aumentar', ru: 'Увеличить',
  th: 'เพิ่ม', tr: 'Artır', uk: 'Збільшити', vi: 'Tăng', 'zh-Hans': '增加', 'zh-Hant': '增加',
});

export const remove = () => say({
  en: 'Remove', ar: 'إزالة', de: 'Entfernen', es: 'Eliminar', fa: 'حذف', fr: 'Supprimer', he: 'הסרה', hi: 'हटाएँ',
  id: 'Hapus', it: 'Rimuovi', ja: '削除', ko: '제거', nl: 'Verwijder', pl: 'Usuń', pt: 'Remover', ru: 'Удалить',
  th: 'ลบ', tr: 'Kaldır', uk: 'Вилучити', vi: 'Xóa', 'zh-Hans': '移除', 'zh-Hant': '移除',
});

export const reorder = () => say({
  en: 'Reorder', ar: 'إعادة الترتيب', de: 'Neu anordnen', es: 'Reordenar', fa: 'تغییر ترتیب', fr: 'Réorganiser', he: 'שינוי הסדר', hi: 'क्रम बदलें',
  id: 'Susun ulang', it: 'Riordina', ja: '並べ替え', ko: '순서 변경', nl: 'Wijzig volgorde', pl: 'Zmień kolejność', pt: 'Reordenar', ru: 'Изменить порядок',
  th: 'จัดลำดับใหม่', tr: 'Yeniden sırala', uk: 'Змінити порядок', vi: 'Sắp xếp lại', 'zh-Hans': '重新排序', 'zh-Hant': '重新排序',
});

export const up = () => say({
  en: 'Move up', ar: 'نقل لأعلى', de: 'Nach oben bewegen', es: 'Mover hacia arriba', fa: 'انتقال به بالا', fr: 'Déplacer vers le haut', he: 'העברה למעלה', hi: 'ऊपर ले जाएँ',
  id: 'Pindahkan ke atas', it: 'Sposta su', ja: '上へ移動', ko: '위로 이동', nl: 'Verplaats omhoog', pl: 'Przenieś w górę', pt: 'Mover para cima', ru: 'Переместить вверх',
  th: 'ย้ายขึ้น', tr: 'Yukarı taşı', uk: 'Перемістити вгору', vi: 'Di chuyển lên', 'zh-Hans': '上移', 'zh-Hant': '上移',
});

export const down = () => say({
  en: 'Move down', ar: 'نقل لأسفل', de: 'Nach unten bewegen', es: 'Mover hacia abajo', fa: 'انتقال به پایین', fr: 'Déplacer vers le bas', he: 'העברה למטה', hi: 'नीचे ले जाएँ',
  id: 'Pindahkan ke bawah', it: 'Sposta giù', ja: '下へ移動', ko: '아래로 이동', nl: 'Verplaats omlaag', pl: 'Przenieś w dół', pt: 'Mover para baixo', ru: 'Переместить вниз',
  th: 'ย้ายลง', tr: 'Aşağı taşı', uk: 'Перемістити вниз', vi: 'Di chuyển xuống', 'zh-Hans': '下移', 'zh-Hant': '下移',
});

export const top = () => say({
  en: 'Move to top', ar: 'نقل إلى البداية', de: 'Ganz nach oben bewegen', es: 'Mover al principio', fa: 'انتقال به ابتدا', fr: 'Déplacer au début', he: 'העברה להתחלה', hi: 'सबसे ऊपर ले जाएँ',
  id: 'Pindahkan ke paling atas', it: 'Sposta all’inizio', ja: '先頭へ移動', ko: '맨 위로 이동', nl: 'Verplaats naar begin', pl: 'Przenieś na początek', pt: 'Mover para o início', ru: 'Переместить в начало',
  th: 'ย้ายไปบนสุด', tr: 'En üste taşı', uk: 'Перемістити на початок', vi: 'Di chuyển lên đầu', 'zh-Hans': '移到最前', 'zh-Hant': '移到最前',
});

export const bottom = () => say({
  en: 'Move to bottom', ar: 'نقل إلى النهاية', de: 'Ganz nach unten bewegen', es: 'Mover al final', fa: 'انتقال به انتها', fr: 'Déplacer à la fin', he: 'העברה לסוף', hi: 'सबसे नीचे ले जाएँ',
  id: 'Pindahkan ke paling bawah', it: 'Sposta alla fine', ja: '末尾へ移動', ko: '맨 아래로 이동', nl: 'Verplaats naar einde', pl: 'Przenieś na koniec', pt: 'Mover para o fim', ru: 'Переместить в конец',
  th: 'ย้ายไปล่างสุด', tr: 'En alta taşı', uk: 'Перемістити в кінець', vi: 'Di chuyển xuống cuối', 'zh-Hans': '移到最后', 'zh-Hant': '移到最後',
});

export const moved = (position: number, count: number) => say({
  en: 'Moved to {position} of {count}', ar: 'تم النقل إلى الموضع {position} من {count}', de: 'Auf Position {position} von {count} bewegt', es: 'Movido a la posición {position} de {count}',
  fa: 'به جایگاه {position} از {count} منتقل شد', fr: 'Déplacé en position {position} sur {count}', he: 'הועבר למקום {position} מתוך {count}', hi: '{count} में से {position} स्थान पर ले जाया गया',
  id: 'Dipindahkan ke posisi {position} dari {count}', it: 'Spostato in posizione {position} di {count}', ja: '{count}件中{position}番目に移動しました', ko: '{count}개 중 {position}번째로 이동함',
  nl: 'Verplaatst naar positie {position} van {count}', pl: 'Przeniesiono na pozycję {position} z {count}', pt: 'Movido para a posição {position} de {count}', ru: 'Перемещено на позицию {position} из {count}',
  th: 'ย้ายไปลำดับที่ {position} จาก {count}', tr: '{count} öğe içinde {position}. sıraya taşındı', uk: 'Переміщено на позицію {position} з {count}', vi: 'Đã chuyển đến vị trí {position} trên {count}',
  'zh-Hans': '已移到第 {position} 项，共 {count} 项', 'zh-Hant': '已移到第 {position} 項，共 {count} 項',
}).replace('{position}', String(position)).replace('{count}', String(count));
