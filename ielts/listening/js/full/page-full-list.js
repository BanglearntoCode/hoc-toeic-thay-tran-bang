// Trang danh sách 20 đề IELTS Listening Full Test (full-test.html). Chỉ tải index.json của 4 Section –
// KHÔNG tải đề, đáp án, audio hay transcript khi mở danh sách.
import { el } from '../../../js/ui.js';
import { profileBar } from '../../../js/profile.js';
import * as PS from '../progress-storage.js';
import { guard, fmtDateTime } from '../common.js';
import { fmtTime } from '../audio-player.js';
import { loadFullCatalog } from './full-catalog.js';
import { groupByBook } from './full-aggregate.mjs';
import { store, sync, examHref, resultHref, modeLabel, pad2 } from './full-shared.js';
import { testSummary, overallStats } from '../../../js/full-test/stats.mjs';
import { bandTable, BAND_NOTE } from '../../../js/full-test/band-score.mjs';

const root = document.getElementById('il-root');
const fmt1 = (x) => (x == null ? '–' : (Math.round(x * 10) / 10).toString().replace('.', ','));
let statMode = '';

async function list() {
  const cat = await loadFullCatalog();
  sync.start();
  const render = () => {
    const learner = PS.currentLearner();
    const history = store.history(learner);
    root.replaceChildren(
      profileBar(render),
      overview(cat, history, render),
      ...groupByBook(cat.tests).map((g) => bookGroup(g, learner, history)),
      bandInfo(),
      el('p', { class: 'ie-muted ie-small lf-local-note' }, store.available()
        ? 'Lịch sử và bản nháp Full Test được lưu trên trình duyệt của máy này theo từng học sinh. Đổi máy hoặc xóa dữ liệu trình duyệt sẽ không còn lịch sử.'
          + (sync.flagOn() ? ' Kết quả mỗi lượt đã chấm được gửi một bản tổng hợp cho giáo viên.' : ' Kết quả Full Test hiện chỉ lưu trên máy (chưa bật gửi lên Google Sheets).')
        : 'Trình duyệt đang chặn lưu dữ liệu: bài làm và lịch sử sẽ không được lưu.'));
  };
  render();
}

function overview(cat, history, rerender) {
  const st = overallStats(history, { mode: statMode || undefined });
  const ready = cat.tests.filter((t) => t.status === 'ready').length;
  const chip = (m, label) => el('button', { type: 'button', class: 'il-chip' + (statMode === m ? ' is-on' : ''), 'aria-pressed': String(statMode === m), onclick: () => { statMode = m; rerender(); } }, label);
  const latest = st.latest, best = st.best;
  return el('section', { class: 'lf-overview', 'aria-labelledby': 'lf-ov-h' },
    el('div', { class: 'lf-ov-head' },
      el('h2', { id: 'lf-ov-h' }, 'Thống kê của em'),
      el('div', { class: 'il-chips', role: 'group', 'aria-label': 'Lọc theo chế độ' }, chip('', 'Tất cả'), chip('practice', 'Practice'), chip('mock', 'Mock Test'))),
    el('dl', { class: 'lf-ov-grid' },
      el('div', {}, el('dt', {}, 'Đề đã hoàn thành'), el('dd', {}, `${st.completedTests}/${ready}`)),
      el('div', {}, el('dt', {}, 'Số lần làm'), el('dd', {}, String(st.scoredAttempts))),
      el('div', {}, el('dt', {}, 'Điểm gần nhất'), el('dd', {}, latest ? `${latest.rawScore}/40` : '–'), latest ? el('dd', { class: 'lf-ov-sub' }, 'Band ' + latest.bandLabel) : null),
      el('div', {}, el('dt', {}, 'Điểm cao nhất'), el('dd', {}, best ? `${best.rawScore}/40` : '–'), best ? el('dd', { class: 'lf-ov-sub' }, 'Band ' + best.bandLabel) : null),
      el('div', {}, el('dt', {}, 'Điểm trung bình'), el('dd', {}, st.avgRaw == null ? '–' : `${fmt1(st.avgRaw)}/40`))),
    st.sectionAccuracy.length ? el('div', { class: 'lf-ov-secs' },
      el('p', { class: 'lf-ov-cap' }, 'Tỷ lệ chính xác từng Section (mọi lượt đã chấm)'),
      el('ul', {}, st.sectionAccuracy.map((x) => el('li', {}, el('span', {}, `Section ${x.part}`),
        el('span', { class: 'fs-bar' }, el('span', { style: `width:${x.pct}%` })), el('strong', {}, fmt1(x.pct) + '%'))))) : null,
    st.series.length >= 2 ? chart(st.series) : null,
    !history.length ? el('p', { class: 'ie-muted' }, 'Em chưa làm đề Full Test nào. Chọn một đề bên dưới để bắt đầu.') : null);
}

