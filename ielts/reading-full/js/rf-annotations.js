// Nối Highlight & Ghi chú dùng chung (ielts/js/annotations) với Reading Full Test: 3 Passage là 3 phần riêng, cùng một lượt làm.
import { storedItems } from '../../js/annotations/annotation-engine.js?v=20261222h';
import { legacyItems, questionNumbers } from '../../js/annotations/annotation-reading.js?v=20261222h';

/** x: bản nháp hoặc kết quả của lượt làm. */
export const annMeta = (x) => ({ skill: 'reading-full', learner: x.studentId, cls: x.classCode || '', mode: x.mode, book: x.book, test: x.fullTestId, part: null, attemptId: x.attemptId });
/** Highlight của lượt làm trước khi có module này (highlights: {1: [...], 2: [...], 3: [...]}). */
export const legacyOf = (x, items) => () => items.flatMap((it) => legacyItems(it.lesson, it.passage, (x.highlights || {})[it.passage]));
export const annOptions = (x, items, extra) => ({
  meta: annMeta(x), legacy: legacyOf(x, items), partWord: 'Passage',
  parts: items.map((it) => ({ id: String(it.passage), label: `Passage ${it.passage}`, questions: questionNumbers(it.view) })),
  topSel: '.rf-top, .rf-pbar, .rf-mtabs', ...extra,
});
/** Danh sách ghi chú của một lượt đã nộp (trang tổng quan). */
export const notesOfAttempt = (a, items) => storedItems(annMeta(a), { fallback: a.annotations, legacy: legacyOf(a, items) }).filter((i) => i.kind !== 'hl');
