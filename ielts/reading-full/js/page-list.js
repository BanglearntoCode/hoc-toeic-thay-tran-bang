// Trang danh sách IELTS ACADEMIC READING FULL TEST (reading-full/index.html).
// Chỉ tải index.json của 3 Passage – KHÔNG tải bài đọc hay đáp án khi mở danh sách.
// Giao diện đồng bộ với IELTS Listening Full Test (dùng chung lớp .lf-* / .fs-* của listening/css/full-test.css).
import { el, errorCard } from '../../js/ui.js';
import { profileBar } from '../../js/profile.js';
import { testSummary, overallStats } from '../../js/full-test/stats.mjs';
import { bandTable, BAND_NOTE } from '../../js/full-test/band-score.mjs';
import { loadFullCatalog, DataError } from './rf-catalog.js';
import { groupByBook } from './rf-aggregate.mjs';
import { store, sync, currentLearner, examHref, resultHref, modeLabel, pad2 } from './rf-shared.js';
import { fmtDateTime, fmt1, typeLabelOf } from './rf-common.js?v=20261222h';

const root = document.getElementById('rf-root');
let statMode = '';

async function guard(fn) {
  root.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải danh sách đề…'));
  try { await fn(); }
  catch (e) { root.replaceChildren(errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải dữ liệu.', () => guard(fn))); }
}

async function list() {
  const cat = await loadFullCatalog();
  sync.start();
  const render = () => {
    const learner = currentLearner();
    const history = store.history(learner);
    root.replaceChildren(
      profileBar(render),
      overview(cat, history, render),
      ...groupByBook(cat.tests).map((g) => bookGroup(g, learner, history)),
      ...[dataReport(cat), bandInfo()].filter(Boolean),
      el('p', { class: 'ie-muted ie-small lf-local-note' }, store.available()
        ? 'Lịch sử và bản nháp Reading Full Test được lưu trên trình duyệt của máy này theo từng học sinh, tách riêng khỏi Listening Full Test và các bài luyện từng Passage. Đổi máy hoặc xóa dữ liệu trình duyệt sẽ không còn lịch sử.'
          + (sync.flagOn() ? ' Kết quả mỗi lượt đã chấm được gửi một bản tổng hợp cho giáo viên.' : ' Kết quả Reading Full Test hiện chỉ lưu trên máy (chưa bật gửi lên Google Sheets).')
        : 'Trình duyệt đang chặn lưu dữ liệu: bài làm và lịch sử sẽ không được lưu.'));
  };
  render();
}

function overview(cat, history, rerender) {
  const st = overallStats(history, { mode: statMode || undefined });
  const ready = cat.tests.filter((t) => t.status === 'ready').length;
  const chip = (m, label) => el('button', { type: 'button', class: 'il-chip' + (statMode === m ? ' is-on' : ''), 'aria-pressed': String(statMode === m), onclick: () => { statMode = m; rerender(); } }, label);
  const types = typeTotals(history.filter((a) => a.status === 'scored' && (!statMode || a.mode === statMode)));
  return el('section', { class: 'lf-overview', 'aria-labelledby': 'rf-ov-h' },
    el('div', { class: 'lf-ov-head' },
      el('h2', { id: 'rf-ov-h' }, 'Thống kê Reading Full Test của em'),
      el('div', { class: 'il-chips', role: 'group', 'aria-label': 'Lọc theo chế độ' }, chip('', 'Tất cả'), chip('practice', 'Practice'), chip('mock', 'Mock Test'))),
    el('dl', { class: 'lf-ov-grid' },
      el('div', {}, el('dt', {}, 'Đề đã hoàn thành'), el('dd', {}, `${st.completedTests}/${ready}`)),
      el('div', {}, el('dt', {}, 'Số lần làm'), el('dd', {}, String(st.scoredAttempts))),
      el('div', {}, el('dt', {}, 'Điểm gần nhất'), el('dd', {}, st.latest ? `${st.latest.rawScore}/40` : '–'), st.latest ? el('dd', { class: 'lf-ov-sub' }, 'Band ' + st.latest.bandLabel) : null),
      el('div', {}, el('dt', {}, 'Điểm cao nhất'), el('dd', {}, st.best ? `${st.best.rawScore}/40` : '–'), st.best ? el('dd', { class: 'lf-ov-sub' }, 'Band ' + st.best.bandLabel) : null),
      el('div', {}, el('dt', {}, 'Điểm trung bình'), el('dd', {}, st.avgRaw == null ? '–' : `${fmt1(st.avgRaw)}/40`))),
    st.sectionAccuracy.length ? el('div', { class: 'lf-ov-secs' },
      el('p', { class: 'lf-ov-cap' }, 'Tỷ lệ chính xác từng Passage (mọi lượt đã chấm)'),
      el('ul', {}, st.sectionAccuracy.map((x) => el('li', {}, el('span', {}, `Passage ${x.part}`),
        el('span', { class: 'fs-bar' }, el('span', { style: `width:${x.pct}%` })), el('strong', {}, fmt1(x.pct) + '%'))))) : null,
    types.length ? el('details', { class: 'rf-ov-types' }, el('summary', {}, 'Tỷ lệ đúng theo dạng câu hỏi'),
      el('table', { class: 'ie-type-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Dạng câu hỏi'), el('th', { scope: 'col' }, 'Đúng'), el('th', { scope: 'col' }, 'Tỉ lệ'))),
        el('tbody', {}, types.map((t) => el('tr', {}, el('th', { scope: 'row' }, typeLabelOf(t.type)), el('td', {}, `${t.correct}/${t.total}`), el('td', {}, fmt1((100 * t.correct) / t.total) + '%')))))) : null,
    st.series.length >= 2 ? chart(st.series) : null,
    !history.length ? el('p', { class: 'ie-muted' }, 'Em chưa làm đề Reading Full Test nào.') : null);
}

