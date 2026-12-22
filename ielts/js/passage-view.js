// Bài đọc: hiển thị đoạn theo thứ tự với nhãn chữ cái, tô màu/ghi chú của học sinh và lớp "bằng chứng" khi chữa bài.
// Văn bản gốc không bị sửa: highlight lưu theo paragraphId + vị trí ký tự [start, end) trong text của đoạn.
// Mọi nội dung đều chèn bằng textContent, không có HTML do người dùng nhập.
import { el, $, $$, modal } from './ui.js';

const COLORS = [['yellow', 'Vàng'], ['green', 'Xanh lá'], ['blue', 'Xanh dương']];

export class PassageView {
  /**
   * @param {HTMLElement} host
   * @param {object} lesson
   * @param {{highlights:Array, editable:boolean, onChange:Function, colors?:Array, noteColor?:string}} opts
   *   colors / noteColor: tùy chọn (Reading Full Test dùng bảng màu riêng). Không truyền → giữ nguyên như cũ.
   */
  constructor(host, lesson, opts) {
    this.host = host; this.lesson = lesson;
    this.highlights = (opts.highlights || []).filter((h) => lesson.paragraphs.some((p) => p.id === h.pid));
    this.editable = !!opts.editable; this.onChange = opts.onChange || (() => {});
    this.colors = Array.isArray(opts.colors) && opts.colors.length ? opts.colors : COLORS;
    this.noteColor = opts.noteColor || 'yellow';
    this.evidence = null; // {pid, start, end, role}
    this.textById = Object.fromEntries(lesson.paragraphs.map((p) => [p.id, p.text]));
    this.toolbar = null;
    this.render();
    if (this.editable) this.bindSelection();
  }

  render() {
    const art = el('article', { class: 'ie-passage', lang: 'en', 'aria-label': 'Bài đọc' },
      el('h2', { class: 'ie-passage-title' }, this.lesson.title),
      this.lesson.paragraphs.map((p) => el('div', { class: 'ie-para', 'data-pid': p.id },
        // Đoạn không nhãn là phần nối tiếp của mục trước: không sinh thêm chữ cái.
        p.label ? el('span', { class: 'ie-para-label', 'aria-label': 'Đoạn ' + p.label }, p.label) : el('span', { class: 'ie-para-label is-empty', 'aria-hidden': 'true' }),
        el('p', { class: 'ie-para-text', 'data-pid': p.id }))));
    this.host.replaceChildren(art);
    this.lesson.paragraphs.forEach((p) => this.paint(p.id));
    this.renderNotes();
  }

