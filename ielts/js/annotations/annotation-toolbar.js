// Thanh công cụ nhỏ cạnh phần chữ đang chọn, và menu khi bấm vào phần đã tô. Chỉ vẽ và báo nút được bấm.
import { el } from '../ui.js';
import { svg, viewBox, scrollBoxOf } from './annotation-utils.js?v=20261222h';

const NAMES = { yellow: 'Vàng', green: 'Xanh lá', blue: 'Xanh dương' };
const hide = (n) => { n.hidden = true; };

/** Phần màn hình được phép đặt công cụ nổi: trừ thanh đầu trang và thanh cuối trang. */
export function frameOf(topSel, bottomSel) {
  const v = viewBox();
  const shown = (s) => (s ? [...document.querySelectorAll(s)].map((n) => n.getBoundingClientRect()).filter((r) => r.height) : []);
  const top = Math.max(v.top, ...shown(topSel).map((r) => r.bottom).filter((y) => y < v.bottom / 2));
  const bottom = Math.min(v.bottom, ...shown(bottomSel).map((r) => r.top).filter((y) => y > v.bottom / 2));
  return { left: v.left, right: v.right, top, bottom };
}
export const isSmall = () => window.matchMedia('(max-width: 640px), (pointer: coarse) and (max-width: 1024px)').matches;

/** Đặt n cạnh các dòng chữ rects: ưu tiên phía trên, thiếu chỗ thì xuống dưới, luôn nằm trong frame. */
export function placeNear(n, rects, frame, anchorEl) {
  const w = n.offsetWidth, h = n.offsetHeight, gap = 8;
  let { top, bottom } = frame;
  const box = anchorEl && scrollBoxOf(anchorEl);
  if (box) { const r = box.getBoundingClientRect(); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
  const seen = rects.filter((r) => r.bottom > top + 2 && r.top < bottom - 2);
  if (!seen.length) return false;
  const first = seen[0], last = seen[seen.length - 1];
  const put = (y, r) => {
    n.style.top = Math.round(y) + 'px'; n.style.bottom = 'auto';
    n.style.left = Math.round(Math.max(frame.left + 8, Math.min(r.left + r.width / 2 - w / 2, frame.right - w - 8))) + 'px';
  };
  const minTop = Math.min(...seen.map((r) => r.top)), maxBottom = Math.max(...seen.map((r) => r.bottom));
  if (minTop - h - gap >= top) put(minTop - h - gap, first);
  else if (maxBottom + h + gap <= frame.bottom) put(maxBottom + gap, last);
  else if (minTop - h - gap >= frame.top) put(minTop - h - gap, first);
  else put(Math.max(frame.top + 4, bottom - h - gap), last);
  return true;
}
/** Điện thoại: gắn sát mép dưới, trên thanh câu hỏi; phần chữ nằm đúng chỗ đó thì chuyển lên trên. */
export function placeDock(n, rects, frame) {
  const h = n.offsetHeight;
  const low = frame.bottom - h - 8;
  const minTop = Math.min(...rects.map((r) => r.top)), maxBottom = Math.max(...rects.map((r) => r.bottom));
  const covers = maxBottom > low - 4 && minTop < frame.bottom;
  n.style.top = Math.round(covers && minTop > frame.top + h + 16 ? frame.top + 8 : low) + 'px';
  n.style.bottom = 'auto';
  n.style.left = Math.round(frame.left + Math.max(8, (frame.right - frame.left - n.offsetWidth) / 2)) + 'px';
}

export class AnnotationToolbar {
  /** onAct(act, color) với act: 'color' | 'note' | 'erase' | 'delete' | 'close' */
  constructor({ colors, onAct }) {
    const btn = (act, label, text, ico, cls = '') => el('button', { type: 'button', class: 'an-btn ' + cls, 'data-act': act, 'aria-label': label, title: label }, svg(ico), text ? el('span', { class: 'an-btn-tx' }, text) : null);
    this.swatches = colors.map((c) => el('button', { type: 'button', class: 'an-sw an-' + c, 'data-act': 'color', 'data-color': c, 'aria-label': 'Tô màu ' + NAMES[c].toLowerCase(), title: 'Tô màu ' + NAMES[c].toLowerCase() }));
    this.note = btn('note', 'Ghi chú cho phần đã chọn', 'Ghi chú', 'note');
    this.erase = btn('erase', 'Tẩy màu phần đã chọn', 'Tẩy màu', 'erase');
    this.del = btn('delete', 'Xóa highlight này', ['Xóa', el('span', { class: 'an-wide' }, ' highlight')], 'trash');
    this.preview = el('p', { class: 'an-preview', hidden: true });
    this.el = el('div', { class: 'an-ui an-toolbar', role: 'toolbar', 'aria-label': 'Công cụ tô màu và ghi chú', lang: 'vi', hidden: true },
      this.preview,
      el('div', { class: 'an-row' }, this.swatches, el('span', { class: 'an-sep', 'aria-hidden': 'true' }), this.note, this.erase, this.del, btn('close', 'Đóng thanh công cụ', '', 'close', 'an-x')));
    this.el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') e.preventDefault(); });
    this.el.addEventListener('mousedown', (e) => e.preventDefault());   // không làm mất vùng chọn
    this.el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) onAct(b.dataset.act, b.dataset.color); });
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const all = [...this.el.querySelectorAll('button')].filter((b) => !b.hidden), i = all.indexOf(document.activeElement);
      e.preventDefault(); all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length].focus();
    });
    document.body.append(this.el);
  }
  get open() { return !this.el.hidden; }
  /** mark: null khi đang chọn chữ; {color, note} khi bấm vào phần đã tô. */
  show(mark) {
    const label = mark && mark.note ? 'Sửa ghi chú' : 'Ghi chú';
    this.note.querySelector('.an-btn-tx').textContent = label;
    this.note.setAttribute('aria-label', label); this.note.title = label;
    this.swatches.forEach((b) => { const on = !!mark && mark.color === b.dataset.color; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    this.erase.hidden = !!mark; this.del.hidden = !(mark && mark.color);
    this.preview.hidden = !(mark && mark.note); this.preview.textContent = mark && mark.note ? mark.note : '';
    this.el.hidden = false;
  }
  hide() { hide(this.el); }
  destroy() { this.el.remove(); }
}
