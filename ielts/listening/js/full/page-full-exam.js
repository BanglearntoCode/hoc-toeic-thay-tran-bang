// Trang làm bài IELTS Listening FULL TEST: full-test-exam.html?id=CAM15-T01[&mode=practice|mock]
// - Tái sử dụng renderer câu hỏi (renderTest) cho từng Section; 4 Section cùng nằm trên trang, chỉ ẩn/hiện theo tab
//   (không vẽ lại khi nhập đáp án, không tạo lại audio).
// - playingSection (audio đang phát) tách riêng viewingSection (Section đang xem).
// - Practice: nghe tự do, không tự nộp. Mock: audio 1.0x phát liên tục S1→S4, sau đó 2 phút kiểm tra, hết giờ tự nộp.
import { el, modal, toast, closeAllModals } from '../../../js/ui.js';
import { chooseProfile } from '../../../js/profile.js';
import { renderTest } from '../question-renderer.js?v=20261222h';
import { createAnnotations, dropAnnotations } from '../../../js/annotations/annotation-engine.js?v=20261222h';
import { annOptions, fullMeta } from '../listening-annotations.js?v=20261222h';
import { fmtTime, svgIcon } from '../audio-player.js';
import { LS, questionBlocks, jumpToQuestion } from '../focus-ui.js';
import { createTimer } from '../timer.js';
import { answeredNumbers, fillStatus, isSetGroup } from '../scoring.js';
import * as PS from '../progress-storage.js';
import { guard, qp } from '../common.js';
import { DataError } from '../data-loader.js';
import { loadFullTestParts } from './full-catalog.js';
import { createSequencer } from './audio-sequencer.js';
import { gradeFullTest, ScoreError } from './full-grading.js';
import { FULL_CONFIG as CFG } from './full-config.js';
import { store, sync, listHref, examHref, resultHref, modeLabel } from './full-shared.js';
import { createAnswerSheet } from '../../../js/full-test/answer-sheet.js';
import { createAnswerFilter } from '../answer-filter.js?v=20261222c';
import { newAttemptId } from '../../../js/full-test/attempt-store.mjs';

const root = document.getElementById('il-root');

async function page() {
  const id = qp('id');
  if (!id) throw new DataError('Đường dẫn đề không hợp lệ. Em mở đề từ danh sách Full Test nhé.');
  const { ft, parts } = await loadFullTestParts(id);
  document.title = `${ft.title} – IELTS Listening Full Test`;
  let learner = PS.currentLearner();
  const canStore = store.available();
  sync.start();

  // Hồ sơ học sinh IELTS dùng chung: chỉ hỏi khi chưa có hồ sơ hợp lệ (Hủy → làm ở chế độ khách, chỉ lưu tại máy).
  if (learner.guest && canStore && !store.getDraft(learner, ft.id)) {
    const p = await chooseProfile({ reason: 'Nhập họ tên và chọn lớp IELTS để lưu kết quả Full Test theo đúng học sinh. Bấm Hủy nếu muốn làm ở chế độ khách (kết quả chỉ lưu trên máy này).' });
    if (p) learner = PS.currentLearner();
  }

  // ---------- Bản nháp ----------
  let draft = store.getDraft(learner, ft.id);
  if (draft && store.findAttempt(learner, draft.attemptId)) { store.clearDraft(learner, ft.id); location.replace(resultHref(ft.id, draft.attemptId)); return; }
  if (draft && draft.dataVersion !== ft.dataVersion) {
    store.clearDraft(learner, ft.id); draft = null;
    await modal({ title: 'Dữ liệu đề đã được cập nhật', body: el('p', {}, 'Bản làm dở trước đây dùng dữ liệu cũ nên không tiếp tục được. Em bắt đầu lượt mới nhé.') });
  }
  if (draft && draft.studentId !== learner.key) draft = null;   // phòng hờ: không dùng bản nháp của học sinh khác
  if (draft) {
    const choice = await askResume(draft);
    if (choice === 'restart') { store.clearDraft(learner, ft.id); dropAnnotations(fullMeta(learner, ft, draft.mode, draft.attemptId)); draft = null; }
  }
  let mode = draft ? draft.mode : null;
  if (!mode) {
    mode = await chooseMode(ft, parts, qp('mode'));
    if (!mode) { location.href = listHref(); return; }
  }
  run({ ft, parts, learner, canStore, draft, mode });
}

