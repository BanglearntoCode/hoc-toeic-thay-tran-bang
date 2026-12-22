// Trang kết quả IELTS Listening Full Test: full-test-result.html?id=CAM15-T01&a=<attemptId>
// - Điểm 40 câu, Band (bảng của khóa học), điểm từng Section, đúng / sai / bỏ trống, Section tốt nhất / cần cải thiện.
// - Chữa cả 40 câu trong một khung (review/review-workspace.js): câu 27 tự mở audio, transcript và mốc nghe của Section 3
//   (mốc KHÔNG cộng thời lượng các Section trước vì mỗi Section là một file riêng).
// - Luyện lại câu sai / bỏ trống: chấm riêng, lưu riêng, không đổi điểm Full Test, không gửi Google Sheets.
import { el, modal } from '../../../js/ui.js';
import * as PS from '../progress-storage.js';
import { guard, qp, fmtDateTime } from '../common.js';
import { fmtTime, svgIcon } from '../audio-player.js';
import { renderTest } from '../question-renderer.js?v=20261222h';
import { LS, questionBlocks } from '../focus-ui.js';
import { questionStates, keyMap, isSetGroup } from '../scoring.js';
import { loadAnswers, DataError } from '../data-loader.js';
import { loadFullTestParts } from './full-catalog.js';
import { createSequencer } from './audio-sequencer.js';
import { gradeFullTest, ScoreError } from './full-grading.js';
import { FULL_CONFIG as CFG } from './full-config.js';
import { store, sync, listHref, examHref, modeLabel } from './full-shared.js';
import { renderScoreHero } from '../../../js/full-test/result-summary.js';
import { newAttemptId } from '../../../js/full-test/attempt-store.mjs';
import { fullMeta } from '../listening-annotations.js?v=20261222h';
import { mountResult } from '../review/result-shell.js?v=20261222h';

const root = document.getElementById('il-root');
const RLABEL = { correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', unknown: 'Chưa chấm' };

async function page() {
  const id = qp('id'), aid = new URLSearchParams(location.search).get('a') || '';
  if (!id) throw new DataError('Đường dẫn kết quả không hợp lệ.');
  const learner = PS.currentLearner();
  let attempt = null;
  if (new URLSearchParams(location.search).get('tmp') === '1') {
    try { const a = JSON.parse(sessionStorage.getItem(CFG.STORAGE_PREFIX + 'last') || 'null'); if (a && a.attemptId === aid) attempt = a; } catch (e) { /* bỏ qua */ }
  }
  if (!attempt) {
    const mine = store.attemptsFor(learner, id);
    attempt = (aid && mine.find((a) => a.attemptId === aid)) || (!aid ? mine[mine.length - 1] : null);
  }
  const { ft, parts } = await loadFullTestParts(id);
  document.title = `Kết quả ${ft.title} – IELTS Listening Full Test`;
  if (!attempt) {
    root.replaceChildren(el('div', { class: 'ie-card' },
      el('p', { class: 'ie-error-title' }, 'Không tìm thấy kết quả này trên thiết bị'),
      el('p', {}, learner.guest ? 'Kết quả được lưu trên trình duyệt đã làm bài.' : `Kết quả được lưu theo hồ sơ học sinh trên trình duyệt đã làm bài (đang dùng hồ sơ ${learner.name}).`),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: examHref(id) }, 'Làm đề này'), el('a', { class: 'btn btn-ghost', href: listHref() }, 'Về danh sách đề'))));
    return;
  }
  sync.start();
  const answers = new Map(await Promise.all(parts.map(async (p) => [p.section, await loadAnswers(p.meta)])));   // chỉ tải sau khi đã nộp
  const ctx = { ft, parts, attempt, answers, learner };
  renderResultView(ctx);
}

