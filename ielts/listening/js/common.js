// Tiện ích chung của các trang IELTS Listening.
import { el, errorCard } from '../../js/ui.js';
import { DataError } from './data-loader.js';

/** Đọc tham số URL và chỉ chấp nhận ký tự an toàn (chỉ dùng để TRA trong danh mục). */
export function qp(name) {
  const v = new URLSearchParams(location.search).get(name) || '';
  return /^[A-Za-z0-9-]{1,40}$/.test(v) ? v : '';
}

export const sectionHref = (sid) => 'section.html?s=' + encodeURIComponent(sid);
export const practiceHref = (sid, tid, extra = '') => `practice.html?s=${encodeURIComponent(sid)}&t=${encodeURIComponent(tid)}${extra}`;
export const resultHref = (sid, tid, aid) => `result.html?s=${encodeURIComponent(sid)}&t=${encodeURIComponent(tid)}${aid ? '&a=' + encodeURIComponent(aid) : ''}`;

export const bookLabel = (b) => 'Cambridge IELTS ' + b;
export const testLabel = (t) => `Cambridge ${t.book} · Test ${t.test} · Section ${t.section}`;
export const fmtPct = (x) => (x == null || !Number.isFinite(x) ? '–' : (Math.round(x * 10) / 10).toString().replace('.', ',') + '%');
export const fmtDay = (iso) => { try { return new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return ''; } };
export const fmtDateTime = (iso) => { try { return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return ''; } };

/** Chạy hàm vẽ trang; lỗi dữ liệu → thẻ lỗi có nút Thử lại (không hiển thị số liệu giả). */
export async function guard(root, fn) {
  root.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải…'));
  try { await fn(); }
  catch (e) {
    if (!(e instanceof DataError)) console.error('[IELTS Listening]', e && e.message);
    root.replaceChildren(errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải dữ liệu.', () => guard(root, fn)),
      el('p', { class: 'il-back-links' }, el('a', { href: 'index.html' }, '← Về IELTS Listening')));
  }
}

/** Vòng tròn tiến độ bằng SVG (không cần thư viện). */
export function ring(percent, label, cls = '') {
  const r = 52, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, Number(percent) || 0));
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120'); svg.setAttribute('class', 'il-ring ' + cls); svg.setAttribute('aria-hidden', 'true');
  const mk = (k, attrs) => { const n = document.createElementNS(ns, k); for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v); return n; };
  svg.append(mk('circle', { cx: 60, cy: 60, r, class: 'il-ring-bg' }),
    p > 0 ? mk('circle', { cx: 60, cy: 60, r, class: 'il-ring-fg', 'stroke-dasharray': `${(c * p) / 100} ${c}`, transform: 'rotate(-90 60 60)' }) : document.createComment('0%'));
  return el('div', { class: 'il-ring-wrap' }, svg, el('div', { class: 'il-ring-label' }, label));
}

export function progressBar(value, max, label) {
  const p = max ? Math.round((100 * value) / max) : 0;
  return el('div', { class: 'il-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': value, 'aria-label': label },
    el('span', { class: 'il-progress-fill', style: `width:${p}%` }));
}
