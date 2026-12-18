// Điểm nối nhẹ cho các trang Reading/IELTS (tải động, lỗi thì trang Reading bỏ qua và chạy như cũ).
import * as D from './data.js';
import * as DB from './db.js';
import { isDue } from './logic.js';

/** Tập lessonId có bộ từ vựng (theo manifest). */
export async function vocabLessonIds() {
  const idx = await D.loadIndex();
  return new Set(idx.lessons.map((l) => l.lessonId));
}
/** Số thẻ đến hạn của một hồ sơ. */
export async function dueCount(profileId) {
  const cards = await DB.cardsOf(profileId);
  let n = 0; const now = Date.now();
  for (const c of cards.values()) if (isDue(c, now)) n++;
  return n;
}
export const vocabHref = (lessonId, mode, extra = '') => 'vocab.html?' + (lessonId ? 'l=' + encodeURIComponent(lessonId) : '') + (mode ? (lessonId ? '&' : '') + 'mode=' + mode : '') + extra;
