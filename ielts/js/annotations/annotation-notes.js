// Ô viết ghi chú cạnh phần chữ đã chọn và bảng "Ghi chú của tôi". Nội dung học sinh gõ chỉ đi qua textContent / value.
import { el } from '../ui.js';
import { svg } from './annotation-utils.js?v=20261222h';
import { isSmall, placeNear } from './annotation-toolbar.js?v=20261222h';

const MAX = 2000;

/**
 * Khung soạn ghi chú dùng chung cho ghi chú theo đoạn chữ, sửa trong bảng và ghi chú nhanh.
 * onSave(text), onCancel(), onType(text). Ctrl+Enter lưu, Enter xuống dòng.
 */
export function noteForm({ value = '', label, onSave, onCancel, onType, extra = null, saveLabel = 'Lưu ghi chú' }) {
  const ta = el('textarea', { class: 'an-ta', rows: 4, maxlength: MAX, 'aria-label': label, placeholder: 'Viết ghi chú của em…' });
  ta.value = value;
  const save = el('button', { type: 'button', class: 'an-pri', onclick: () => submit() }, saveLabel);
  const ask = el('div', { class: 'an-ask', role: 'alert', hidden: true }, el('span', {}, 'Ghi chú này chưa lưu.'),
    el('button', { type: 'button', class: 'an-sec', onclick: () => { ask.hidden = true; ta.focus(); } }, 'Viết tiếp'),
    el('button', { type: 'button', class: 'an-sec', onclick: () => onCancel() }, 'Bỏ ghi chú'));
  const sync = () => { save.disabled = !ta.value.trim(); };
  const submit = () => { if (ta.value.trim()) onSave(ta.value.trim()); };
  let composing = false;
  ta.addEventListener('compositionstart', () => { composing = true; });
  ta.addEventListener('compositionend', () => { composing = false; });
  ta.addEventListener('input', () => { sync(); ask.hidden = true; onType(ta.value); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !composing && !e.isComposing) { e.preventDefault(); submit(); } });
  sync();
  return {
    el: el('div', { class: 'an-form' }, ta, extra, ask, el('div', { class: 'an-form-act' }, el('button', { type: 'button', class: 'an-sec', onclick: () => onCancel() }, 'Hủy'), save)),
    focus: () => { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); },
    get text() { return ta.value; },
    get dirty() { return ta.value.trim() !== value.trim() && !!ta.value.trim(); },
    /** Esc: chưa gõ gì mới thì đóng, đã gõ thì hỏi ngay trong khung. */
    escape() { if (composing) return; if (this.dirty && ask.hidden) { ask.hidden = false; ask.querySelector('button').focus(); } else if (this.dirty) { ask.hidden = true; ta.focus(); } else onCancel(); },
  };
}

export class NotePopup {
  constructor() {
    this.el = el('div', { class: 'an-ui an-pop', role: 'dialog', 'aria-label': 'Ghi chú', lang: 'vi', hidden: true });
    this.form = null;
    document.body.append(this.el);
  }
  get open() { return !this.el.hidden; }
  /** onDelete: có khi sửa ghi chú cũ; readOnly: chỉ xem (sau khi nộp). */
  show({ quote, value, onSave, onCancel, onType, onDelete, readOnly }) {
    this.form = readOnly ? null : noteForm({ value, label: 'Nội dung ghi chú', onSave, onCancel, onType });
    this.el.replaceChildren(
      el('div', { class: 'an-pop-head' }, el('strong', {}, 'GHI CHÚ'),
        onDelete ? el('button', { type: 'button', class: 'an-btn', 'aria-label': 'Xóa ghi chú', title: 'Xóa ghi chú', onclick: onDelete }, svg('trash')) : null,
        el('button', { type: 'button', class: 'an-btn an-x', 'aria-label': 'Đóng ghi chú', title: 'Đóng', onclick: () => (this.form ? this.form.escape() : onCancel()) }, svg('close'))),
      el('blockquote', { class: 'an-quote' }, quote.length > 180 ? quote.slice(0, 180) + '…' : quote),
      readOnly ? el('p', { class: 'an-note-text' }, value) : this.form.el);
    this.el.hidden = false;
  }
  place(rects, frame, anchor) {
    const small = isSmall();
    this.el.classList.toggle('is-dock', small);
    if (small) {
      this.el.style.left = frame.left + 'px'; this.el.style.top = 'auto';
      this.el.style.bottom = Math.max(0, document.documentElement.clientHeight - frame.vbottom) + 'px';
      return true;
    }
    return placeNear(this.el, rects, frame, anchor);
  }
  hide() { this.el.hidden = true; this.el.replaceChildren(); this.form = null; }
  destroy() { this.el.remove(); }
}

