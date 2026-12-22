// Trang kết quả IELTS ACADEMIC READING FULL TEST: result.html?id=CAM15-T01&a=<attemptId>[&view=review|retry|vocab]
//   (mặc định)    Tổng quan: điểm /40, Band (bảng của khóa học), từng Passage, đúng/sai/trống, dạng câu, nút chức năng.
//   view=review   Chữa bài CHIA ĐÔI MÀN HÌNH: bài đọc (tô cá nhân + DẪN CHỨNG xanh lá) | câu hỏi, đáp án, giải thích. f=all|wrong|blank|flag
//   view=retry    Luyện lại câu sai / bỏ trống: giữ nguyên bài đọc và nhóm câu; chấm riêng, lưu riêng, KHÔNG đổi điểm gốc,
//                 KHÔNG gửi Google Sheets, không tính vào thành tích Full Test.
//   view=vocab    Ôn tập từ vựng của đề (dữ liệu Vocabulary v3 có sẵn của từng Passage). p=1|2|3|all
import { el, $$, modal, toast, errorCard, param, typeLabel } from '../../js/ui.js';
import { PassageView } from '../../js/passage-view.js?v=20261222h';
import { renderGroups } from '../../js/renderers.js?v=20261222h';
import { renderScoreHero } from '../../js/full-test/result-summary.js';
import { BAND_NOTE } from '../../js/full-test/band-score.mjs';
import { loadFullTestParts, DataError } from './rf-catalog.js';
import { scorerFor, answersFor, isAnswered } from './rf-grading.mjs';
import { RF_CONFIG as CFG } from './rf-config.js';
import { prefs, setPref, store, sync, currentLearner, listHref, examHref, resultHref, modeLabel, pad2 } from './rf-shared.js';
import { createEvidenceNav, createReviewer, reviewEntries, pairCard, paraphraseList } from '../../js/view-tools.js?v=20261222q';
import { createSplitLayout } from './rf-layout.js?v=20261222q';
import { createAnnotations } from '../../js/annotations/annotation-engine.js?v=20261222h';
import { annotatedQuestion, questionOf } from '../../js/annotations/annotation-reading.js?v=20261222h';
import { annOptions, notesOfAttempt } from './rf-annotations.js?v=20261222h';
import { fmtDateTime, fmtMinSec, fmt1, typeLabelOf } from './rf-common.js?v=20261222h';

const root = document.getElementById('rf-root');
const STATUS = { correct: ['Đúng', 'is-correct'], incorrect: ['Sai', 'is-wrong'], over_limit: ['Sai (vượt giới hạn từ)', 'is-wrong'], blank: ['Bỏ trống', 'is-blank'] };
const optText = (g, q, code) => (g.type === 'matching_information' ? '' : (q.options && q.options[code]) || (g.optionLabels && g.optionLabels[code]) || '');
const withText = (g, q, code) => { const t = code ? optText(g, q, code) : ''; return t && t !== code ? `${code} – ${t}` : code; };

/** Tập lessonId có bộ từ vựng; lỗi tải thì coi như không có. */
let vocabP = null;
const vocabIds = () => vocabP || (vocabP = import('../../js/vocab/hooks.js').then((V) => V.vocabLessonIds()).catch(() => new Set()));

async function boot() {
  root.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải kết quả…'));
  const id = param('id'), aid = param('a');
  const learner = currentLearner();
  let attempt = null;
  if (param('tmp') === '1') {
    try { const a = JSON.parse(sessionStorage.getItem(CFG.STORAGE_PREFIX + 'last') || 'null'); if (a && a.attemptId === aid) attempt = a; } catch (e) { /* bỏ qua */ }
  }
  if (!attempt) {
    const mine = store.attemptsFor(learner, id);
    attempt = (aid && mine.find((a) => a.attemptId === aid)) || (!aid ? mine[mine.length - 1] : null);
  }
  let data;
  try {
    if (!id) throw new DataError('Đường dẫn kết quả không hợp lệ.');
    data = await loadFullTestParts(id);
  } catch (e) {
    root.replaceChildren(el('div', { class: 'rf-narrow' }, errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải đề.', boot),
      el('p', {}, el('a', { class: 'btn btn-ghost', href: listHref() }, '← Về danh sách đề'))));
    return;
  }
  document.title = `Kết quả ${data.ft.title} – IELTS Reading Full Test`;
  if (!attempt) {
    root.replaceChildren(el('div', { class: 'rf-narrow' }, el('div', { class: 'ie-card' },
      el('p', { class: 'ie-error-title' }, 'Không tìm thấy kết quả này trên thiết bị'),
      el('p', {}, learner.guest ? 'Kết quả được lưu trên trình duyệt đã làm bài.' : `Kết quả được lưu theo hồ sơ học sinh trên trình duyệt đã làm bài (đang dùng hồ sơ ${learner.name}).`),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: examHref(id) }, 'Làm đề này'), el('a', { class: 'btn btn-ghost', href: listHref() }, 'Về danh sách đề')))));
    return;
  }
  sync.start();
  const ctx = { ...data, attempt, learner };
  const view = param('view');
  if (view === 'review') return showReview(ctx, param('f') || 'all');
  if (view === 'retry') return showRetry(ctx);
  if (view === 'vocab') return showVocab(ctx, param('p') || 'all');
  showOverview(ctx);
}

