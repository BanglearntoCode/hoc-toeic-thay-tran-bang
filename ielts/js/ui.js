// Tiện ích giao diện dùng chung cho module IELTS. Không tạo biến window, không dùng innerHTML với dữ liệu người dùng.

/** Tạo phần tử: el('div', {class:'x', onclick: fn, 'aria-label': '...'}, con1, con2...) */
export function el(tag, attrs, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (v === true) n.setAttribute(k, '');
    else n.setAttribute(k, String(v));
  }
  append(n, children);
  return n;
}
function append(n, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(n, c);
    else n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const TYPE_LABELS = {
  true_false_not_given: 'True / False / Not Given',
  sentence_completion: 'Sentence completion',
  summary_completion: 'Summary completion',
  note_completion: 'Note completion',
  flowchart_completion: 'Flow-chart completion',
  table_completion: 'Table completion',
  diagram_label: 'Diagram label completion',
  short_answer: 'Short-answer questions',
  // Passage 2 / Passage 3
  matching_information: 'Matching information',
  matching_headings: 'Matching headings',
  matching_features: 'Matching features',
  matching_endings: 'Matching sentence endings',
  multiple_choice: 'Multiple choice',
  choose_two: 'Choose TWO letters',
  yes_no_not_given: 'Yes / No / Not Given',
  summary_word_bank: 'Summary completion (word bank)',
  completion_word_or_number: 'Completion (words/number)',
};
export const typeLabel = (t) => TYPE_LABELS[t] || String(t).replace(/_/g, ' ');

export function fmtClock(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m ? `${m} phút ${String(s).padStart(2, '0')} giây` : `${s} giây`;
}
export const fmtDate = (iso) => { try { return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return ''; } };
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** Chạm nhanh hai lần vào nút của hộp thoại: hộp thoại đóng ở lần đầu, bỏ lần thứ hai để không bấm nhầm thứ nằm phía sau. */
function dropSecondTap(e) {
  if (!e || !e.detail) return;   // bấm bằng bàn phím
  const drop = (x) => { if (!x.target.closest('dialog, .modal') && Math.hypot(x.clientX - e.clientX, x.clientY - e.clientY) < 30) { x.preventDefault(); x.stopPropagation(); } };
  document.addEventListener('click', drop, true);
  setTimeout(() => document.removeEventListener('click', drop, true), 400);
}
/** Hộp thoại dùng <dialog> gốc của trình duyệt. Trả về Promise<string|null> theo nút được bấm. */
export function modal({ title, body, buttons, dismissible = true, className = '' }) {
  return new Promise((resolve) => {
    const dlg = el('dialog', { class: 'ie-modal ' + className, 'aria-labelledby': 'ie-modal-title' });
    const done = (v) => { if (!dlg.open) return; dlg.close(); dlg.remove(); resolve(v); };
    const form = el('div', { class: 'ie-modal-box' },
      el('h2', { id: 'ie-modal-title', class: 'ie-modal-title' }, title),
      el('div', { class: 'ie-modal-body' }, body),
      el('div', { class: 'ie-modal-actions' }, (buttons || [{ label: 'Đóng', value: null }]).map((b) =>
        el('button', { type: 'button', class: 'btn ' + (b.cls || ''), onclick: (e) => { dropSecondTap(e); done(b.value); }, 'data-value': b.value ?? '' }, b.label))));
    dlg.append(form);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (dismissible) done(null); });
    dlg.ieClose = () => done(null);
    document.body.append(dlg);
    dlg.showModal();
    const first = dlg.querySelector('[data-autofocus]') || dlg.querySelector('.ie-modal-actions .btn');
    if (first) first.focus();
  });
}
/** Đóng mọi hộp thoại IELTS đang mở (khi hết giờ bỏ qua bước xác nhận). */
export function closeAllModals() { $$('dialog.ie-modal').forEach((d) => d.ieClose && d.ieClose()); }

let toastTimer = 0;
export function toast(msg) {
  let t = $('.ie-toast');
  if (!t) { t = el('div', { class: 'ie-toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2600);
}

export function errorCard(message, onRetry) {
  return el('div', { class: 'ie-card ie-error', role: 'alert' },
    el('p', { class: 'ie-error-title' }, 'Không tải được dữ liệu'),
    el('p', {}, message),
    onRetry ? el('button', { class: 'btn', type: 'button', onclick: onRetry }, 'Thử lại') : null);
}

export function icon(name) {
  const paths = {
    back: 'M19 12H5M11 6l-6 6 6 6', check: 'M5 12.5l4.5 4.5L19 7.5', flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
    clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0', lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z',
    book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M9 7h6', arrow: 'M5 12h14M13 6l6 6-6 6',
    expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    pause: 'M8 5v14M16 5v14', play: 'M7 5l12 7-12 7z', circle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ie-ico');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', paths[name] || ''); svg.append(p);
  return svg;
}

/** Lấy tham số URL (chỉ dùng để TRA trong danh mục, không bao giờ ghép thành đường dẫn). */
export const param = (k) => new URLSearchParams(location.search).get(k) || '';
