// Góc học tập của học sinh. Khóa được cấp lấy từ LMS.access(); phần chưa mở không được đưa vào trang.
import { LMS, sb, rpc, h, btn, chip, empty, toast, run, dialog, all, dt, day, dur, n1, score as rawScore, subChip as rawChip, table, session, logout, ROOT, ERR } from './ui.js?v=20261229a';
import { writingView, downloadWriting } from './writing.js?v=20261229a';
const app = document.getElementById('app'), NAV = window.TTBNav, REG = NAV.registry; let me, D = null;
if (!window.LMS_CONFIG.ENABLED) location.replace(ROOT + 'dang-nhap.html'); else main().catch(failed);
function failed(e) { console.error(e); app.replaceChildren(h('main', { class: 'page', id: 'main' }, ERR(e))); }

async function main() {
  me = await session(); if (!me) return location.replace(ROOT + 'dang-nhap.html');
  if (LMS.staff || me.needs_mfa) return location.replace(ROOT + 'quan-ly.html');
  window.TTBAccount.mount(document.querySelector('.site-header .ta-host'));
  if (!me.student?.active) return activation();
  const ok = me.student.classes.find((c) => c.ok) || me.student.classes[0];
  LMS.identity = { id: 'lms-' + me.student.id, name: me.student.name, className: ok ? ok.name : 'Tự học' }; LMS.claimDevice(me.id);
  D = await load(); let page = route().join('/'); window.addEventListener('hashchange', () => { const now = route().join('/'); draw(); if (now !== page) scrollTo(0, 0); page = now; }); draw(); offerLegacy(); keepFresh();
}