/** Màn chọn chế độ (trước khi bắt đầu). Trả về 'practice' | 'mock' | null. */
function chooseMode(ft, parts, pre) {
  return new Promise((resolve) => {
    const total = parts.reduce((a, p) => a + p.meta.durationSeconds, 0);
    const card = (m, title, lines, cta) => el('li', { class: 'lf-mode' + (pre === m ? ' is-pre' : ''), 'data-mode': m },
      el('h2', {}, title), el('ul', {}, lines.map((x) => el('li', {}, x))),
      el('button', { type: 'button', class: 'btn' + (m === 'mock' ? '' : ' btn-outline'), onclick: () => resolve(m) }, cta));
    root.replaceChildren(el('div', { class: 'lf-start' },
      el('nav', { class: 'ie-crumbs', 'aria-label': 'Đường dẫn' }, el('a', { href: '../../index.html' }, 'Trang chủ'), ' › ', el('a', { href: '../index.html' }, 'IELTS'), ' › ', el('a', { href: 'index.html' }, 'IELTS Listening'), ' › ', el('a', { href: listHref() }, 'Full Test'), ' › ', el('span', { 'aria-current': 'page' }, ft.title)),
      el('header', { class: 'lf-start-head' },
        el('p', { class: 'ie-eyebrow' }, `Đề ${String(ft.displayOrder).padStart(2, '0')} · IELTS Listening Full Test`),
        el('h1', {}, ft.title),
        el('p', { class: 'ie-lead' }, `4 Sections · 40 Questions · Audio gốc ${fmtTime(total)}`)),
      el('ul', { class: 'lf-modes' },
        card('practice', 'PRACTICE MODE – Luyện tập', ['Nghe liên tục 4 Section, dừng / tiếp tục, tua, nghe lại.', 'Chỉnh tốc độ, âm lượng; chọn audio từng Section.', 'Đánh dấu câu phân vân, tự lưu nháp.', 'Chủ động nộp bài (không tự nộp khi hết audio).'], 'Luyện tập'),
        card('mock', 'MOCK TEST – Thi thử', [`Audio phát liên tục Section 1 → 4 (${fmtTime(total)}), tốc độ 1.0x.`, 'Không tạm dừng, tua hay nghe lại; được chỉnh âm lượng.', 'Được đọc trước câu hỏi, chuyển tab xem Section khác, sửa đáp án.', `Hết audio còn ${CFG.REVIEW_SECONDS / 60} phút kiểm tra; hết giờ tự động nộp.`], 'Bắt đầu thi thử')),
      el('p', { class: 'ie-muted ie-small' }, 'Em nên dùng tai nghe và kiểm tra âm lượng trước khi bắt đầu. Bài làm tự lưu trên máy này.'),
      el('p', {}, el('a', { class: 'btn btn-ghost', href: listHref() }, '← Về danh sách đề'))));
    window.scrollTo(0, 0);
  });
}

/** Có bản làm dở. Practice: tiếp tục / làm lại. Mock: tiếp tục / nộp luôn (không cho xóa để nghe lại từ đầu). */
async function askResume(d) {
  const n = Object.values(d.responses || {}).filter((v) => (Array.isArray(v) ? v.length : String(v || '').trim())).length;
  const isMock = d.mode === 'mock';
  const info = el('p', {}, `${modeLabel(d.mode)} · đã trả lời ${n} mục · ${d.phase === 'review' ? 'đang ở phần kiểm tra đáp án' : `audio Section ${d.playingSection} ở ${fmtTime(d.audioCurrentTime || 0)}`}.`);
  if (isMock) {
    await modal({ title: 'Em đang có một lượt thi thử chưa nộp', dismissible: false,
      body: el('div', {}, info, el('p', {}, 'Lượt thi thử tiếp tục đúng vị trí audio đã dừng. Không thể xóa để nghe lại từ đầu; muốn làm lượt mới, em nộp lượt này trước.')),
      buttons: [{ label: 'Tiếp tục bài thi', value: 'resume' }] });
    return 'resume';
  }
  for (;;) {
    const v = await modal({ title: 'Em có một bài làm chưa hoàn thành', dismissible: false, body: info,
      buttons: [{ label: 'Làm lại từ đầu', value: 'restart', cls: 'btn-ghost' }, { label: 'Tiếp tục làm bài', value: 'resume' }] });
    if (v !== 'restart') return 'resume';
    const ok = await modal({ title: 'Làm lại từ đầu?', body: el('p', {}, 'Đáp án đang nhập, câu đánh dấu và vị trí audio của bản đang làm sẽ bị xóa. Lịch sử các lượt đã nộp vẫn được giữ.'),
      buttons: [{ label: 'Quay lại', value: null, cls: 'btn-ghost' }, { label: 'Xóa bản nháp và làm lại', value: 'yes' }] });
    if (ok === 'yes') return 'restart';
  }
}

