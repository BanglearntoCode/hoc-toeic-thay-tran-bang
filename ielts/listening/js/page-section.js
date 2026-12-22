// Trang danh sách bài của một Section (section.html?s=section-1). Danh sách lấy từ index.json của Section.
import { el } from '../../js/ui.js';
import { profileBar } from '../../js/profile.js';
import { loadSection, summarizeSection } from './data-loader.js';
import { currentLearner, sectionStats } from './progress-storage.js';
import { fmtTime } from './audio-player.js';
import { guard, qp, practiceHref, resultHref, bookLabel, fmtPct, fmtDay, progressBar } from './common.js';

const root = document.getElementById('il-root');
const STATE = {
  not_started: ['Chưa làm', 'is-new'],
  in_progress: ['Đang làm', 'is-draft'],
  completed: ['Đã hoàn thành', 'is-done'],
  needs_review: ['Chờ đủ đáp án', 'is-blank'],
};
// Bộ lọc sống trong thẻ trình duyệt theo từng Section: làm bài xong quay về vẫn đúng chỗ đang chọn.
const nav = window.TTBNav, saved = nav && nav.listState('listening:' + (qp('s') || 'section-1'));
const filters = { state: 'all', book: 'all', ...((saved && saved.get()) || {}) };

async function page() {
  const sid = qp('s') || 'section-1';
  const data = await loadSection(sid);
  const { section, tests } = data;
  const title = `IELTS Listening – ${section.title}`;
  document.title = `${title} – Học TIẾNG ANH cùng thầy Trần Bằng`;
  const h1 = document.getElementById('il-title'); if (h1) h1.textContent = title;
  const sub = document.getElementById('il-subtitle'); if (sub && section.subtitle) sub.textContent = section.subtitle + ' · ' + (section.description || '');
  const sum = summarizeSection(tests);
  const books = sum.bookList;
  if (!STATE[filters.state]) filters.state = 'all';
  if (!books.some((b) => String(b) === filters.book)) filters.book = 'all';

  const render = () => {
    if (saved) saved.set(filters);
    const learner = currentLearner();
    const st = sectionStats(learner, tests);
    const visible = st.per.filter(({ t, s }) => (filters.book === 'all' || String(t.book) === filters.book)
      && (filters.state === 'all' || s.state === filters.state));
    const byBook = books.map((b) => ({ b, items: visible.filter((x) => x.t.book === b) })).filter((x) => x.items.length);

    const count = (k) => st.per.filter((x) => x.s.state === k).length;
    const chip = (k, label) => el('button', { type: 'button', class: 'il-chip' + (filters.state === k ? ' is-on' : ''), 'aria-pressed': filters.state === k ? 'true' : 'false',
      onclick: () => { filters.state = k; render(); } }, label, el('span', { class: 'il-chip-n' }, String(k === 'all' ? tests.length : count(k))));

    root.replaceChildren(
      profileBar(render),
      el('section', { class: 'il-overview', 'aria-label': 'Tổng quan' },
        el('dl', { class: 'il-ov-grid' },
          el('div', {}, el('dt', {}, 'Bài luyện tập'), el('dd', {}, String(sum.tests))),
          el('div', {}, el('dt', {}, 'Câu hỏi'), el('dd', {}, String(sum.questions))),
          el('div', {}, el('dt', {}, 'Bộ Cambridge'), el('dd', {}, String(sum.books))),
          el('div', {}, el('dt', {}, 'Đã hoàn thành'), el('dd', {}, `${st.completed}/${st.total}`)),
          el('div', {}, el('dt', {}, 'Điểm TB (lần gần nhất)'), el('dd', {}, st.avgPct == null ? '–' : fmtPct(st.avgPct)))),
        progressBar(st.completed, st.total, 'Tiến độ hoàn thành Section'),
        el('p', { class: 'ie-muted ie-small' }, 'Tiến độ lưu trên thiết bị này. Một bài nộp nhiều lần chỉ tính là một bài hoàn thành; điểm trung bình dùng điểm lần gần nhất của từng bài đã hoàn thành.'),
        st.resume ? el('p', { class: 'il-ov-resume' }, el('a', { class: 'btn btn-sm', href: practiceHref(section.id, st.resume.t.id) }, `Tiếp tục bài đang làm: Cambridge ${st.resume.t.book} Test ${st.resume.t.test}`)) : null),
      el('div', { class: 'il-filters', role: 'group', 'aria-label': 'Lọc danh sách bài' },
        el('div', { class: 'il-chips' }, chip('all', 'Tất cả'), chip('not_started', 'Chưa làm'), chip('in_progress', 'Đang làm'), chip('completed', 'Đã hoàn thành')),
        el('label', { class: 'il-book-filter' }, el('span', {}, 'Cambridge'),
          el('select', { class: 'ie-input ie-input-sm', onchange: (e) => { filters.book = e.target.value; render(); } },
            el('option', { value: 'all', selected: filters.book === 'all' }, 'Tất cả'),
            books.map((b) => el('option', { value: String(b), selected: filters.book === String(b) }, bookLabel(b)))))),
      ...(byBook.length ? byBook.map(({ b, items }) => el('section', { class: 'il-book', 'aria-labelledby': 'il-book-' + b },
        el('h2', { class: 'il-book-title', id: 'il-book-' + b }, bookLabel(b).toUpperCase()),
        el('ol', { class: 'il-tests' }, items.map(({ t, s }) => testCard(section.id, t, s)))))
        : [el('p', { class: 'ie-card ie-muted' }, 'Không có bài nào khớp bộ lọc.')]));
  };
  render();
}

