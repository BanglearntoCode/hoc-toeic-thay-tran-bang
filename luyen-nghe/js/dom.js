// Tiện ích giao diện của khóa Luyện nghe. Mọi nội dung đều gán bằng textContent / thuộc tính, không dùng innerHTML với dữ liệu.

export function el(tag, attrs, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k === 'value' && (tag === 'input' || tag === 'select' || tag === 'textarea')) n.value = v;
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
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const PATHS = {
  play: 'M7 5l12 7-12 7z', pause: 'M8 5v14M16 5v14', back: 'M19 12H5M11 6l-6 6 6 6', arrow: 'M5 12h14M13 6l6 6-6 6',
  rew: 'M11 7L6 12l5 5M18 7l-5 5 5 5', fwd: 'M13 7l5 5-5 5M6 7l5 5-5 5', lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z',
  check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  zoomin: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5M8 11h6M11 8v6', zoomout: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5M8 11h6',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6', retry: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7', book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M9 7h6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', caret: 'M6 9l6 6 6-6', headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z',
};
export function icon(name, cls = 'ln-ico') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', PATHS[name] || ''); svg.append(p);
  return svg;
}

export function mmss(sec) {
  if (!Number.isFinite(Number(sec)) || sec < 0) return '--:--';
  sec = Math.round(Number(sec));
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m ? `${m} phút ${String(s).padStart(2, '0')} giây` : `${s} giây`;
}
export const fmtDate = (iso) => { try { return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return ''; } };
export const fmtScore = (n) => (Math.round(Number(n) * 10) / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** Chạm nhanh hai lần vào nút của hộp thoại: hộp thoại đóng ở lần đầu, bỏ lần thứ hai để không bấm nhầm thứ nằm phía sau. */
function dropSecondTap(e) {
  if (!e || !e.detail) return;   // bấm bằng bàn phím
  const drop = (x) => { if (!x.target.closest('dialog, .modal') && Math.hypot(x.clientX - e.clientX, x.clientY - e.clientY) < 30) { x.preventDefault(); x.stopPropagation(); } };
  document.addEventListener('click', drop, true);
  setTimeout(() => document.removeEventListener('click', drop, true), 400);
}
/** Hộp thoại <dialog>. Trả về Promise với value của nút được bấm (null khi đóng). */
export function modal({ title, body, buttons, className = '' }) {
  return new Promise((resolve) => {
    const dlg = el('dialog', { class: 'ln-modal ' + className, 'aria-labelledby': 'ln-modal-title' });
    const done = (v) => { if (!dlg.open) return; dlg.close(); dlg.remove(); resolve(v); };
    dlg.append(el('div', { class: 'ln-modal-box' },
      el('h2', { id: 'ln-modal-title', class: 'ln-modal-title' }, title),
      el('div', { class: 'ln-modal-body' }, body),
      el('div', { class: 'ln-modal-actions' }, (buttons || [{ label: 'Đóng', value: null }]).map((b) =>
        el('button', { type: 'button', class: 'btn ' + (b.cls || ''), 'data-value': b.value ?? '', onclick: (e) => { dropSecondTap(e); done(b.value); } }, b.label)))));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    dlg.lnClose = done;
    document.body.append(dlg);
    dlg.showModal();
    const first = dlg.querySelector('[data-autofocus]') || dlg.querySelector('.ln-modal-actions .btn');
    if (first) first.focus();
  });
}
export function closeModals() { $$('dialog.ln-modal').forEach((d) => d.lnClose && d.lnClose(null)); }

let toastTimer = 0;
export function toast(msg) {
  let t = $('.ln-toast');
  if (!t) { t = el('div', { class: 'ln-toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 2600);
}

export function errorCard(title, message, onRetry) {
  return el('div', { class: 'ln-card ln-error', role: 'alert' },
    el('p', { class: 'ln-error-title' }, title),
    el('p', {}, message),
    onRetry ? el('button', { class: 'btn', type: 'button', onclick: onRetry }, icon('retry'), ' Thử tải lại') : null);
}

/**
 * Ảnh trang sách / transcript / đáp án: ảnh nhỏ tải lười, bấm để mở trình xem phóng to (zoom +/-).
 * Lỗi tải → nút "Thử tải lại" cho riêng ảnh đó.
 */
export function pageThumb(url, caption) {
  const img = el('img', { src: url, alt: caption, loading: 'lazy', decoding: 'async', class: 'ln-thumb-img' });
  const fail = el('p', { class: 'ln-thumb-fail', hidden: true }, 'Không tải được ảnh. ',
    el('button', { type: 'button', class: 'ln-linkbtn', onclick: () => { fail.hidden = true; img.hidden = false; img.src = url + (url.includes('?') ? '&' : '?') + 'r=' + Date.now(); } }, 'Thử tải lại'));
  img.addEventListener('error', () => { img.hidden = true; fail.hidden = false; });
  const btn = el('button', { type: 'button', class: 'ln-thumb', 'aria-label': 'Phóng to ' + caption, onclick: () => openViewer(url, caption) }, img);
  return el('figure', { class: 'ln-figure' }, btn, fail, el('figcaption', {}, caption, ' · ', el('span', { class: 'ln-muted' }, 'bấm để phóng to')));
}

export function openViewer(url, caption) {
  let scale = 1;
  const img = el('img', { src: url, alt: caption, class: 'ln-viewer-img' });
  const label = el('span', { class: 'ln-viewer-scale', 'aria-live': 'polite' }, '100%');
  const apply = () => { img.style.width = (scale * 100) + '%'; label.textContent = Math.round(scale * 100) + '%'; };
  const zoom = (d) => { scale = Math.min(4, Math.max(0.5, Math.round((scale + d) * 100) / 100)); apply(); };
  const body = el('div', {},
    el('div', { class: 'ln-viewer-tools' },
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => zoom(-0.25), 'aria-label': 'Thu nhỏ' }, icon('zoomout')),
      label,
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => zoom(0.25), 'aria-label': 'Phóng to' }, icon('zoomin')),
      el('a', { href: url, target: '_blank', rel: 'noopener', class: 'ln-linkbtn' }, 'Mở ảnh gốc')),
    el('div', { class: 'ln-viewer-stage' }, img));
  apply();
  return modal({ title: caption, body, className: 'ln-viewer' });
}

/** Lưu/đọc sessionStorage an toàn (trạng thái giao diện: Unit đang mở, vị trí cuộn). */
export function sessGet(k) { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { return null; } }
export function sessSet(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* bỏ qua */ } }
