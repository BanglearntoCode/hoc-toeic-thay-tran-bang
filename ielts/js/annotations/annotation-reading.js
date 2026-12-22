// Phần nối giữa Highlight & Ghi chú với dữ liệu bài Reading (dùng cho luyện từng Passage và Full Test).
import { el } from '../ui.js';
import { fromLegacy, sign } from './annotation-engine.js?v=20261222h';
import { paragraphLabel } from '../passage-view.js?v=20261222h';
import { renderGroups } from '../renderers.js?v=20261222h';

/** Highlight kiểu cũ {pid, start, end, color, note} của một Passage → mục mới. */
export const legacyItems = (lesson, part, list) => fromLegacy(list, String(part), (pid) => (lesson.paragraphs.find((p) => p.id === pid) || {}).text, (pid) => paragraphLabel(lesson, pid), sign);
export const questionNumbers = (lesson) => lesson.questionGroups.flatMap((g) => g.questions.map((q) => q.number)).sort((a, b) => a - b);

/** Câu hỏi ứng với một ghi chú: theo số câu, hoặc câu đầu của nhóm nếu ghi chú nằm ở hướng dẫn / danh sách phương án. */
export function questionOf(lesson, item) {
  const all = lesson.questionGroups.flatMap((g) => g.questions.map((q) => ({ g, q })));
  const n = item.q ? Number(String(item.q).split(',')[0]) : null;
  const t = item.ranges && item.ranges[0].t;
  return (all.find((x) => x.q.number === n) || all.find((x) => t && t.startsWith(x.g.id + '/')) || {}).q || null;
}
/**
 * Trong thẻ chữa bài: đề gốc của các câu qs kèm phần học sinh đã tô / ghi chú. Không có gì để hiện → null.
 * Bản này chỉ để xem: ô trả lời bị khóa và không dùng lại id của trang.
 */
export function annotatedQuestion({ ann, part, lesson, g, qs, answers }) {
  const own = (t) => t.startsWith(g.id + '/') || qs.some((q) => t === q.id || t.startsWith(q.id + '/'));
  if (!ann.items().some((i) => i.kind !== 'quick' && i.part === String(part) && i.ranges.some((r) => own(r.t)))) return null;
  const nodes = renderGroups({ ...lesson, questionGroups: [g] }, { answers, flags: {}, locked: true, include: new Set(qs.map((q) => q.id)), onAnswer() {}, onFlag() {} });
  const box = el('div', { class: 'an-sheet' }, nodes);
  box.querySelectorAll('[id],[for],[name],[aria-labelledby]').forEach((n) => ['id', 'for', 'name', 'aria-labelledby'].forEach((a) => n.removeAttribute(a)));
  ann.addRoot(box, { part, temp: true });
  return el('details', { class: 'an-sheet-box', open: true }, el('summary', {}, 'Đề bài với phần em đã tô và ghi chú'), box);
}
