// Bộ lọc trên bảng câu hỏi khi làm bài: Tất cả / Chưa làm / Đánh dấu + nút nhảy tới câu chưa làm tiếp theo.
// Chỉ ẩn hiện bằng CSS (data-filter trên bảng), không vẽ lại nút số và không đụng tới bài làm hay audio.
import { el } from '../../js/ui.js';

const KINDS = [['all', 'Tất cả'], ['todo', 'Chưa làm'], ['flag', 'Đánh dấu']];

/**
 * @param {object} o { sheet: phần tử chứa các nút số, numbers, goTo(n) }
 * @returns {{ el, update({ answered:Set, flagged:Set, current:number|null }) }}
 */
export function createAnswerFilter({ sheet, numbers, goTo }) {
  let todo = [], cur = null;
  const pick = (id) => { sheet.dataset.filter = id; for (const [k, b] of btns) b.setAttribute('aria-pressed', String(k === id)); };
  const btns = new Map(KINDS.map(([id, label]) => [id, el('button', { type: 'button', class: 'af-btn', 'data-f': id, onclick: () => pick(id) }, label)]));
  const next = el('button', { type: 'button', class: 'btn btn-sm btn-outline af-next', onclick: () => {
    const i = cur == null ? -1 : numbers.indexOf(cur);
    const n = todo.find((x) => numbers.indexOf(x) > i) ?? todo[0];
    if (n != null) goTo(n);
  } }, 'Đến câu chưa làm');
  pick('all');
  return {
    el: el('div', { class: 'af' }, el('div', { class: 'af-row', role: 'group', 'aria-label': 'Lọc câu' }, [...btns.values()]), next),
    update({ answered, flagged, current }) {
      todo = numbers.filter((n) => !answered.has(n)); cur = current;
      btns.get('flag').disabled = !flagged.size;
      next.disabled = !todo.length;
      if (!flagged.size && sheet.dataset.filter === 'flag') pick('all');
    },
  };
}
