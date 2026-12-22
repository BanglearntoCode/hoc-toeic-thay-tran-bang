// Tiện ích nhỏ dùng chung giữa các trang Reading Full Test.
import { typeLabel } from '../../js/ui.js';

/** Tên dạng câu hỏi lấy theo type trong database (dùng đúng nhãn của trang luyện từng Passage). */
export const typeLabelOf = (t) => typeLabel(t);

export function fmtDateTime(iso) {
  if (!iso) return '–';
  try { return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return '–'; }
}
export function fmtMinSec(sec) {
  if (!Number.isFinite(sec)) return '–';
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? `${h} giờ ` : '') + `${m} phút ${String(s).padStart(2, '0')} giây`;
}
export const fmt1 = (x) => (x == null ? '–' : (Math.round(x * 10) / 10).toString().replace('.', ','));
