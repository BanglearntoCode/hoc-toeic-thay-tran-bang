// Trang IELTS (index.html), Reading (reading.html) và danh sách bài của một Passage (passage.html?p=…).
// Mỗi trang gọi đúng một hàm theo data-page trên <body>.
import * as C from './catalog.js?v=20261222p1';
import * as S from './store.js';
import { profileBar } from './profile.js';
import { el, errorCard, icon, param, fmtDuration, pct, typeLabel, fmtDate } from './ui.js';
const { loadCourse, loadPassage, findSkill, DataError } = C;
// catalog.js có ?v= để lấy bản mới sau mỗi lần sửa; import namespace để trang không trắng nếu trình duyệt còn giữ bản cũ trong cache.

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
      fullTestEntry(skill, course),
      el('ul', { class: 'ie-tiles', 'aria-label': 'Các phần Reading' }, skill.passages.filter((ps) => !(ps.id === 'full-test' && ps.status === 'available')).map((ps) => {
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

/** Thẻ IELTS ACADEMIC READING FULL TEST (đồng bộ với thẻ Listening Full Test). Chỉ hiện khi mục full-test đã mở trong index.json. */
function fullTestEntry(skill, course) {
  const ft = (skill.passages || []).find((p) => p.id === 'full-test');
  if (!ft || ft.status !== 'available' || !ft.page) return null;
  return el('section', { class: 'rf-entry', 'aria-labelledby': 'rf-entry-h' },
    el('div', {},
      el('p', { class: 'rf-entry-kicker' }, el('span', { class: 'ie-badge is-open' }, 'Mới'), 'IELTS ACADEMIC · READING'),
      el('h2', { class: 'rf-entry-title', id: 'rf-entry-h' }, 'IELTS ACADEMIC READING FULL TEST'),
      el('ul', { class: 'rf-entry-facts' },
        el('li', {}, '3 bài đọc · 40 câu hỏi · 60 phút'),
        el('li', {}, '20 đề Cambridge 15, 16, 18, 19, 20'),
        el('li', {}, 'Chấm điểm và quy đổi Band Score'),
        el('li', {}, 'Xem lại và chữa bài có dẫn chứng'))),
    el('div', { class: 'rf-entry-cta' },
      el('a', { class: 'btn rf-entry-btn', href: new URL(ft.page, course.url).href }, 'Vào luyện đề', icon('arrow')),
      el('p', { class: 'rf-entry-note' }, 'Practice · Mock Test')));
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
  const { passage: meta, lessons } = await loadPassage(pid);
  document.title = `IELTS Reading ${meta.title} – Học TIẾNG ANH cùng thầy Trần Bằng`;
  const h1 = document.getElementById('ie-title'); if (h1) h1.textContent = 'IELTS Reading · ' + meta.title;
  const lessonHref = (l, extra) => `lesson.html?p=${encodeURIComponent(pid)}&l=${encodeURIComponent(l.id)}${extra || ''}`;

  let vocabIds = new Set();
  import('./vocab/hooks.js').then((V) => V.vocabLessonIds()).then((ids) => { vocabIds = ids; render(); }).catch(() => {});
  // Passage 1: 8 bài luyện cũ (không có book/test) + bài Cambridge (có book/test) → hai nhóm; Passage 2/3: chỉ nhóm theo sách.
  const camLessons = lessons.filter(isCam), practiceLessons = lessons.filter((l) => !isCam(l));
  const books = byBook(camLessons);
  // Nhóm sách đang lọc sống trong thẻ trình duyệt: làm bài xong quay về vẫn đúng chỗ đang chọn.
  const saved = window.TTBNav && window.TTBNav.listState('reading:' + pid);
  let only = String((saved && saved.get()) || '');
  if (only && !(only === 'practice' ? practiceLessons.length : (books || []).some((b) => String(b.book) === only))) only = '';
  const render = () => {
    const p = S.activeProfile();
    const card = (l, i) => {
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
        el('div', { class: 'ie-lesson-num', 'aria-hidden': 'true' }, Number.isInteger(l.test) ? 'T' + l.test : String(i + 1)),
        el('div', { class: 'ie-lesson-main' },
          el('h3', { class: 'ie-lesson-title' }, Number.isInteger(l.test) ? `Test ${l.test} · ` : '', l.title),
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
    };
    if (!books) { root.replaceChildren(profileBar(render), el('ol', { class: 'ie-lessons' }, lessons.map(card))); return; }
    const chip = (v, label) => el('label', { class: 'ie-chip-radio' }, el('input', { type: 'radio', name: 'ie-book', value: v, checked: only === v, onchange: () => { only = v; if (saved) saved.set(v); render(); } }), label);
    const mixed = practiceLessons.length > 0;
    const camSections = books.filter((b) => !only || String(b.book) === only).map((b) => el('section', { class: 'ie-book', 'aria-labelledby': 'ie-book-' + b.book },
      el(mixed ? 'h3' : 'h2', { class: 'ie-book-title', id: 'ie-book-' + b.book }, 'Cambridge IELTS ' + b.book),
      el('ol', { class: 'ie-lessons' }, b.lessons.map((l) => card(l, l.test - 1)))));
    root.replaceChildren(...[profileBar(render),
      el('fieldset', { class: 'ie-filter ie-book-filter' }, el('legend', { class: 'ie-sr' }, 'Lọc theo nhóm bài'), chip('', 'Tất cả'),
        mixed ? chip('practice', 'Bài luyện hiện có') : null, books.map((b) => chip(String(b.book), 'Cam ' + b.book))),
      mixed && (!only || only === 'practice') ? el('section', { class: 'ie-book ie-book-practice', 'aria-labelledby': 'ie-group-practice' },
        el('h2', { class: 'ie-book-title', id: 'ie-group-practice' }, 'Bài luyện hiện có'),
        el('ol', { class: 'ie-lessons' }, practiceLessons.map(card))) : null,
      mixed && only !== 'practice' ? el('h2', { class: 'ie-book-title ie-group-cam' }, 'Cambridge ' + books.map((b) => b.book).join(', ')) : null,
      ...(only === 'practice' ? [] : camSections)].filter(Boolean));   // replaceChildren biến null thành chữ "null"
  };
  render();
}

const isCam = (l) => Number.isInteger(l.book) && Number.isInteger(l.test);
/** Nhóm bài Cambridge theo sách; null nếu không có bài Cambridge nào. */
function byBook(lessons) {
  if (!lessons.length || !lessons.every(isCam)) return null;
  const map = new Map();
  for (const l of lessons) { if (!map.has(l.book)) map.set(l.book, []); map.get(l.book).push(l); }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([book, ls]) => ({ book, lessons: ls.sort((a, b) => a.test - b.test) }));
}

const page = document.body.dataset.page;
if (page === 'hub') guard(hub);
else if (page === 'reading') guard(reading);
else if (page === 'passage') guard(passage);
// Quay lại bằng nút Back (bfcache): vẽ lại để trạng thái bài/điểm mới nhất
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