// ======================================================================
// KẾT QUẢ
// ======================================================================
function renderResultView(ctx) {
  const { ft, parts, attempt, answers, learner } = ctx;
  stopRetry();
  const scored = attempt.status === 'scored' && Number.isInteger(attempt.rawScore);
  const resultOf = new Map((attempt.sectionResults || []).map((x) => [x.section, x.result]));

  const info = el('dl', { class: 'rs-info' }, [
    ['Họ tên', attempt.studentName || (learner.guest ? 'Khách' : learner.name) || '–'], ['Lớp', attempt.classCode || '–'],
    ['Chế độ', modeLabel(attempt.mode) + (attempt.autoSubmitted ? ' (tự động nộp khi hết giờ)' : '')],
    ['Bắt đầu', fmtDateTime(attempt.startedAt)], ['Nộp bài', fmtDateTime(attempt.submittedAt)], ['Tổng thời gian làm bài', fmtTime(attempt.durationSeconds || 0)],
  ].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));
  const counts = scored ? attempt.counts || { correct: attempt.rawScore, wrong: attempt.wrongNumbers.length, blank: attempt.blankNumbers.length } : null;
  const hero = scored ? renderScoreHero({
    skillLabel: 'LISTENING', rawScore: attempt.rawScore, maxScore: attempt.maxScore, bandLabel: attempt.bandLabel,
    parts: attempt.parts.map((p) => ({ part: p.part, label: `Section ${p.part}`, correct: p.correct, max: p.max })), counts,
  }) : null;
  const pending = el('section', { class: 'ie-card lf-res-pending', role: 'alert' },
    el('p', { class: 'ie-error-title' }, 'Chưa chấm được lượt này'),
    el('p', {}, 'Dữ liệu đáp án của đề chưa đủ để chấm (' + ((attempt.problems || []).join(' ') || 'lỗi dữ liệu') + '). Bài làm của em đã được giữ nguyên; lượt này không có điểm và không tính vào thống kê. Không phải 0 điểm.'));

  const retryTargets = [...new Set([...(attempt.wrongNumbers || []), ...(attempt.blankNumbers || [])])].sort((a, b) => a - b);
  const retries = store.retries(learner).filter((r) => r.attemptId === attempt.attemptId);
  const retryHist = retries.length ? el('div', { class: 'lf-retry-hist' },
    el('p', { class: 'ie-muted ie-small' }, 'Kết quả luyện lại không thay đổi điểm Full Test ban đầu và không tính vào thống kê thi thử.'),
    el('ul', {}, retries.slice().reverse().map((r) => el('li', {}, `${fmtDateTime(r.submittedAt)} · đúng ${r.correct}/${r.total} câu luyện lại`)))) : null;
  const hist = historyList(ctx);

  ctx.view = mountResult({
    root, scored, responses: attempt.responses || {}, flags: attempt.flaggedQuestions,
    annotations: { meta: fullMeta(learner, ft, attempt.mode, attempt.attemptId), fallback: attempt.annotations },
    parts: parts.map((p) => ({ section: p.section, meta: p.meta, questions: p.questions, answers: answers.get(p.section), result: scored ? resultOf.get(p.section) || null : null, audioUrl: p.audioUrl, scorerUrl: p.scorerUrl })),
    back: { href: listHref(), label: 'Về danh sách đề' },
    titleParts: ['Listening Full Test', `Cambridge ${ft.book}`, `Test ${ft.test}`], shortTitle: `C${ft.book} · T${ft.test}`,
    notice: scored ? syncStatusEl(attempt.attemptId, learner) : null, pending, counts,
    score: scored ? { main: `${attempt.rawScore}/${attempt.maxScore}`, sub: `Band ${attempt.bandLabel}`,
      extra: el('ul', { class: 'rs-parts', 'aria-label': 'Điểm từng Section' }, attempt.parts.map((p) => el('li', {}, `S${p.part} `, el('strong', {}, `${p.correct}/${p.max}`)))) } : null,
    practiceWrong: () => renderRetryView(ctx, retryTargets),
    actions: [el('a', { class: 'btn btn-sm btn-outline', 'data-act': 'again', href: examHref(ft.id) }, 'Làm lại'), el('a', { class: 'btn btn-sm btn-ghost', 'data-act': 'notebook', href: '../../so-tay.html?khoa=ielts-listening-full&bai=' + encodeURIComponent(ft.id) }, 'Sổ tay câu sai')],
    panels: [hero ? { id: 'stats', title: 'Thống kê điểm từng Section', node: hero } : null, { id: 'info', title: 'Thông tin lượt làm', node: info },
      retryHist ? { id: 'retries', title: `Các lần luyện lại câu sai (${retries.length})`, node: retryHist } : null,
      hist ? { id: 'history', title: 'Lịch sử làm đề này trên thiết bị', node: hist } : null].filter(Boolean),
  });
}