/**
 * Bảng ghi chú: ngăn kéo bên phải trên máy tính, tấm trượt từ dưới trên điện thoại. Nổi trên trang, không đẩy bố cục.
 * api: {items(), parts, partWord, current(), readOnly, questions(part), goTo, save, remove, addQuick, setQuick, quick(), typing, clear, countHl, close}
 */
export class NotesPanel {
  constructor(api) {
    this.api = api; this.filter = 'all'; this.form = null; this.editing = null; this.adding = false;
    this.list = el('div', { class: 'an-list' });
    this.chips = el('div', { class: 'an-chips', role: 'group', 'aria-label': 'Lọc ghi chú' });
    this.quickHost = el('div', { class: 'an-quick' });
    this.foot = el('div', { class: 'an-foot' });
    this.el = el('aside', { class: 'an-ui an-panel', role: 'dialog', 'aria-label': 'Ghi chú của tôi', lang: 'vi', tabindex: -1, hidden: true },
      el('div', { class: 'an-panel-head' }, el('strong', {}, 'GHI CHÚ CỦA TÔI'),
        el('button', { type: 'button', class: 'an-btn an-x', 'aria-label': 'Đóng bảng ghi chú', title: 'Đóng', onclick: () => api.close() }, svg('close'))),
      this.chips, el('div', { class: 'an-panel-body' }, this.quickHost, this.list), this.foot);
    document.body.append(this.el);
  }
  get open() { return !this.el.hidden; }
  show() { this.el.hidden = false; this.adding = !this.api.readOnly && !!this.api.quick(); this.render(); this.el.focus({ preventScroll: true }); }
  hide() { this.el.hidden = true; this.form = null; this.editing = null; this.adding = false; }
  place(frame) {
    const small = isSmall() && window.innerWidth <= 640;
    this.el.classList.toggle('is-sheet', small);
    this.el.style.top = small ? 'auto' : frame.top + 'px';
    this.el.style.bottom = Math.max(0, document.documentElement.clientHeight - (small ? frame.vbottom : frame.bottom)) + 'px';
  }
  where(i) {
    const a = this.api;
    const p = a.parts.find((x) => x.id === i.part);
    if (i.kind !== 'quick') return [p && p.label, i.label].filter(Boolean).join(' · ');
    return [p ? p.label : 'Cả đề', i.q ? 'Câu ' + i.q : null, 'Ghi chú nhanh'].filter(Boolean).join(' · ');
  }
  render() {
    if (!this.open) return;
    const a = this.api, all = a.items().filter((i) => i.kind !== 'hl');
    const multi = a.parts.length > 1;
    if (!multi && this.filter === 'here') this.filter = 'all';
    const FILTERS = [['all', 'Tất cả', () => true], multi ? ['here', a.partWord + ' hiện tại', (i) => i.part === a.current()] : null,
      ['q', 'Ghi chú theo câu hỏi', (i) => !!i.q], ['quick', 'Ghi chú nhanh', (i) => i.kind === 'quick']].filter(Boolean);
    this.chips.replaceChildren(...FILTERS.map(([k, name, fn]) => el('button', { type: 'button', class: 'an-chip' + (k === this.filter ? ' is-on' : ''), 'aria-pressed': String(k === this.filter), 'data-filter': k,
      onclick: () => { this.filter = k; this.render(); } }, `${name} (${all.filter(fn).length})`)));
    if (!this.form) this.renderQuick();
    const order = (i) => a.parts.findIndex((p) => p.id === i.part);
    const shown = all.filter(FILTERS.find((f) => f[0] === this.filter)[2]).sort((x, y) => order(x) - order(y) || x.createdAt.localeCompare(y.createdAt));
    if (!this.editing || !shown.some((i) => i.id === this.editing)) {
      if (this.editing) { this.editing = null; this.form = null; }
      this.list.replaceChildren(...(shown.length ? shown.map((i) => this.row(i)) : [el('p', { class: 'an-empty' }, all.length ? 'Không có ghi chú nào trong mục này.' : a.readOnly ? 'Lượt làm này không có ghi chú.' : 'Chưa có ghi chú. Bôi đen một đoạn chữ rồi chọn Ghi chú, hoặc thêm ghi chú nhanh.')]));
    }
    const nHere = a.countHl(a.current()), nAll = a.countHl(null);
    this.foot.hidden = a.readOnly || !nAll;
    const here = a.parts.find((p) => p.id === a.current());
    this.foot.replaceChildren(multi && nHere ? el('button', { type: 'button', class: 'an-sec', 'data-clear': 'part', onclick: () => a.clear(a.current()) }, 'Xóa hết highlight ' + here.label) : '',
      nAll ? el('button', { type: 'button', class: 'an-sec', 'data-clear': 'all', onclick: () => a.clear(null) }, multi ? 'Xóa highlight cả đề' : 'Xóa hết highlight') : '');
  }
  row(i) {
    const a = this.api;
    const act = (label, fn, name) => el('button', { type: 'button', class: 'an-link', 'data-do': name, onclick: fn }, label);
    return el('article', { class: 'an-item', 'data-id': i.id },
      el('p', { class: 'an-item-where' }, this.where(i)),
      i.text ? el('blockquote', { class: 'an-quote' }, i.text.length > 120 ? i.text.slice(0, 120) + '…' : i.text) : null,
      el('p', { class: 'an-note-text' }, i.note),
      el('div', { class: 'an-item-act' }, i.kind === 'quick' && !i.part ? null : act('Đi tới', () => a.goTo(i), 'go'),
        a.readOnly ? null : act('Sửa', () => this.edit(i), 'edit'), a.readOnly ? null : act('Xóa', () => a.remove(i.id), 'del')));
  }
  edit(i) {
    this.api.commit();
    const host = this.list.querySelector(`[data-id="${CSS.escape(i.id)}"]`); if (!host) return;
    this.editing = i.id;
    const end = () => { this.editing = null; this.form = null; this.api.typing(null); this.render(); };
    this.form = noteForm({ value: i.note, label: 'Sửa ghi chú', onType: (t) => this.api.typing({ id: i.id, note: t }), onCancel: end, onSave: (t) => { this.api.save(i.id, t); end(); } });
    host.replaceChildren(el('p', { class: 'an-item-where' }, this.where(i)), this.form.el);
    this.form.focus();
  }
  renderQuick() {
    const a = this.api;
    if (a.readOnly) { this.quickHost.replaceChildren(); return; }
    if (!this.adding) {
      this.quickHost.replaceChildren(el('button', { type: 'button', class: 'an-sec an-add', onclick: () => { a.commit(); this.adding = true; this.renderQuick(); this.quickForm.focus(); } }, svg('plus'), 'Ghi chú nhanh'));
      return;
    }
    if (this.quickHost.querySelector('.an-form')) return;
    const saved = a.quick() || { note: '', part: a.current(), q: null };
    const opts = [];
    const target = el('select', { class: 'an-select', 'aria-label': 'Gắn ghi chú với' });
    const add = (label, part, q) => { opts.push({ part, q }); target.append(el('option', { value: opts.length - 1, selected: saved.part === part && (saved.q || null) === q }, label)); };
    a.parts.forEach((p) => add(p.label, p.id, null));
    if (a.parts.length > 1) add('Cả đề', null, null);
    a.parts.forEach((p) => a.questions(p.id).forEach((n) => add('Câu ' + n, p.id, String(n))));
    const keep = () => a.setQuick(this.quickForm.text.trim() ? { note: this.quickForm.text, ...opts[target.value] } : null);
    target.addEventListener('change', keep);
    const end = () => { this.adding = false; a.setQuick(null); this.quickHost.replaceChildren(); this.render(); };
    this.quickForm = noteForm({ value: saved.note, label: 'Nội dung ghi chú nhanh', onType: keep, onCancel: end, saveLabel: 'Lưu',
      onSave: (t) => { a.addQuick({ note: t, ...opts[target.value] }); end(); }, extra: el('label', { class: 'an-attach' }, 'Gắn với ', target) });
    this.quickHost.replaceChildren(this.quickForm.el);
  }
  destroy() { this.el.remove(); }
}