const crumbs = (ft, last) => el('nav', { class: 'ie-crumbs', 'aria-label': 'Đường dẫn' },
  el('a', { href: '../../index.html' }, 'Trang chủ'), ' › ', el('a', { href: '../index.html' }, 'IELTS'), ' › ', el('a', { href: '../reading.html' }, 'IELTS Reading'), ' › ',
  el('a', { href: listHref() }, 'Full Test'), ' › ', last ? [el('a', { href: resultHref(ft.id, null) }, ft.title), ' › ', el('span', { 'aria-current': 'page' }, last)] : el('span', { 'aria-current': 'page' }, ft.title));
const staleNote = (ctx) => (ctx.attempt.dataVersion && ctx.attempt.dataVersion !== ctx.dataVersion ? el('p', { class: 'ie-alert ie-alert-warn rf-stale' }, 'Dữ liệu đề đã được cập nhật sau lượt làm này; phần chữa bài hiển thị theo nội dung hiện tại.') : null);
const viewHref = (ctx, v, extra = '') => resultHref(ctx.ft.id, ctx.attempt.attemptId, `&view=${v}${extra}`);

// ======================================================================
// TỔNG QUAN
// ======================================================================
function showOverview(ctx) {
  const { ft, attempt: a, learner } = ctx;
  document.body.classList.remove('rf-body-app');
  const scored = a.status === 'scored' && Number.isInteger(a.rawScore);
  const info = el('section', { class: 'lf-res-info ie-card', 'aria-label': 'Thông tin lượt làm' },
    el('p', { class: 'ie-eyebrow' }, `KẾT QUẢ · IELTS ACADEMIC READING FULL TEST · ${modeLabel(a.mode)}`),
    el('h1', { class: 'lf-res-title' }, ft.title),
    el('dl', { class: 'lf-res-meta' },
      el('div', {}, el('dt', {}, 'Họ tên'), el('dd', {}, a.studentName || 'Khách')),
      el('div', {}, el('dt', {}, 'Lớp'), el('dd', {}, a.classCode || '–')),
      el('div', {}, el('dt', {}, 'Chế độ'), el('dd', {}, modeLabel(a.mode) + (a.autoSubmitted ? ' (hết giờ, tự nộp)' : ''))),
      el('div', {}, el('dt', {}, 'Bắt đầu'), el('dd', {}, fmtDateTime(a.startedAt))),
      el('div', {}, el('dt', {}, 'Nộp bài'), el('dd', {}, fmtDateTime(a.submittedAt))),
      el('div', {}, el('dt', {}, 'Tổng thời gian làm bài'), el('dd', {}, fmtMinSec(a.durationSeconds))),
      el('div', {}, el('dt', {}, 'Lượt làm'), el('dd', {}, a.attemptNo ? `Lần ${a.attemptNo}` : '–'))));
  const notice = param('timeout') === '1' ? el('p', { class: 'ie-alert ie-alert-warn', role: 'status' }, 'Hết 60 phút, bài đã được tự động nộp và chấm.') : null;
  const stale = staleNote(ctx);

  if (!scored) {
    root.replaceChildren(el('div', { class: 'lf-result rf-result' }, crumbs(ft), info,
      el('section', { class: 'ie-card lf-res-pending', role: 'alert' },
        el('h2', {}, 'Chưa chấm được lượt này'),
        el('p', {}, 'Bài làm của em đã được lưu nguyên vẹn nhưng dữ liệu đáp án của đề đang lỗi nên hệ thống chưa chấm và không quy đổi Band.'),
        el('ul', {}, (a.problems || []).map((p) => el('li', {}, p)))),
      el('nav', { class: 'lf-res-actions' }, el('a', { class: 'btn btn-ghost', href: listHref() }, 'Quay về danh sách đề'))));
    return;
  }
  const hero = renderScoreHero({ skillLabel: 'ACADEMIC READING', rawScore: a.rawScore, maxScore: a.maxScore, bandLabel: a.bandLabel,
    parts: a.parts.map((p) => ({ part: p.part, label: p.label, correct: p.correct, max: p.max })), counts: a.counts });
  const syncLine = el('p', { class: 'ie-sync', role: 'status' });
  const paintSync = () => {
    const st = sync.state(a.attemptId, learner);
    const lab = sync.label(st);
    syncLine.className = 'ie-sync ' + lab.cls;
    syncLine.replaceChildren(...[lab.text, (st.state === 'failed' || st.state === 'error') ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => sync.retryNow(a.attemptId) }, ' Gửi lại') : null].filter(Boolean));
  };
  paintSync(); sync.onChange((id2) => { if (id2 === a.attemptId) paintSync(); });

  const wrongN = a.wrongNumbers.length, blankN = a.blankNumbers.length;
  // Chỉ hiện khi ít nhất một Passage của đề có bộ từ vựng.
  const vocabLink = el('a', { class: 'btn btn-outline', href: viewHref(ctx, 'vocab', '&p=all'), hidden: true }, 'Ôn tập từ vựng của đề');
  vocabIds().then((ids) => { vocabLink.hidden = !ctx.items.some((it) => ids.has(it.lesson.id)); });
  const actions = el('nav', { class: 'lf-res-actions', 'aria-label': 'Chức năng sau khi nộp' },
    el('a', { class: 'btn', href: viewHref(ctx, 'review', '&f=all') }, 'Xem toàn bộ bài'),
    el('a', { class: 'btn btn-outline' + (wrongN ? '' : ' is-disabled'), href: viewHref(ctx, 'review', '&f=wrong'), 'aria-disabled': wrongN ? null : 'true' }, 'Chỉ xem câu sai', el('span', { class: 'lf-fbtn-n' }, String(wrongN))),
    el('a', { class: 'btn btn-outline' + (blankN ? '' : ' is-disabled'), href: viewHref(ctx, 'review', '&f=blank'), 'aria-disabled': blankN ? null : 'true' }, 'Xem câu bỏ trống', el('span', { class: 'lf-fbtn-n' }, String(blankN))),
    wrongN + blankN ? el('a', { class: 'btn btn-outline', href: viewHref(ctx, 'retry') }, 'Luyện lại câu sai') : null,
    vocabLink,
    el('a', { class: 'btn btn-ghost', href: '../../so-tay.html?khoa=ielts-reading-full&bai=' + encodeURIComponent(ft.id) }, 'Sổ tay câu sai'),
    el('a', { class: 'btn btn-ghost', href: examHref(ft.id) }, 'Làm lại đề'),
    el('a', { class: 'btn btn-ghost', href: listHref() }, 'Quay về danh sách đề'));

  const types = (a.typeStats || []).length ? el('section', { class: 'ie-card rf-types', 'aria-labelledby': 'rf-types-h' },
    el('h2', { id: 'rf-types-h', class: 'ie-h3' }, 'Kết quả theo dạng câu hỏi'),
    el('div', { class: 'ie-table-wrap', role: 'region', 'aria-label': 'Kết quả theo dạng câu hỏi', tabindex: 0 },
      el('table', { class: 'ie-type-table' },
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Dạng câu hỏi'), el('th', { scope: 'col' }, 'Đúng'), el('th', { scope: 'col' }, 'Tổng'), el('th', { scope: 'col' }, 'Tỷ lệ'))),
        el('tbody', {}, a.typeStats.map((t) => el('tr', {}, el('th', { scope: 'row' }, typeLabelOf(t.type)), el('td', {}, String(t.correct)), el('td', {}, String(t.total)),
          el('td', {}, el('span', { class: 'rf-type-pct' }, el('span', { class: 'fs-bar' }, el('span', { style: `width:${t.pct}%` })), fmt1(t.pct) + '%'))))))),
    el('p', { class: 'ie-muted ie-small' }, 'Dạng câu hỏi lấy theo phân loại trong database của từng Passage.')) : null;

  const secs = a.passageSeconds || {};
  const times = Object.keys(secs).length ? el('section', { class: 'ie-card rf-times' },
    el('h2', { class: 'ie-h3' }, 'Thời gian mở từng Passage'),
    el('ul', { class: 'rf-time-list' }, [1, 2, 3].map((p) => el('li', {}, el('span', {}, `Passage ${p}`), el('strong', {}, fmtMinSec(secs[p] || 0))))),
    el('p', { class: 'ie-muted ie-small' }, 'Đo bằng thời gian Passage đó đang mở trên màn hình (không tính lúc tạm dừng hoặc khi tab bị ẩn). Đây là ước tính phân bổ thời gian đọc, không phải thời gian trả lời từng câu.')) : null;

  const mine = notesOfAttempt(a, ctx.items);
  const notes = mine.length ? el('details', { class: 'ie-card rf-notes-sum' }, el('summary', {}, `Ghi chú của em trong lượt này (${mine.length})`),
    el('ul', {}, mine.map((n) => el('li', {}, el('strong', {}, [n.part ? `Passage ${n.part}` : 'Cả đề', n.kind === 'quick' ? (n.q ? 'Câu ' + n.q : null) : n.label].filter(Boolean).join(' · ') + ': '),
      n.text ? [el('q', {}, n.text.length > 80 ? n.text.slice(0, 80) + '…' : n.text), ' – '] : null, el('span', { class: 'an-note-text' }, n.note)))),
    el('p', { class: 'ie-muted ie-small' }, 'Bấm Xem toàn bộ bài để thấy ghi chú và phần đã tô ngay trên đề.')) : null;

  const history = store.attemptsFor(ctx.learner, ft.id);
  const hist = history.length > 1 ? el('section', { class: 'ie-card lf-hist' }, el('h2', { class: 'ie-h3' }, 'Các lượt làm đề này'),
    el('ol', {}, history.map((x) => el('li', { class: x.attemptId === a.attemptId ? 'is-current' : '' },
      el('a', { href: resultHref(ft.id, x.attemptId) }, `${fmtDateTime(x.submittedAt)} · ${modeLabel(x.mode)} · ${x.status === 'scored' ? `${x.rawScore}/${x.maxScore || 40} · Band ${x.bandLabel}` : 'chưa chấm'}`))))) : null;
  const retries = store.retries(ctx.learner).filter((r) => r.parentAttemptId === a.attemptId);
  const retryHist = retries.length ? el('section', { class: 'ie-card' }, el('h2', { class: 'ie-h3' }, 'Các lần luyện lại câu sai'),
    el('ul', {}, retries.map((r) => el('li', {}, `${fmtDateTime(r.at)} · đúng ${r.correct}/${r.total}`))),
    el('p', { class: 'ie-muted ie-small' }, 'Luyện lại không thay đổi điểm Full Test và không tính vào thành tích thi thử.')) : null;

  root.replaceChildren(el('div', { class: 'lf-result rf-result' }, crumbs(ft), notice, stale, info, hero, syncLine, actions, types, times, notes, retryHist, hist,
    el('p', { class: 'ie-muted ie-small' }, BAND_NOTE + ' Band chỉ quy đổi từ tổng số câu đúng trên 40 theo bảng Academic Reading của khóa học.')));
}