function syncStatusEl(attemptId, learner) {
  const p = el('p', { class: 'ie-sync', role: 'status' });
  const paint = () => {
    const st = sync.state(attemptId, learner), lab = sync.label(st);
    p.className = 'ie-sync ' + lab.cls;
    p.replaceChildren(lab.text, st.state === 'failed' || st.state === 'error'
      ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => sync.retryNow(attemptId) }, ' Gửi lại') : '');
  };
  paint();
  sync.onChange((id) => { if (id === attemptId) paint(); });
  return p;
}

function historyList(ctx) {
  const all = store.attemptsFor(ctx.learner, ctx.ft.id).slice().reverse();
  if (all.length < 2) return null;
  return el('div', { class: 'lf-hist' },
    el('ol', { reversed: true }, all.map((a) => el('li', { class: a.attemptId === ctx.attempt.attemptId ? 'is-current' : '' },
      el('a', { href: `full-test-result.html?id=${encodeURIComponent(ctx.ft.id)}&a=${encodeURIComponent(a.attemptId)}`, 'aria-current': a.attemptId === ctx.attempt.attemptId ? 'page' : null },
        fmtDateTime(a.submittedAt), ' · ', modeLabel(a.mode), ' · ', a.status === 'scored' ? `${a.rawScore}/40 · Band ${a.bandLabel}` : 'chưa chấm')))));
}

// ======================================================================
// LUYỆN LẠI CÂU SAI / BỎ TRỐNG
// ======================================================================
let retrySeq = null;     // trình phát của màn luyện lại
function stopRetry() { if (retrySeq) { retrySeq.destroy(); retrySeq = null; } }