function typeTotals(attempts) {
  const m = new Map();
  for (const a of attempts) for (const t of a.typeStats || []) {
    const x = m.get(t.type) || { type: t.type, correct: 0, total: 0 };
    x.correct += t.correct; x.total += t.total; m.set(t.type, x);
  }
  return [...m.values()].filter((x) => x.total > 0);
}

/** Biểu đồ tiến bộ: điểm thô theo thời gian (SVG, không thư viện) – cùng kiểu với Listening Full Test. */
function chart(series) {
  const pts = series.slice(-20);
  const W = 560, H = 150, P = 26;
  const x = (i) => P + (pts.length === 1 ? 0 : (i * (W - 2 * P)) / (pts.length - 1));
  const y = (v) => H - P - (v / 40) * (H - 2 * P);
  const ns = 'http://www.w3.org/2000/svg';
  const mk = (k, a) => { const n = document.createElementNS(ns, k); for (const [kk, v] of Object.entries(a)) n.setAttribute(kk, v); return n; };
  const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'lf-chart', role: 'img', 'aria-label': 'Biểu đồ điểm các lượt gần nhất: ' + pts.map((p) => p.raw + '/40').join(', ') });
  for (const v of [0, 10, 20, 30, 40]) {
    svg.append(mk('line', { x1: P, x2: W - P, y1: y(v), y2: y(v), class: 'lf-chart-grid' }));
    const t = mk('text', { x: 4, y: y(v) + 4, class: 'lf-chart-ax' }); t.textContent = String(v); svg.append(t);
  }
  svg.append(mk('polyline', { points: pts.map((p, i) => `${x(i)},${y(p.raw)}`).join(' '), class: 'lf-chart-line' }));
  pts.forEach((p, i) => {
    const c = mk('circle', { cx: x(i), cy: y(p.raw), r: 4.5, class: 'lf-chart-dot is-' + p.mode });
    const tt = mk('title', {}); tt.textContent = `${p.testId} · ${modeLabel(p.mode)} · ${p.raw}/40 · Band ${p.bandLabel}`; c.append(tt);
    svg.append(c);
  });
  return el('figure', { class: 'lf-chart-wrap' }, svg, el('figcaption', { class: 'ie-muted ie-small' }, 'Tiến bộ qua các lượt gần nhất (chấm tròn đỏ: Mock Test, xanh: Practice).'));
}

function bookGroup(g, learner, history) {
  return el('section', { class: 'lf-book', 'aria-labelledby': 'rf-book-' + g.book },
    el('h2', { class: 'il-book-title', id: 'rf-book-' + g.book }, `CAMBRIDGE IELTS ${g.book}`),
    el('ul', { class: 'lf-tests' }, g.tests.map((t) => testCard(t, learner, history))));
}