// ======================================================================
// CHỮA BÀI (chia đôi màn hình)
// ======================================================================
function showReview(ctx, filter) {
  const { ft, items, map, attempt: a } = ctx;
  if (a.status !== 'scored') return showOverview(ctx);
  const flagged = new Set(a.flaggedQuestions || []), total = a.maxScore || (a.rows || []).length;
  const rows = Object.fromEntries((a.rows || []).map((r) => [r.id, r]));
  const ann = createAnnotations(annOptions(a, items, {
    mode: 'review', fallback: a.annotations, current: () => String(layout.passage), bottomSel: '.ie-rv-foot',
    reveal: ({ part, side, item }) => {
      const p = Number(part), it = itemOf.get(p);
      const q = side === 'questions' && it && questionOf(it.view, item);
      if (q) rv.show(q.id); else if (p) go(p);
      if (layout.isNarrow()) layout.setMobileTab(side);
    },
  }));
  const back = el('a', { class: 'rf-tool rf-exit', href: resultHref(ft.id, a.attemptId), 'aria-label': 'Về trang kết quả' }, '←');
  const toolsHost = el('div', { class: 'rf-top-tools' }), settingsHost = el('span', {});
  const topbar = el('header', { class: 'rf-top' }, back,
    el('div', { class: 'rf-top-meta' }, el('span', { class: 'rf-top-skill' }, 'Chữa bài · Reading Full Test', el('span', { class: 'lf-mode-badge is-' + a.mode }, modeLabel(a.mode))),
      el('span', { class: 'rf-top-title' }, `${ft.title} · ${a.rawScore}/${total} · Band ${a.bandLabel}`)),
    toolsHost,
    el('div', { class: 'rf-top-actions' }, ann.button('rf-notes-btn'), settingsHost, a.wrongNumbers.length + a.blankNumbers.length ? el('a', { class: 'btn btn-sm btn-outline', href: viewHref(ctx, 'retry') }, 'Luyện lại câu sai') : null));

  const list = items.flatMap((it) => it.view.questionGroups.flatMap((g) => g.questions.map((q) => ({ g, q, passage: it.passage }))).sort((m, n) => m.q.number - n.q.number));
  const entries = reviewEntries(list, rows, a.responses || {}, (q) => flagged.has(q.number));
  const views = new Map(), itemOf = new Map(items.map((it) => [it.passage, it])), hosts = new Map();
  const passages = items.map((it) => {
    const pHost = el('div', { class: 'rf-passage-host' }), qHost = el('div', { class: 'rf-q-host' });
    hosts.set(it.passage, qHost);
    return { passage: it.passage, label: `Passage ${it.passage}`, range: map.ranges[it.passage - 1], it, pHost,
      passageNode: el('div', {}, el('p', { class: 'rf-kicker' }, `Reading Passage ${it.passage}`), pHost), questionNode: qHost };
  });
  let rv = null, ev = null, moving = false, haveVocab = new Set();
  const legend = el('p', { class: 'rf-legend', 'aria-label': 'Chú thích màu' },
    el('span', { class: 'rf-lg is-hl' }, 'Tô của em'), el('span', { class: 'rf-lg is-ev' }, 'Dẫn chứng đáp án'), el('span', { class: 'rf-lg is-ctx' }, 'Đoạn liên quan'), el('span', { class: 'rf-lg is-note' }, 'Ghi chú'));
  const layers = ann.layers({ evidence: list.some(({ q, passage }) => evidenceOf(itemOf.get(passage).lesson, q)) });
  const foot = el('div', { class: 'ie-rv-foot' });
  const layout = createSplitLayout({ topbar, toolsHost, settingsHost, passages, banner: staleNote(ctx), footer: foot, className: 'rf-review', questionsLabel: 'Chữa bài', current: 1,
    help: ['Bộ lọc áp dụng cho cả đề. Nút Trước, Sau và phím ← → tự sang Passage khác khi cần.', 'Bấm Xem dẫn chứng để tô đoạn trong bài đọc, rồi bấm Về chỗ đang đọc để quay lại.', 'Phần em tự tô và ghi chú khi làm bài vẫn được giữ nguyên.'],
    onPassage: (p) => {
      ann.settle();
      if (moving) return;
      // Bấm thẻ Passage: tới câu đầu tiên của Passage đó theo bộ lọc đang chọn.
      const x = rv.nav.visible().find((e) => e.passage === p);
      moving = true;
      if (x && rv.mode === 'one') rv.nav.show(x); else { place(p); rv.body.scrollTop = 0; if (rv.mode === 'list') jump(p); else if (!x) toast(`Passage ${p} không có câu nào trong mục đang lọc.`); }
      moving = false;
    } });
  root.replaceChildren(layout.app);
  document.body.classList.add('rf-body-app');
  for (const p of passages) {
    views.set(p.passage, new PassageView(p.pHost, p.it.lesson, { onPaint: (node) => ann.repaint(node) }));
    ann.addRoot(p.pHost, { part: p.passage, side: 'passage' });
  }
  layout.init();
  ev = createEvidenceNav({ pane: layout.readingPane, key: () => layout.passage, isNarrow: layout.isNarrow,
    toPassage: (p) => { go(p); if (layout.isNarrow()) layout.setMobileTab('passage'); }, toQuestions: () => layout.setMobileTab('questions') });

  /** Khu chữa bài dùng chung cho cả đề, đặt vào cột câu hỏi của Passage đang mở. */
  function place(p) { hosts.get(p).append(rv.head, layers, rv.body, legend); }
  function go(p) { const was = moving; moving = true; if (layout.passage !== p) layout.setPassage(p); if (!hosts.get(p).contains(rv.head)) place(p); moving = was; }
  function jump(p) { const n = rv.body.querySelector(`[data-passage="${p}"]`); layout.questionPane.scrollTop = n ? n.getBoundingClientRect().top - layout.questionPane.getBoundingClientRect().top + layout.questionPane.scrollTop - 8 : 0; }
  rv = createReviewer({
    entries, filter, mode: prefs().reviewMode === 'list' ? 'list' : 'one', onMode: (m) => setPref('reviewMode', m),
    onFilter: (f) => { history.replaceState(null, '', viewHref(ctx, 'review', '&f=' + f)); },
    card: (x) => entryCard(ctx, x, rows, itemOf.get(x.passage), views.get(x.passage), ev, ann),
    onShow: (x, mode) => {
      ev.clear();
      if (layout.isNarrow()) layout.setMobileTab('questions');
      if (x && mode === 'one') go(x.passage);
      layout.questionPane.scrollTop = 0;
      paintTabs();
    },
    foot: (x) => { const it = itemOf.get(x.passage); return haveVocab.has(it.lesson.id) ? el('p', { class: 'ie-rv-more' }, el('a', { href: '../vocab.html?l=' + encodeURIComponent(it.lesson.id) }, `Ôn từ bài này (Passage ${it.passage})`)) : null; },
  });
  function paintTabs() {
    if (!rv) return;
    const shown = rv.nav.visible();
    for (const p of passages) {
      const part = a.parts.find((x) => x.part === p.passage) || {};
      layout.setTabProgress(p.passage, rv.nav.filter.id === 'all' ? ` · ${part.correct}/${part.max}` : ` · ${shown.filter((x) => x.passage === p.passage).reduce((n, x) => n + rv.nav.filter.count(x), 0)} câu`, false);
    }
  }
  foot.append(rv.bar);
  place(layout.passage);
  rv.start();
  paintTabs();
  vocabIds().then((ids) => { haveVocab = ids; const x = rv.nav.current, more = x && rv.mode === 'one' && ids.has(itemOf.get(x.passage).lesson.id); if (more) rv.refreshFoot(); });
}