function renderRetryView(ctx, targetsArr) {
  stopRetry();
  if (ctx.view) { ctx.view.stop(); ctx.view = null; }
  const { ft, parts, attempt, learner } = ctx;
  const targets = new Set(targetsArr);
  const responses = {};
  // Giữ ngữ cảnh: câu đã đúng hiển thị lại đáp án cũ và khóa; câu cần luyện để trống
  for (const p of parts) for (const g of p.questions.groups) {
    if (isSetGroup(g)) { if (!g.questionNumbers.some((n) => targets.has(n)) && Array.isArray(attempt.responses[g.id])) responses[g.id] = attempt.responses[g.id].slice(); continue; }
    for (const q of g.questions) if (!targets.has(q.number) && typeof attempt.responses[q.id] === 'string') responses[q.id] = attempt.responses[q.id];
  }
  // Nhóm chọn nhiều đáp án có câu sai: luyện lại cả nhóm
  for (const p of parts) for (const g of p.questions.groups) if (isSetGroup(g) && g.questionNumbers.some((n) => targets.has(n))) g.questionNumbers.forEach((n) => targets.add(n));
  const used = parts.filter((p) => p.questions.groups.some((g) => g.questionNumbers.some((n) => targets.has(n))));
  const seq = createSequencer({
    mode: 'practice', sources: used.map((p) => ({ section: p.section, url: p.audioUrl, duration: p.meta.durationSeconds })),
    rates: CFG.PRACTICE_RATES, seekStep: CFG.SEEK_STEP, volume: PS.prefs().volume, muted: !!PS.prefs().muted,
  });
  retrySeq = seq;
  const blocks = used.map((p) => {
    const q = { ...p.questions, groups: p.questions.groups.filter((g) => g.questionNumbers.some((n) => targets.has(n))) };
    const ex = renderTest(q, { mode: 'practice', baseUrl: p.meta.questionsUrl, responses, onInput: (k, v) => { responses[k] = v; } });
    for (const i of ex.el.querySelectorAll('input, select')) {
      const n = Number(i.dataset.q);
      if (Number.isInteger(n) && !targets.has(n)) { if (i.type === 'text') i.readOnly = true; else i.disabled = true; i.closest('.il-gap, .il-qrow')?.classList.add('lf-done'); }
    }
    return el('section', { class: 'lf-retry-sec' },
      el('h2', { class: 'lf-panel-h' }, `Section ${p.section}`, el('span', {}, ` · luyện lại câu ${[...targets].filter((n) => Math.ceil(n / 10) === p.section).join(', ')}`),
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => { seq.select(p.section, 0); seq.play(); } }, svgIcon('play'), ` Nghe audio Section ${p.section}`)),
      el('article', { class: 'il-paper' }, ex.el));
  });
  const out = el('div', { class: 'lf-retry-out', 'aria-live': 'polite' });
  const submitBtn = el('button', { type: 'button', class: 'btn lf-retry-submit' }, 'Chấm bài');
  let busy = false;
  submitBtn.addEventListener('click', async () => {
    if (busy) return; busy = true; submitBtn.disabled = true;
    try {
      const g = await gradeFullTest(parts, responses);
      if (g.combined.status === 'invalid') { await modal({ title: 'Chưa chấm được', body: el('p', {}, 'Có nhóm câu chọn quá số lựa chọn cho phép.') }); return; }
      if (g.combined.status !== 'scored') { await modal({ title: 'Chưa chấm được', body: el('p', {}, (g.combined.problems || []).join(' ') || 'Dữ liệu đáp án chưa đủ.') }); return; }
      const st = new Map();
      for (const it of g.items) for (const [n, s] of questionStates(it.questions, it.result)) st.set(n, s);
      const list = [...targets].sort((a, b) => a - b);
      const correct = list.filter((n) => st.get(n) === 'correct').length;
      const rec = { retryId: newAttemptId('R'), attemptId: attempt.attemptId, fullTestId: ft.id, submittedAt: new Date().toISOString(), targets: list, correct, total: list.length, responses: JSON.parse(JSON.stringify(responses)), states: Object.fromEntries(list.map((n) => [n, st.get(n)])) };
      store.addRetry(learner, rec);   // lưu riêng; không đổi lượt Full Test, không gửi Google Sheets
      const keysAll = new Map(); for (const it of g.items) for (const [n, k] of keyMap(it.answers)) keysAll.set(n, k);
      out.replaceChildren(el('div', { class: 'ie-card lf-retry-res' },
        el('h2', {}, `Kết quả luyện lại: ${correct}/${list.length} câu đúng`),
        el('p', { class: 'ie-muted ie-small' }, `Điểm Full Test ban đầu giữ nguyên: ${attempt.rawScore}/40 · Band ${attempt.bandLabel}.`),
        el('ul', { class: 'lf-retry-list' }, list.map((n) => el('li', { class: 'is-' + st.get(n) }, el('strong', {}, `Câu ${n}: `), RLABEL[st.get(n)] || '', st.get(n) !== 'correct' ? [' · đáp án: ', el('span', { lang: 'en' }, (keysAll.get(n) || []).join(' / '))] : null))),
        el('div', { class: 'ie-btn-row' },
          el('button', { type: 'button', class: 'btn btn-outline', onclick: () => renderRetryView(ctx, targetsArr) }, 'Luyện lại lần nữa'),
          el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => renderResultView(ctx) }, 'Về trang kết quả'))));
      LS.scrollQuestionIntoVisibleArea(out);
    } catch (e) {
      await modal({ title: 'Chưa chấm được', body: el('p', {}, e instanceof ScoreError ? e.message : 'Lỗi không xác định khi chấm.') });
    } finally { busy = false; submitBtn.disabled = false; }
  });
  const backToResult = (e) => { e.preventDefault(); renderResultView(ctx); };
  root.replaceChildren(LS.createApp({
    className: 'is-retry', mainId: 'il-result-main', blockOf: questionBlocks,
    header: LS.createHeader({
      back: { href: '#', text: 'Kết quả', label: 'Về trang kết quả', onclick: backToResult },
      title: ['Listening Full Test', `Cambridge ${ft.book}`, `Test ${ft.test}`], shortTitle: `C${ft.book} · T${ft.test}`,
      badge: el('span', { class: 'ls-badge' }, 'Luyện lại câu sai'),
      status: el('span', { class: 'ls-count' }, `${targets.size} câu`), submit: submitBtn,
      settings: LS.createSettings({ guide: ['Câu đã đúng giữ nguyên để em đọc ngữ cảnh.', 'Kết quả luyện lại được chấm riêng, không đổi điểm Full Test và không gửi cho giáo viên như một lượt mới.'] }),
    }),
    player: seq.el,
    main: el('div', { class: 'lf-retry' }, blocks, out),
  }).el);
}

guard(root, page);
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
