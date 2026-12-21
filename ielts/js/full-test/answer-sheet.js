// ANSWER SHEET dùng chung cho Full Test (Listening 4 Section × 10 câu; Reading 3 Passage sau này).
// Chỉ thể hiện ĐÃ NHẬP / CHƯA NHẬP / ĐÁNH DẤU / ĐANG XEM – không bao giờ tiết lộ đúng sai trước khi nộp.
// Cập nhật bằng update(): chỉ đổi class/aria của các nút (không vẽ lại), nên không ảnh hưởng ô nhập hay audio.
import { el } from '../ui.js';

/**
 * @param {object} o
 *   parts: [{ part:1, label:'Section 1', numbers:[1..10] }]
 *   onPick(number)            bấm một số câu
 *   title                     tiêu đề (mặc định "Answer Sheet")
 *   footer                    phần tử thêm ở cuối (vd nút Nộp bài)
 */
export function createAnswerSheet(o) {
  const btns = new Map();
  const groups = o.parts.map((p) => {
    const nums = p.numbers;
    const head = el('p', { class: 'fs-sheet-part' }, el('span', {}, p.label), el('span', { class: 'fs-sheet-range' }, `${pad(nums[0])}–${pad(nums[nums.length - 1])}`));
    const grid = el('div', { class: 'fs-sheet-grid' }, nums.map((n) => {
      const b = el('button', { type: 'button', class: 'fs-n', 'data-q': n }, pad(n));
      b.addEventListener('click', () => o.onPick && o.onPick(n));
      btns.set(n, b);
      return b;
    }));
    return el('div', { class: 'fs-sheet-group', 'data-part': p.part }, head, grid);
  });
  const counts = el('dl', { class: 'fs-sheet-counts', 'aria-live': 'polite' });
  const root = el('aside', { class: 'fs-sheet', 'aria-label': o.title || 'Answer Sheet' },
    el('div', { class: 'fs-sheet-inner' },
      el('p', { class: 'fs-sheet-title' }, o.title || 'Answer Sheet'),
      el('div', { class: 'fs-sheet-groups' }, groups),
      counts,
      el('ul', { class: 'fs-legend', 'aria-label': 'Chú thích' },
        el('li', {}, el('i', { class: 'is-blank' }), 'Chưa trả lời'),
        el('li', {}, el('i', { class: 'is-answered' }), 'Đã trả lời'),
        o.hasSets ? el('li', {}, el('i', { class: 'is-partial' }), 'Chọn chưa đủ') : null,
        el('li', {}, el('i', { class: 'is-flagged' }), 'Đánh dấu'),
        el('li', {}, el('i', { class: 'is-current' }), 'Đang xem')),
      o.footer || null));

  /**
   * state: { answered:Set<number>, partial:Set<number>, flagged:Set<number>, current:number|null, labelOf?(n)->string }
   */
  function update(state) {
    let answered = 0;
    for (const [n, b] of btns) {
      const a = state.answered.has(n), part = state.partial.has(n), f = state.flagged.has(n), cur = state.current === n;
      if (a) answered++;
      const cls = 'fs-n' + (a ? ' is-answered' : '') + (part ? ' is-partial' : '') + (f ? ' is-flagged' : '') + (cur ? ' is-current' : '');
      if (b.className !== cls) b.className = cls;
      const lab = `Câu ${n}: ${state.labelOf ? state.labelOf(n) : a ? 'đã trả lời' : 'chưa trả lời'}${f ? ', đã đánh dấu' : ''}`;
      if (b.getAttribute('aria-label') !== lab) b.setAttribute('aria-label', lab);
      if (cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
    const total = btns.size;
    counts.replaceChildren(
      el('div', {}, el('dt', {}, 'Đã làm'), el('dd', {}, `${answered}/${total}`)),
      el('div', {}, el('dt', {}, 'Chưa làm'), el('dd', {}, String(total - answered))),
      el('div', {}, el('dt', {}, 'Đánh dấu'), el('dd', {}, String(state.flagged.size))));
  }
  return { el: root, update, button: (n) => btns.get(n) };
}

const pad = (n) => String(n).padStart(2, '0');
