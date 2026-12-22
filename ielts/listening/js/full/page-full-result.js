// Trang kết quả IELTS Listening Full Test: full-test-result.html?id=CAM15-T01&a=<attemptId>
// - Điểm 40 câu, Band (bảng của khóa học), điểm từng Section, đúng / sai / bỏ trống, Section tốt nhất / cần cải thiện.
// - Chữa bài từng Section bằng chính audio + transcript + timestamp của Section đó (review-sync.js): câu 27 → Section 3,
//   audio Section 3, cue câu 27 (timestamp KHÔNG cộng thời lượng các Section trước vì mỗi Section là một file riêng).
// - Luyện lại câu sai / bỏ trống: chấm riêng, lưu riêng, không đổi điểm Full Test, không gửi Google Sheets.
import { el, modal, toast } from '../../../js/ui.js';
import * as PS from '../progress-storage.js';
import { guard, qp, fmtDateTime } from '../common.js';
import { fmtTime, svgIcon } from '../audio-player.js';
import { renderTest } from '../question-renderer.js';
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
  if (location.hash === '#lf-review') LS.scrollQuestionIntoVisibleArea(document.getElementById('lf-review'), { smooth: false });
}

// ======================================================================
// KẾT QUẢ
// ======================================================================
function renderResultView(ctx) {
  const { ft, parts, attempt, answers, learner } = ctx;
  destroyReview();
  const scored = attempt.status === 'scored' && Number.isInteger(attempt.rawScore);
  const resultOf = new Map((attempt.sectionResults || []).map((x) => [x.section, x.result]));
  const states = new Map();
  for (const p of parts) for (const [n, s] of questionStates(p.questions, scored ? resultOf.get(p.section) : null)) states.set(n, s);
  const flagged = new Set(attempt.flaggedQuestions || []);
  ctx.states = states; ctx.flagged = flagged; ctx.resultOf = resultOf; ctx.scored = scored;

  const info = el('section', { class: 'lf-res-info ie-card', 'aria-label': 'Thông tin lượt làm' },
    el('dl', { class: 'lf-res-meta' },
      el('div', {}, el('dt', {}, 'Họ tên'), el('dd', {}, attempt.studentName || (learner.guest ? 'Khách' : learner.name) || '–')),
      el('div', {}, el('dt', {}, 'Lớp'), el('dd', {}, attempt.classCode || '–')),
      el('div', {}, el('dt', {}, 'Chế độ'), el('dd', {}, modeLabel(attempt.mode) + (attempt.autoSubmitted ? ' (tự động nộp khi hết giờ)' : ''))),
      el('div', {}, el('dt', {}, 'Bắt đầu'), el('dd', {}, fmtDateTime(attempt.startedAt))),
      el('div', {}, el('dt', {}, 'Nộp bài'), el('dd', {}, fmtDateTime(attempt.submittedAt))),
      el('div', {}, el('dt', {}, 'Tổng thời gian làm bài'), el('dd', {}, fmtTime(attempt.durationSeconds || 0)))));

  const hero = scored ? renderScoreHero({
    skillLabel: 'LISTENING', rawScore: attempt.rawScore, maxScore: attempt.maxScore, bandLabel: attempt.bandLabel,
    parts: attempt.parts.map((p) => ({ part: p.part, label: `Section ${p.part}`, correct: p.correct, max: p.max })),
    counts: attempt.counts || { correct: attempt.rawScore, wrong: attempt.wrongNumbers.length, blank: attempt.blankNumbers.length },
  }) : el('section', { class: 'ie-card lf-res-pending', role: 'alert' },
    el('p', { class: 'ie-error-title' }, 'Chưa chấm được lượt này'),
    el('p', {}, 'Dữ liệu đáp án của đề chưa đủ để chấm (' + ((attempt.problems || []).join(' ') || 'lỗi dữ liệu') + '). Bài làm của em đã được giữ nguyên; lượt này không có điểm và không tính vào thống kê. Không phải 0 điểm.'));

  const syncLine = scored ? syncStatusEl(attempt.attemptId, learner) : null;

  const wrongSet = new Set(attempt.wrongNumbers || []), blankSet = new Set(attempt.blankNumbers || []);
  const retryTargets = [...wrongSet, ...blankSet].sort((a, b) => a - b);
  const filterBtn = (f, label, count) => el('button', { type: 'button', class: 'btn btn-sm btn-outline lf-fbtn', 'data-filter': f, disabled: count === 0 && f !== 'all',
    onclick: () => { setFilter(ctx, f); LS.scrollQuestionIntoVisibleArea(ctx.reviewEls.sec); } },
  label, count != null ? el('span', { class: 'lf-fbtn-n' }, String(count)) : null);
  const actions = el('nav', { class: 'lf-res-actions', 'aria-label': 'Chức năng sau khi nộp' },
    scored ? [filterBtn('all', 'Xem toàn bộ bài'), filterBtn('wrong', 'Chỉ xem câu sai', wrongSet.size), filterBtn('blank', 'Xem câu bỏ trống', blankSet.size), filterBtn('flag', 'Xem câu đánh dấu', flagged.size)] : null,
    scored && retryTargets.length ? el('button', { type: 'button', class: 'btn btn-sm', onclick: () => renderRetryView(ctx, retryTargets) }, 'Luyện lại câu sai') : null,
    el('a', { class: 'btn btn-sm btn-outline', href: examHref(ft.id) }, 'Làm lại đề'));

  const table = scored ? detailTable(ctx) : null;
  const review = scored ? reviewSection(ctx) : null;
  const retries = store.retries(learner).filter((r) => r.attemptId === attempt.attemptId);
  const retryHist = retries.length ? el('section', { class: 'ie-card lf-retry-hist' },
    el('h2', {}, 'Các lần luyện lại câu sai của lượt này'),
    el('p', { class: 'ie-muted ie-small' }, 'Kết quả luyện lại không thay đổi điểm Full Test ban đầu và không tính vào thống kê thi thử.'),
    el('ul', {}, retries.slice().reverse().map((r) => el('li', {}, `${fmtDateTime(r.submittedAt)} · đúng ${r.correct}/${r.total} câu luyện lại`)))) : null;
  const hist = historyList(ctx);

  root.replaceChildren(LS.createApp({
    className: 'is-result', mainId: 'il-result-main',
    header: LS.createHeader({
      back: { href: listHref(), text: 'Danh sách', label: 'Về danh sách đề' },
      title: ['Listening Full Test', `Cambridge ${ft.book}`, `Test ${ft.test}`], shortTitle: `C${ft.book} · T${ft.test}`,
      badge: el('span', { class: 'ls-badge' }, 'Kết quả'),
      status: scored ? el('span', { class: 'ls-count' }, `${attempt.rawScore}/${attempt.maxScore}`) : null,
      settings: LS.createSettings({ guide: ['Mỗi Section có audio và lời thoại riêng. Chọn Section ở thanh dưới.', 'Bài đã nộp không sửa được. Luyện lại câu sai không đổi điểm ban đầu.'] }),
    }),
    player: scored ? ctx.playerRow : null,
    main: el('div', { class: 'lf-result' }, info, hero, syncLine, actions, table, review, retryHist, hist),
    bottom: scored ? el('div', { class: 'lf-tabs-bar' }, ctx.reviewEls.tabs) : null,
  }).el);
  if (review) setFilter(ctx, 'all', true);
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

function detailTable(ctx) {
  const { parts, attempt, answers, states, flagged } = ctx;
  const rows = [];
  for (const p of parts) {
    const keys = keyMap(answers.get(p.section));
    const gr = new Map(((ctx.resultOf.get(p.section) || {}).groupResults || []).map((r) => [r.groupId, r]));
    rows.push(el('tr', { class: 'lf-tr-sec' }, el('th', { colspan: 5, scope: 'rowgroup' }, `Section ${p.section} · ${p.section * 10 - 9}–${p.section * 10}`)));
    for (const g of p.questions.groups) {
      if (isSetGroup(g)) {
        const nums = g.questionNumbers.slice().sort((a, b) => a - b);
        const raw = attempt.responses[g.id];
        const mine = [...new Set((Array.isArray(raw) ? raw : []).map((v) => String(v).trim().toUpperCase()).filter(Boolean))];
        const r = gr.get(g.id); const got = r ? r.correctCount : null;
        const stt = got == null ? 'unknown' : got === nums.length ? 'correct' : !mine.length ? 'blank' : got === 0 ? 'wrong' : 'partial';
        rows.push(el('tr', { class: 'is-' + stt },
          el('th', { scope: 'row' }, `${nums[0]}–${nums[nums.length - 1]}`, nums.some((n) => flagged.has(n)) ? flagIco() : null),
          el('td', { lang: 'en' }, mine.length ? mine.join(', ') : el('em', { class: 'ie-muted', lang: 'vi' }, '(bỏ trống)')),
          el('td', { lang: 'en' }, (keys.get(nums[0]) || []).join(', '), el('span', { class: 'il-variants' }, ' (không phân biệt thứ tự)')),
          el('td', {}, el('span', { class: 'il-rbadge is-' + stt }, got == null ? RLABEL.unknown : `${got}/${nums.length}`)),
          el('td', {}, listenBtn(ctx, nums[0]))));
        continue;
      }
      for (const q of g.questions) {
        const s = states.get(q.number) || 'unknown';
        const mine = typeof attempt.responses[q.id] === 'string' ? attempt.responses[q.id].trim() : '';
        const k = keys.get(q.number) || [];
        rows.push(el('tr', { class: 'is-' + s },
          el('th', { scope: 'row' }, String(q.number), flagged.has(q.number) ? flagIco() : null),
          el('td', { lang: 'en' }, mine || el('em', { class: 'ie-muted', lang: 'vi' }, '(bỏ trống)')),
          el('td', { lang: 'en' }, k.map((x, i) => [i ? el('span', { class: 'il-or' }, ' / ') : null, el('span', { class: 'il-keyv' }, x)])),
          el('td', {}, el('span', { class: 'il-rbadge is-' + s }, RLABEL[s])),
          el('td', {}, listenBtn(ctx, q.number))));
      }
    }
  }
  return el('section', { class: 'ie-card lf-table-sec', 'aria-labelledby': 'lf-tbl-h' },
    el('details', { class: 'lf-table-details' },
      el('summary', { id: 'lf-tbl-h' }, 'Bảng đáp án chi tiết 40 câu'),
      el('div', { class: 'il-table-wrap', role: 'region', 'aria-label': 'Bảng đáp án', tabindex: 0 },
        el('table', { class: 'il-res-table lf-res-table' },
          el('thead', {}, el('tr', {}, ['Câu', 'Đáp án của em', 'Đáp án đúng', 'Kết quả', 'Nghe lại'].map((h) => el('th', { scope: 'col' }, h)))),
          el('tbody', {}, rows)))));
}
const flagIco = () => el('span', { class: 'lf-flag-ico', title: 'Câu đã đánh dấu', 'aria-label': 'đã đánh dấu' }, svgIcon('flag'));
function listenBtn(ctx, n) {
  return el('button', { type: 'button', class: 'btn btn-sm btn-ghost lf-listen', 'aria-label': `Nghe lại câu ${n}`, onclick: () => listenTo(ctx, n) }, svgIcon('play'), ' Nghe');
}

// ======================================================================
// CHỮA BÀI (mỗi lúc một Section: audio + transcript của chính Section đó)
// ======================================================================
let rv = null;   // { seq, sync, section, abCleanup }
function destroyReview() {
  if (!rv) return;
  try { rv.sync && rv.sync.destroy(); } catch (e) { /* bỏ qua */ }
  try { rv.abCleanup && rv.abCleanup(); } catch (e) { /* bỏ qua */ }
  try { rv.seq && rv.seq.destroy(); } catch (e) { /* bỏ qua */ }
  rv = null;
}

function reviewSection(ctx) {
  const tabs = el('div', { class: 'lf-tabs lf-rtabs', role: 'tablist', 'aria-label': 'Chọn Section để chữa' },
    ctx.parts.map((p) => el('button', { type: 'button', role: 'tab', class: 'lf-tab', 'data-s': p.section, onclick: () => openSection(ctx, p.section) },
      el('span', { class: 'lf-tab-name' }, 'S', el('span', { class: 'ls-wide' }, 'ection '), String(p.section)), el('span', { class: 'lf-tab-prog' }, `${ctx.attempt.parts[p.section - 1].correct}/10`), el('span', { class: 'lf-tab-match' }))));
  const filterNote = el('p', { class: 'lf-filter-note ie-muted ie-small', 'aria-live': 'polite' });
  const body = el('div', { class: 'lf-review-body' });
  const sec = el('section', { class: 'ie-card lf-review', id: 'lf-review', 'aria-labelledby': 'lf-review-h' },
    el('div', { class: 'lf-review-head' }, el('h2', { id: 'lf-review-h' }, 'Xem lại và chữa bài'), filterNote),
    body);
  ctx.reviewEls = { sec, tabs, body, filterNote };   // tabs nằm ở thanh dưới, luôn bấm được
  ctx.playerRow = el('div', { class: 'ls-review-player' });
  return sec;
}

function setFilter(ctx, f, silent = false) {
  ctx.filter = f;
  const { states, flagged } = ctx;
  const match = (n) => f === 'all' || (f === 'wrong' && states.get(n) === 'wrong') || (f === 'blank' && states.get(n) === 'blank') || (f === 'flag' && flagged.has(n));
  ctx.match = match;
  const per = ctx.parts.map((p) => p.questions.groups.flatMap((g) => g.questionNumbers).filter(match).length);
  for (const b of ctx.reviewEls.tabs.children) {
    const s = Number(b.dataset.s);
    b.querySelector('.lf-tab-match').textContent = f === 'all' ? '' : ` · ${per[s - 1]} câu`;
    b.classList.toggle('is-empty', f !== 'all' && per[s - 1] === 0);
  }
  for (const b of document.querySelectorAll('.lf-fbtn')) b.setAttribute('aria-pressed', String(b.dataset.filter === f));
  const label = { all: '', wrong: 'Đang lọc: chỉ câu sai', blank: 'Đang lọc: chỉ câu bỏ trống', flag: 'Đang lọc: chỉ câu đã đánh dấu' }[f];
  ctx.reviewEls.filterNote.textContent = label;
  const cur = rv && rv.section;
  const first = per.findIndex((x) => x > 0) + 1;
  openSection(ctx, f === 'all' ? cur || 1 : (cur && per[cur - 1] ? cur : first || 1), silent);
}

function openSection(ctx, s, silent = false) {
  const { parts, attempt, answers, states } = ctx;
  const p = parts.find((x) => x.section === s);
  const { sec, tabs, body } = ctx.reviewEls;
  for (const b of tabs.children) { const on = Number(b.dataset.s) === s; b.setAttribute('aria-selected', String(on)); b.classList.toggle('is-view', on); }
  if (rv && rv.section === s) { applyNumFilter(rv.view.el, p.questions, ctx.match); return; }
  destroyReview();
  const keys = keyMap(answers.get(s));
  const gr = new Map(((ctx.resultOf.get(s) || {}).groupResults || []).map((r) => [r.groupId, r]));
  const view = renderTest(p.questions, {
    mode: 'review', baseUrl: p.meta.questionsUrl, responses: attempt.responses || {},
    review: { stateOf: (n) => states.get(n), keyOf: (n) => keys.get(n) || [], groupOf: (gid) => gr.get(gid) || null },
  });
  const paper = el('article', { class: 'il-paper' }, view.el);
  const playerBox = el('div', { class: 'il-review-player', id: 'il-review-player' });
  // Vùng "Xem lại đề" theo cấu trúc mà review-sync.js gắn vào (giữ nguyên module chữa bài của Section)
  const reviewSec = el('div', { class: 'il-review lf-review-sec' }, paper);
  body.replaceChildren(reviewSec);
  ctx.playerRow.replaceChildren(playerBox);
  const seq = createSequencer({
    mode: 'practice', sources: [{ section: s, url: p.audioUrl, duration: p.meta.durationSeconds }],
    rates: CFG.REVIEW_RATES, seekStep: CFG.REVIEW_SEEK_STEP, volume: PS.prefs().volume, muted: !!PS.prefs().muted,
  });
  playerBox.append(seq.el, abLoop(seq));
  rv = { seq, section: s, view, sync: null, abCleanup: seq._abCleanup };
  applyNumFilter(view.el, p.questions, ctx.match);
  const questionNumbers = p.questions.groups.flatMap((g) => g.questions.map((x) => x.number));
  const player = { el: seq.el, audio: seq.audio };
  const mine = rv;
  import('../review-sync.js?v=20261222a')
    .then((m) => { if (rv === mine) mine.sync = m.mountReviewSync({ reviewSec, playerBox, paper, player, meta: p.meta, attempt: { ...attempt, testId: p.meta.id }, questionNumbers }); })
    .catch((e) => console.warn('[Full Test] Không bật được lời thoại đồng bộ:', e && e.message));
  if (!silent) LS.scrollQuestionIntoVisibleArea(sec, { smooth: false });
}

/** Lặp A–B trên audio của Section đang chữa (không đổi dữ liệu, chỉ tua trong file gốc). */
function abLoop(seq) {
  const audio = seq.audio;
  let a = null, b = null;
  const lb = el('span', { class: 'lf-ab-lb', 'aria-live': 'polite' }, 'Lặp A–B');
  const btnA = el('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, 'Đặt A');
  const btnB = el('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, 'Đặt B');
  const btnX = el('button', { type: 'button', class: 'btn btn-sm btn-ghost', disabled: true }, 'Bỏ lặp');
  const paint = () => { lb.textContent = a == null ? 'Lặp A–B' : b == null ? `A = ${fmtTime(a)} · chọn B` : `Đang lặp ${fmtTime(a)} → ${fmtTime(b)}`; btnX.disabled = a == null; };
  btnA.addEventListener('click', () => { a = audio.currentTime; if (b != null && b <= a + 0.5) b = null; paint(); });
  btnB.addEventListener('click', () => { if (a == null) { toast('Em đặt điểm A trước.'); return; } const t = audio.currentTime; if (t <= a + 0.5) { toast('Điểm B phải sau điểm A.'); return; } b = t; audio.currentTime = a; paint(); });
  btnX.addEventListener('click', () => { a = b = null; paint(); });
  const onT = () => { if (a != null && b != null && !audio.paused && audio.currentTime >= b) audio.currentTime = a; };
  audio.addEventListener('timeupdate', onT);
  seq._abCleanup = () => audio.removeEventListener('timeupdate', onT);
  // Bảng nhỏ nổi dưới thanh audio, không đẩy nội dung; đóng bằng Escape hoặc bấm lại
  const box = el('details', { class: 'lf-ab' }, el('summary', { title: 'Lặp một đoạn tự chọn' }, lb), el('div', { class: 'lf-ab-pop' }, btnA, btnB, btnX));
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.open) { box.open = false; box.querySelector('summary').focus(); } });
  return box;
}