// ---------- Kích hoạt ----------
function codeForm(done) {
  const i = h('input', { id: 'code', placeholder: 'TB-XXXX-XXXX-XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 40 }), err = h('p', { class: 'err', role: 'alert' }), b = h('button', { class: 'btn main' }, 'Kích hoạt');
  return h('form', { class: 'stack', onsubmit: async (e) => { e.preventDefault(); err.textContent = ''; if (!i.value.trim()) { err.textContent = 'Em nhập mã thầy gửi nhé.'; return; } b.disabled = true; try { const r = await rpc('activate_code', { p_code: i.value }); if (!r.ok) err.textContent = r.error; else { i.value = ''; done(); } } catch (x) { err.textContent = x.message; } finally { b.disabled = false; } } }, h('label', { class: 'field' }, h('span', {}, 'Mã học sinh'), i, h('small', {}, 'Mã chỉ dùng một lần. Không chia sẻ mã cho người khác.')), err, b);
}
/** Nhập mã xong: mã mở đúng một khóa thì vào thẳng khóa đó, mở nhiều khóa thì tới danh sách để học sinh chọn. */
async function activated() {
  toast('Kích hoạt thành công.'); const had = new Set(D ? D.courses.map((c) => c.id) : []); let to = '';
  try { const fresh = (await LMS.access()).courses.filter((c) => !had.has(c.id)); if (fresh.length === 1) { const go = entries(fresh[0]); to = go.length === 1 ? go[0][1] : REG.ENTRIES.find((e) => e.course === fresh[0].id)?.path || ''; } } catch (e) { console.warn('[Góc học tập]', e.message); }
  setTimeout(() => { history.replaceState(null, '', '#khoa-hoc'); if (to) location.assign(ROOT + to); else location.reload(); }, 700);
}
function activation() {
  const locked = me.status === 'locked' || (me.student && me.student.status !== 'active');
  app.replaceChildren(h('main', { class: 'page', id: 'main', style: 'max-width:560px' }, locked ? h('div', { class: 'card stack' }, h('h1', {}, 'Tài khoản đang bị khóa'), h('p', {}, 'Kết quả học của em vẫn được giữ. Em liên hệ thầy để được mở lại.'), h('div', { class: 'row' }, btn('Đăng xuất', logout)))
    : h('div', { class: 'card stack' }, h('h1', {}, 'Nhập mã học sinh'), h('p', {}, 'Em đang đăng nhập bằng ', h('b', {}, me.email || me.name), '. Nhập mã thầy gửi để mở khóa học. Những lần sau em chỉ cần đăng nhập đúng tài khoản này, trên máy nào cũng được.'), codeForm(activated), h('p', { class: 'muted small' }, 'Chưa có mã? Em liên hệ thầy. Nếu em đăng nhập nhầm tài khoản, bấm Đăng xuất rồi chọn lại.'), h('div', { class: 'row' }, btn('Đăng xuất', logout)))));
}

// ---------- Dữ liệu ----------
async function load() {
  const [got, asg, items, rec, subs, noti] = await Promise.all([LMS.access(), all('assignments'), all('assignment_items'), all('assignment_recipients', '*'), all('submissions', '*', undefined, '-submitted_at', 3000), sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50).then((r) => r.data || [])]);
  const d = { ...got, subs, noti }, own = new Map(rec.map((r) => [r.assignment_id, r]));
  d.asg = asg.filter((a) => own.has(a.id) && own.get(a.id).status !== 'excused').map((a) => { const list = items.filter((i) => i.assignment_id === a.id).sort((x, y) => x.ord - y.ord).map((i) => ({ x: d.ex.get(i.exercise_id), sub: subs.find((s) => s.assignment_id === a.id && s.exercise_id === i.exercise_id) })).filter((i) => i.x); const done = list.filter((i) => i.sub).length; return { ...a, list, done, finished: done === list.length, overdue: a.due_at && new Date(a.due_at) < new Date() && done < list.length }; }).sort((a, b) => (a.finished - b.finished) || String(a.due_at || '9').localeCompare(String(b.due_at || '9')));
  // Khóa vừa học lên đầu: lần nộp gần nhất, hoặc lần mở gần nhất trên máy này. Đang trong giờ thi vào 10 thì khóa đó luôn đứng đầu.
  let seen = {}; try { const o = JSON.parse(localStorage.getItem('lms-last-course')); if (o && o.uid === got.uid) seen = o.at || {}; } catch { /* bỏ qua */ }
  const courseOf = (id) => d.mods.find((m) => m.id === d.ex.get(id)?.module_id)?.course_id, last = { ...seen };
  subs.forEach((s) => { const c = courseOf(s.exercise_id), at = new Date(s.submitted_at).toISOString(); if (c && !(last[c] > at)) last[c] = at; });
  if (d.hp10?.active) last.vao10 = '9999';
  d.courses = [...d.courses].sort((a, b) => String(last[b.id] || '').localeCompare(String(last[a.id] || '')));
  return d;
}
/** Quay lại trang sau một lúc: hỏi lại quyền và kết quả. Câu trả lời đến muộn hoặc của tài khoản khác bị bỏ, chỉ vẽ lại khi có thay đổi. */
function keepFresh() {
  let turn = 0, left = Date.now(); const sign = (d) => JSON.stringify([...d.ex.values()].map((x) => [x.id, x.open, x.submissions, x.in_progress, x.last_status])) + JSON.stringify([d.courses, d.hp10 && { ...d.hp10, active: d.hp10.active?.id }, d.asg, d.subs.length, d.subs[0]?.status, d.noti]);
  const check = async () => {
    const n = ++turn, id = me.id;
    try {
      const now = await LMS.loadMe(); if (n !== turn || !now || now.id !== id) return;                       // đổi tài khoản: client.js đã hiện thông báo tải lại
      if (!now.student?.active || now.status === 'locked' || now.student.status !== 'active') return location.reload();
      const d = await load(); if (n !== turn || d.uid !== id || !LMS.user || LMS.user.id !== id) return;
      const same = sign(d) === sign(D); me = now; D = d;
      if (!same && !document.querySelector('dialog[open]') && !app.querySelector('#code')?.value) { const y = scrollY; draw(); scrollTo(0, y); }
    } catch (e) { console.warn('[Góc học tập]', e.message); }                                                  // mất mạng: giữ nguyên trang đang xem
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (Date.now() - left > 20000) check(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) check(); });
}