/** Một mục chữa bài: trạng thái, đáp án của em, đáp án đúng, giải thích, nút Xem dẫn chứng (chỉ khi dẫn chứng có thật trong bài). */
function entryCard(ctx, x, rows, it, pv, evNav, ann) {
  const { g, q } = x;
  const evidenceRow = (qq, number = x.number) => {
    const ev = evidenceOf(it.lesson, qq);
    if (!ev) return null;
    return el('div', { class: 'ie-ev-row' }, el('button', { type: 'button', class: 'btn btn-sm btn-outline rf-ev-btn', onclick: (e) => {
      ann.showEvidenceLayer();
      if (!evNav.open({ pv, ev, passage: it.passage, number, from: e.currentTarget })) toast('Không tìm thấy đoạn dẫn chứng trong bài đọc.');
    } }, ev.role === 'context' ? 'Xem đoạn liên quan' : 'Xem dẫn chứng'),
    ev.role === 'context' ? el('p', { class: 'ie-muted ie-small' }, 'Đoạn liên quan: bài đọc không nêu thông tin cần để kết luận câu này; đoạn được tô là nơi cần đối chiếu.') : null,
    ev.verification === 'auto_selected' ? el('p', { class: 'ie-muted ie-small' }, 'Trích đoạn gợi ý để tìm đúng đoạn văn, do máy chọn và chưa được giáo viên duyệt.') : null);
  };
  const instr = el('p', { class: 'ie-group-instruction rf-ritem-instr' }, g.instruction);
  let li;
  if (x.qs) li = pairCard({ g, qs: x.qs, rows, answers: ctx.attempt.responses, idPrefix: 'rf-r-', cls: 'rf-ritem', optText, withText, evidenceRow, extra: instr });
  else {
    const row = rows[q.id] || { status: 'blank' };
    const [label, cls] = STATUS[row.status] || STATUS.blank;
    const mine = String(ctx.attempt.responses[q.id] || '').trim();
    const [first, ...others] = q.acceptedAnswers;
    const firstText = optText(g, q, first);
    li = el('li', { class: 'ie-ritem rf-ritem ' + cls, id: 'rf-r-' + q.number, 'data-number': q.number },
      el('div', { class: 'ie-ritem-head' }, el('span', { class: 'ie-qnum' }, String(q.number)), el('span', { class: 'ie-badge ' + cls }, label), el('span', { class: 'ie-muted ie-small' }, typeLabel(g.type))),
      instr,
      el('p', { class: 'ie-ritem-prompt', lang: 'en' }, q.rowLabel ? el('em', {}, q.rowLabel + ': ') : null, q.prompt),
      el('dl', { class: 'ie-ritem-ans' },
        el('dt', {}, g.options && g.options.length ? 'Em chọn' : 'Em điền'),
        el('dd', { class: 'rf-mine' + (row.status === 'incorrect' || row.status === 'over_limit' ? ' is-wrong' : row.status === 'correct' ? ' is-ok' : '') }, mine ? withText(g, q, mine) : '(bỏ trống)'),
        el('dt', {}, 'Đáp án đúng'),
        el('dd', { class: 'rf-key' }, el('strong', {}, first), firstText && firstText !== first ? ' – ' + firstText : null,
          others.length ? el('span', { class: 'ie-muted' }, ` (cũng chấp nhận: ${others.join(' / ')})`) : null)),
      row.status === 'over_limit' ? el('p', { class: 'ie-muted ie-small' }, 'Câu trả lời vượt giới hạn số từ / số của đề nên không được tính.') : null,
      q.explanationVi ? el('p', { class: 'ie-explain' }, el('strong', {}, 'Giải thích: '), q.explanationVi) : null,
      paraphraseList(q),
      evidenceRow(q));
  }
  const sheet = annotatedQuestion({ ann, part: it.passage, lesson: it.view, g, qs: x.qs || [q], answers: ctx.attempt.responses });
  if (sheet) li.append(sheet);
  li.dataset.passage = it.passage;
  return li;
}

