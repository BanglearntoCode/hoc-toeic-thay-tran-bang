// Trang IELTS (index.html), Reading (reading.html) và danh sách bài của một Passage (passage.html?p=…).
// Mỗi trang gọi đúng một hàm theo data-page trên <body>.
import * as C from './catalog.js?v=20261220p2';
import * as S from './store.js';
import { profileBar } from './profile.js';
import { el, errorCard, icon, param, fmtDuration, pct, typeLabel, fmtDate } from './ui.js';
const { loadCourse, loadPassage, findSkill, DataError } = C;
// catalog.js có ?v= để lấy bản mới sau mỗi lần sửa; import namespace để nếu trình duyệt còn giữ catalog.js cũ trong cache (thiếu export mới)
// thì trang vẫn chạy, không trắng màn hình.
const PDF_SCHEMA_VERSION = C.PDF_SCHEMA_VERSION ?? 3;
const lessonPage = C.lessonPage ?? ((v) => (v === 3 ? 'reading-pdf.html' : 'lesson.html'));

const root = document.getElementById('ie-root');
const soonLabel = (course) => (course.labels && course.labels.coming_soon) || 'Coming soon';

async function guard(fn) {
  root.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải…'));
  try { await fn(); }
  catch (e) { root.replaceChildren(errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải dữ liệu.', () => guard(fn))); }
}

function soonCard(title, desc, label) {
  return el('li', { class: 'ie-tile is-soon', 'aria-disabled': 'true' },
    el('div', { class: 'ie-tile-top' }, el('span', { class: 'ie-badge is-soon' }, label)),
    el('h3', { class: 'ie-tile-title' }, title),
    desc ? el('p', { class: 'ie-tile-desc' }, desc) : null,
    el('button', { type: 'button', class: 'btn btn-ghost ie-tile-go', disabled: true }, label));
}

// ---------- IELTS: Listening / Reading / Writing ----------
async function hub() {
  const course = await loadCourse();
  const DESC = { listening: 'Luyện nghe theo từng Section với audio gốc Cambridge, chấm và chữa bài chi tiết.', reading: 'Academic Reading: luyện từng Passage, chấm và chữa bài chi tiết.', writing: 'Writing Task 2: 20 đề mở sẵn, tự lưu bài, xem bài tham khảo, nộp bài cho giáo viên và viết lại.' };
  root.replaceChildren(
    el('ul', { class: 'ie-tiles', 'aria-label': 'Các kỹ năng IELTS' }, course.skills.map((s) => {
      if (s.status !== 'available') return soonCard(s.title, DESC[s.id], soonLabel(course));
      const href = s.id === 'reading' ? 'reading.html' : s.id === 'listening' ? 'listening/index.html' : s.id === 'writing' ? 'writing/index.html' : null;
      if (!href) return soonCard(s.title, DESC[s.id], soonLabel(course));
      const n = (s.passages || s.sections || s.tasks || []).filter((p) => p.status === 'available').length;
      return el('li', { class: 'ie-tile' },
        el('div', { class: 'ie-tile-top' }, el('span', { class: 'ie-badge is-open' }, 'Đang mở')),
        el('h3', { class: 'ie-tile-title' }, s.title),
        el('p', { class: 'ie-tile-desc' }, DESC[s.id] || ''),
        el('p', { class: 'ie-muted ie-small' }, `${n} phần đang mở · ${course.track || ''}`),
        el('a', { class: 'btn ie-tile-go', href }, 'Vào luyện ', el('span', { class: 'ie-sr' }, s.title), icon('arrow')));
    })));
  vocabTile();
}

// Kho từ vựng (Vocabulary v3): tải động, lỗi thì bỏ qua để trang IELTS chạy như cũ.
async function vocabTile() {
  let V; try { V = await import('./vocab/hooks.js'); await V.vocabLessonIds(); } catch (e) { return; }
  const p = S.activeProfile();
  const due = el('p', { class: 'ie-muted ie-small ie-vocab-due' }, p ? 'Đang đếm thẻ đến hạn…' : 'Chọn học sinh để xem số thẻ đến hạn.');
  root.append(el('section', { class: 'ie-card ie-vocab-entry', 'aria-labelledby': 'ie-vocab-h' },
    el('h2', { id: 'ie-vocab-h', class: 'ie-h3' }, 'Kho từ vựng của tôi'),
    el('p', { class: 'ie-muted' }, 'Từ vựng của các bài Reading: học thẻ, flashcard ôn theo lịch, quiz trước khi đọc.'), due,
    el('a', { class: 'btn btn-sm', href: 'vocab.html' }, 'Mở kho từ vựng')));
  if (p) V.dueCount(p.id).then((n) => { due.textContent = n ? `${n} thẻ đến hạn ôn` : 'Chưa có thẻ nào đến hạn ôn.'; }).catch(() => { due.textContent = 'Không đọc được tiến độ từ vựng trên thiết bị.'; });
}

// ---------- Reading: các Passage + thống kê ----------
async function reading() {
  const course = await loadCourse();
  const skill = findSkill(course, 'reading');
  if (!skill || skill.status !== 'available') throw new DataError('Reading chưa mở.');
  const open = (skill.passages || []).filter((p) => p.status === 'available' && p.index);
  const loaded = await Promise.all(open.map((p) => loadPassage(p.id)));
  const lessonTotal = Object.fromEntries(loaded.map((x) => [x.passage.id, x.lessons.length]));
  const allLessonIds = new Set(loaded.flatMap((x) => x.lessons.map((l) => l.id)));

  const render = () => {
    const p = S.activeProfile();
    const st = p ? S.statsFor(p) : null;
    const done = st ? [...st.lessonIds].filter((id) => allLessonIds.has(id)).length : 0;
    root.replaceChildren(
      profileBar(render),
      el('ul', { class: 'ie-tiles', 'aria-label': 'Các phần Reading' }, skill.passages.map((ps) => {
        if (ps.status !== 'available' || !ps.index) return soonCard(ps.title, ps.id === 'full-test' ? 'Làm trọn 3 Passage trong 60 phút.' : 'Đang biên soạn.', soonLabel(course));
        return el('li', { class: 'ie-tile' },
          el('div', { class: 'ie-tile-top' }, el('span', { class: 'ie-badge is-open' }, 'Đang mở')),
          el('h3', { class: 'ie-tile-title' }, ps.title),
          el('p', { class: 'ie-tile-desc' }, `${lessonTotal[ps.id]} bài luyện`),
          el('a', { class: 'btn ie-tile-go', href: 'passage.html?p=' + encodeURIComponent(ps.id) }, 'Vào luyện ', el('span', { class: 'ie-sr' }, ps.title), icon('arrow')));
      })),
      el('section', { class: 'ie-card ie-stats', 'aria-labelledby': 'ie-stats-h' },
        el('h2', { id: 'ie-stats-h' }, 'Thống kê' + (p ? ' của ' + p.name : '')),
        p ? el('dl', { class: 'ie-stat-grid' },
          el('div', {}, el('dt', {}, 'Bài đã hoàn thành'), el('dd', {}, `${done}/${allLessonIds.size}`)),
          el('div', {}, el('dt', {}, 'Câu đã chấm'), el('dd', {}, String(st.graded))),
          el('div', {}, el('dt', {}, 'Độ chính xác'), el('dd', {}, st.graded ? pct(st.correct, st.graded) + '%' : '–')),
          el('div', {}, el('dt', {}, 'Thời gian trung bình / bài'), el('dd', {}, st.attempts ? fmtDuration(st.avgSec) : '–')))
          : el('p', { class: 'ie-muted' }, 'Chọn hoặc nhập học sinh để xem thống kê.'),
        el('p', { class: 'ie-muted ie-small' }, 'Chỉ tính các lần nộp bài đầy đủ; không tính bài làm dở và lần luyện lại câu sai. Độ chính xác = tổng câu đúng / tổng câu đã chấm.'),
        profilesTable(allLessonIds)));
    vocabTile();
  };
  render();
}

function profilesTable(allLessonIds) {
  const list = S.profiles();
  if (list.length < 1) return null;
  const cur = S.activeProfile();
  return el('div', { class: 'ie-table-wrap', role: 'region', 'aria-label': 'Tiến độ từng hồ sơ', tabindex: 0 },
    el('table', { class: 'ie-type-table' },
      el('caption', {}, 'Tiến độ từng hồ sơ trên máy này'),
      el('thead', {}, el('tr', {}, ['Học sinh', 'Lớp', 'Bài xong', 'Câu đã chấm', 'Chính xác'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, list.map((p) => {
        const st = S.statsFor(p);
        const done = [...st.lessonIds].filter((id) => allLessonIds.has(id)).length;
        return el('tr', { class: cur && cur.id === p.id ? 'is-current' : '' },
          el('th', { scope: 'row' }, p.name), el('td', {}, p.classCode), el('td', {}, `${done}/${allLessonIds.size}`),
          el('td', {}, String(st.graded)), el('td', {}, st.graded ? pct(st.correct, st.graded) + '%' : '–'));
      }))));
}

// ---------- Passage: danh sách bài theo manifest ----------
async function passage() {
  const pid = param('p');
  const { passage: meta, lessons, schemaVersion } = await loadPassage(pid);
  document.title = `IELTS Reading ${meta.title} – Học TIẾNG ANH cùng thầy Trần Bằng`;
  const h1 = document.getElementById('ie-title'); if (h1) h1.textContent = 'IELTS Reading · ' + meta.title;
  const crumb = document.getElementById('ie-crumb-current'); if (crumb) crumb.textContent = meta.title;
  if (schemaVersion === PDF_SCHEMA_VERSION) return passageByBook(pid, meta, lessons);
  const lessonHref = (l, extra) => `lesson.html?p=${encodeURIComponent(pid)}&l=${encodeURIComponent(l.id)}${extra || ''}`;

  let vocabIds = new Set();
  import('./vocab/hooks.js').then((V) => V.vocabLessonIds()).then((ids) => { vocabIds = ids; render(); }).catch(() => {});
  const render = () => {
    const p = S.activeProfile();
    root.replaceChildren(profileBar(render), el('ol', { class: 'ie-lessons' }, lessons.map((l, i) => {
      const atts = p ? S.attemptsFor(p, l.id, 'full') : [];
      const drafts = p ? S.draftsFor(p, l.id).filter((x) => x.d.mode !== 'retry') : [];
      const best = S.bestOf(atts);
      const hasDraft = drafts.length > 0;
      const status = hasDraft ? ['Đang làm dở', 'is-draft'] : atts.length ? [`Đã nộp ${atts.length} lần`, 'is-done'] : ['Chưa làm', 'is-new'];
      const pick = atts.length > 1 ? el('label', { class: 'ie-attempt-pick' }, el('span', { class: 'ie-sr' }, 'Chọn lần nộp của ' + l.title),
        el('select', { class: 'ie-input ie-input-sm', onchange: (e) => { if (e.target.value) location.href = lessonHref(l, '&view=review&a=' + encodeURIComponent(e.target.value)); } },
          el('option', { value: '' }, 'Chọn lần nộp…'),
          atts.slice().reverse().map((a) => el('option', { value: a.attemptId }, `Lần ${a.attemptNo}: ${a.result.correct}/${a.result.total} · ${fmtDate(a.submittedAt)}`)))) : null;
      return el('li', { class: 'ie-lesson', 'data-lesson': l.id },
        el('div', { class: 'ie-lesson-num', 'aria-hidden': 'true' }, String(i + 1)),
        el('div', { class: 'ie-lesson-main' },
          el('h3', { class: 'ie-lesson-title' }, l.title),
          el('p', { class: 'ie-lesson-types' }, (l.types || []).map(typeLabel).join(' · ')),
          el('ul', { class: 'ie-facts' },
            el('li', {}, `${Math.round((l.recommendedTimeSeconds || 0) / 60)} phút`),
            el('li', {}, `${l.questionCount} câu`),
            el('li', {}, el('span', { class: 'ie-badge ' + status[1] }, status[0])),
            el('li', { class: 'ie-best' }, best ? ['Tốt nhất: ', el('strong', {}, `${best.result.correct}/${best.result.total}`)] : 'Chưa có điểm'))),
        el('div', { class: 'ie-lesson-actions' },
          hasDraft ? el('a', { class: 'btn btn-sm', href: lessonHref(l) }, 'Tiếp tục', el('span', { class: 'ie-sr' }, ' ' + l.title))
            : el('a', { class: 'btn btn-sm', href: lessonHref(l, atts.length ? '&start=1' : '') }, atts.length ? 'Làm lại' : 'Làm bài', el('span', { class: 'ie-sr' }, ' ' + l.title)),
          atts.length ? el('a', { class: 'btn btn-sm btn-outline', href: lessonHref(l, '&view=review') }, 'Xem lại', el('span', { class: 'ie-sr' }, ' ' + l.title)) : null,
          hasDraft && atts.length ? el('a', { class: 'btn btn-sm btn-ghost', href: lessonHref(l, '&start=1') }, 'Làm lại', el('span', { class: 'ie-sr' }, ' ' + l.title)) : null,
          vocabIds.has(l.id) ? el('a', { class: 'btn btn-sm btn-ghost ie-vocab-link', href: 'vocab.html?l=' + encodeURIComponent(l.id) }, 'Từ vựng', el('span', { class: 'ie-sr' }, ' ' + l.title)) : null,
          pick));
    })));
  };
  render();
}

// ---------- Passage 2 / Passage 3 (đề PDF): danh sách theo sách Cambridge và Test ----------
async function passageByBook(pid, meta, lessons) {
  const { byBook } = await import('./pdf-reading/logic.mjs');
  const page = lessonPage(PDF_SCHEMA_VERSION);
  const lead = document.querySelector('.ie-lead');
  if (lead) lead.textContent = 'Đề in nguyên trang sách (PDF): bài đọc bên trái, câu hỏi bên phải, trả lời ở phiếu trả lời. Chọn Luyện tập (không giới hạn giờ) hoặc Kiểm tra (20 phút).';
  const lessonHref = (l, extra) => `${page}?p=${encodeURIComponent(pid)}&l=${encodeURIComponent(l.id)}${extra || ''}`;
  const books = byBook(lessons);
  let vocabIds = new Set();
  let only = '';
  import('./vocab/hooks.js').then((V) => V.vocabLessonIds()).then((ids) => { vocabIds = ids; render(); }).catch(() => {});
  const render = () => {
    const p = S.activeProfile();
    const card = (l) => {
      const atts = p ? S.attemptsFor(p, l.id, 'full') : [];
      const drafts = p ? S.draftsFor(p, l.id).filter((x) => x.d.mode !== 'retry') : [];
      const best = S.bestOf(atts);
      const hasDraft = drafts.length > 0;
      const status = hasDraft ? ['Đang làm dở', 'is-draft'] : atts.length ? [`Đã nộp ${atts.length} lần`, 'is-done'] : ['Chưa làm', 'is-new'];
      const pick = atts.length > 1 ? el('label', { class: 'ie-attempt-pick' }, el('span', { class: 'ie-sr' }, 'Chọn lần nộp của ' + l.title),
        el('select', { class: 'ie-input ie-input-sm', onchange: (e) => { if (e.target.value) location.href = lessonHref(l, '&view=review&a=' + encodeURIComponent(e.target.value)); } },
          el('option', { value: '' }, 'Lịch sử nộp…'),
          atts.slice().reverse().map((a) => el('option', { value: a.attemptId }, `Lần ${a.attemptNo}: ${a.result.correct}/${a.result.total} · ${fmtDate(a.submittedAt)}`)))) : null;
      return el('li', { class: 'ie-lesson', 'data-lesson': l.id },
        el('div', { class: 'ie-lesson-num', 'aria-hidden': 'true' }, 'T' + l.test),
        el('div', { class: 'ie-lesson-main' },
          el('h3', { class: 'ie-lesson-title' }, `Test ${l.test} · `, l.title),
          el('p', { class: 'ie-lesson-types' }, (l.types || []).map(typeLabel).join(' · ')),
          el('ul', { class: 'ie-facts' },
            el('li', {}, `${Math.round((l.recommendedTimeSeconds || 0) / 60)} phút`),
            el('li', {}, `${l.questionCount} câu`),
            el('li', {}, el('span', { class: 'ie-badge ' + status[1] }, status[0])),
            el('li', { class: 'ie-best' }, best ? ['Tốt nhất: ', el('strong', {}, `${best.result.correct}/${best.result.total}`)] : 'Chưa có điểm'))),
        el('div', { class: 'ie-lesson-actions' },
          hasDraft ? el('a', { class: 'btn btn-sm', href: lessonHref(l) }, 'Tiếp tục', el('span', { class: 'ie-sr' }, ' ' + l.title))
            : el('a', { class: 'btn btn-sm', href: lessonHref(l, '&start=1') }, atts.length ? 'Làm lại' : 'Làm bài', el('span', { class: 'ie-sr' }, ' ' + l.title)),
          el('a', { class: 'btn btn-sm btn-outline', href: lessonHref(l, '&start=1&m=test') }, 'Kiểm tra 20 phút', el('span', { class: 'ie-sr' }, ' ' + l.title)),
          atts.length ? el('a', { class: 'btn btn-sm btn-outline', href: lessonHref(l, '&view=review') }, 'Xem lại', el('span', { class: 'ie-sr' }, ' ' + l.title)) : null,
          vocabIds.has(l.id) ? el('a', { class: 'btn btn-sm btn-ghost ie-vocab-link', href: 'vocab.html?l=' + encodeURIComponent(l.id) }, 'Từ vựng', el('span', { class: 'ie-sr' }, ' ' + l.title)) : null,
          pick));
    };
    const chip = (v, label) => el('label', { class: 'ie-chip-radio' }, el('input', { type: 'radio', name: 'pr-book', value: v, checked: only === v, onchange: () => { only = v; render(); } }), label);
    root.replaceChildren(profileBar(render),
      el('fieldset', { class: 'pr-filter' }, el('legend', { class: 'ie-sr' }, 'Lọc theo sách'), chip('', 'Tất cả'), books.map((b) => chip(String(b.book), 'Cam ' + b.book))),
      el('div', { class: 'pr-books' }, books.filter((b) => !only || String(b.book) === only).map((b) => el('section', { class: 'pr-book', 'aria-labelledby': 'pr-book-' + b.book },
        el('h2', { id: 'pr-book-' + b.book }, 'Cambridge IELTS ' + b.book),
        el('ol', { class: 'ie-lessons' }, b.lessons.map(card))))));
  };
  render();
}

const page = document.body.dataset.page;
if (page === 'hub') guard(hub);
else if (page === 'reading') guard(reading);
else if (page === 'passage') guard(passage);
// Quay lại bằng nút Back (bfcache): vẽ lại để trạng thái bài/điểm mới nhất
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
