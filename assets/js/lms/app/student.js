import { LMS, sb, rpc, h, btn, chip, empty, toast, run, dialog, all, dt, day, dur, n1, score, subChip, table, session, logout, account, ROOT, ERR, download } from './ui.js?v=20261225b';
import { writingView, downloadWriting } from './writing.js?v=20261225b';
const app = document.getElementById('app'); let me, D = {};
if (!window.LMS_CONFIG.ENABLED) location.replace(ROOT + 'dang-nhap.html'); else main().catch((e) => { console.error(e); app.replaceChildren(h('div', { class: 'page' }, ERR(e))); });

async function main() {
  me = await session(); if (!me) return location.replace(ROOT + 'dang-nhap.html');
  if (LMS.staff || me.needs_mfa) return location.replace(ROOT + 'quan-ly.html');
  if (!me.student?.active) return activation();
  const ok = me.student.classes.find((c) => c.ok) || me.student.classes[0];
  LMS.identity = { id: 'lms-' + me.student.id, name: me.student.name, className: ok ? ok.name : 'Tự học' }; LMS.claimDevice(me.id);
  await load(); window.addEventListener('hashchange', draw); draw(); offerLegacy();
}
const topbar = () => h('header', { class: 'top' }, h('div', {}, h('a', { class: 'brand', href: './' }, 'Học TIẾNG ANH cùng thầy Trần Bằng'), account()));

