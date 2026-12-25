/*
 * "TIẾP TỤC HỌC" Ở TRANG CHỦ – tối đa ba bài đang làm dở gần nhất của đúng người học.
 * Chỉ nạp khi máy có bản nháp (TTBNav.hasDraft()). Chỉ ĐỌC qua assets/js/viec-hoc/nguon.mjs, là lớp đọc của trang Việc học của tôi:
 * không ghi, không chấm, không gửi, không chép bản nháp đi nơi khác. Liên kết mở đúng trang làm bài; trang đó tự khôi phục bản nháp như trước.
 *  - Chưa xác nhận người học trong thẻ này: giữ nguyên lời mời chung, không hiện tên bài.
 *  - Bỏ bài đã nộp (không còn nháp), bài thi thử đã hết giờ và bài không có đường mở lại an toàn.
 */
const T = window.TTBNav, App = window.App, box = document.querySelector('[data-resume]');

async function main() {
  if (!T || !App || !App.loadScript || !box || !T.identityKnown()) return;
  await App.loadScript('assets/js/lesson-store.js?v=20261222q');
  const [N, who] = await Promise.all([import('./viec-hoc/nguon.mjs'), import('./viec-hoc/nguoi-hoc.mjs')]);
  const me = who.confirmed();
  if (!me.length) return;
  const items = (await Promise.all(me.map(N.collect))).flatMap((r) => r.items)
    .filter((x) => x.kind === 'draft' && x.status === 'doing' && x.href)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (!items.length) { box.hidden = true; delete box.dataset.ready; T.setResume(null); return; }
  T.setResume({ href: T.url(items[0].href), title: `${items[0].courseLabel} · ${items[0].title}` });
  const { el, icon } = T;
  const when = (iso) => { const d = new Date(iso); return iso && !isNaN(d) ? d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : ''; };
  const done = (x) => (x.words != null ? `${x.words} từ` : x.answered == null ? '' : x.total ? `Đã làm ${x.answered}/${x.total} câu` : `Đã làm ${x.answered} câu`);
  const bar = (x) => (x.total && x.answered != null ? el('span', { class: 'resume-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.min(100, Math.round((x.answered / x.total) * 100))}%` })) : null);
  box.querySelector('[data-resume-body]').replaceChildren(
    el('ul', { class: 'resume-list' }, items.slice(0, 3).map((x) => el('li', {}, el('a', { class: 'resume-card', href: T.url(x.href) },
      el('small', {}, x.courseLabel + (x.practice ? ' · Luyện lại câu sai' : '')),
      el('strong', {}, x.title),
      bar(x),
      el('span', { class: 'resume-foot' }, el('span', {}, [done(x), when(x.at)].filter(Boolean).join(' · ')), el('b', {}, 'Tiếp tục', icon('arrow'))))))),
    el('p', { class: 'resume-more' }, `Bài của ${[...new Set(me.map((x) => x.name))].join(', ')}. `, el('a', { href: T.url(T.registry.PAGES.study.path) }, 'Xem tất cả hoặc đổi người học')));
  // Khách và giáo viên không thấy bài dở của học sinh dùng chung máy (landing-courses.js cũng ẩn khi đổi tài khoản)
  const role = window.TTBAccount ? window.TTBAccount.state().role : 'off';
  box.dataset.ready = '1'; box.hidden = role !== 'off' && role !== 'student';
}
main().catch((e) => console.warn('[Tiếp tục học]', e));