// ---------- Cách ghi chung ----------
const title = (id) => D.ex.get(id)?.title || 'Bài cũ', isHp = (s) => D.ex.get(s.exercise_id)?.kind === 'hp10';
const modOf = (id) => D.mods.find((m) => m.id === D.ex.get(id)?.module_id)?.title || '';
const link = (x, t = 'Làm bài') => h('a', { class: 'btn sm main', href: x.url, 'aria-label': `${t}: ${x.title}` }, t);
/** Đề vào 10 ghi điểm trên thang 10 theo điểm máy chủ, ví dụ 2/40 · 0,5/10. Các khóa khác giữ thang điểm của mình. */
const score = (s) => isHp(s) && s.score != null ? `${n1(s.correct)}/${s.total} · ${n1(s.score / 10)}/10` : rawScore(s);
const WAIT = /^(PENDING_REVIEW|AI_DRAFT_READY)$/, waiting = (s) => WAIT.test(s.status);
const subChip = (st) => WAIT.test(st) ? chip('Chờ thầy chữa', 'warn') : rawChip(st);
/** Lượt đang làm dở, kể cả đề và chuyên đề vào 10. Mỗi mục mở lại đúng phiên, đồng hồ không đặt lại. */
function doing(course) {
  const out = [], hp = D.hp10, TYPE = { pronunciation: 'Phát âm', dialogue: 'Sắp xếp hội thoại', grammar_vocab: 'Ngữ pháp và từ vựng', combine: 'Kết hợp câu', announcement: 'Điền từ thông báo', reading: 'Đọc hiểu', cloze: 'Điền từ đoạn văn', equivalent: 'Câu đồng nghĩa' };
  if (hp?.active) out.push({ course: 'vao10', title: hp.active.label, sub: 'Đang trong giờ thi', href: 'vao10.html#lam/' + hp.active.id });
  if (hp?.practice) Object.keys(TYPE).forEach((t) => { const r = hp.topics[t]?.resume; if (r) out.push({ course: 'vao10', title: TYPE[t], sub: `Đã làm ${r.answered}/${r.total} câu`, href: 'vao10.html#lam/' + r.id }); });
  new Map((hp?.tasks || []).filter((t) => t.session).map((t) => [t.session, t])).forEach((t) => out.push({ course: 'vao10', title: t.title, sub: `Bài thầy giao, đã làm ${t.answered}/${t.total} câu`, href: 'vao10.html#lam/' + t.session }));
  D.courses.forEach((c) => c.mods.forEach((m) => m.xs.forEach((x) => { if (x.in_progress && x.kind !== 'hp10') out.push({ course: c.id, title: x.title, sub: m.title, href: x.url }); })));
  return course ? out.filter((x) => x.course === course) : out;
}
/** Bài duy nhất đã có kết quả (không tính lượt còn chờ chữa), kèm số lượt nộp. */
function finished() { const by = new Map(); D.subs.forEach((s) => { const o = by.get(s.exercise_id) || by.set(s.exercise_id, { id: s.exercise_id, n: 0, last: null }).get(s.exercise_id); o.n++; if (!waiting(s) && !o.last) o.last = s; }); return [...by.values()].filter((o) => o.last); }
const openAsg = () => D.asg.filter((a) => !a.finished && a.status === 'open');
/** Lối vào của một khóa, chỉ gồm phần đã mở. Một kỹ năng mở nhiều phần thì gộp thành một nút. */
function entries(c) {
  if (c.id === 'vao10') return [c.tasks && !c.practice && ['Bài thầy giao', 'vao10.html#chuyen-de'], c.practice && ['Luyện theo chuyên đề', 'vao10.html#chuyen-de'], (c.exams || c.mods.length) && ['Luyện đề', 'vao10.html#de']].filter(Boolean);
  const mods = new Set(c.mods.map((m) => m.id)), out = [];
  REG.GROUPS.forEach((g) => g.items.forEach((i) => {
    if (i.mod) return mods.has(i.mod) && out.push([g.items.length > 1 && c.mods.length > 1 ? i.label : 'Vào học', i.path]);
    const got = (i.items || []).filter((x) => mods.has(x.mod));
    if (got.length === 1) out.push([`${i.label} ${got[0].label}`, got[0].path]); else if (got.length) out.push([i.label, i.path]);
  }));
  return out;
}
const count = (c) => { const xs = c.mods.flatMap((m) => m.xs); return { n: xs.length, d: xs.filter((x) => x.submissions).length }; };
const bar = (n, d, label) => h('div', { class: 'bar', role: 'img', 'aria-label': `${label}: ${d} trên ${n}` }, h('i', { style: `width:${n ? d / n * 100 : 0}%` }));
function progress(c) {
  const { n, d } = count(c), t = c.id === 'vao10' && c.practice ? Object.values(D.hp10.topics) : [], av = t.reduce((a, x) => a + x.available, 0), did = t.reduce((a, x) => a + x.done, 0);
  return [av ? h('div', { class: 'hs-prog' }, h('span', {}, `Chuyên đề: đã luyện ${did}/${av} câu`), bar(av, did, 'Câu đã luyện')) : null, n ? h('div', { class: 'hs-prog' }, h('span', {}, c.id === 'vao10' ? `Đề: đã làm ${d}/${n} đề đang mở` : `Đã làm ${d}/${n} bài đang mở`), bar(n, d, 'Đã làm')) : null];
}
const noCourse = () => h('div', { class: 'card' }, h('p', {}, 'Em chưa được cấp khóa học. Hãy liên hệ thầy để được hỗ trợ.'), h('p', { class: 'muted small' }, 'Nếu thầy vừa gửi mã mới, em nhập ở mục ', h('a', { href: '#tai-khoan' }, 'Tài khoản'), '.'));
const more = (href, t) => h('a', { class: 'hs-more', href }, t);
const headRow = (t, link) => h('div', { class: 'row between' }, h('h2', {}, t), link);