// ---------- Kích hoạt ----------
function codeForm(done) {
  const i = h('input', { id: 'code', placeholder: 'TB-XXXX-XXXX-XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 40 }), err = h('p', { class: 'err', role: 'alert' }), b = h('button', { class: 'btn main' }, 'Kích hoạt');
  return h('form', { class: 'stack', onsubmit: async (e) => { e.preventDefault(); err.textContent = ''; if (!i.value.trim()) { err.textContent = 'Em nhập mã thầy gửi nhé.'; return; } b.disabled = true; try { const r = await rpc('activate_code', { p_code: i.value }); if (!r.ok) err.textContent = r.error; else { i.value = ''; done(); } } catch (x) { err.textContent = x.message; } finally { b.disabled = false; } } }, h('label', { class: 'field' }, h('span', {}, 'Mã kích hoạt'), i, h('small', {}, 'Mã chỉ dùng một lần. Không chia sẻ mã cho người khác.')), err, b);
}
/** Nhập mã xong thì vào thẳng danh sách khóa học để học sinh chọn bài. */
function activated() { toast('Kích hoạt thành công.'); setTimeout(() => { history.replaceState(null, '', '#khoa-hoc'); location.reload(); }, 700); }
function activation() {
  const locked = me.status === 'locked' || (me.student && me.student.status !== 'active');
  app.replaceChildren(topbar(), h('main', { class: 'page', style: 'max-width:560px' }, locked ? h('div', { class: 'card stack' }, h('h1', {}, 'Tài khoản đang bị khóa'), h('p', {}, 'Kết quả học của em vẫn được giữ. Em liên hệ thầy để được mở lại.'), h('div', { class: 'row' }, btn('Đăng xuất', logout, 'sm')))
    : h('div', { class: 'card stack' }, h('h1', {}, 'Kích hoạt khóa học'), h('p', {}, 'Em đang đăng nhập bằng ', h('b', {}, me.email || me.name), '. Nhập mã thầy gửi để mở khóa học. Những lần sau em chỉ cần đăng nhập đúng tài khoản này, trên máy nào cũng được.'), codeForm(activated), h('p', { class: 'muted small' }, 'Chưa có mã kích hoạt? Liên hệ giáo viên. Nếu em đăng nhập nhầm tài khoản, bấm Đăng xuất rồi chọn lại.'), h('div', { class: 'row' }, btn('Đăng xuất', logout, 'sm')))));
}

// ---------- Dữ liệu ----------
async function load() {
  const [mine, ex, mods, courses, asg, items, rec, subs, noti] = await Promise.all([rpc('my_exercises'), all('exercises', 'id,module_id,title,ord,kind,question_count,url'), all('course_modules'), all('courses'), all('assignments'), all('assignment_items'), all('assignment_recipients', '*'), all('submissions', '*', undefined, '-submitted_at', 3000), sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50).then((r) => r.data || [])]);
  const st = new Map(mine.map((m) => [m.id, m])); D = { ex: new Map(ex.map((e) => [e.id, { ...e, ...(st.get(e.id) || {}), id: e.id }])), mods: mods.sort((a, b) => a.ord - b.ord), courses: courses.sort((a, b) => a.ord - b.ord), subs, noti };
  const own = new Map(rec.map((r) => [r.assignment_id, r]));
  D.asg = asg.filter((a) => own.has(a.id) && own.get(a.id).status !== 'excused').map((a) => { const list = items.filter((i) => i.assignment_id === a.id).sort((x, y) => x.ord - y.ord).map((i) => ({ x: D.ex.get(i.exercise_id), sub: subs.find((s) => s.assignment_id === a.id && s.exercise_id === i.exercise_id) })).filter((i) => i.x); const done = list.filter((i) => i.sub).length; return { ...a, list, done, finished: done === list.length, overdue: a.due_at && new Date(a.due_at) < new Date() && done < list.length }; }).sort((a, b) => (a.finished - b.finished) || String(a.due_at || '9').localeCompare(String(b.due_at || '9')));
}
const title = (id) => D.ex.get(id)?.title || 'Bài cũ';
const modOf = (id) => D.mods.find((m) => m.id === D.ex.get(id)?.module_id)?.title || '';
const link = (x, t = 'Làm bài') => h('a', { class: 'btn sm main', href: x.url }, t);

// ---------- Trang ----------
const TABS = [['tong-quan', 'Trang học tập'], ['bai-tap', 'Bài tập'], ['khoa-hoc', 'Khóa học'], ['ket-qua', 'Kết quả'], ['thong-bao', 'Thông báo'], ['tai-khoan', 'Tài khoản']];
function draw() {
  const at = location.hash.slice(1), cur = TABS.some((t) => t[0] === at) ? at : 'tong-quan', unread = D.noti.filter((n) => !n.read_at).length;
  app.replaceChildren(topbar(), h('main', { class: 'page' }, h('div', {}, h('h1', {}, `Xin chào, ${me.student.name}!`), h('p', { class: 'muted' }, `Mã học sinh ${me.student.code}. `, me.student.classes.length ? 'Lớp: ' + me.student.classes.map((c) => c.name + (c.ok ? '' : ' (chưa mở hoặc đã hết hạn)')).join(', ') : 'Em chưa ở lớp nào.')),
    h('nav', { class: 'tabs', 'aria-label': 'Góc học tập' }, TABS.map(([id, t]) => h('a', { href: '#' + id, 'aria-current': id === cur ? 'page' : null }, t, id === 'thong-bao' && unread ? ` (${unread})` : ''))), VIEW[cur]()));
  if (at === 'tien-do') document.getElementById('tien-do').scrollIntoView();
}
const asgCard = (a) => h('article', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, a.title), a.finished ? chip('Đã nộp đủ', 'ok') : a.overdue ? chip('Quá hạn', 'bad') : chip(`${a.done}/${a.list.length} bài`, 'warn')),
  h('p', { class: 'muted small' }, a.due_at ? 'Hạn nộp ' + dt(a.due_at) + (a.allow_late ? ', có nhận nộp muộn. ' : '. ') : 'Không đặt hạn. ', a.max_attempts ? `Tối đa ${a.max_attempts} lần làm. ` : '', a.time_limit_min ? `Giới hạn ${a.time_limit_min} phút. ` : '', a.status === 'closed' ? 'Nhiệm vụ đã đóng.' : ''), a.note ? h('p', { class: 'pre' }, a.note) : null,
  h('div', { class: 'bar', role: 'img', 'aria-label': `Đã nộp ${a.done} trên ${a.list.length} bài` }, h('i', { style: `width:${a.list.length ? a.done / a.list.length * 100 : 0}%` })),
  h('div', {}, a.list.map((i) => h('div', { class: 'todo' }, h('div', {}, h('b', {}, i.x.title), h('p', { class: 'muted small' }, modOf(i.x.id), i.sub ? '. ' + score(i.sub) : i.x.in_progress ? '. Đang làm dở' : '')), i.sub ? h('div', { class: 'row' }, subChip(i.sub.status), btn('Xem', () => detail(i.sub), 'sm')) : a.status === 'open' ? link(i.x, i.x.in_progress ? 'Làm tiếp' : 'Làm bài') : chip('Đã đóng')))));