/** Biểu đồ tiến bộ: điểm thô theo thời gian (SVG, không thư viện). */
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
  return el('section', { class: 'lf-book', 'aria-labelledby': 'lf-book-' + g.book },
    el('h2', { class: 'il-book-title', id: 'lf-book-' + g.book }, `CAMBRIDGE IELTS ${g.book}`),
    el('ul', { class: 'lf-tests' }, g.tests.map((t) => testCard(t, learner, history))));
}

function testCard(t, learner, history) {
  const head = [
    el('div', { class: 'lf-card-no', 'aria-hidden': 'true' }, el('small', {}, 'Đề'), pad2(t.displayOrder)),
    el('div', { class: 'lf-card-main' },
      el('h3', { class: 'lf-card-title' }, `Cambridge ${t.book}`, el('span', {}, ` – Test ${t.test}`)),
      el('p', { class: 'lf-card-facts' }, '4 Sections · 40 Questions', t.durationSeconds ? ` · ${fmtTime(t.durationSeconds)}` : '')),
  ];
  if (t.status !== 'ready') {
    return el('li', { class: 'lf-card is-updating', 'data-state': 'updating', 'data-id': t.id },
      head, el('span', { class: 'ie-badge is-soon lf-card-badge' }, 'Đang cập nhật'),
      el('p', { class: 'lf-card-note' }, 'Đề đang được bổ sung dữ liệu, chưa thể làm bài.'));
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
    el('span', { class: 'ie-badge lf-card-badge ' + badge[1] }, badge[0]),
    s.latest ? el('dl', { class: 'lf-card-score' },
      el('div', {}, el('dt', {}, 'Gần nhất'), el('dd', {}, `${s.latest.rawScore}/40`), el('dd', { class: 'lf-band-chip' }, 'Band ' + s.latest.bandLabel)),
      s.best && s.scoredAttempts > 1 ? el('div', {}, el('dt', {}, 'Cao nhất'), el('dd', {}, `${s.best.rawScore}/40`), el('dd', { class: 'lf-band-chip' }, 'Band ' + s.best.bandLabel)) : null) : null,
    s.latest ? el('p', { class: 'lf-card-when ie-muted ie-small' }, `${modeLabel(s.latest.mode)} · ${fmtDateTime(s.latest.submittedAt)}${s.scoredAttempts > 1 ? ` · ${s.scoredAttempts} lượt` : ''}`) : null,
    s.draft ? el('p', { class: 'lf-card-when ie-small' }, `Đang làm (${modeLabel(s.draft.mode)}) · Section ${s.draft.playingSection}`) : null,
    el('div', { class: 'lf-card-actions' }, actions));
}

function bandInfo() {
  return el('details', { class: 'lf-band-info' },
    el('summary', {}, 'Bảng quy đổi Band Score của khóa học'),
    el('table', { class: 'lf-band-table' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Số câu đúng / 40'), el('th', { scope: 'col' }, 'Band'))),
      el('tbody', {}, bandTable().map((r) => el('tr', {}, el('td', {}, r.min === r.max ? String(r.min) : `${r.min}–${r.max}`), el('td', {}, r.label))))),
    el('p', { class: 'ie-muted ie-small' }, BAND_NOTE));
}

guard(root, list);
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