// ---------- Trang ----------
const TABS = ['tong-quan', 'bai-tap', 'khoa-hoc', 'ket-qua', 'thong-bao', 'tai-khoan'];
/** #bai-tap/dang-lam → ["bai-tap", "dang-lam"]. Địa chỉ cũ #tien-do nay nằm trong Khóa học. */
function route() { const [a, b] = location.hash.slice(1).split('/'); return a === 'tien-do' ? ['khoa-hoc', ''] : TABS.includes(a) ? [a, b || ''] : ['tong-quan', '']; }
function draw() {
  const [cur, sub] = route();
  app.replaceChildren(h('main', { class: 'page', id: 'main' }, VIEW[cur](sub)));
  NAV.student(D.noti.filter((n) => !n.read_at).length);
}
const filters = (tab, cur, list) => h('nav', { class: 'hs-filters', 'aria-label': 'Lọc danh sách' }, list.map(([id, t]) => h('a', { href: '#' + tab + (id ? '/' + id : ''), 'aria-current': id === cur ? 'page' : null }, t)));
const due = (a) => a.due_at ? 'Hạn nộp ' + dt(a.due_at) : 'Không đặt hạn';
const asgCard = (a) => h('article', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, a.title), a.finished ? chip('Đã nộp đủ', 'ok') : a.overdue ? chip('Quá hạn', 'bad') : chip(`${a.done}/${a.list.length} bài`, 'warn')),
  h('p', { class: 'muted small' }, due(a) + (a.due_at && a.allow_late ? ', có nhận nộp muộn. ' : '. '), a.max_attempts ? `Tối đa ${a.max_attempts} lần làm. ` : '', a.time_limit_min ? `Giới hạn ${a.time_limit_min} phút. ` : '', a.status === 'closed' ? 'Nhiệm vụ đã đóng.' : ''), a.note ? h('p', { class: 'pre' }, a.note) : null,
  h('div', { class: 'bar', role: 'img', 'aria-label': `Đã nộp ${a.done} trên ${a.list.length} bài` }, h('i', { style: `width:${a.list.length ? a.done / a.list.length * 100 : 0}%` })),
  h('div', {}, a.list.map((i) => h('div', { class: 'todo' }, h('div', {}, h('b', {}, i.x.title), h('p', { class: 'muted small' }, modOf(i.x.id), i.sub ? '. ' + score(i.sub) : i.x.in_progress ? '. Đang làm dở' : '')), i.sub ? h('div', { class: 'row' }, subChip(i.sub.status), btn('Xem', () => detail(i.sub), 'sm')) : a.status === 'open' ? link(i.x, i.x.in_progress ? 'Làm tiếp' : 'Làm bài') : chip('Đã đóng')))));