/** Dẫn chứng chỉ dùng khi database có evidence và trích đoạn thực sự có trong đoạn văn (không đoán theo từ khóa). */
function evidenceOf(lesson, q) {
  const ev = q.evidence;
  if (!ev || !ev.quote || !ev.paragraphId) return null;
  const p = lesson.paragraphs.find((x) => x.id === ev.paragraphId);
  if (!p || p.text.indexOf(ev.quote) < 0) return null;
  return ev;
}

// ======================================================================
// LUYỆN LẠI CÂU SAI / BỎ TRỐNG
// ======================================================================
function showRetry(ctx) {
  const { ft, items, map, attempt: a } = ctx;
  if (a.status !== 'scored') return showOverview(ctx);
  const targetIds = new Set((a.rows || []).filter((r) => r.status !== 'correct').map((r) => r.id));
  if (!targetIds.size) { toast('Lượt này không có câu sai hay bỏ trống.'); return showOverview(ctx); }
  const answers = {};
  let checked = false;
  const views = new Map(), hosts = new Map();
  const back = el('a', { class: 'rf-tool rf-exit', href: resultHref(ft.id, a.attemptId), 'aria-label': 'Về trang kết quả' }, '←');
  const toolsHost = el('div', { class: 'rf-top-tools' }), settingsHost = el('span', {});
  const prog = el('strong', {});
  const checkBtn = el('button', { type: 'button', class: 'btn btn-sm' }, 'Kiểm tra đáp án');
  const topbar = el('header', { class: 'rf-top' }, back,
    el('div', { class: 'rf-top-meta' }, el('span', { class: 'rf-top-skill' }, 'Luyện lại câu sai · Reading Full Test', el('span', { class: 'lf-mode-badge is-retry' }, 'Không tính điểm')),
      el('span', { class: 'rf-top-title' }, ft.title)),
    el('div', { class: 'rf-prog' }, el('span', { class: 'rf-prog-lb' }, 'Đã làm'), prog), toolsHost,
    el('div', { class: 'rf-top-actions' }, settingsHost, checkBtn));
  const banner = el('p', { class: 'ie-alert rf-banner', role: 'status' }, `Luyện lại ${targetIds.size} câu sai / bỏ trống với nguyên bài đọc và hướng dẫn. Đáp án chỉ hiện sau khi em bấm Kiểm tra. Kết quả luyện lại không thay đổi điểm Full Test.`);
  const rctx = { answers, flags: {}, locked: false, include: targetIds, onAnswer: (id, v) => { if (isAnswered(v)) answers[id] = v; else delete answers[id]; paint(); }, onFlag: () => {} };
  const passages = items.filter((it) => it.view.questionGroups.some((g) => g.questions.some((q) => targetIds.has(q.id)))).map((it) => {
    const pHost = el('div', { class: 'rf-passage-host' });
    const n = it.view.questionGroups.flatMap((g) => g.questions).filter((q) => targetIds.has(q.id)).length;
    const qHost = el('div', { class: 'rf-q-host' }, el('header', { class: 'rf-q-head' }, el('p', { class: 'rf-kicker' }, `Passage ${it.passage}`), el('h2', {}, `${n} câu cần luyện lại`)),
      ...renderGroups(it.view, rctx));
    hosts.set(it.passage, qHost);
    return { passage: it.passage, label: `Passage ${it.passage}`, it, pHost, passageNode: el('div', {}, el('p', { class: 'rf-kicker' }, `Reading Passage ${it.passage}`), pHost), questionNode: qHost };
  });
  const layout = createSplitLayout({ topbar, toolsHost, settingsHost, passages, banner, className: 'rf-retry', current: passages[0].passage });
  root.replaceChildren(layout.app);
  document.body.classList.add('rf-body-app');
  // Phần đã tô trong bài đọc vẫn hiện để đọc lại; đây là luyện thêm nên không ghi highlight mới.
  const ann = createAnnotations(annOptions(a, items, { mode: 'review', fallback: a.annotations, current: () => String(layout.passage) }));
  for (const p of passages) {
    views.set(p.passage, new PassageView(p.pHost, p.it.lesson));
    ann.addRoot(p.pHost, { part: p.passage, side: 'passage' });
  }
  layout.init();
  function paint() {
    const done = [...targetIds].filter((id) => isAnswered(answers[id])).length;
    prog.textContent = `${done}/${targetIds.size}`;
    for (const p of passages) {
      const ids = p.it.lesson.questionGroups.flatMap((g) => g.questions).filter((q) => targetIds.has(q.id));
      layout.setTabProgress(p.passage, ` · ${ids.filter((q) => isAnswered(answers[q.id])).length}/${ids.length}`, false);
    }
  }
  paint();
  checkBtn.addEventListener('click', async () => {
    if (checked) { location.href = resultHref(ft.id, a.attemptId); return; }
    const missing = [...targetIds].filter((id) => !isAnswered(answers[id])).length;
    if (missing) {
      const v = await modal({ title: 'Kiểm tra đáp án?', body: el('p', {}, `Em còn ${missing} câu chưa trả lời. Sau khi kiểm tra, đáp án đúng sẽ hiện ra.`),
        buttons: [{ label: 'Kiểm tra', value: 'ok' }, { label: 'Làm tiếp', value: null, cls: 'btn-ghost' }] });
      if (v !== 'ok') return;
    }
    checked = true;
    let correct = 0; const rows = [];
    for (const p of passages) {
      const res = scorerFor(p.it.lesson)(p.it.lesson, answersFor(p.it.lesson, answers));   // cùng bộ chấm với Full Test
      for (const r of res.rows) {
        if (!targetIds.has(r.id)) continue;
        const full = map.byId.get(r.id).fullTestQuestionNumber;
        rows.push({ id: r.id, number: full, status: r.status });
        if (r.status === 'correct') correct++;
        const host = hosts.get(p.passage);
        const node = host.querySelector(`#ie-q-${full}`) || host.querySelector(`[data-qid="${CSS.escape(r.id)}"]`);
        const g = p.it.view.questionGroups.find((x) => x.questions.some((q) => q.id === r.id));
        const q = g.questions.find((x) => x.id === r.id);
        const [lb, cls] = STATUS[r.status] || STATUS.blank;
        const ev = evidenceOf(p.it.lesson, q);
        const fb = el('div', { class: 'rf-retry-fb ' + cls },
          el('p', {}, el('span', { class: 'ie-badge ' + cls }, `Câu ${full}: ${lb}`), ' Đáp án: ', el('strong', {}, (g.unorderedAnswers && g.type === 'choose_two' ? g.unorderedAnswers.join(', ') : q.acceptedAnswers.join(' / ')))),
          q.explanationVi ? el('p', { class: 'ie-explain' }, q.explanationVi) : null,
          ev ? el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => { layout.setPassage(p.passage); if (layout.isNarrow()) layout.setMobileTab('passage'); views.get(p.passage).showEvidence(ev); } }, 'Xem dẫn chứng') : null);
        if (node) (node.closest('.ie-q') || node).after(fb);
      }
    }
    for (const h of hosts.values()) h.querySelectorAll('input, select').forEach((i) => { i.disabled = true; });
    rows.sort((x, y) => x.number - y.number);
    store.addRetry(ctx.learner, { retryId: 'RR' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), parentAttemptId: a.attemptId, fullTestId: ft.id,
      at: new Date().toISOString(), total: targetIds.size, correct, rows, answers: { ...answers } });
    checkBtn.textContent = 'Về trang kết quả';
    toast(`Luyện lại: đúng ${correct}/${targetIds.size}. Điểm Full Test giữ nguyên.`);
  });
}