const subTable = (list) => table([{ t: 'Ngày nộp', v: (s) => dt(s.submitted_at), s: (s) => s.submitted_at }, { t: 'Bài', v: (s) => h('span', {}, title(s.exercise_id), h('br'), h('span', { class: 'muted small' }, modOf(s.exercise_id))), s: (s) => title(s.exercise_id) }, { t: 'Lần', v: (s) => s.attempt_no }, { t: 'Kết quả', v: (s) => score(s) }, { t: 'Trạng thái', v: (s) => h('span', {}, subChip(s.status), s.late ? chip('Nộp muộn', 'warn') : '') }, { t: '', v: (s) => btn('Chi tiết', () => detail(s), 'sm') }], list, { none: 'Em chưa nộp bài nào.' });
const VIEW = {
  'tong-quan'() {
    const open = D.asg.filter((a) => !a.finished && a.status === 'open'), wip = [...D.ex.values()].filter((x) => x.in_progress && x.open), wait = D.subs.filter((s) => /PENDING|DRAFT/.test(s.status)), back = D.subs.filter((s) => s.status === 'RETURNED'), S = (n, t, to) => h('a', { class: 'stat', href: '#' + to }, h('b', {}, n), h('span', {}, t));
    const prog = D.courses.map((c) => { const xs = [...D.ex.values()].filter((x) => x.open && D.mods.find((m) => m.id === x.module_id)?.course_id === c.id); return { c, n: xs.length, d: xs.filter((x) => x.submissions).length }; }).filter((p) => p.n);
    return h('div', { class: 'stack' }, h('div', { class: 'cards' }, S(open.reduce((n, a) => n + a.list.length - a.done, 0), 'Bài cần làm', 'bai-tap'), S(wip.length, 'Đang làm dở', 'khoa-hoc'), S(new Set(D.subs.map((s) => s.exercise_id)).size, 'Bài đã hoàn thành', 'ket-qua'), S(open.filter((a) => a.overdue).length, 'Nhiệm vụ quá hạn', 'bai-tap'), S(wait.length, 'Chờ thầy chữa', 'ket-qua'), S(back.length, 'Bài đã được trả', 'ket-qua')),
      h('h2', {}, 'Bài tập sắp đến hạn'), open.length ? open.slice(0, 3).map(asgCard) : h('div', { class: 'card' }, empty('Hiện không có bài tập nào phải nộp.')),
      wip.length ? [h('h2', {}, 'Tiếp tục học'), h('div', { class: 'card' }, wip.slice(0, 5).map((x) => h('div', { class: 'todo' }, h('div', {}, h('b', {}, x.title), h('p', { class: 'muted small' }, modOf(x.id))), link(x, 'Làm tiếp'))))] : null,
      back.length ? [h('h2', {}, 'Bài vừa được chữa'), subTable(back.slice(0, 5))] : null, h('h2', {}, 'Kết quả gần đây'), subTable(D.subs.slice(0, 5)),
      h('h2', { id: 'tien-do' }, 'Tiến độ'), h('div', { class: 'card stack' }, prog.length ? prog.map((p) => h('div', {}, h('div', { class: 'row between' }, h('b', {}, p.c.title), h('span', { class: 'num muted' }, `${p.d}/${p.n} bài`)), h('div', { class: 'bar' }, h('i', { style: `width:${p.d / p.n * 100}%` })))) : empty('Lớp của em chưa được mở khóa học nào.')));
  },
  'bai-tap': () => h('div', { class: 'stack' }, D.asg.length ? D.asg.map(asgCard) : h('div', { class: 'card' }, empty('Thầy chưa giao bài nào.'))),
  'khoa-hoc': () => h('div', { class: 'stack' }, D.courses.map((c) => h('section', { class: 'card' }, h('h2', {}, c.title), D.mods.filter((m) => m.course_id === c.id).map((m) => { const xs = [...D.ex.values()].filter((x) => x.module_id === m.id).sort((a, b) => a.ord - b.ord), open = xs.filter((x) => x.open); if (!xs.length) return null;
    return h('details', { class: 'mod' }, h('summary', {}, m.title, ' ', open.length ? h('span', { class: 'muted small' }, `mở ${open.length}/${xs.length}, đã làm ${open.filter((x) => x.submissions).length}`) : chip('🔒 Chưa mở')), h('ul', {}, xs.map((x) => h('li', {}, h('span', {}, x.title, x.submissions ? h('span', { class: 'muted small' }, ` (${x.submissions} lần)`) : ''), x.open ? link(x, x.in_progress ? 'Làm tiếp' : x.submissions ? 'Làm lại' : 'Làm bài') : h('span', { class: 'muted small' }, '🔒 Chưa mở'))))); }))), h('p', { class: 'muted small' }, 'Khóa có biểu tượng khóa là phần lớp em chưa được mở. Nếu có mã mới, em nhập ở mục ', h('a', { href: '#tai-khoan' }, 'Tài khoản'), '.')),
  'ket-qua': () => subTable(D.subs),
  'thong-bao'() { if (D.noti.some((n) => !n.read_at)) rpc('read_notifications').catch(() => {}); return h('div', { class: 'card' }, D.noti.length ? D.noti.map((n) => h('div', { class: 'todo' }, h('div', {}, h(n.read_at ? 'span' : 'b', {}, n.title), h('p', { class: 'muted small' }, dt(n.created_at), n.body ? '. ' + n.body : '')), n.link ? h('a', { class: 'btn sm', href: n.link }, 'Mở') : '')) : empty('Chưa có thông báo.')); },
  'tai-khoan': () => h('div', { class: 'grid2' }, h('section', { class: 'card stack' }, h('h2', {}, 'Thông tin'), h('p', {}, h('b', {}, me.student.name), h('br'), 'Mã học sinh ' + me.student.code, h('br'), 'Đăng nhập bằng ' + (me.email || me.name)), me.student.classes.map((c) => h('p', {}, chip(c.ok ? 'Đang học' : 'Chưa mở hoặc hết hạn', c.ok ? 'ok' : 'warn'), ' ', c.name, c.expires_on ? ', đến ' + day(c.expires_on) : '')), h('p', { class: 'muted small' }, 'Sai tên hoặc cần đổi tài khoản Google, em báo thầy để thầy chuyển, lịch sử học vẫn được giữ.'), h('div', { class: 'row' }, btn('Đăng xuất', logout), h('a', { class: 'btn', href: 'viec-hoc.html' }, 'Việc học trên máy này'))), h('section', { class: 'card stack' }, h('h2', {}, 'Kích hoạt mã mới'), codeForm(activated)))
};