const subTable = (list, none = 'Em chưa nộp bài nào.') => h('div', { class: 'hs-subs' }, table([{ t: 'Ngày nộp', v: (s) => dt(s.submitted_at), s: (s) => s.submitted_at }, { t: 'Bài', v: (s) => h('span', {}, title(s.exercise_id), h('br'), h('span', { class: 'muted small' }, modOf(s.exercise_id))), s: (s) => title(s.exercise_id) }, { t: 'Lần', v: (s) => s.attempt_no }, { t: 'Kết quả', v: (s) => score(s) }, { t: 'Trạng thái', v: (s) => h('span', {}, subChip(s.status), s.late ? chip('Nộp muộn', 'warn') : '') }, { t: '', v: (s) => btn('Chi tiết', () => detail(s), 'sm') }], list, { none }));
const doingRow = (x) => h('div', { class: 'todo' }, h('div', {}, h('b', {}, x.title), h('p', { class: 'muted small' }, x.sub)), h('a', { class: 'btn sm main', href: x.href, 'aria-label': 'Làm tiếp: ' + x.title }, 'Làm tiếp'));

/** Khóa đang học: tên, lối vào luyện tập, bài làm dở gần nhất. */
function current(c) {
  const go = entries(c), wip = doing(c.id)[0];
  return h('section', { class: 'card hs-now', 'aria-labelledby': 'hs-now' }, h('p', { class: 'hs-cap' }, 'Khóa đang học'), h('h2', { id: 'hs-now' }, c.title),
    wip ? h('a', { class: 'btn main hs-resume', href: wip.href }, `Làm tiếp · ${wip.title}`) : null,
    h('div', { class: 'hs-go' }, go.map(([t, href], i) => h('a', { class: 'btn' + (wip || (i && c.id !== 'vao10') ? '' : ' main'), href }, t))),
    D.courses.length > 1 ? more('#khoa-hoc', `Xem cả ${D.courses.length} khóa của em`) : null);
}
const VIEW = {
  'tong-quan'() {
    const open = openAsg(), todo = open.reduce((n, a) => n + a.list.length - a.done, 0), wait = D.subs.filter(waiting).length, back = D.subs.filter((s) => s.status === 'RETURNED').length, late = open.filter((a) => a.overdue).length;
    const S = (n, t, to) => h('a', { href: '#' + to }, h('b', {}, n), h('span', {}, t));
    const flags = [late ? ['bad', `${late} nhiệm vụ quá hạn`, 'bai-tap/can-lam'] : null, wait ? ['warn', `${wait} bài chờ thầy chữa`, 'ket-qua/cho-chua'] : null, back ? ['ok', `${back} bài thầy đã trả`, 'ket-qua/da-tra'] : null].filter(Boolean);
    return [h('h1', { class: 'hs-hi' }, `Chào ${me.student.name}!`), D.courses.length ? current(D.courses[0]) : noCourse(),
      h('div', { class: 'hs-stats' }, S(todo, 'Cần làm', 'bai-tap/can-lam'), S(doing().length, 'Đang làm', 'bai-tap/dang-lam'), S(finished().length, 'Đã hoàn thành', 'ket-qua/hoan-thanh')),
      flags.length ? h('p', { class: 'hs-flags' }, flags.map(([k, t, to]) => h('a', { class: 'chip ' + k, href: '#' + to }, t))) : null,
      open.length ? h('section', { class: 'card' }, headRow('Bài thầy giao', more('#bai-tap/can-lam', 'Xem tất cả')), open.slice(0, 3).map((a) => { const next = a.list.find((i) => !i.sub); return h('div', { class: 'todo' }, h('div', {}, h('b', {}, a.title), h('p', { class: 'muted small' }, due(a), `. Đã nộp ${a.done}/${a.list.length} bài`, a.overdue ? '. ' : '', a.overdue ? h('b', { class: 'err' }, 'Quá hạn') : null)), next ? link(next.x, next.x.in_progress ? 'Làm tiếp' : 'Làm bài') : ''); })) : null,
      D.subs.length ? h('section', { class: 'card' }, headRow('Kết quả gần đây', more('#ket-qua', 'Xem tất cả')), D.subs.slice(0, 3).map((s) => h('div', { class: 'todo' }, h('div', {}, h('b', {}, title(s.exercise_id)), h('p', { class: 'muted small' }, `${score(s)}. ${dt(s.submitted_at)}`), s.status === 'AUTO_GRADED' ? null : subChip(s.status)), btn('Xem', () => detail(s), 'sm')))) : null];
  },
  'bai-tap'(sub) {
    const open = openAsg(), wip = doing(), f = ['can-lam', 'dang-lam'].includes(sub) ? sub : '', list = f ? open : D.asg;
    return [h('h1', {}, 'Bài tập'), filters('bai-tap', f, [['', `Tất cả nhiệm vụ (${D.asg.length})`], ['can-lam', `Cần làm (${open.reduce((n, a) => n + a.list.length - a.done, 0)} bài)`], ['dang-lam', `Đang làm (${wip.length})`]]),
      f === 'dang-lam' ? h('div', { class: 'card' }, wip.length ? wip.map(doingRow) : empty('Em không có bài nào đang làm dở.')) : list.length ? h('div', { class: 'stack' }, list.map(asgCard)) : h('div', { class: 'card' }, empty(f ? 'Em đã nộp hết bài thầy giao.' : 'Thầy chưa giao bài nào.'))];
  },
  'khoa-hoc': () => [h('h1', {}, 'Khóa học'), D.courses.length ? D.courses.map((c, i) => h('details', { class: 'card hs-course', open: !i }, h('summary', {}, h('h2', {}, c.title)),
    h('div', { class: 'stack' }, progress(c), h('div', { class: 'hs-go' }, entries(c).map(([t, href], k) => h('a', { class: 'btn' + (k && c.id !== 'vao10' ? '' : ' main'), href }, t))),
      c.id === 'vao10' ? null : h('div', {}, c.mods.map((m) => h('details', { class: 'mod' }, h('summary', {}, c.mods.length === 1 && (m.title === c.title || c.title.includes(m.title)) ? 'Danh sách bài' : m.title, ' ', h('span', { class: 'muted small' }, `${m.xs.length} bài, đã làm ${m.xs.filter((x) => x.submissions).length}`)),
        h('ul', {}, m.xs.map((x) => h('li', {}, h('span', {}, x.title, x.submissions ? h('span', { class: 'muted small' }, ` (${x.submissions} lần)`) : ''), link(x, x.in_progress ? 'Làm tiếp' : x.submissions ? 'Làm lại' : 'Làm bài'))))))))) ) : noCourse()],
  'ket-qua'(sub) {
    const done = finished(), W = D.subs.filter(waiting), B = D.subs.filter((s) => s.status === 'RETURNED'), f = ['hoan-thanh', 'cho-chua', 'da-tra'].includes(sub) ? sub : '';
    return [h('h1', {}, 'Kết quả'), filters('ket-qua', f, [['', `Mọi lượt nộp (${D.subs.length})`], ['hoan-thanh', `Đã hoàn thành (${done.length} bài)`], W.length || f === 'cho-chua' ? ['cho-chua', `Chờ thầy chữa (${W.length})`] : null, B.length || f === 'da-tra' ? ['da-tra', `Thầy đã trả (${B.length})`] : null].filter(Boolean)),
      f === 'hoan-thanh' ? h('div', { class: 'hs-subs is-done' }, table([{ t: 'Bài', v: (o) => h('span', {}, title(o.id), h('br'), h('span', { class: 'muted small' }, modOf(o.id))), s: (o) => title(o.id) }, { t: 'Số lượt nộp', v: (o) => o.n, s: (o) => o.n }, { t: 'Kết quả gần nhất', v: (o) => score(o.last) }, { t: 'Ngày nộp', v: (o) => dt(o.last.submitted_at), s: (o) => o.last.submitted_at }, { t: '', v: (o) => btn('Chi tiết', () => detail(o.last), 'sm') }], done, { none: 'Em chưa hoàn thành bài nào.' }))
        : f === 'cho-chua' ? subTable(W, 'Không có bài nào đang chờ chữa.') : f === 'da-tra' ? subTable(B, 'Chưa có bài nào được trả.') : subTable(D.subs)];
  },
  'thong-bao'() { const news = D.noti.filter((n) => !n.read_at); if (news.length) rpc('read_notifications').then(() => { news.forEach((n) => { n.read_at = 'x'; }); NAV.student(0); }, () => {}); return [h('h1', {}, 'Thông báo'), h('div', { class: 'card' }, D.noti.length ? D.noti.map((n) => h('div', { class: 'todo' }, h('div', {}, h(n.read_at ? 'span' : 'b', {}, n.title), h('p', { class: 'muted small' }, dt(n.created_at), n.body ? '. ' + n.body : '')), n.link ? h('a', { class: 'btn sm', href: n.link }, 'Mở') : '')) : empty('Chưa có thông báo.'))]; },
  'tai-khoan': () => [h('h1', {}, 'Tài khoản'), h('div', { class: 'grid2' }, h('section', { class: 'card stack' }, h('h2', {}, 'Thông tin'), h('p', {}, h('b', {}, me.student.name), h('br'), 'Mã học sinh ' + me.student.code, h('br'), 'Đăng nhập bằng ' + (me.email || me.name)), me.student.classes.map((c) => h('p', {}, chip(c.ok ? 'Đang học' : 'Chưa mở hoặc hết hạn', c.ok ? 'ok' : 'warn'), ' ', c.name, c.expires_on ? ', đến ' + day(c.expires_on) : '')), h('p', { class: 'muted small' }, 'Sai tên hoặc cần đổi tài khoản Google, em báo thầy để thầy chuyển, lịch sử học vẫn được giữ.'), h('div', { class: 'row' }, btn('Đăng xuất', logout), h('a', { class: 'btn', href: 'viec-hoc.html' }, 'Việc học trên máy này'))), h('section', { class: 'card stack' }, h('h2', {}, 'Nhập mã mới'), codeForm(activated)))]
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
  if (x) body.append(h('div', { class: 'row' }, isHp(s) ? h('a', { class: 'btn main', href: 'vao10.html#ket-qua/' + s.id }, 'Xem từng câu') : null, h('a', { class: 'btn', href: x.url }, 'Mở bài này')));
}
/** Bài đã làm trên máy trước khi có tài khoản: chỉ nhập khi tên trùng và học sinh đồng ý. */
function offerLegacy() {
  if (localStorage.getItem('lms-legacy-asked') === me.id) return; const l = LMS.legacy(); if (!l.names.length) return;
  if (!l.count) return localStorage.setItem('lms-legacy-asked', me.id);
  const d = dialog('Tìm thấy bài đã làm trên máy này', h('p', {}, `Trước khi có tài khoản, "${me.student.name}" đã làm ${l.count} mục trên máy này. Đây có phải bài của em không? Nhập vào thì em xem lại được lịch sử, sổ tay và bài làm dở. Điểm cũ không được tính là điểm chính thức.`), { buttons: [btn('Không phải của em', () => { localStorage.setItem('lms-legacy-asked', me.id); d.close(); }), btn('Nhập vào tài khoản của em', async (e) => { const n = await run(e.currentTarget, async () => { const k = LMS.importLegacy(); await LMS.push(); return k; }); if (n == null) return; localStorage.setItem('lms-legacy-asked', me.id); d.close(); toast(`Đã nhập ${n} mục.`); }, 'main')] });
}