function testCard(t, learner, history) {
  const head = [
    el('div', { class: 'lf-card-no', 'aria-hidden': 'true' }, el('small', {}, 'Đề'), pad2(t.displayOrder)),
    el('div', { class: 'lf-card-main' },
      el('h3', { class: 'lf-card-title' }, `Cambridge ${t.book}`, el('span', {}, ` – Test ${t.test}`)),
      el('p', { class: 'lf-card-facts' }, `3 Passages · ${t.questionCount || 40} Questions · 60 minutes`)),
  ];
  if (t.status !== 'ready') {
    return el('li', { class: 'lf-card is-updating', 'data-state': 'updating', 'data-id': t.id },
      head, el('span', { class: 'ie-badge is-soon lf-card-badge' }, 'Đang cập nhật'),
      el('p', { class: 'lf-card-note' }, 'Đề đang được bổ sung dữ liệu, chưa thể làm bài.'),
      el('details', { class: 'rf-card-why' }, el('summary', {}, 'Chi tiết dữ liệu'), el('ul', {}, t.problems.map((p) => el('li', {}, p)))));
  }
  const s = testSummary(history, t.id, store.getDraft(learner, t.id));
  const badge = { not_started: ['Chưa làm', 'is-soon'], in_progress: ['Đang làm', 'is-progress'], completed: ['Đã hoàn thành', 'is-open'], submitted: ['Chưa chấm được', 'is-wrong'] }[s.state];
  const actions = [];
  if (s.state === 'in_progress') {
    actions.push(el('a', { class: 'btn btn-sm', href: examHref(t.id) }, 'Tiếp tục'));
    if (s.latest) actions.push(el('a', { class: 'btn btn-sm btn-ghost', href: resultHref(t.id, s.latest.attemptId) }, 'Xem kết quả'));
  } else if (s.state === 'completed' || s.state === 'submitted') {
    actions.push(el('a', { class: 'btn btn-sm', href: examHref(t.id) }, 'Làm lại'));
    if (s.lastAny) actions.push(el('a', { class: 'btn btn-sm btn-outline', href: resultHref(t.id, (s.latest || s.lastAny).attemptId) }, 'Xem kết quả'));
  } else actions.push(el('a', { class: 'btn btn-sm', href: examHref(t.id) }, 'Bắt đầu'));
  return el('li', { class: 'lf-card', 'data-state': s.state, 'data-id': t.id },
    head,
    el('p', { class: 'rf-card-passages ie-small' }, t.passages.map((p) => el('span', {}, `P${p.passage}: ${p.questionCount} câu`))),
    el('span', { class: 'ie-badge lf-card-badge ' + badge[1] }, badge[0]),
    s.latest ? el('dl', { class: 'lf-card-score' },
      el('div', {}, el('dt', {}, 'Gần nhất'), el('dd', {}, `${s.latest.rawScore}/40`), el('dd', { class: 'lf-band-chip' }, 'Band ' + s.latest.bandLabel)),
      s.best && s.scoredAttempts > 1 ? el('div', {}, el('dt', {}, 'Cao nhất'), el('dd', {}, `${s.best.rawScore}/40`), el('dd', { class: 'lf-band-chip' }, 'Band ' + s.best.bandLabel)) : null) : null,
    s.latest ? el('p', { class: 'lf-card-when ie-muted ie-small' }, `${modeLabel(s.latest.mode)} · ${fmtDateTime(s.latest.submittedAt)}${s.scoredAttempts > 1 ? ` · ${s.scoredAttempts} lượt` : ''}`) : null,
    s.draft ? el('p', { class: 'lf-card-when ie-small' }, `Đang làm (${modeLabel(s.draft.mode)}) · Passage ${s.draft.currentPassage || 1}`) : null,
    el('div', { class: 'lf-card-actions' }, actions));
}

/** Báo cáo dữ liệu cho giáo viên: đề chưa đủ, bài không xác định được nguồn Cambridge. */
function dataReport(cat) {
  const bad = cat.tests.filter((t) => t.status !== 'ready');
  // Bài luyện không thuộc sách Cambridge (8 bài Passage 1 cũ) là bình thường, không phải lỗi dữ liệu → không liệt kê.
  const orphans = cat.orphans.filter((o) => !/thiếu book\/test/.test(o.problem));
  if (!bad.length && !orphans.length && !cat.loadErrors.length) return null;
  return el('details', { class: 'lf-band-info rf-data-report' },
    el('summary', {}, `Tình trạng dữ liệu: ${cat.tests.length - bad.length}/${cat.tests.length} đề sẵn sàng`),
    cat.loadErrors.length ? el('ul', {}, cat.loadErrors.map((x) => el('li', {}, x))) : null,
    bad.length ? el('p', { class: 'ie-small' }, `Đề đang cập nhật: ${bad.map((t) => t.id).join(', ')}.`) : null,
    orphans.length ? el('div', {}, el('p', { class: 'ie-small' }, 'Bài chưa ghép được vào Full Test (không trộn sang đề khác):'),
      el('ul', { class: 'ie-small' }, orphans.map((o) => el('li', {}, `Passage ${o.passage} · ${o.title || o.id}: ${o.problem}`)))) : null);
}

function bandInfo() {
  return el('details', { class: 'lf-band-info' },
    el('summary', {}, 'Bảng quy đổi IELTS Academic Reading Band Score của khóa học'),
    el('table', { class: 'lf-band-table' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Số câu đúng / 40'), el('th', { scope: 'col' }, 'Band'))),
      el('tbody', {}, bandTable().map((r) => el('tr', {}, el('td', {}, r.min === r.max ? String(r.min) : `${r.min}–${r.max}`), el('td', {}, r.label))))),
    el('p', { class: 'ie-muted ie-small' }, BAND_NOTE));
}

guard(list);
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