function run({ ft, parts, learner, canStore, draft, mode }) {
  const mock = mode === 'mock';
  const st = {
    attemptId: draft ? draft.attemptId : newAttemptId('F'),
    responses: draft && draft.responses && typeof draft.responses === 'object' ? { ...draft.responses } : {},
    flags: new Set(draft && Array.isArray(draft.flaggedQuestions) ? draft.flaggedQuestions.filter(Number.isInteger) : []),
    startedAt: draft ? draft.startedAt : null,
    viewing: draft && draft.viewingSection >= 1 && draft.viewingSection <= 4 ? draft.viewingSection : 1,
    current: null,
    phase: draft ? draft.phase || 'audio' : 'ready',       // ready → audio → review → (nộp)
    reviewEndsAt: draft && draft.reviewEndsAt ? draft.reviewEndsAt : null,
    locked: !!(draft && draft.locked),
    submitting: false,
    started: !!draft,
    autoFollow: draft ? draft.autoFollow !== false : true,
  };
  const prefs = PS.prefs();
  const allNumbers = parts.flatMap((p) => p.questions.groups.flatMap((g) => g.questions.map((q) => q.number))).sort((a, b) => a - b);
  const partOf = new Map(parts.flatMap((p) => p.questions.groups.flatMap((g) => g.questions.map((q) => [q.number, p.section]))));
  const timer = createTimer({ initialSeconds: draft ? draft.elapsedSeconds || 0 : 0, onTick: () => paintClock() });

  // ---------- Header ----------
  const progEl = el('strong', { class: 'lf-h-prog' });
  const clockLb = el('span', { class: 'lf-h-lb' });
  const clockEl = el('strong', { class: 'lf-h-clock', 'aria-live': 'off' });
  const submitBtn = el('button', { type: 'button', class: 'btn btn-sm lf-submit' }, 'Nộp bài');

  // ---------- Highlight & Ghi chú (lưu theo Section chứa nội dung, độc lập với Section đang phát) ----------
  const ann = createAnnotations(annOptions(fullMeta(learner, ft, mode, st.attemptId), parts, {
    mode, current: () => String(st.viewing),
    onChange: () => { st.started = true; saveNow(); },
    reveal: ({ part, q }) => { if (q) goTo(Number(q), false); else if (part) view(Number(part)); },
  }));

  // ---------- Audio ----------
  const seq = createSequencer({
    mode, sources: parts.map((p) => ({ section: p.section, url: p.audioUrl, duration: p.meta.durationSeconds })),
    startSection: draft ? draft.playingSection : 1, startTime: draft ? draft.audioCurrentTime : 0, rate: draft ? draft.audioRate : 1,
    rates: CFG.PRACTICE_RATES, seekStep: CFG.SEEK_STEP, throttleMs: CFG.SAVE_THROTTLE_MS,
    volume: Number.isFinite(prefs.volume) ? prefs.volume : 1, muted: !!prefs.muted,
    onSection: (s) => { paintTabs(); if (st.autoFollow) view(s); },
    onTick: () => { paintHeader(); },
    onProgress: (_, force) => { if (force) saveNow(); else scheduleSave(); },
    onAllEnded: () => { if (mock) startReview(); paintHeader(); saveNow(); },
    onVolume: (v) => { PS.setPref('volume', v.volume); PS.setPref('muted', v.muted); },
    onRate: () => saveNow(),
  });
  if (draft && draft.phase === 'review') seq.markFinished();

  // ---------- Thanh Section ----------
  const tabs = new Map(parts.map((p) => {
    const [lo, hi] = [p.section * 10 - 9, p.section * 10];
    const b = el('button', { type: 'button', role: 'tab', class: 'lf-tab', id: 'lf-tab-' + p.section, 'aria-controls': 'lf-panel-' + p.section, 'data-s': p.section },
      el('span', { class: 'lf-tab-name' }, 'S', el('span', { class: 'ls-wide' }, 'ection '), String(p.section)), el('span', { class: 'lf-tab-range' }, ` · ${lo}–${hi}`),
      el('span', { class: 'lf-tab-prog' }), el('span', { class: 'lf-tab-live', 'aria-hidden': 'true' }, svgIcon('vol')));
    b.addEventListener('click', () => view(p.section));
    return [p.section, b];
  }));
  const followIn = el('input', { type: 'checkbox', id: 'lf-follow', checked: st.autoFollow });
  const backBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline lf-back', hidden: true }, 'Về phần đang nghe');
  // Điện thoại: Answer Sheet thu gọn, mở nổi lên trên thanh dưới khi bấm nút này
  const sheetBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline ls-sheet-btn', 'aria-expanded': 'false' }, 'Phiếu trả lời');
  const tabBar = el('div', { class: 'lf-tabs-bar' },
    el('div', { class: 'lf-tabs', role: 'tablist', 'aria-label': 'Các Section' }, [...tabs.values()]),
    el('div', { class: 'lf-tabs-tools' }, backBtn, sheetBtn));
  followIn.addEventListener('change', () => { st.autoFollow = followIn.checked; saveNow(); if (st.autoFollow) view(seq.section); });
  backBtn.addEventListener('click', () => view(seq.section));
  // Bàn phím trên thanh tab: ← → chuyển tab
  tabBar.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('lf-tab') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const s = Number(e.target.dataset.s) + (e.key === 'ArrowRight' ? 1 : -1);
    if (tabs.has(s)) { e.preventDefault(); view(s); tabs.get(s).focus(); }
  });

  // ---------- Đề (4 Section, vẽ MỘT lần) ----------
  const exams = new Map();
  const panels = parts.map((p) => {
    const ex = renderTest(p.questions, {
      mode: 'practice', baseUrl: p.meta.questionsUrl, responses: st.responses,
      onInput: (key, value) => {
        if (st.locked) return;
        st.responses[key] = value;
        begin();
        refreshPart(p.section);
        scheduleSave();
      },
      onFocusQuestion: (n) => { st.current = n; refreshSheet(); },
    });
    exams.set(p.section, ex);
    return el('section', { class: 'lf-panel', id: 'lf-panel-' + p.section, role: 'tabpanel', 'aria-labelledby': 'lf-tab-' + p.section, hidden: true },
      el('h2', { class: 'lf-panel-h' }, `Section ${p.section}`, el('span', {}, ` · Questions ${p.section * 10 - 9}–${p.section * 10}`)),
      el('article', { class: 'il-paper' }, ex.el));
  });

  // ---------- Answer Sheet ----------
  const flagBtn = el('button', { type: 'button', class: 'btn btn-sm btn-ghost lf-flag', 'aria-pressed': 'false' }, svgIcon('flag'), el('span', { class: 'lf-flag-lb' }, 'Đánh dấu câu'));
  const hasSets = parts.some((p) => p.questions.groups.some(isSetGroup));
  const sheet = createAnswerSheet({
    parts: parts.map((p) => ({ part: p.section, label: `Section ${p.section}`, numbers: allNumbers.filter((n) => partOf.get(n) === p.section) })),
    onPick: (n) => { toggleSheet(false); goTo(n); }, hasSets,
  });
  const sheetFilter = createAnswerFilter({ sheet: sheet.el, numbers: allNumbers, goTo: (n) => { toggleSheet(false); goTo(n); } });
  sheet.el.querySelector('.fs-sheet-title').after(sheetFilter.el);
  tabBar.querySelector('.lf-tabs-tools').insertBefore(flagBtn, sheetBtn);
  const legend = sheet.el.querySelector('.fs-legend');   // chú thích màu nằm trong menu cài đặt

  const banner = !canStore ? el('p', { class: 'ie-alert ie-alert-warn', role: 'status' }, 'Trình duyệt đang chặn lưu dữ liệu trên máy nên bài làm sẽ không được lưu khi tải lại trang.')
    : learner.guest ? el('p', { class: 'ie-alert lf-banner', role: 'status' }, 'Chế độ khách: kết quả chỉ lưu trên máy này. Muốn lưu theo học sinh, em chọn hồ sơ ở trang danh sách đề trước khi làm.') : null;
  const reviewBar = el('div', { class: 'lf-review-bar', role: 'timer', hidden: true });

  // Màn chờ bắt đầu / tiếp tục (thao tác của học sinh để trình duyệt cho phát audio)
  const gate = el('div', { class: 'lf-gate', hidden: true });

  const app = LS.createApp({
    className: 'lf-app' + (mock ? ' is-mock' : ''), mainId: 'il-main', blockOf: questionBlocks,
    header: LS.createHeader({
      back: { href: listHref(), text: 'Danh sách', label: 'Thoát, về danh sách đề', onclick: () => saveNow() },
      title: ['Listening Full Test', `Cambridge ${ft.book}`, `Test ${ft.test}`], shortTitle: `C${ft.book} · T${ft.test}`,
      badge: el('span', { class: 'ls-badge lf-mode-badge is-' + mode }, mock ? 'Thi thử' : 'Luyện tập'),
      status: [progEl, el('span', { class: 'lf-top-clock' }, clockLb, clockEl)], submit: [ann.button(), submitBtn],
      settings: LS.createSettings({
        sections: [{ title: 'Chế độ nghe', nodes: LS.settingRow(followIn, 'Tự chuyển đến Section đang phát') }, { title: 'Answer Sheet', nodes: legend }],
        guide: mock
          ? ['Thi thử: audio phát liên tục ở tốc độ 1.0x, không tạm dừng, tua hay nghe lại. Em chỉ chỉnh được âm lượng.', `Hết audio còn ${CFG.REVIEW_SECONDS / 60} phút kiểm tra rồi tự động nộp.`]
          : ['Chọn S1–S4 trên thanh audio để nghe riêng từng Section. Xem Section khác không làm audio dừng.', 'Bài không tự nộp khi hết audio.', canStore ? 'Bài làm dở được tự lưu trên trình duyệt này.' : null],
        shortcuts: [['Bôi chọn chữ', 'Tô màu hoặc ghi chú trong đề'], ['Enter', 'Sang ô trả lời tiếp theo'], ['← →', 'Đổi Section khi đang ở thanh Section']],
      }),
    }),
    player: seq.el, notice: reviewBar,
    main: el('div', { class: 'lf-main' }, banner, gate, panels),
    aside: sheet.el, bottom: tabBar,
  });
  root.replaceChildren(app.el);
  for (const p of parts) ann.addRoot(exams.get(p.section).el, { part: p.section });
  document.body.classList.add('il-body-app', 'lf-body');

  function toggleSheet(on) {
    app.el.classList.toggle('is-sheet-open', on);
    sheetBtn.setAttribute('aria-expanded', String(on));
  }
  sheetBtn.addEventListener('click', () => toggleSheet(!app.el.classList.contains('is-sheet-open')));
  app.el.addEventListener('pointerdown', (e) => { if (!app.aside.contains(e.target) && !sheetBtn.contains(e.target)) toggleSheet(false); });
  app.el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.el.classList.contains('is-sheet-open')) { toggleSheet(false); sheetBtn.focus(); } });

  // ---------- Hiển thị ----------
  const scrollOf = new Map();     // vị trí đang đọc của từng Section: quay lại thì về đúng chỗ cũ
  function view(s) {
    if (!tabs.has(s)) return;
    const moved = s !== st.viewing;
    if (moved) { ann.settle(); scrollOf.set(st.viewing, app.main.scrollTop); }
    st.viewing = s;
    panels.forEach((p, i) => { p.hidden = parts[i].section !== s; });
    for (const [k, b] of tabs) { b.setAttribute('aria-selected', String(k === s)); b.tabIndex = k === s ? 0 : -1; b.classList.toggle('is-view', k === s); }
    paintTabs();
    if (moved) app.main.scrollTop = scrollOf.get(s) || 0;
    scheduleSave();
  }
  function paintTabs() {
    const playing = seq.finished ? null : seq.section;
    const ss = sheetState();
    for (const [s, b] of tabs) {
      // Cùng quy tắc với Answer Sheet: nhóm chọn nhiều đáp án chỉ tính khi đã chọn đủ
      const done = allNumbers.filter((n) => partOf.get(n) === s && ss.answered.has(n)).length;
      b.querySelector('.lf-tab-prog').textContent = `${done}/10`;
      b.classList.toggle('is-playing', s === playing && st.phase !== 'ready');
      b.classList.toggle('is-full', done === 10);
      b.setAttribute('aria-label', `Section ${s}, câu ${s * 10 - 9} đến ${s * 10}, đã làm ${done}/10${s === playing && st.phase !== 'ready' ? ', đang phát' : ''}`);
    }
    backBtn.hidden = playing == null || playing === st.viewing || st.phase === 'ready';
  }
  function sheetState() {
    const answered = new Set(), partial = new Set(), labels = new Map();
    for (const p of parts) {
      const fill = fillStatus(p.questions, st.responses);
      const ans = answeredNumbers(p.questions, st.responses);
      const setOf = new Map(fill.sets.flatMap((x) => x.nums.map((n) => [n, x])));
      for (const n of p.questions.groups.flatMap((g) => g.questionNumbers)) {
        const set = setOf.get(n);
        if (set) {
          if (set.picked >= set.need) answered.add(n);
          if (fill.partial.has(n)) partial.add(n);
          labels.set(n, `nhóm câu ${set.nums[0]}–${set.nums[set.nums.length - 1]}, đã chọn ${set.picked}/${set.need}`);
        } else if (ans.has(n)) answered.add(n);
      }
    }
    return { answered, partial, flagged: st.flags, current: st.current, labelOf: (n) => labels.get(n) || (answered.has(n) ? 'đã trả lời' : 'chưa trả lời') };
  }
  function refreshSheet() {
    const s = sheetState();
    sheet.update(s);
    sheetFilter.update(s);
    progEl.textContent = `${s.answered.size}/${allNumbers.length}`;
    const cur = st.current;
    flagBtn.disabled = cur == null || st.locked;
    flagBtn.setAttribute('aria-pressed', String(cur != null && st.flags.has(cur)));
    flagBtn.querySelector('.lf-flag-lb').textContent = cur == null ? 'Chọn một câu để đánh dấu' : st.flags.has(cur) ? `Bỏ đánh dấu câu ${cur}` : `Đánh dấu câu ${cur}`;
    return s;
  }
  function refreshPart(sec) {
    const ex = exams.get(sec), p = parts.find((x) => x.section === sec);
    const ans = answeredNumbers(p.questions, st.responses);
    for (const [n, w] of ex.gaps) { w.classList.toggle('is-answered', ans.has(n)); w.classList.toggle('is-flagged', st.flags.has(n)); }
    refreshSheet(); paintTabs();
  }
  const refreshAll = () => { for (const p of parts) refreshPart(p.section); };

  function paintHeader() {
    paintClock();
    paintTabs();
  }
  function paintClock() {
    if (mock) {
      if (st.phase === 'review') {
        const left = Math.max(0, Math.ceil((st.reviewEndsAt - Date.now()) / 1000));
        clockLb.textContent = 'Kiểm tra đáp án';
        clockEl.textContent = fmtTime(left);
        app.el.classList.toggle('is-urgent', left <= 30);
      } else {
        const s = seq.state();
        clockLb.textContent = 'Audio còn lại';
        clockEl.textContent = fmtTime(Math.max(0, s.total - s.elapsed));
      }
    } else {
      clockLb.textContent = 'Thời gian';
      clockEl.textContent = fmtTime(timer.seconds);
    }
  }

  // ---------- Bắt đầu / tiếp tục ----------
  function begin() {
    if (!st.startedAt) st.startedAt = new Date().toISOString();
    st.started = true;
    if (!st.locked) timer.start();
  }
  function showGate() {
    if (!mock) return;
    if (st.phase === 'ready' || st.phase === 'audio') {
      const resume = st.phase === 'audio';
      gate.replaceChildren(el('div', { class: 'lf-gate-box' },
        el('h2', {}, resume ? 'Tiếp tục bài thi thử' : 'Sẵn sàng thi thử'),
        el('p', {}, resume
          ? `Audio sẽ phát tiếp Section ${seq.section} từ ${fmtTime(seq.state().time)} – đúng vị trí đã dừng.`
          : `Audio phát liên tục 4 Section (${fmtTime(seq.total)}) ở tốc độ 1.0x, không tạm dừng hay tua lại. Hết audio có ${CFG.REVIEW_SECONDS / 60} phút kiểm tra rồi tự động nộp.`),
        el('p', { class: 'ie-muted ie-small' }, 'Em có thể đọc trước câu hỏi của mọi Section bên dưới.'),
        el('button', { type: 'button', class: 'btn lf-gate-go', onclick: startMock }, svgIcon('play'), resume ? ' Tiếp tục nghe' : ' Bắt đầu thi')));
      gate.hidden = false;
    }
  }
  async function startMock() {
    gate.hidden = true;
    begin();
    if (st.phase === 'ready') st.phase = 'audio';
    saveNow();
    paintHeader();
    await seq.play();
  }

  // ---------- Mock: 2 phút kiểm tra sau audio ----------
  let reviewIv = 0;
  function startReview() {
    if (st.phase !== 'review') {
      st.phase = 'review';
      st.reviewEndsAt = Date.now() + CFG.REVIEW_SECONDS * 1000;
    }
    seq.markFinished();
    reviewBar.hidden = false;
    clearInterval(reviewIv);
    const tickReview = () => {
      const left = Math.max(0, Math.ceil((st.reviewEndsAt - Date.now()) / 1000));
      reviewBar.replaceChildren(svgIcon('flag'), ' Audio đã kết thúc. Thời gian kiểm tra đáp án còn ', el('strong', {}, fmtTime(left)), '. Hết giờ bài sẽ tự động nộp.');
      paintClock();
      if (left <= 0) { clearInterval(reviewIv); autoSubmit(); }
    };
    tickReview();
    reviewIv = setInterval(tickReview, 500);
    saveNow();
  }

  // ---------- Lưu nháp ----------
  let saveT = 0, warned = false;
  function snapshot() {
    const a = seq.state();
    return {
      schemaVersion: CFG.STORAGE_SCHEMA, dataVersion: ft.dataVersion,
      attemptId: st.attemptId, studentId: learner.key, skill: 'listening', fullTestId: ft.id, book: ft.book, test: ft.test, mode,
      startedAt: st.startedAt, playingSection: a.section, viewingSection: st.viewing, audioCurrentTime: a.time, audioRate: a.rate,
      responses: st.responses, flaggedQuestions: [...st.flags].sort((x, y) => x - y),
      phase: st.phase, reviewEndsAt: st.reviewEndsAt,
      remainingReviewTime: st.phase === 'review' ? Math.max(0, Math.ceil((st.reviewEndsAt - Date.now()) / 1000)) : mock ? CFG.REVIEW_SECONDS : null,
      elapsedSeconds: timer.seconds, autoFollow: st.autoFollow, locked: st.locked,
      submissionStatus: 'in_progress',
    };
  }
  function saveNow() {
    clearTimeout(saveT); saveT = 0;
    if (!st.started || !canStore || st.done) return;
    const r = store.saveDraft(learner, snapshot());
    if (!r.ok && !warned) { warned = true; toast(r.reason === 'quota' ? 'Bộ nhớ trình duyệt đã đầy: bài làm chưa được lưu tạm.' : 'Không lưu tạm được bài làm trên máy này.'); }
  }
  function scheduleSave() { if (!saveT) saveT = setTimeout(saveNow, 400); }
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });

  // ---------- Điều hướng câu (không đụng tới audio) ----------
  function goTo(n, focus = true) {
    const s = partOf.get(n);
    if (!s) return;
    if (s !== st.viewing) view(s);
    const t = exams.get(s).targets.get(n);
    st.current = n; refreshSheet();
    jumpToQuestion(t, { focus });
  }
  flagBtn.addEventListener('click', () => {
    const n = st.current; if (n == null || st.locked) return;
    st.flags.has(n) ? st.flags.delete(n) : st.flags.add(n);
    st.started = true;
    refreshPart(partOf.get(n)); saveNow();
    const t = exams.get(partOf.get(n)).targets.get(n); if (t) t.focus({ preventScroll: true });
  });
  app.el.querySelector('.lf-main').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !(e.target instanceof HTMLInputElement) || e.target.type !== 'text') return;
    e.preventDefault();
    const n = Number(e.target.dataset.q);
    const nx = allNumbers[allNumbers.indexOf(n) + 1];
    if (nx != null) goTo(nx); else submitBtn.focus();
  });

  // ---------- Nộp bài ----------
  submitBtn.addEventListener('click', () => confirmSubmit());

  async function confirmSubmit() {
    if (st.submitting || st.locked) return;
    const s = sheetState();
    const un = allNumbers.filter((n) => !s.answered.has(n));
    const fl = allNumbers.filter((n) => st.flags.has(n));
    st.submitting = true;
    ann.settle();
    const v = await modal({
      title: 'XÁC NHẬN NỘP BÀI',
      body: el('div', { class: 'il-confirm lf-confirm' },
        el('ul', { class: 'lf-confirm-nums' },
          el('li', {}, 'Đã làm: ', el('strong', {}, `${s.answered.size}/${allNumbers.length}`)),
          el('li', {}, 'Chưa làm: ', el('strong', {}, String(un.length))),
          el('li', {}, 'Đánh dấu: ', el('strong', {}, String(fl.length)))),
        un.length ? el('p', {}, 'Câu chưa trả lời: ', el('strong', {}, un.join(', ')), '.') : el('p', {}, 'Em đã trả lời đủ 40 câu.'),
        s.partial.size ? el('p', { class: 'ie-muted' }, 'Có nhóm câu chọn nhiều đáp án em chưa chọn đủ.') : null,
        fl.length ? el('p', {}, 'Câu đánh dấu: ', el('strong', {}, fl.join(', ')), '.') : null,
        mock && st.phase !== 'review' ? el('p', { class: 'ie-alert ie-alert-warn' }, 'Audio vẫn đang phát. Nộp bài bây giờ sẽ kết thúc lượt thi thử.') : null),
      buttons: [
        { label: 'Tiếp tục làm bài', value: null, cls: 'btn-ghost' },
        un.length ? { label: 'Xem câu chưa làm', value: 'blank', cls: 'btn-outline' } : null,
        { label: 'Xác nhận nộp bài', value: 'ok' }].filter(Boolean),
    });
    st.submitting = false;
    if (v === 'blank') { goTo(un[0]); return; }
    if (v !== 'ok') return;
    await submit(false);
  }
  function autoSubmit() {
    if (st.submitting || st.done) return;
    closeAllModals();
    submit(true);
  }

  function lock(on) {
    st.locked = on;
    app.el.classList.toggle('is-locked', on);
    for (const i of app.el.querySelectorAll('.lf-main input, .lf-main select, .lf-main button')) { if (i.type === 'text') i.readOnly = on; else i.disabled = on; }
    for (const b of [submitBtn, flagBtn]) b.disabled = on;
    submitBtn.textContent = on ? 'Đang chấm…' : 'Nộp bài';
  }

  async function submit(auto) {
    if (st.submitting && !auto) return;
    ann.settle();          // ghi chú đang gõ dở được lưu trước khi chấm
    st.submitting = true;
    seq.stop();
    timer.stop();
    clearInterval(reviewIv);
    lock(true);
    saveNow();             // bản nháp (đã khóa) giữ bài làm phòng khi chấm lỗi
    let graded;
    try {
      if (window.LMS && window.LMS.on) {   // [LMS] máy chủ nhận bài rồi mới cho tải đáp án
        const r = await window.LMS.submit('LF:' + ft.id, { clientId: st.attemptId, answers: st.responses, seconds: timer.seconds, mode });
        if (!r.released) { st.done = true; store.clearDraft(learner, ft.id); window.removeEventListener('pagehide', saveNow); return window.LMS.submitted(r); }
      }
      graded = await gradeFullTest(parts, st.responses);
    }
    catch (e) {
      st.submitting = false;
      const msg = e instanceof ScoreError || e.lms ? e.message : 'Lỗi không xác định khi chấm bài.';
      // Thi thử đã hết giờ: giữ bài ở trạng thái khóa, chỉ cho chấm lại (không mở lại để làm tiếp).
      const keepLocked = mock && (auto || st.phase === 'review');
      if (!keepLocked) lock(false);
      const again = await modal({ title: 'Chưa chấm được bài', dismissible: false,
        body: el('div', {}, el('p', {}, msg), el('p', {}, 'Bài làm của em vẫn được giữ nguyên trên máy. Em kiểm tra kết nối mạng rồi thử lại.')),
        buttons: [keepLocked ? null : { label: 'Tiếp tục làm bài', value: null, cls: 'btn-ghost' }, { label: 'Thử chấm lại', value: 'retry' }].filter(Boolean) });
      if (again === 'retry') return submit(true);
      return;
    }
    const c = graded.combined;
    if (c.status === 'invalid') {
      st.submitting = false; lock(false);
      await modal({ title: 'Dữ liệu trả lời không hợp lệ', body: el('p', {}, 'Một số câu chọn nhiều đáp án có số lựa chọn vượt quá quy định. Em kiểm tra lại rồi nộp lại.') });
      return;
    }
    const submittedAt = new Date().toISOString();
    const prev = store.attemptsFor(learner, ft.id).filter((a) => a.status === 'scored').length;
    const attempt = {
      attemptId: st.attemptId, attemptNo: prev + 1, studentId: learner.key, studentName: learner.name || '', classCode: learner.classCode || '',
      skill: 'listening', kind: CFG.KIND, fullTestId: ft.id, title: ft.title, book: ft.book, test: ft.test, mode,
      startedAt: st.startedAt || submittedAt, submittedAt, durationSeconds: timer.seconds, autoSubmitted: !!auto,
      status: c.status, rawScore: c.status === 'scored' ? c.rawScore : null, maxScore: 40,
      bandScore: c.status === 'scored' ? c.bandScore : null, bandLabel: c.status === 'scored' ? c.bandLabel : null,
      accuracy: c.status === 'scored' ? Math.round((1000 * c.rawScore) / 40) / 10 : null,
      parts: c.parts.map((p) => ({ part: p.part, label: p.label, correct: p.correct, max: p.max, status: p.status, sourceId: parts.find((x) => x.section === p.part).meta.id })),
      wrongNumbers: c.wrongNumbers, blankNumbers: c.blankNumbers, multiResults: c.multiResults, counts: c.counts, problems: c.problems,
      sectionResults: graded.items.map((x) => ({ section: x.section, result: x.result })),
      responses: JSON.parse(JSON.stringify(st.responses)), flaggedQuestions: [...st.flags].sort((a, b) => a - b),
      answerList: graded.answerList, dataVersion: ft.dataVersion, schemaVersion: CFG.STORAGE_SCHEMA, submissionStatus: 'submitted',
    };
    // Lưu lượt (cả lượt chưa chấm được do dữ liệu đáp án: giữ nguyên bài làm, không ghi 0 điểm)
    const saved = canStore ? store.addAttempt(learner, attempt) : { ok: false, reason: 'denied' };
    st.done = true;
    window.removeEventListener('pagehide', saveNow);
    if (saved.ok) store.clearDraft(learner, ft.id);
    if (attempt.status === 'scored') await sync.enqueue(attempt, learner);   // ghi hàng đợi TRƯỚC khi chuyển trang
    if (saved.ok) { seq.destroy(); location.replace(resultHref(ft.id, attempt.attemptId)); return; }
    // Không lưu được lịch sử trên máy: hiển thị kết quả ngay (trang kết quả đọc từ bộ nhớ tạm của phiên)
    attempt.annotations = ann.unsaved();
    try { sessionStorage.setItem(CFG.STORAGE_PREFIX + 'last', JSON.stringify(attempt)); } catch (e) { /* bỏ qua */ }
    seq.destroy();
    location.replace(resultHref(ft.id, attempt.attemptId, true));
  }

  // ---------- Khởi tạo ----------
  view(st.viewing);
  refreshAll();
  paintHeader();
  if (window.LMS && window.LMS.on) window.LMS.track('LF:' + ft.id, allNumbers.length, () => sheetState().answered.size);
  if (st.locked) {
    // Thi thử đã hết giờ nhưng chưa chấm xong lần trước: chỉ chấm lại
    lock(true);
    submit(true);
    return;
  }
  if (mock) {
    if (st.phase === 'review') {
      if (st.reviewEndsAt && Date.now() >= st.reviewEndsAt) { begin(); autoSubmit(); return; }
      begin(); startReview();
    } else showGate();
  } else {
    if (st.phase === 'ready') st.phase = 'audio';
    if (draft) begin();
    // Practice: bắt đầu tính giờ khi phát audio lần đầu hoặc khi nhập đáp án
    seq.el.addEventListener('click', (e) => { if (e.target.closest('.il-ab-play')) begin(); }, { capture: true });
  }
}

guard(root, page);
