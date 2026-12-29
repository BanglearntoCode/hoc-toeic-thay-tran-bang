// Dữ liệu dùng chung của trang quản lý. Quyền thật nằm ở máy chủ; ở đây chỉ ẩn những gì không dùng được.
import { LMS, all, h, chip } from './ui.js?v=20261229b';
export const S = { me: null, classes: [], students: new Map(), enr: [], ex: new Map(), mods: [], courses: [] };
/** Phần chứa bài chuyên đề Vào 10 đã giao. Bài sinh ra khi giao nên tải lại mỗi lần, và chỉ mở theo nhiệm vụ nên không hiện ở chỗ cấp quyền hay kho bài. */
export const SETS = 'vao10_cd';
export const openMods = () => S.mods.filter((m) => m.id !== SETS);
export const PERM = [['students', 'Thêm, sửa, chuyển học sinh'], ['codes', 'Tạo và thu hồi mã kích hoạt'], ['access', 'Cấu hình khóa học của lớp'], ['assignments', 'Giao bài'], ['submissions', 'Xem bài đã nộp'], ['grade_translation', 'Chấm bài dịch'], ['grade_writing', 'Chữa Writing'], ['return', 'Trả bài'], ['export', 'Xuất Word, Excel'], ['reports', 'Xem báo cáo lớp']];
export const isAdmin = () => S.me.admin;
export const can = (p) => S.me.admin || (S.me.teacher?.permissions || []).includes(p);
export async function loadBase() {
  const [c, st, en, ex, m, co] = await Promise.all([all('classes', '*', undefined, 'name'), all('students', '*', undefined, 'full_name'), all('enrollments', '*'), S.ex.size ? all('exercises', '*', (q) => q.eq('module_id', SETS), 'ord') : all('exercises', '*', undefined, 'ord'), S.mods.length ? null : all('course_modules', '*', undefined, 'ord'), S.courses.length ? null : all('courses', '*', undefined, 'ord')]);
  S.classes = c; S.students = new Map(st.map((s) => [s.id, s])); S.enr = en; ex.forEach((e) => S.ex.set(e.id, e)); if (m) S.mods = m; if (co) S.courses = co;
}
export const cls = (id) => S.classes.find((c) => c.id === id);
export const clsName = (id) => cls(id)?.name || 'Chưa gắn lớp';
export const stu = (id) => S.students.get(id) || { full_name: 'Học sinh', code: '' };
export const exo = (id) => S.ex.get(id) || { title: 'Bài cũ' };
export const modOf = (id) => S.mods.find((m) => m.id === S.ex.get(id)?.module_id)?.title || '';
export const membersOf = (cid) => S.enr.filter((e) => e.class_id === cid && !e.left_at).map((e) => ({ ...e, s: S.students.get(e.student_id) })).filter((e) => e.s).sort((a, b) => a.s.full_name.localeCompare(b.s.full_name, 'vi'));
export const classesOf = (sid) => S.enr.filter((e) => e.student_id === sid && !e.left_at);
export const liveClasses = () => S.classes.filter((c) => c.status === 'active');
export const classOptions = (first) => [...(first ? [['', first]] : []), ...S.classes.filter((c) => c.status !== 'archived').map((c) => [c.id, c.name])];
export const who = (id) => { const s = stu(id); return h('a', { href: '#hoc-sinh/' + id }, s.full_name, ' ', h('span', { class: 'muted small' }, s.code)); };
export const ENR = { pending: ['Chờ kích hoạt', 'warn'], active: ['Đang học', 'ok'], suspended: ['Tạm khóa', 'bad'], ended: ['Đã rời lớp', ''] };
export const enrChip = (e) => e.expires_on && e.expires_on < new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10) && e.status === 'active' ? chip('Hết hạn', 'bad') : chip(...ENR[e.status]);
/** Bộ chọn bài theo khóa, phần rồi từng bài; trả danh sách mã bài theo thứ tự chọn. */
export function exercisePicker(sel = []) {
  const chosen = new Set(sel), out = h('p', { class: 'small', role: 'status' }), paint = () => { out.textContent = chosen.size ? `Đã chọn ${chosen.size} bài: ` + [...chosen].slice(0, 8).map((i) => exo(i).title).join('; ') + (chosen.size > 8 ? '…' : '') : 'Chưa chọn bài nào.'; };
  const mod = (m) => { const xs = [...S.ex.values()].filter((e) => e.module_id === m.id && e.active); if (!xs.length) return null; const box = h('div', {}); return h('details', { ontoggle: (e) => { if (e.currentTarget.open && !box.children.length) box.append(...xs.map((x) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: chosen.has(x.id), onchange: (ev) => { ev.target.checked ? chosen.add(x.id) : chosen.delete(x.id); paint(); } }), x.title))); } }, h('summary', {}, m.title, h('span', { class: 'muted small' }, ` (${xs.length})`)), box); };
  paint(); return { node: h('div', { class: 'stack' }, h('b', {}, 'Bài tập *'), h('div', { class: 'pick' }, S.courses.map((c) => [h('p', { class: 'muted small' }, c.title), openMods().filter((m) => m.course_id === c.id).map(mod)])), out), get: () => [...chosen] };
}