/** Lọc trong đề đang chữa: chỉ hiện nhóm / dòng / đoạn có câu thỏa điều kiện. */
function applyNumFilter(root, questions, match) {
  const all = !match || questions.groups.flatMap((g) => g.questionNumbers).every(match);
  root.classList.toggle('is-filtered', !all);
  for (const n of root.querySelectorAll('[data-gaps]')) {
    if (n.closest('thead')) continue;
    const nums = (n.getAttribute('data-gaps') || '').split(',').filter(Boolean).map(Number);
    n.classList.toggle('il-hide', !all && !nums.some(match));
  }
  for (const p of root.querySelectorAll('.il-b-para')) {
    const nums = [...p.querySelectorAll('[data-q]')].map((x) => Number(x.dataset.q));
    p.classList.toggle('il-hide', !all && nums.length > 0 && !nums.some(match));
  }
  for (const g of root.querySelectorAll('.il-group')) {
    const grp = questions.groups.find((x) => x.id === g.dataset.group);
    g.classList.toggle('il-hide', !all && !!grp && !grp.questionNumbers.some(match));
  }
}

/** Nghe lại một câu: mở đúng Section, đợi lời thoại sẵn sàng rồi phát cue của câu. */
async function listenTo(ctx, n) {
  const s = Math.ceil(n / 10);
  if (ctx.filter !== 'all' && !ctx.match(n)) setFilter(ctx, 'all', true);
  openSection(ctx, s);
  const t0 = Date.now();
  for (;;) {
    const b = document.querySelector(`.ilr-q[data-n="${n}"]`);
    if (b && !b.disabled) { LS.scrollQuestionIntoVisibleArea(questionBlocks(b)); b.click(); return; }
    if (Date.now() - t0 > 12000) { toast(`Chưa có mốc nghe lại cho câu ${n}. Em dùng trình phát để nghe Section ${s}.`); return; }
    await new Promise((r) => setTimeout(r, 150));
  }
}

