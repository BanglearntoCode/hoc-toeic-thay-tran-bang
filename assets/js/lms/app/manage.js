// Khung trang quản lý cho Admin và giáo viên: kiểm tra phiên, xác thực hai lớp, menu, chuyển trang.
import { LMS, sb, h, btn, session, logout, ROOT, ERR, run } from './ui.js?v=20261222t';
import { S, loadBase, can, isAdmin } from './core.js?v=20261222t';
import * as P from './people.js?v=20261225a';
import * as W from './work.js?v=20261225a';
import * as G from './grade.js?v=20261222t';
import * as V from './hp10.js?v=20261225a';
import * as Y from './system.js?v=20261222t';
const app = document.getElementById('app'), A = isAdmin, any = () => true;
const MENU = [
  ['TỔNG QUAN', [['tong-quan', 'Dashboard', any, W.overview], ['truc-tiep', 'Hoạt động trực tiếp', any, W.live], ['thong-bao', 'Thông báo', any, Y.notices]]],
  ['QUẢN LÝ ĐÀO TẠO', [['lop', 'Lớp học', any, (id, tab) => id ? P.klass(id, tab) : P.classes()], ['giao-vien', 'Giáo viên', A, P.teachers], ['hoc-sinh', 'Học sinh', any, (id) => id ? P.student(id) : P.students()], ['ma-kich-hoat', 'Mã kích hoạt', () => can('codes'), P.codes], ['phan-quyen', 'Khóa học và quyền', () => can('access'), () => P.access()]]],
  ['BÀI TẬP VÀ CHẤM BÀI', [['giao-bai', 'Giao bài tập', any, () => W.assignments()], ['bai-nop', 'Bài đã nộp', () => can('submissions'), () => W.submissions()], ['cham-dich', 'Chấm bài dịch', () => can('grade_translation'), G.translation], ['chua-writing', 'Chữa IELTS Writing', () => can('grade_writing'), G.writing], ['cho-duyet', 'Bài chờ duyệt', () => can('submissions'), () => W.submissions(null, 'wait')], ['kho-dap-an', 'Kho đáp án', () => can('grade_translation'), G.bank]]],
  ['ÔN THI VÀO 10', [['vao10', 'Báo cáo và duyệt đề', () => can('reports'), V.page]]],
  ['BÁO CÁO', [['bang-diem', 'Bảng điểm', () => can('submissions'), () => W.gradebook()], ['bao-cao', 'Báo cáo lớp', () => can('reports'), () => W.report()], ['ca-nhan', 'Báo cáo cá nhân', () => can('reports'), W.personal], ['thong-ke', 'Thống kê lỗi sai', () => can('submissions'), W.stats], ['tai-lieu', 'Kho tài liệu', () => can('export'), W.documents]]],
  ['HỆ THỐNG', [['tro-ly-ai', 'Trợ lý AI', A, Y.ai], ['google-sheets', 'Đồng bộ Google Sheets', A, Y.sheets], ['tu-dong-hoa', 'Tự động hóa', A, Y.automation], ['nhat-ky', 'Nhật ký hoạt động', A, Y.audit], ['cai-dat', 'Cài đặt', A, Y.config], ['trang-thai', 'Trạng thái hệ thống', A, Y.status], ['tai-khoan', 'Tài khoản', any, Y.account]]],
];
const HIDDEN = [['nhap-danh-sach', 'Nhập danh sách học sinh', A, P.importList], ['nhiem-vu', 'Chi tiết nhiệm vụ', any, W.assignment], ['nhap-diem-cu', 'Nhập điểm cũ', A, Y.legacy], ['tai-khoan-dang-nhap', 'Tài khoản đăng nhập', A, Y.accounts]];
const pages = () => [...MENU.flatMap((m) => m[1]), ...HIDDEN];
let turn = 0;
async function draw() {
  const [id, ...args] = location.hash.slice(1).split('/'), page = pages().find((p) => p[0] === id && p[2]()) || pages()[0], mine = ++turn, view = document.getElementById('view');
  document.querySelectorAll('.side a').forEach((a) => a.getAttribute('href') === '#' + page[0] ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); document.querySelector('.side').classList.remove('open');
  document.getElementById('title').textContent = page[1]; document.title = page[1] + ' – Quản lý lớp học'; view.setAttribute('aria-busy', 'true');
  let node; try { node = await page[3](...args.map((x) => { try { return decodeURIComponent(x); } catch { return x; } })); } catch (e) { console.error(e); node = ERR(e); } if (mine !== turn) return;
  view.replaceChildren(node); view.removeAttribute('aria-busy');
}
function shell() {
  const side = h('aside', { class: 'side', id: 'side' }, h('a', { class: 'brand', href: './' }, 'Học TIẾNG ANH cùng thầy Trần Bằng'), h('nav', { 'aria-label': 'Quản lý' }, MENU.map(([t, l]) => { const on = l.filter((p) => p[2]()); return on.length ? [h('h3', {}, t), on.map((p) => h('a', { href: '#' + p[0] }, p[1]))] : null; })));
  app.replaceChildren(h('div', { class: 'shell' }, side, h('div', { class: 'main' }, h('header', { class: 'bar-top' }, h('div', { class: 'row' }, btn('Menu', () => side.classList.toggle('open'), 'sm menu-btn'), h('h1', { id: 'title', style: 'font-size:1.2rem' })), h('div', { class: 'row' }, h('span', { class: 'muted small' }, S.me.teacher && !S.me.admin ? S.me.teacher.name : S.me.name || S.me.email), btn('Đăng xuất', logout, 'sm'))), h('main', { class: 'view', id: 'view' }))));
  document.addEventListener('click', (e) => { if (side.classList.contains('open') && !side.contains(e.target) && !e.target.closest('.menu-btn')) side.classList.remove('open'); });
  let last = ''; addEventListener('hashchange', async () => { const k = location.hash.split('/')[0]; if (k !== last) { last = k; scrollTo(0, 0); } await loadBase().catch(() => {}); draw(); }); addEventListener('lms-draw', () => loadBase().then(draw, draw));
}
async function mfa() {
  const { data } = await sb.auth.mfa.listFactors(), f = (data?.totp || []).find((x) => x.status === 'verified'), i = h('input', { inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', 'aria-label': 'Mã 6 số' });
  app.replaceChildren(h('main', { class: 'gate' }, h('div', { class: 'card' }, h('h1', {}, 'Xác nhận hai lớp'), f ? h('form', { onsubmit: (e) => { e.preventDefault(); run(e.submitter, async () => { const r = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: i.value.trim() }); if (r.error) throw new Error('Mã chưa đúng. Hãy thử mã mới nhất.'); location.reload(); }); } }, h('p', {}, 'Nhập mã 6 số trong ứng dụng xác thực.'), i, h('button', { class: 'btn main' }, 'Tiếp tục')) : h('p', {}, 'Hệ thống bắt buộc xác thực hai lớp nhưng tài khoản này chưa đăng ký. Xem docs/lms/admin-bootstrap.md để khôi phục.'), btn('Đăng xuất', logout))));
}
async function main() {
  if (!window.LMS_CONFIG.ENABLED) return location.replace(ROOT + 'dang-nhap.html');
  S.me = await session(); if (!S.me) return location.replace(ROOT + 'dang-nhap.html'); if (S.me.needs_mfa) return mfa(); if (!LMS.staff) return location.replace(ROOT + 'hoc-tap.html');
  await loadBase(); shell(); await draw();
}
main().catch((e) => { console.error(e); app.replaceChildren(h('div', { class: 'page' }, ERR(e))); });
