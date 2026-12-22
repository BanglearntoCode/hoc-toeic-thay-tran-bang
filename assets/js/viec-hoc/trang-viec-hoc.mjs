/* TRANG "VIỆC HỌC CỦA TÔI" – chỉ đọc và liên kết tới đúng bài, đúng lượt. Không tạo lượt mới, không chấm, không gửi Google Sheets. */
import * as N from './nguon.mjs';
import { confirmed, gate, whoLine, courseLinks } from './nguoi-hoc.mjs';
const el = window.App.el;
const root = document.getElementById('vhRoot');
const MAX = 5;
const put = (...n) => root.replaceChildren(...n.filter(Boolean));
const when = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : 'không rõ thời gian');
const byTime = (a, b) => (b.at || '').localeCompare(a.at || '');

export const STATUS = { doing: ['Đang làm', 'is-doing'], expired: ['Đã hết giờ', 'is-wait'], graded: ['Đã chấm', 'is-ok'], partial: ['Còn câu chờ giáo viên', 'is-wait'], waiting: ['Chờ giáo viên chấm', 'is-wait'], ungraded: ['Chưa chấm được', 'is-wait'] };
const badge = (it) => el('span', { class: 'vh-badge ' + STATUS[it.status][1] }, STATUS[it.status][0]);
const sync = (it) => (it.sync ? el('span', { class: 'vh-badge is-wait' }, it.sync === 'wait' ? 'Chờ gửi giáo viên' : 'Gửi chưa thành công') : null);
function progress(it) {
  if (it.words != null) return `${it.words} từ`;
  if (it.answered == null) return '';
  return it.total ? `Đã trả lời ${it.answered}/${it.total} câu` : `Đã trả lời ${it.answered} câu`;
}
function result(it) {
  if (it.words != null) return `${it.words} từ`;
  if (it.correct == null || !it.total) return '';
  return `Đúng ${it.correct}/${it.total}` + (it.band != null ? ` · Band ước tính ${it.band}` : '') + (it.waiting ? ` · ${it.waiting} câu chờ giáo viên` : '');
}
function row(it, action) {
  const info = it.kind === 'draft' ? progress(it) : result(it);
  return el('li', { class: 'vh-item' },
    el('div', { class: 'vh-item-main' },
      el('p', { class: 'vh-course' }, it.courseLabel + (it.modeLabel ? ' · ' + it.modeLabel : '')),
      el('p', { class: 'vh-title' }, it.title),
      el('p', { class: 'vh-meta' }, badge(it), sync(it), el('span', {}, [info, (it.kind === 'draft' ? 'Lưu ' : 'Nộp ') + when(it.at)].filter(Boolean).join(' · '))),
      it.status === 'expired' ? el('p', { class: 'vh-meta' }, 'Bài thi thử đã hết giờ. Mở ra thì phần đã làm được nộp, không làm thêm được.') : null),
    it.href ? el('a', { class: 'btn btn-sm btn-outline', href: it.href, 'aria-label': `${action}: ${it.courseLabel}, ${it.title}` }, action) : el('span', { class: 'vh-none' }, 'Chỉ còn điểm'));
}
/** Danh sách tối đa 5 mục, phần còn lại sau nút Xem thêm. */
function group(id, title, items, action, empty, note) {
  const ul = el('ul', { class: 'vh-list' }, items.slice(0, MAX).map((it) => row(it, action(it))));
  const rest = items.length - MAX;
  const more = rest > 0 ? el('button', { type: 'button', class: 'vh-link', onclick: () => {
    const first = ul.children.length; items.slice(MAX).forEach((it) => ul.append(row(it, action(it)))); more.remove();
    const f = ul.children[first].querySelector('a'); if (f) f.focus();
  } }, `Xem thêm ${rest} mục`) : null;
  return el('section', { class: 'card vh-group', 'aria-labelledby': id },
    el('h2', { class: 'vh-h2', id }, title, items.length ? el('span', { class: 'vh-count' }, String(items.length)) : null),
    note && items.length ? el('p', { class: 'vh-meta' }, note) : null, items.length ? ul : el('p', { class: 'muted' }, empty), more);
}
/** Bài cần ôn: lượt làm cả bài GẦN NHẤT của mỗi bài còn câu sai hoặc bỏ trống. Lượt luyện lại không thay cho lượt này. */
export function needReview(attempts) {
  const last = new Map();
  attempts.filter((a) => !a.practice).sort(byTime).forEach((a) => { const k = a.course + '|' + a.lessonId; if (!last.has(k)) last.set(k, a); });
  return [...last.values()].filter((a) => a.href && a.total && a.correct != null && a.correct < a.total);
}
function stats(attempts) {
  const by = new Map();
  attempts.forEach((a) => {
    if (!by.has(a.course)) by.set(a.course, { label: a.courseLabel, lessons: new Set(), full: new Map(), practice: 0, wait: 0, unsent: 0 });
    const s = by.get(a.course);
    if (a.practice) s.practice++; else { s.lessons.add(a.lessonId); s.full.set(a.modeLabel, (s.full.get(a.modeLabel) || 0) + 1); }
    if (a.status === 'waiting' || a.status === 'partial') s.wait++;
    if (a.sync) s.unsent++;
  });
  if (!by.size) return null;
  const cell = (h, v) => el('td', { 'data-h': h }, v);
  return el('section', { class: 'card vh-group', 'aria-labelledby': 'vhStats' }, el('h2', { class: 'vh-h2', id: 'vhStats' }, 'Theo từng khóa'),
    el('p', { class: 'vh-meta' }, 'Một bài nộp nhiều lần vẫn tính là một bài. Mỗi khóa có thang điểm riêng nên trang không gộp điểm.'),
    el('table', { class: 'vh-table' },
      el('thead', {}, el('tr', {}, ['Khóa', 'Bài đã làm xong', 'Lượt nộp', 'Lượt luyện lại', 'Đang chờ'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, [...by.values()].map((s) => el('tr', {}, el('th', { scope: 'row' }, s.label), cell('Bài đã làm xong', String(s.lessons.size)),
        cell('Lượt nộp', [...s.full].map(([m, n]) => (m ? `${n} ${m}` : String(n))).join(', ') || 'Chưa có'), cell('Lượt luyện lại', s.practice ? String(s.practice) : 'Chưa có'),
        cell('Đang chờ', [s.wait ? `${s.wait} lượt chờ chấm` : '', s.unsent ? `${s.unsent} lượt chờ gửi` : ''].filter(Boolean).join(', ') || 'Không'))))));
}

let seq = 0;
async function render(focus) {
  const mine = ++seq;
  const ids = confirmed();
  if (!ids.length) { put(gate(() => render(true))); if (focus) focusHead(); return; }
  put(whoLine(ids, () => render(true)), el('div', { class: 'card muted', role: 'status' }, 'Đang đọc dữ liệu trên máy...'));
  const got = await Promise.all(ids.map(N.collect));
  if (mine !== seq) return;
  const items = got.flatMap((g) => g.items), notes = got.flatMap((g) => g.notes), vocab = got.map((g) => g.vocab).find(Boolean);
  const drafts = items.filter((i) => i.kind === 'draft').sort(byTime), attempts = items.filter((i) => i.kind === 'attempt').sort(byTime);
  const next = drafts.find((d) => d.status === 'doing' && d.href);
  const others = N.identities().filter((x) => !ids.some((y) => N.identityKey(y) === N.identityKey(x)));
  if (others.length) notes.push({ text: 'Không hiện các khóa đang mở bằng tên khác: ' + others.map((x) => N.SRC_LABEL[x.src]).join('; ') + '.' });
  N.unsupported().forEach((t) => notes.push({ text: `Khóa ${t} chưa hỗ trợ hiện ở trang này.` }));
  const review = needReview(attempts);
  const dueRow = vocab && vocab.due ? el('p', { class: 'vh-due' }, el('span', {}, el('strong', {}, `${vocab.due} từ vựng IELTS`), ' đến hạn ôn'), el('a', { class: 'btn btn-sm btn-outline', href: vocab.href }, 'Ôn từ')) : null;
  const reviewBox = group('vhReview', 'Cần ôn', review, () => 'Xem câu sai', dueRow ? 'Chưa có bài nào còn câu sai.' : 'Chưa có gì cần ôn. Bài còn câu sai sẽ hiện ở đây sau khi em nộp.', 'Theo lượt làm cả bài gần nhất của mỗi bài.');
  if (dueRow) reviewBox.querySelector('h2').after(dueRow);
  if (review.length) reviewBox.append(el('p', { class: 'vh-book' }, el('a', { href: 'so-tay.html' }, 'Mở Sổ tay câu sai để ôn từng câu')));
  put(whoLine(ids, () => render(true)),
    next ? el('section', { class: 'card vh-next', 'aria-labelledby': 'vhNext' },
      el('div', {}, el('p', { class: 'vh-course' }, 'Bài đang làm gần nhất'), el('h2', { id: 'vhNext' }, next.title), el('p', { class: 'vh-meta' }, [next.courseLabel, next.modeLabel, progress(next), 'Lưu ' + when(next.at)].filter(Boolean).join(' · '))),
      el('a', { class: 'btn', href: next.href }, 'Tiếp tục')) : null,
    !items.length ? el('div', { class: 'card' }, el('h2', { class: 'vh-h2' }, 'Em chưa có bài nào trên máy này'), el('p', {}, 'Bài đang làm và bài đã nộp sẽ hiện ở đây.'), courseLinks()) : null,
    items.length ? group('vhDoing', 'Bài đang làm', drafts, (it) => (it.status === 'expired' ? 'Mở bài' : 'Làm tiếp'), 'Không có bài làm dở.') : null,
    items.length ? group('vhDone', 'Đã nộp gần đây', attempts, () => 'Xem lại', 'Chưa có bài nào đã nộp.') : null,
    items.length || dueRow ? reviewBox : null,
    stats(attempts),
    el('section', { class: 'vh-notes' }, notes.map((n) => el('p', {}, n.text, n.href ? [' ', el('a', { href: n.href }, n.label)] : null)),
      el('p', {}, 'Trang chỉ đọc bài lưu trên thiết bị này. Bài làm ở máy khác, hoặc điểm giáo viên chấm sau, chưa hiện được ở đây.')));
  if (focus) focusHead();
}
function focusHead() { const h = root.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); window.scrollTo(0, 0); } }
window.App.Courses.renderNav('');
render();
// Quay lại từ trang làm bài, hoặc hồ sơ/bài làm đổi ở thẻ khác: đọc lại.
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
let t = 0;
window.addEventListener('storage', () => { clearTimeout(t); t = setTimeout(() => render(), 400); });