function historyList(ctx) {
  const all = store.attemptsFor(ctx.learner, ctx.ft.id).slice().reverse();
  if (all.length < 2) return null;
  return el('section', { class: 'ie-card lf-hist' },
    el('h2', {}, 'Các lượt làm đề này trên thiết bị'),
    el('ol', { reversed: true }, all.map((a) => el('li', { class: a.attemptId === ctx.attempt.attemptId ? 'is-current' : '' },
      el('a', { href: `full-test-result.html?id=${encodeURIComponent(ctx.ft.id)}&a=${encodeURIComponent(a.attemptId)}`, 'aria-current': a.attemptId === ctx.attempt.attemptId ? 'page' : null },
        fmtDateTime(a.submittedAt), ' · ', modeLabel(a.mode), ' · ', a.status === 'scored' ? `${a.rawScore}/40 · Band ${a.bandLabel}` : 'chưa chấm')))));
}

// ======================================================================
// LUYỆN LẠI CÂU SAI / BỎ TRỐNG
// ======================================================================
function renderRetryView(ctx, targetsArr) {
  destroyReview();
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
  rv = { seq, section: null };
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
          el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => { rv && rv.seq && rv.seq.destroy(); rv = null; renderResultView(ctx); } }, 'Về trang kết quả'))));
      LS.scrollQuestionIntoVisibleArea(out);
    } catch (e) {
      await modal({ title: 'Chưa chấm được', body: el('p', {}, e instanceof ScoreError ? e.message : 'Lỗi không xác định khi chấm.') });
    } finally { busy = false; submitBtn.disabled = false; }
  });
  const backToResult = (e) => { e.preventDefault(); rv && rv.seq && rv.seq.destroy(); rv = null; renderResultView(ctx); };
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