function testCard(sid, t, s) {
  const [label, cls] = STATE[s.state] || STATE.not_started;
  const score = (a) => (a ? `${a.correctCount}/${a.maxScore}` : '–');
  const actions = [];
  if (s.state === 'in_progress') {
    actions.push(el('a', { class: 'btn btn-sm', href: practiceHref(sid, t.id) }, 'Tiếp tục', el('span', { class: 'ie-sr' }, ` Cambridge ${t.book} Test ${t.test}`)));
    if (s.latest) actions.push(el('a', { class: 'btn btn-sm btn-outline', href: resultHref(sid, t.id, s.latest.attemptId) }, 'Xem kết quả'));
  } else if (s.attempts) {
    const last = s.latest || s.lastAny;
    actions.push(el('a', { class: 'btn btn-sm', href: resultHref(sid, t.id, last.attemptId) }, 'Xem kết quả', el('span', { class: 'ie-sr' }, ` Cambridge ${t.book} Test ${t.test}`)));
    actions.push(el('a', { class: 'btn btn-sm btn-outline', href: practiceHref(sid, t.id, '&new=1') }, 'Làm lại'));
  } else {
    actions.push(el('a', { class: 'btn btn-sm', href: practiceHref(sid, t.id) }, 'Làm bài', el('span', { class: 'ie-sr' }, ` Cambridge ${t.book} Test ${t.test}`)));
  }
  return el('li', { class: 'il-test', 'data-test': t.id, 'data-state': s.state },
    el('div', { class: 'il-test-no', 'aria-hidden': 'true' }, el('small', {}, 'Test'), String(t.test)),
    el('div', { class: 'il-test-main' },
      el('p', { class: 'il-test-kicker' }, `Cambridge ${t.book} · Test ${t.test}`, t.status === 'needs_review' ? el('span', { class: 'ie-badge is-blank' }, 'Đáp án đang được rà soát') : null),
      el('h3', { class: 'il-test-title', lang: 'en' }, t.title),
      el('ul', { class: 'il-test-facts' },
        el('li', {}, `${t.questionCount} câu hỏi`),
        el('li', {}, 'Audio ' + fmtTime(t.durationSeconds)),
        el('li', {}, el('span', { class: 'ie-badge ' + cls }, label))),
      s.attempts ? el('ul', { class: 'il-test-scores' },
        el('li', {}, 'Gần nhất: ', el('strong', {}, score(s.latest))),
        el('li', {}, 'Cao nhất: ', el('strong', {}, score(s.best))),
        el('li', {}, `Đã làm ${s.attempts} lần`),
        el('li', {}, 'Ngày làm gần nhất: ' + fmtDay(s.lastAny.submittedAt))) : null),
    el('div', { class: 'il-test-actions' }, actions));
}

guard(root, page);
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