// ======================================================================
// ÔN TẬP TỪ VỰNG CỦA ĐỀ (dùng lại Vocabulary v3 – không tạo dữ liệu mới)
// ======================================================================
async function showVocab(ctx, which) {
  const { ft, items, attempt: a } = ctx;
  document.body.classList.remove('rf-body-app');
  root.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải từ vựng…'));
  let D, L, Sp;
  try { [D, L, Sp] = await Promise.all([import('../../js/vocab/data.js'), import('../../js/vocab/logic.js'), import('../../js/vocab/speech.js')]); }
  catch (e) { root.replaceChildren(errorCard('Không tải được module từ vựng.', () => showVocab(ctx, which))); return; }
  let dict = {};
  const sets = [];
  try { dict = await D.loadDictionary(); } catch (e) { /* xử lý bên dưới */ }
  for (const it of items) {
    try { const v = await D.loadLessonVocab(it.lesson.id); sets.push({ it, items: v.items }); }
    catch (e) { sets.push({ it, items: [], error: e.message || 'Bài này chưa có bộ từ vựng.' }); }
  }
  const tab = (p, label) => el('a', { class: 'il-chip' + (which === p ? ' is-on' : ''), 'aria-current': which === p ? 'page' : null, href: viewHref(ctx, 'vocab', '&p=' + p) }, label);
  const shown = which === 'all' ? sets : sets.filter((s) => String(s.it.passage) === which);
  const words = [];
  for (const s of shown) for (const x of s.items) { const w = dict[x.wordId]; if (w) words.push({ w, x, passage: s.it.passage }); }
  const flash = words.length ? flashcards(words, L, Sp) : null;
  root.replaceChildren(el('div', { class: 'lf-result rf-result rf-vocab' }, crumbs(ft, 'Từ vựng'),
    el('section', { class: 'ie-card' },
      el('p', { class: 'ie-eyebrow' }, 'ÔN TẬP TỪ VỰNG CỦA ĐỀ'),
      el('h1', { class: 'lf-res-title' }, ft.title),
      el('div', { class: 'il-chips', role: 'navigation', 'aria-label': 'Chọn nhóm từ vựng' }, tab('1', 'Từ vựng Passage 1'), tab('2', 'Từ vựng Passage 2'), tab('3', 'Từ vựng Passage 3'), tab('all', 'Ôn tập toàn bộ đề')),
      el('p', { class: 'ie-muted ie-small' }, 'Từ vựng lấy từ bộ Vocabulary v3 có sẵn của từng Passage (nghĩa, từ loại, IPA, ví dụ). Phần học thẻ có ghi nhớ tiến độ nằm ở Kho từ vựng.'),
      el('div', { class: 'ie-btn-row' }, shown.filter((s) => s.items.length).map((s) => el('a', { class: 'btn btn-sm btn-ghost', href: `../vocab.html?l=${encodeURIComponent(s.it.lesson.id)}` }, `Học thẻ / Quiz Passage ${s.it.passage}`)),
        el('a', { class: 'btn btn-sm btn-ghost', href: resultHref(ft.id, a.attemptId) }, '← Về trang kết quả'))),
    flash,
    ...shown.map((s) => el('section', { class: 'ie-card rf-vsec', 'aria-labelledby': 'rf-v-' + s.it.passage },
      el('h2', { class: 'ie-h3', id: 'rf-v-' + s.it.passage }, `Passage ${s.it.passage} · ${s.it.lesson.title}`, el('span', { class: 'ie-muted ie-small' }, s.items.length ? ` · ${s.items.length} từ` : '')),
      s.items.length ? el('ul', { class: 'rf-words' }, s.items.map((x) => { const w = dict[x.wordId]; return w ? wordRow(w, x, L, Sp) : null; }))
        : el('p', { class: 'ie-muted' }, 'Passage này chưa có bộ từ vựng trong database.')))));
}

