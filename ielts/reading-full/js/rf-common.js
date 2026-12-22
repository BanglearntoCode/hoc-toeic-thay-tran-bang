// Tiện ích nhỏ dùng chung giữa các trang Reading Full Test.
import { typeLabel } from '../../js/ui.js';

/** Bảng màu tô cá nhân của Full Test (vàng nhạt mặc định). Xanh lá dành riêng cho DẪN CHỨNG đáp án khi chữa bài. */
export const HL_COLORS = Object.freeze([['yellow', 'Vàng nhạt'], ['blue', 'Xanh nhạt'], ['pink', 'Hồng nhạt']]);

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