  /** Vẽ lại một đoạn: cắt text thành các khúc theo ranh giới của highlight cá nhân và bằng chứng. */
  paint(pid) {
    const box = this.host.querySelector(`.ie-para-text[data-pid="${CSS.escape(pid)}"]`);
    if (!box) return;
    const text = this.textById[pid];
    const hs = this.highlights.filter((h) => h.pid === pid);
    const ev = this.evidence && this.evidence.pid === pid ? this.evidence : null;
    const cuts = new Set([0, text.length]);
    hs.forEach((h) => { cuts.add(h.start); cuts.add(h.end); });
    if (ev) { cuts.add(ev.start); cuts.add(ev.end); }
    const pts = [...cuts].filter((x) => x >= 0 && x <= text.length).sort((a, b) => a - b);
    const frag = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (a === b) continue;
      const h = hs.find((x) => x.start <= a && x.end >= b);
      const inEv = ev && ev.start <= a && ev.end >= b;
      const t = text.slice(a, b);
      if (!h && !inEv) { frag.push(document.createTextNode(t)); continue; }
      const span = el('span', { 'data-start': a });
      if (h) { span.classList.add('ie-hl', 'ie-hl-' + h.color); span.dataset.hl = h.id; if (h.note) span.classList.add('has-note'); }
      if (inEv) { span.classList.add('ie-ev', ev.role === 'context' ? 'ie-ev-context' : 'ie-ev-proof'); if (a === ev.start) span.dataset.evStart = '1'; }
      span.textContent = t;
      frag.push(span);
      // ghi chú: dấu nhỏ sau khúc cuối của highlight
      if (h && h.note && h.end === b) frag.push(el('button', { type: 'button', class: 'ie-note-mark', 'data-hl': h.id, 'aria-label': 'Xem ghi chú', title: 'Ghi chú' }, '✎'));
    }
    box.replaceChildren(...frag);
  }

  /** Vị trí ký tự trong text của đoạn từ một điểm (node, offset) của DOM. */
  offsetIn(box, node, offset) {
    if (!box.contains(node)) return null;
    let n = 0;
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.parentElement.closest('.ie-note-mark') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    if (node.nodeType !== Node.TEXT_NODE) {
      // điểm nằm giữa các phần tử con: quy về đầu phần tử con thứ offset
      const child = node.childNodes[offset];
      if (!child) return this.textById[box.dataset.pid].length;
      let t; while ((t = walker.nextNode())) { if (child === t || child.contains(t)) return n; n += t.data.length; }
      return n;
    }
    let t; while ((t = walker.nextNode())) { if (t === node) return n + offset; n += t.data.length; }
    return null;
  }

  selectionRange() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const r = sel.getRangeAt(0);
    const sBox = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement)?.closest('.ie-para-text');
    const eBox = (r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentElement)?.closest('.ie-para-text');
    if (!sBox || !this.host.contains(sBox)) return null;
    const box = sBox;
    const start = this.offsetIn(box, r.startContainer, r.startOffset);
    // vùng chọn kéo sang đoạn khác: cắt tại cuối đoạn đầu
    const end = eBox === sBox ? this.offsetIn(box, r.endContainer, r.endOffset) : this.textById[box.dataset.pid].length;
    if (start == null || end == null || end <= start) return null;
    return { pid: box.dataset.pid, start, end, rect: r.getBoundingClientRect() };
  }

  bindSelection() {
    this.toolbar = el('div', { class: 'ie-hl-toolbar', role: 'toolbar', 'aria-label': 'Tô màu đoạn đã chọn', hidden: true },
      this.colors.map(([c, name]) => el('button', { type: 'button', class: 'ie-swatch ie-hl-' + c, 'data-color': c, 'aria-label': 'Tô ' + name, title: 'Tô ' + name })),
      el('button', { type: 'button', class: 'ie-tb-btn', 'data-act': 'note' }, 'Ghi chú'),
      el('button', { type: 'button', class: 'ie-tb-btn', 'data-act': 'clear' }, 'Xóa tô'));
    document.body.append(this.toolbar);
    let pending = null;
    const show = () => {
      const r = this.selectionRange();
      if (!r) { if (!this.toolbar.contains(document.activeElement)) this.hideToolbar(); return; }
      pending = r;
      this.toolbar.hidden = false;
      const tb = this.toolbar.getBoundingClientRect();
      const top = r.rect.top > tb.height + 70 ? r.rect.top - tb.height - 8 : r.rect.bottom + 8;
      const left = Math.min(Math.max(8, r.rect.left + r.rect.width / 2 - tb.width / 2), window.innerWidth - tb.width - 8);
      this.toolbar.style.top = Math.round(top) + 'px'; this.toolbar.style.left = Math.round(left) + 'px';
    };
    let t = 0;
    this._onSel = () => { clearTimeout(t); t = setTimeout(show, 120); };
    document.addEventListener('selectionchange', this._onSel);
    this.toolbar.addEventListener('mousedown', (e) => e.preventDefault()); // giữ vùng chọn khi bấm nút
    this.toolbar.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b || !pending) return;
      const r = pending; pending = null;
      if (b.dataset.color) this.addHighlight(r, b.dataset.color);
      else if (b.dataset.act === 'clear') this.clearRange(r);
      else if (b.dataset.act === 'note') { const h = this.addHighlight(r, this.noteColor); this.hideToolbar(); await this.editNote(h.id); }
      window.getSelection().removeAllRanges();
      this.hideToolbar();
    });
    // bấm vào highlight hoặc dấu ghi chú → sửa ghi chú / xóa
    this.host.addEventListener('click', (e) => {
      const m = e.target.closest('.ie-note-mark, .ie-hl');
      if (!m || !window.getSelection().isCollapsed) return;
      this.editNote(m.dataset.hl);
    });
  }
  hideToolbar() { if (this.toolbar) this.toolbar.hidden = true; }
  destroy() { if (this._onSel) document.removeEventListener('selectionchange', this._onSel); if (this.toolbar) this.toolbar.remove(); }

  /** Thêm highlight; phần chồng lên highlight cũ được thay bằng màu mới. */
  addHighlight(r, color) {
    this.clearRange(r, true);
    const h = { id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), pid: r.pid, start: r.start, end: r.end, color, note: '' };
    this.highlights.push(h);
    this.paint(r.pid); this.renderNotes(); this.onChange(this.highlights);
    return h;
  }
  /** Xóa tô trong vùng [start,end): cắt ngắn hoặc tách highlight cũ, giữ phần nằm ngoài. */
  clearRange(r, silent) {
    const out = [];
    for (const h of this.highlights) {
      if (h.pid !== r.pid || h.end <= r.start || h.start >= r.end) { out.push(h); continue; }
      if (h.start < r.start) out.push({ ...h, end: r.start });
      if (h.end > r.end) out.push({ ...h, id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), start: r.end });
    }
    this.highlights = out;
    if (!silent) { this.paint(r.pid); this.renderNotes(); this.onChange(this.highlights); }
  }
  async editNote(id) {
    const h = this.highlights.find((x) => x.id === id); if (!h) return;
    const ta = el('textarea', { class: 'ie-input', rows: 4, maxlength: 500, id: 'ie-note-text', 'data-autofocus': true });
    ta.value = h.note || '';
    const quote = this.textById[h.pid].slice(h.start, h.end);
    const v = await modal({
      title: 'Ghi chú',
      body: el('div', {}, el('blockquote', { class: 'ie-quote' }, quote.length > 160 ? quote.slice(0, 160) + '…' : quote),
        el('label', { for: 'ie-note-text', class: 'ie-label' }, 'Nội dung ghi chú (chỉ lưu trên máy này)'), ta),
      buttons: this.editable ? [{ label: 'Lưu ghi chú', value: 'save' }, { label: 'Xóa tô và ghi chú', value: 'del', cls: 'btn-ghost' }, { label: 'Đóng', value: null, cls: 'btn-ghost' }]
        : [{ label: 'Đóng', value: null }],
    });
    if (!this.editable) return;
    if (v === 'save') h.note = ta.value.slice(0, 500);
    else if (v === 'del') this.highlights = this.highlights.filter((x) => x.id !== id);
    else return;
    this.paint(h.pid); this.renderNotes(); this.onChange(this.highlights);
  }
  renderNotes() {
    let box = $('.ie-notes', this.host);
    const notes = this.highlights.filter((h) => h.note);
    if (!notes.length) { if (box) box.remove(); return; }
    if (!box) { box = el('section', { class: 'ie-notes', 'aria-label': 'Ghi chú của em' }); this.host.append(box); }
    const label = (pid) => (this.lesson.paragraphs.find((p) => p.id === pid) || {}).label;
    box.replaceChildren(el('h3', {}, 'Ghi chú của em'), el('ul', {}, notes.map((h) => el('li', {},
      el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => this.editNote(h.id) }, 'Đoạn ' + label(h.pid) + ': '),
      el('span', {}, h.note)))));
  }

  /** Tô bằng chứng (lớp riêng, không đụng highlight cá nhân). Trả về false nếu không tìm thấy trích đoạn. */
  showEvidence(ev) {
    const prev = this.evidence && this.evidence.pid;
    this.evidence = null;
    if (prev) this.paint(prev);
    const text = this.textById[ev.paragraphId];
    if (text == null) return false;
    const start = Number.isInteger(ev.start) && text.startsWith(ev.quote, ev.start) ? ev.start : text.indexOf(ev.quote);
    if (start < 0) return false;
    this.evidence = { pid: ev.paragraphId, start, end: start + ev.quote.length, role: ev.role };
    this.paint(ev.paragraphId);
    const target = this.host.querySelector('[data-ev-start]');
    if (target) { target.setAttribute('tabindex', '-1'); target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.focus({ preventScroll: true }); }
    return true;
  }
  clearEvidence() { const p = this.evidence && this.evidence.pid; this.evidence = null; if (p) this.paint(p); }
}