function wordRow(w, x, L, Sp) {
  return el('li', { class: 'rf-word' },
    el('div', { class: 'rf-word-head' }, el('strong', { lang: 'en' }, w.lemma), el('span', { class: 'ie-muted ie-small' }, ' · ' + L.posLabel(w.pos)),
      w.ipaGB ? el('span', { class: 'rf-ipa', lang: 'en-GB' }, ' ' + w.ipaGB) : null,
      Sp.speechSupported() ? el('button', { type: 'button', class: 'ie-linkbtn rf-say', 'aria-label': 'Phát âm ' + w.lemma, onclick: () => Sp.speak(w.lemma) }, '🔊') : null),
    el('p', { class: 'rf-word-vi' }, w.meaningVi),
    x.exampleEn ? el('p', { class: 'rf-word-ex' }, el('span', { lang: 'en' }, x.exampleEn), x.exampleVi ? el('span', { class: 'ie-muted' }, ' – ' + x.exampleVi) : null) : null);
}

/** Flashcard nhanh trên đúng các từ của đề (lật thẻ, trước / sau, xáo trộn). Không ghi tiến độ SRS. */
function flashcards(words, L, Sp) {
  let order = words.map((_, i) => i), i = 0, flipped = false;
  const front = el('div', { class: 'rf-fc-face rf-fc-front' });
  const backF = el('div', { class: 'rf-fc-face rf-fc-back' });
  const card = el('button', { type: 'button', class: 'rf-fc', 'aria-live': 'polite', onclick: () => { flipped = !flipped; paint(); } }, front, backF);
  const count = el('span', { class: 'ie-muted ie-small' });
  function paint() {
    const { w, x, passage } = words[order[i]];
    front.replaceChildren(el('p', { class: 'rf-fc-word', lang: 'en' }, w.lemma), el('p', { class: 'ie-muted' }, L.posLabel(w.pos) + (w.ipaGB ? ' · ' + w.ipaGB : '')), el('p', { class: 'ie-small ie-muted' }, `Passage ${passage} · bấm để lật`));
    backF.replaceChildren(...[el('p', { class: 'rf-fc-vi' }, w.meaningVi), x.exampleEn ? el('p', { lang: 'en' }, x.exampleEn) : null, x.exampleVi ? el('p', { class: 'ie-muted' }, x.exampleVi) : null].filter(Boolean));
    card.classList.toggle('is-flipped', flipped);
    card.setAttribute('aria-label', flipped ? `Nghĩa: ${w.meaningVi}` : `Từ: ${w.lemma}. Bấm để xem nghĩa.`);
    count.textContent = `Thẻ ${i + 1}/${words.length}`;
  }
  const go = (d) => { i = (i + d + words.length) % words.length; flipped = false; paint(); };
  paint();
  return el('section', { class: 'ie-card rf-flash', 'aria-label': 'Flashcard từ vựng của đề' },
    el('h2', { class: 'ie-h3' }, 'Flashcard'), card,
    el('div', { class: 'ie-btn-row rf-fc-nav' },
      el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => go(-1) }, '← Trước'), count,
      el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => go(1) }, 'Sau →'),
      el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => { order = order.map((v) => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map((p) => p[1]); i = 0; flipped = false; paint(); } }, 'Xáo trộn'),
      Sp.speechSupported() ? el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => Sp.speak(words[order[i]].w.lemma) }, '🔊 Phát âm') : null));
}

boot();