async function detail(s) {
  const x = D.ex.get(s.exercise_id), body = h('div', { class: 'stack' }, h('p', {}, `${dt(s.submitted_at)}, lần ${s.attempt_no}, làm trong ${dur(s.duration_seconds)}. `, subChip(s.status)), h('p', {}, h('b', {}, score(s)))), d = dialog(title(s.exercise_id), body, { wide: true });
  const [det, tr, wr, rev] = await Promise.all([sb.from('submission_details').select('*').eq('submission_id', s.id).maybeSingle(), sb.from('translation_responses').select('*').eq('submission_id', s.id).order('number'), sb.from('writing_submissions').select('*').eq('submission_id', s.id).maybeSingle(), sb.from('writing_reviews').select('*').eq('submission_id', s.id).eq('approved', true).maybeSingle()]);
  if (wr.data) {
    if (!rev.data) return body.append(h('p', { class: 'note' }, 'Thầy sẽ chữa bài rồi trả ở đây.'), h('div', { class: 'card pre' }, wr.data.essay));
    const info = { sub: s, w: wr.data, content: rev.data.content, student: me.student, class_name: me.student.classes.find((c) => c.id === s.class_id)?.name || LMS.identity.className, title: title(s.exercise_id), approved: true };
    return body.append(h('div', { class: 'row' }, btn('Tải file Word', (e) => run(e.currentTarget, () => downloadWriting(info)), 'main')), writingView(info));
  }
  if (s.translation_count) body.append(tr.data?.length ? h('div', { class: 'stack' }, h('h2', {}, 'Câu dịch'), table([{ t: 'Câu', v: (t) => t.number }, { t: 'Đề', v: (t) => t.source_vi }, { t: 'Bài của em', v: (t) => t.student_answer }, { t: 'Câu sửa', v: (t) => t.corrected || '' }, { t: 'Nhận xét', v: (t) => t.teacher_feedback || '' }, { t: 'Điểm', v: (t) => n1(t.teacher_score) }], tr.data)) : h('p', { class: 'note' }, 'Phần câu dịch đang chờ thầy chấm. Điểm tổng sẽ cập nhật sau khi thầy trả bài.'));
  const lost = [...(det.data?.wrong || []).map((q) => [q, 'Sai']), ...(det.data?.blank || []).map((q) => [q, 'Bỏ trống'])];
  body.append(!det.data ? h('p', { class: 'note' }, 'Câu sai và đáp án sẽ mở theo lịch của thầy.') : lost.length ? h('p', {}, h('b', {}, 'Câu cần xem lại: '), lost.map(([q, t]) => `${typeof q === 'object' ? q.number ?? q.id : q} (${t.toLowerCase()})`).join(', ')) : h('p', {}, 'Không có câu sai.'));
  if (x) body.append(h('div', { class: 'row' }, h('a', { class: 'btn', href: x.url }, 'Mở bài này')));
}
/** Bài đã làm trên máy trước khi có tài khoản: chỉ nhập khi tên trùng và học sinh đồng ý. */
function offerLegacy() {
  if (localStorage.getItem('lms-legacy-asked') === me.id) return; const l = LMS.legacy(); if (!l.names.length) return;
  if (!l.count) return localStorage.setItem('lms-legacy-asked', me.id);
  const d = dialog('Tìm thấy bài đã làm trên máy này', h('p', {}, `Trước khi có tài khoản, "${me.student.name}" đã làm ${l.count} mục trên máy này. Đây có phải bài của em không? Nhập vào thì em xem lại được lịch sử, sổ tay và bài làm dở. Điểm cũ không được tính là điểm chính thức.`), { buttons: [btn('Không phải của em', () => { localStorage.setItem('lms-legacy-asked', me.id); d.close(); }), btn('Nhập vào tài khoản của em', async (e) => { const n = await run(e.currentTarget, async () => { const k = LMS.importLegacy(); await LMS.push(); return k; }); if (n == null) return; localStorage.setItem('lms-legacy-asked', me.id); d.close(); toast(`Đã nhập ${n} mục.`); }, 'main')] });
}
