// Bài đọc: hiển thị đoạn theo thứ tự với nhãn chữ cái và lớp "bằng chứng" khi chữa bài.
// Văn bản gốc không bị sửa. Highlight và ghi chú của học sinh do annotations/annotation-engine.js vẽ thêm lên trên:
// mỗi đoạn mang data-an="p:<paragraphId>", vị trí tính trên nguyên văn của đoạn.
import { el } from './ui.js';

export class PassageView {
  /**
   * @param {HTMLElement} host
   * @param {object} lesson
   * @param {{onPaint?:(node:HTMLElement)=>void}} opts  onPaint: gọi sau khi một đoạn được vẽ lại, để tô lại phần của học sinh
   */
  constructor(host, lesson, opts = {}) {
    this.host = host; this.lesson = lesson;
    this.onPaint = opts.onPaint || (() => {});
    this.evidence = null; // {pid, start, end, role}
    this.textById = Object.fromEntries(lesson.paragraphs.map((p) => [p.id, p.text]));
    this.render();
  }

  render() {
    const art = el('article', { class: 'ie-passage', lang: 'en', 'aria-label': 'Bài đọc' },
      el('h2', { class: 'ie-passage-title', 'data-an': 'title', 'data-an-l': 'Tiêu đề bài đọc' }, this.lesson.title),
      this.lesson.paragraphs.map((p) => el('div', { class: 'ie-para', 'data-pid': p.id },
        // Đoạn không nhãn là phần nối tiếp của mục trước: không sinh thêm chữ cái.
        p.label ? el('span', { class: 'ie-para-label', 'aria-label': 'Đoạn ' + p.label }, p.label) : el('span', { class: 'ie-para-label is-empty', 'aria-hidden': 'true' }),
        el('p', { class: 'ie-para-text', 'data-pid': p.id, 'data-an': 'p:' + p.id, 'data-an-raw': '', 'data-an-l': paragraphLabel(this.lesson, p.id) }))));
    this.host.replaceChildren(art);
    this.lesson.paragraphs.forEach((p) => this.paint(p.id));
  }

  /** Vẽ lại một đoạn: cắt text thành các khúc theo ranh giới của bằng chứng. */
  paint(pid) {
    const box = this.host.querySelector(`.ie-para-text[data-pid="${CSS.escape(pid)}"]`);
    if (!box) return;
    const text = this.textById[pid];
    const ev = this.evidence && this.evidence.pid === pid ? this.evidence : null;
    if (!ev) box.replaceChildren(document.createTextNode(text));
    else {
      const span = el('span', { class: 'ie-ev ' + (ev.role === 'context' ? 'ie-ev-context' : 'ie-ev-proof'), 'data-ev-start': '1' }, text.slice(ev.start, ev.end));
      box.replaceChildren(...[text.slice(0, ev.start), span, text.slice(ev.end)].filter((x) => x !== ''));
    }
    this.onPaint(box);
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

/** Tên gọi của một đoạn trong danh sách ghi chú: "Đoạn D"; đoạn nối tiếp không nhãn thuộc về đoạn có nhãn đứng trước. */
export function paragraphLabel(lesson, pid) {
  let label = '';
  for (const [i, p] of lesson.paragraphs.entries()) {
    if (p.label) label = 'Đoạn ' + p.label;
    if (p.id === pid) return label || `Đoạn thứ ${i + 1}`;
  }
  return '';
}
