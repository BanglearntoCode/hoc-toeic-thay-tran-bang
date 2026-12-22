// Trang làm bài / xem lại một bài IELTS Reading.
//   lesson.html?p=<passage>&l=<lessonId>                 làm bài (tiếp tục bản nháp nếu có, nếu không: màn hình bắt đầu)
//   lesson.html?p=<passage>&l=<lessonId>&start=1         màn hình bắt đầu (làm lại)
//   lesson.html?p=<passage>&l=<lessonId>&view=review[&a=<attemptId>]   xem lại lần nộp
// Chọn bộ chấm theo bài: P2/P3 → grading-p23.mjs, P1 Cambridge → grading-p1c.mjs, 8 bài P1 cũ → grading.mjs (giữ nguyên).
import { scoreLesson } from './scoring-select.mjs';
import { loadLesson, DataError, allQuestions } from './catalog.js?v=20261222p1';
import * as S from './store.js';
import * as Sync from './sync.js';
import { chooseProfile } from './profile.js';
import { PassageView } from './passage-view.js?v=20261222h';
import { renderGroups, syncInputs } from './renderers.js?v=20261222h';
import { createAnnotations, dropAnnotations } from './annotations/annotation-engine.js?v=20261222h';
import { annotatedQuestion, legacyItems, questionNumbers, questionOf } from './annotations/annotation-reading.js?v=20261222h';
import { createSplitBar, settingsButton, createEvidenceNav, createReviewer, reviewEntries, pairCard, paraphraseList } from './view-tools.js?v=20261222q';
import { el, $, $$, modal, closeAllModals, toast, errorCard, icon, param, fmtClock, fmtDuration, fmtDate, pct, typeLabel } from './ui.js';

const root = document.getElementById('ie-root');
const P = param('p'), L = param('l');
const listHref = 'passage.html?p=' + encodeURIComponent(P);
const selfHref = (extra) => 'lesson.html?p=' + encodeURIComponent(P) + '&l=' + encodeURIComponent(L) + (extra || '');

let ctx = null;        // { lesson, meta, passage, profile }
const score = scoreLesson;
const cambridge = (l) => (Number.isInteger(l.book) && Number.isInteger(l.test) ? `Cambridge ${l.book} · Test ${l.test}` : '');
/** Nội dung của một mã phương án (multiple_choice: q.options; matching/choose_two: g.optionLabels). */
const optText = (g, q, code) => (g.type === 'matching_information' ? '' : (q.options && q.options[code]) || (g.optionLabels && g.optionLabels[code]) || '');
const withText = (g, q, code) => { const t = code ? optText(g, q, code) : ''; return t && t !== code ? `${code} – ${t}` : code; };
// ---------- Highlight & Ghi chú ----------
const PART = P.replace(/\D/g, '') || '1';      // số Passage
const annMeta = (x) => ({ skill: 'reading', learner: x.profileId, cls: x.classCode, mode: x.mode === 'test' ? 'mock' : 'practice', book: ctx.lesson.book ?? null, test: x.lessonId, part: PART, attemptId: x.attemptId });
const annOptions = (x, extra) => ({
  meta: annMeta(x), parts: [{ id: PART, label: ctx.passage.title, questions: questionNumbers(ctx.lesson) }], partWord: 'Passage', current: () => PART,
  legacy: () => legacyItems(ctx.lesson, PART, x.highlights), topSel: '.ie-topbar, .ie-mtabs', ...extra,
});

let active = null;     // phiên đang hiển thị (Player hoặc Review) để dọn dẹp listener

function setRoot(...nodes) {
  if (active && active.destroy) active.destroy();
  active = null;
  root.replaceChildren(...nodes);
}

// ===================== Khởi động =====================
async function boot() {
  setRoot(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải bài đọc…'));
  try { ctx = await loadLesson(P, L); }
  catch (e) {
    return setRoot(el('div', { class: 'ie-page-narrow' },
      errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải bài.', boot),
      el('p', {}, el('a', { href: listHref }, '← Về danh sách bài'))));
  }
  document.title = ctx.lesson.title + ' – IELTS Reading – Học TIẾNG ANH cùng thầy Trần Bằng';
  let profile = S.activeProfile();
  if (!profile) profile = await chooseProfile({ reason: 'Trước khi bắt đầu, em nhập họ tên và chọn lớp. Thông tin dùng để lưu kết quả của riêng em trên máy này.' });
  if (!profile) {
    return setRoot(el('div', { class: 'ie-page-narrow' }, el('div', { class: 'ie-card' },
      el('p', {}, 'Em cần nhập họ tên và lớp để làm bài.'),
      el('div', { class: 'ie-btn-row' }, el('button', { class: 'btn', type: 'button', onclick: boot }, 'Nhập thông tin'), el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')))));
  }
  ctx.profile = profile;
  Sync.startSync();
  route();
}

function route() {
  const view = param('view');
  if (view === 'review') return showReview(param('a'));
  const drafts = S.draftsFor(ctx.profile, ctx.lesson.id).filter((x) => x.d.mode !== 'retry');
  const current = drafts.find((x) => x.d.revision === ctx.lesson.revision);
  const stale = drafts.filter((x) => x.d.revision !== ctx.lesson.revision);
  if (current && !param('start')) return new Player(current.d).mount();
  showStart(current ? current.d : null, stale);
}

// ===================== Màn hình bắt đầu =====================
function showStart(existing, stale) {
  const { lesson, meta, profile } = ctx;
  const mins = Math.round(lesson.recommendedTimeSeconds / 60);
  const types = [...new Set(lesson.questionGroups.map((g) => typeLabel(g.type)))];
  const prev = S.attemptsFor(profile, lesson.id, 'full');
  const mode = (m) => el('label', { class: 'ie-mode' },
    el('input', { type: 'radio', name: 'ie-mode', value: m, checked: m === (param('m') === 'test' ? 'test' : 'practice') }),
    el('span', { class: 'ie-mode-body' },
      el('strong', {}, m === 'practice' ? 'Luyện tập (Practice)' : 'Thi thử (Test)'),
      el('span', {}, m === 'practice' ? 'Đồng hồ đếm xuôi, có thể tạm dừng và tiếp tục.' : `Đếm ngược ${mins} phút, không tạm dừng. Hết giờ bài tự nộp.`)));
  let vocabBox = null;
  const startBtn = el('button', { class: 'btn btn-lg', type: 'button', onclick: async () => {
    if (existing) {
      const ok = await modal({ title: 'Bỏ bài đang làm?', body: el('p', {}, 'Em đang có một bài làm dở cho bài này. Làm mới sẽ xóa bài làm dở đó (các lần đã nộp vẫn giữ nguyên).'),
        buttons: [{ label: 'Bỏ bài làm dở và làm mới', value: 'ok' }, { label: 'Không', value: null, cls: 'btn-ghost' }] });
      if (ok !== 'ok') return;
    }
    startBtn.disabled = true;
    const m = (root.querySelector('input[name="ie-mode"]:checked') || {}).value || 'practice';
    S.draftsFor(profile, lesson.id).filter((x) => x.d.mode !== 'retry').forEach((x) => { S.remove(x.key); if (!S.findAttempt(profile, lesson.id, x.d.attemptId)) dropAnnotations(annMeta(x.d)); });
    const d = newDraft(m);
    history.replaceState(null, '', selfHref());
    new Player(d).mount();
  } }, 'Bắt đầu làm bài');

  setRoot(el('div', { class: 'ie-page-narrow' },
    el('nav', { class: 'ie-crumbs', 'aria-label': 'Đường dẫn' }, el('a', { href: '../index.html' }, 'Trang chủ'), ' › ', el('a', { href: 'index.html' }, 'IELTS'), ' › ',
      el('a', { href: 'reading.html' }, 'Reading'), ' › ', el('a', { href: listHref }, ctx.passage.title)),
    el('div', { class: 'ie-card ie-start' },
      el('p', { class: 'ie-eyebrow' }, 'IELTS Academic Reading · ' + ctx.passage.title + (cambridge(lesson) ? ' · ' + cambridge(lesson) : '')),
      el('h1', {}, lesson.title),
      el('ul', { class: 'ie-facts' }, el('li', {}, `${lesson.questionCount} câu`), el('li', {}, `${mins} phút đề xuất`), el('li', {}, types.join(' · '))),
      el('p', { class: 'ie-muted' }, 'Học sinh: ', el('strong', {}, profile.name), ' · Lớp ', el('strong', {}, profile.classCode),
        ' · ', el('button', { type: 'button', class: 'ie-linkbtn', onclick: async () => { const p = await chooseProfile(); if (p) { ctx.profile = p; route(); } } }, 'Đổi học sinh')),
      stale.length ? el('p', { class: 'ie-alert ie-alert-warn' }, 'Bài này vừa được cập nhật nội dung nên bài làm dở của phiên bản cũ không dùng tiếp được.') : null,
      existing ? el('p', { class: 'ie-alert ie-alert-warn' }, 'Em đang có bài làm dở (' + (existing.mode === 'test' ? 'Thi thử' : 'Luyện tập') + '). ',
        el('a', { href: selfHref() }, 'Tiếp tục bài đó')) : null,
      el('fieldset', { class: 'ie-modes' }, el('legend', {}, 'Chọn chế độ'), mode('practice'), mode('test')),
      vocabBox = el('div', { class: 'ie-vocab-pre', hidden: true }),
      el('div', { class: 'ie-btn-row' }, startBtn, prev.length ? el('a', { class: 'btn btn-ghost', href: selfHref('&view=review') }, 'Xem lần nộp trước') : null,
        el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')))));
  // Trước khi đọc (không bắt buộc): chỉ hiện liên kết, không có nghĩa từ hay đáp án; đồng hồ chưa chạy.
  vocabIds().then((ids) => {
    if (!ids.has(lesson.id) || !vocabBox || !vocabBox.isConnected) return;
    const v = (mode) => 'vocab.html?l=' + encodeURIComponent(lesson.id) + (mode ? '&mode=' + mode : '');
    vocabBox.replaceChildren(el('p', { class: 'ie-label' }, 'Trước khi đọc (không bắt buộc)'),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn btn-sm btn-outline', href: v('learn') + '&kind=quick' }, 'Học nhanh 20 từ'),
        el('a', { class: 'btn btn-sm btn-outline', href: v('quiz') }, 'Quiz từ vựng'), el('a', { class: 'btn btn-sm btn-ghost', href: v('flash') }, 'Flashcard'), el('a', { class: 'btn btn-sm btn-ghost', href: v() }, 'Tổng quan từ vựng')),
      el('p', { class: 'ie-muted ie-small' }, 'Học từ không tính giờ và không ảnh hưởng điểm Reading. Em có thể bắt đầu đọc ngay.'));
    vocabBox.hidden = false;
  });
}

// Vocabulary v3 (tải động; dữ liệu từ vựng lỗi thì Reading vẫn chạy bình thường).
let vocabIdsP = null;
function vocabIds() {
  if (!vocabIdsP) vocabIdsP = import('./vocab/hooks.js').then((V) => V.vocabLessonIds()).catch(() => new Set());
  return vocabIdsP;
}

function newDraft(mode, extra) {
  const { lesson, profile } = ctx;
  const now = Date.now();
  return {
    v: 2, attemptId: S.uid('a-'), profileId: profile.id, name: profile.name, classCode: profile.classCode,
    lessonId: lesson.id, revision: lesson.revision, mode, startedAt: new Date(now).toISOString(),
    deadline: mode === 'test' ? now + lesson.recommendedTimeSeconds * 1000 : null,
    elapsedMs: 0, runningSince: mode === 'test' ? null : now, paused: false, lastSavedAt: now,
    answers: {}, flags: {}, highlights: [], scroll: {}, tab: 'passage', ...(extra || {}),
  };
}

// ===================== Phiên làm bài =====================
class Player {
  constructor(draft) {
    this.d = draft;
    this.key = S.draftKey(ctx.profile, ctx.lesson.id, draft.revision, draft.mode);
    this.finalizing = false;
    this.saveWarned = false;
    this.timers = [];
    this.off = [];
  }
  on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); this.off.push(() => target.removeEventListener(ev, fn, opt)); }
  destroy() { this.timers.forEach(clearInterval); this.off.forEach((f) => f()); if (this.ann) this.ann.destroy(); }

  save(immediate) {
    clearTimeout(this.saveT);
    const run = () => {
      if (this.finalizing) return;
      this.d.updatedAt = new Date().toISOString(); this.d.lastSavedAt = Date.now();
      const r = S.writeJSON(this.key, this.d);
      this.setSaveState(r);
    };
    if (immediate) run(); else this.saveT = setTimeout(run, 250);
  }
  setSaveState(r) {
    const bar = $('.ie-warn-bar', root);
    if (r.ok) { if (bar && bar.dataset.kind === 'save') bar.hidden = true; return; }
    if (bar) {
      bar.dataset.kind = 'save'; bar.hidden = false;
      bar.textContent = r.reason === 'quota'
        ? 'Bộ nhớ trình duyệt đã đầy nên bài làm chưa được lưu nháp. Em vẫn làm bài và xem điểm bình thường, nhưng nếu tải lại trang bài làm sẽ mất.'
        : 'Trình duyệt đang chặn lưu dữ liệu (chế độ riêng tư?) nên bài làm chưa được lưu nháp. Em vẫn làm bài và xem điểm bình thường, nhưng nếu tải lại trang bài làm sẽ mất.';
    }
  }

  elapsedSec() {
    const d = this.d, now = Date.now();
    if (d.mode === 'test') return (Math.min(now, d.deadline) - Date.parse(d.startedAt)) / 1000;
    return (d.elapsedMs + (d.runningSince && !d.paused ? now - d.runningSince : 0)) / 1000;
  }
  remainingSec() { return (this.d.deadline - Date.now()) / 1000; }

  mount() {
    const d = this.d, { lesson } = ctx;
    // Hết hạn khi quay lại (kể cả ngoại tuyến): chốt ngay, không hiện bài.
    if (d.mode === 'test' && Date.now() >= d.deadline) { this.finalize('timeout'); return; }
    // Luyện tập: tab bị đóng một lúc → không tính khoảng thời gian đóng.
    if (d.mode !== 'test' && d.runningSince && !d.paused && Date.now() - (d.lastSavedAt || 0) > 30000) {
      d.elapsedMs += Math.max(0, (d.lastSavedAt || d.runningSince) - d.runningSince);
      d.runningSince = Date.now();
    }
    const fs = S.prefs().fontSize || 17;
    this.timerEl = el('span', { class: 'ie-timer', role: 'timer', 'aria-live': 'off' });
    this.progressEl = el('span', { class: 'ie-progress', 'aria-live': 'polite' });
    this.submitBtn = el('button', { type: 'button', class: 'btn ie-submit', onclick: () => this.confirmSubmit() }, 'Nộp bài');
    const pauseBtn = d.mode === 'test' ? null : el('button', { type: 'button', class: 'ie-tool', 'aria-label': 'Tạm dừng', title: 'Tạm dừng', onclick: () => this.pause() }, icon('pause'));
    if (window.LMS && window.LMS.on) window.LMS.track(lesson.id, this.questions().length, () => Object.values(d.answers).filter((x) => String(x || '').trim()).length);
    this.ann = createAnnotations(annOptions(d, {
      mode: d.mode === 'test' ? 'mock' : 'practice', bottomSel: '.ie-qnav',
      onChange: () => { d.highlights = this.ann.legacy(PART); this.save(); },
      reveal: ({ side, q }) => {
        this.goTab(side);
        const hit = q && this.questions().find((x) => String(x.number) === q);
        if (hit) { scrollTo(this.qPane, this.qPane.querySelector(`[data-qid="${CSS.escape(hit.id)}"]`)); this.setCurrent(hit.id); }
      },
    }));
    const app = el('div', { class: 'ie-app', style: `--ie-fs:${fs}px` },
      el('header', { class: 'ie-topbar' },
        el('a', { class: 'ie-tool ie-back', href: listHref, 'aria-label': 'Về danh sách bài (bài làm được lưu nháp)' }, icon('back')),
        el('div', { class: 'ie-top-title' }, el('strong', { title: lesson.title }, lesson.title), el('span', { class: 'ie-mode-tag is-passage' }, ctx.passage.title), el('span', { class: 'ie-mode-tag' }, d.mode === 'test' ? 'Thi thử' : 'Luyện tập')),
        el('div', { class: 'ie-top-tools' },
          el('span', { class: 'ie-timer-wrap' }, icon('clock'), this.timerEl), this.progressEl,
          el('span', { class: 'ie-font', role: 'group', 'aria-label': 'Cỡ chữ' },
            el('button', { type: 'button', class: 'ie-tool', 'aria-label': 'Giảm cỡ chữ', onclick: () => fontStep(app, -1) }, 'A−'),
            el('button', { type: 'button', class: 'ie-tool', 'aria-label': 'Tăng cỡ chữ', onclick: () => fontStep(app, 1) }, 'A+')),
          pauseBtn, settings(() => app, () => this.split, [
            document.fullscreenEnabled ? { label: () => (document.fullscreenElement ? 'Thoát toàn màn hình' : 'Toàn màn hình'), onclick: toggleFullscreen } : null,
          ], ['Bôi chọn chữ trong bài đọc hoặc câu hỏi để tô màu, ghi chú. Bấm vào chỗ đã tô để đổi màu, sửa ghi chú hoặc xóa.', 'Nút Ghi chú trên thanh đầu trang mở toàn bộ ghi chú của em.', 'Bấm ⚑ để đánh dấu câu cần xem lại.',
            'Bấm số câu ở thanh dưới để tới câu đó. Số có ✓ là đã làm, ○ là bỏ trống, ⚑ là đang đánh dấu.', 'Kéo thanh ở giữa, hoặc chọn thanh rồi bấm ← →, để đổi độ rộng hai cột.', 'Bài làm tự lưu trên máy này.']),
          this.ann.button(), this.submitBtn)),
      el('div', { class: 'ie-warn-bar', role: 'alert', hidden: true }),
      mobileTabs([['passage', 'Bài đọc'], ['questions', 'Câu hỏi']], d.tab || 'passage', (t) => this.switchTab(t)),
      el('div', { class: 'ie-split' },
        this.passagePane = el('section', { class: 'ie-pane ie-pane-passage', id: 'ie-pane-passage', role: 'tabpanel', 'aria-label': 'Bài đọc', tabindex: '-1' }),
        this.qPane = el('section', { class: 'ie-pane ie-pane-questions', id: 'ie-pane-questions', role: 'tabpanel', 'aria-label': 'Câu hỏi', tabindex: '-1' })),
      this.nav = el('nav', { class: 'ie-qnav', 'aria-label': 'Chuyển nhanh tới câu hỏi' }));
    setRoot(app);
    active = this;
    this.split = mountSplit(app);
    app.dataset.tab = d.tab || 'passage';

    this.pv = new PassageView(this.passagePane, lesson);
    this.renderQuestions();
    this.ann.addRoot(this.passagePane, { part: PART, side: 'passage' });
    this.ann.addRoot(this.qPane, { part: PART, side: 'questions' });
    this.renderNav();
    // Vị trí cuộn lưu riêng cho từng khung; chỉ cập nhật khi khung đó đang hiện (khung ẩn luôn báo 0).
    d.scroll = { passage: (d.scroll && d.scroll.passage) || 0, questions: (d.scroll && d.scroll.questions) || 0 };
    this.passagePane.scrollTop = d.scroll.passage;
    this.qPane.scrollTop = d.scroll.questions;
    const onScroll = (which, pane) => () => {
      if (!pane.offsetParent && getComputedStyle(pane).display === 'none') return;
      d.scroll[which] = pane.scrollTop;
      clearTimeout(this.scrollT); this.scrollT = setTimeout(() => this.save(), 400);
    };
    this.on(this.passagePane, 'scroll', onScroll('passage', this.passagePane), { passive: true });
    this.on(this.qPane, 'scroll', onScroll('questions', this.qPane), { passive: true });
    this.on(this.qPane, 'focusin', (e) => { const q = e.target.closest('[data-qid]'); if (q) this.setCurrent(q.dataset.qid);
      // Điện thoại: giữ ô nhập trong vùng nhìn thấy khi bàn phím ảo mở
      if (isNarrow() && e.target.matches('input[type="text"]')) setTimeout(() => { if (e.target.isConnected) scrollTo(this.qPane, e.target); }, 250); });

    // Đồng hồ: tính từ mốc tuyệt đối nên F5, ngủ máy, đổi tab vẫn đúng.
    const tick = () => {
      if (this.finalizing) return;
      if (d.mode === 'test') {
        const left = this.remainingSec();
        this.timerEl.textContent = fmtClock(Math.ceil(left));
        this.timerEl.parentElement.classList.toggle('is-low', left <= 300);
        this.timerEl.setAttribute('aria-label', 'Còn lại ' + fmtClock(Math.ceil(left)));
        if (left <= 0) this.finalize('timeout');
      } else {
        this.timerEl.textContent = fmtClock(this.elapsedSec());
        this.timerEl.setAttribute('aria-label', 'Đã làm ' + fmtClock(this.elapsedSec()));
      }
    };
    tick();
    this.timers.push(setInterval(tick, 500));
    if (d.mode !== 'test') this.timers.push(setInterval(() => { if (!d.paused) this.save(true); }, 10000));
    this.on(document, 'visibilitychange', () => { tick(); if (document.visibilityState === 'hidden') this.save(true); });
    this.on(window, 'pageshow', tick);
    this.on(window, 'focus', tick);
    this.on(window, 'pagehide', () => this.save(true));
    // Tab khác nộp / bỏ / sửa cùng bài
    this.on(window, 'storage', (e) => this.onStorage(e));
    this.save(true);
    if (d.paused) this.showPause();
  }

  goTab(t) { if (isNarrow() && $('.ie-app', root).dataset.tab !== t) $(`.ie-mtab[data-tab="${t}"]`, root).click(); }
  switchTab(t) {
    this.ann.settle();
    const app = $('.ie-app', root);
    this.d.tab = t; app.dataset.tab = t;
    if (t === 'passage') this.passagePane.scrollTop = this.d.scroll.passage || 0;
    else this.qPane.scrollTop = this.d.scroll.questions || 0;
    this.save();
  }

  renderQuestions() {
    const d = this.d;
    const rctx = {
      answers: d.answers, flags: d.flags, locked: false, include: d.include ? new Set(d.include) : null,
      onAnswer: (id, v) => { if (this.finalizing) return; if (String(v).trim()) d.answers[id] = v; else delete d.answers[id]; this.updateNav(); this.save(); },
      onFlag: (id) => { if (d.flags[id]) delete d.flags[id]; else d.flags[id] = true; this.updateNav(); this.save(); },
    };
    this.qPane.replaceChildren(
      ...renderGroups(ctx.lesson, rctx),
      el('div', { class: 'ie-qend' }, el('button', { type: 'button', class: 'btn', onclick: () => this.confirmSubmit() }, 'Nộp bài')));
  }

  questions() { return allQuestions(ctx.lesson).map((x) => x.q).filter((q) => !this.d.include || this.d.include.includes(q.id)).sort((a, b) => a.number - b.number); }

  renderNav() {
    const qs = this.questions();
    this.nav.replaceChildren(
      el('ul', { class: 'ie-legend', 'aria-label': 'Chú thích' },
        el('li', {}, el('span', { class: 'ie-dot is-current' }), 'Đang xem'), el('li', {}, el('span', { class: 'ie-dot is-done' }, '✓'), 'Đã làm'),
        el('li', {}, el('span', { class: 'ie-dot' }, '○'), 'Bỏ trống'), el('li', {}, el('span', { class: 'ie-dot is-flag' }, '⚑'), 'Đánh dấu')),
      el('div', { class: 'ie-qnav-list' }, qs.map((q) => el('button', { type: 'button', class: 'ie-qbtn', 'data-qid': q.id, onclick: () => this.goTo(q.id) },
        el('span', { class: 'ie-qbtn-num' }, String(q.number)), el('span', { class: 'ie-qbtn-ico', 'aria-hidden': 'true' })))));
    this.updateNav();
  }
  updateNav() {
    const qs = this.questions();
    let done = 0;
    for (const q of qs) {
      const b = this.nav.querySelector(`[data-qid="${CSS.escape(q.id)}"]`); if (!b) continue;
      const ans = !!String(this.d.answers[q.id] || '').trim(), fl = !!this.d.flags[q.id], cur = this.current === q.id;
      if (ans) done++;
      b.classList.toggle('is-done', ans); b.classList.toggle('is-flag', fl);
      if (cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.querySelector('.ie-qbtn-ico').textContent = fl ? '⚑' : ans ? '✓' : '○';
      b.setAttribute('aria-label', `Câu ${q.number}: ${ans ? 'đã làm' : 'bỏ trống'}${fl ? ', đã đánh dấu' : ''}${cur ? ', đang xem' : ''}`);
    }
    this.progressEl.textContent = `${done}/${qs.length}`;
    this.progressEl.setAttribute('aria-label', `Đã làm ${done} trên ${qs.length} câu`);
    $('#ie-mtab-questions', root).textContent = `Câu hỏi ${done}/${qs.length}`;
  }
  setCurrent(id) { if (this.current === id) return; this.current = id; this.updateNav(); }
  goTo(id) {
    const app = $('.ie-app', root);
    if (app.dataset.tab !== 'questions' && getComputedStyle($('.ie-mtabs', root)).display !== 'none') { $('.ie-mtab[data-tab="questions"]', root).click(); }
    const q = this.qPane.querySelector(`[data-qid="${CSS.escape(id)}"]`);
    if (!q) return;
    scrollTo(this.qPane, q);          // chỉ cuộn cột câu hỏi, không kéo bài đọc
    const f = q.querySelector('input:checked') || q.querySelector('input, select');
    if (f) f.focus({ preventScroll: true });
    this.setCurrent(id);
  }

  pause() {
    const d = this.d; if (d.mode === 'test' || d.paused) return;
    this.ann.settle();
    d.elapsedMs += Date.now() - (d.runningSince || Date.now()); d.runningSince = null; d.paused = true;
    this.save(true); this.showPause();
  }
  showPause() {
    const ov = el('div', { class: 'ie-pause', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Đang tạm dừng' },
      el('div', { class: 'ie-card' }, el('p', { class: 'ie-pause-title' }, 'Đang tạm dừng'), el('p', {}, 'Đồng hồ đã dừng ở ' + fmtClock(this.elapsedSec()) + '.'),
        el('button', { type: 'button', class: 'btn btn-lg', onclick: () => { this.resume(); ov.remove(); } }, 'Tiếp tục làm bài')));
    $('.ie-app', root).append(ov);
    ov.querySelector('button').focus();
  }
  resume() { const d = this.d; d.paused = false; d.runningSince = Date.now(); this.save(true); }

  async confirmSubmit() {
    if (this.finalizing || this.confirming) return;
    this.confirming = true; this.submitBtn.disabled = true;
    this.ann.settle();
    const qs = this.questions();
    const blanks = qs.filter((q) => !String(this.d.answers[q.id] || '').trim()).map((q) => q.number);
    const flagged = qs.filter((q) => this.d.flags[q.id]).map((q) => q.number);
    const v = await modal({
      title: 'Nộp bài?',
      body: el('div', {},
        blanks.length ? el('p', {}, `Em còn ${blanks.length} câu bỏ trống: `, el('strong', {}, blanks.join(', ')), '.') : el('p', {}, 'Em đã trả lời tất cả các câu.'),
        flagged.length ? el('p', {}, 'Câu đang đánh dấu: ', el('strong', {}, flagged.join(', ')), '.') : null,
        el('p', { class: 'ie-muted' }, 'Sau khi nộp, đáp án của lần này được khóa lại.')),
      buttons: [{ label: 'Nộp bài', value: 'submit' }, { label: 'Quay lại làm tiếp', value: null, cls: 'btn-ghost' }],
    });
    this.confirming = false;
    if (v === 'submit') return this.finalize('manual');
    if (!this.finalizing) { this.submitBtn.disabled = false; if (blanks.length) this.goTo(qs.find((q) => q.number === blanks[0]).id); }
  }

  onStorage(e) {
    if (e.key !== this.key || this.finalizing) return;
    if (e.newValue == null) {
      const a = S.findAttempt(ctx.profile, ctx.lesson.id, this.d.attemptId);
      this.finalizing = true; this.destroy();
      if (a) { history.replaceState(null, '', selfHref('&view=review&a=' + encodeURIComponent(a.attemptId))); showReview(a.attemptId, 'Bài này đã được nộp ở một tab khác.'); }
      else { toast('Bài làm này đã được bỏ ở một tab khác.'); route(); }
      return;
    }
    let other; try { other = JSON.parse(e.newValue); } catch (err) { return; }
    if (!other || other.attemptId !== this.d.attemptId) { this.finalizing = true; this.destroy(); toast('Bài này vừa được làm mới ở một tab khác.'); route(); return; }
    // Đồng bộ câu trả lời/đánh dấu từ tab khác (giữ vị trí cuộn và tab của tab này)
    // Cập nhật tại chỗ (không thay object) để mọi ô trả lời, kể cả nhóm chọn hai, đọc đúng dữ liệu mới.
    const refill = (obj, src) => { for (const k of Object.keys(obj)) Reflect.deleteProperty(obj, k); Object.assign(obj, src || {}); };
    refill(this.d.answers, other.answers); refill(this.d.flags, other.flags);
    Object.assign(this.d, { highlights: other.highlights || [], paused: other.paused, elapsedMs: other.elapsedMs, runningSince: other.runningSince, updatedAt: other.updatedAt });
    syncInputs(this.qPane, this.d.answers);
    $$('[data-flag]', this.qPane).forEach((b) => { const on = !!this.d.flags[b.dataset.flag]; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    this.updateNav();
  }

  /** Chốt bài đúng MỘT lần (nộp tay, hết giờ, nhiều tab). Kết quả hiển thị ngay, không chờ mạng. */
  async finalize(reason) {
    if (this.finalizing) return;
    if (this.ann) this.ann.settle();      // ghi chú đang gõ dở được lưu trước khi chốt bài
    this.finalizing = true;
    clearTimeout(this.saveT);
    this.timers.forEach(clearInterval);
    closeAllModals();
    if (this.submitBtn) this.submitBtn.disabled = true;
    $$('input', root).forEach((i) => { i.disabled = true; });
    const { lesson, profile } = ctx;
    const d = this.d;
    let attempt = null, held = null;
    try { await S.withLock(lesson.id, async () => {
      const done = S.findAttempt(profile, lesson.id, d.attemptId);
      if (done) { attempt = done; return; }
      const stored = S.readJSON(this.key);
      if (stored && stored.attemptId === d.attemptId && (stored.updatedAt || '') > (d.updatedAt || '')) Object.assign(d, { answers: stored.answers, flags: stored.flags, highlights: stored.highlights });
      if (stored && stored.attemptId !== d.attemptId && !d.include) { attempt = null; return; }
      const now = Date.now();
      if (d.mode !== 'test' && d.runningSince && !d.paused) { d.elapsedMs += now - d.runningSince; d.runningSince = null; }
      const durationSec = d.mode === 'test' ? (Math.min(now, d.deadline) - Date.parse(d.startedAt)) / 1000 : d.elapsedMs / 1000;
      const answers = {};
      for (const { q } of allQuestions(lesson)) if (typeof d.answers[q.id] === 'string') answers[q.id] = d.answers[q.id];
      if (window.LMS && window.LMS.on) {   // [LMS] máy chủ nhận bài rồi mới mở đáp án
        const r = await window.LMS.submit(lesson.id, { clientId: d.attemptId, answers, seconds: durationSec, mode: d.mode === 'test' ? 'mock' : 'practice' });
        if (!r.released) { S.remove(this.key); held = r; return; }
        await window.LMS.reload(lesson, lesson.baseUrl.href);
      }
      const result = score(lesson, answers);
      const prev = S.attemptsFor(profile, lesson.id, 'full');
      attempt = {
        v: 2, kind: 'full', attemptId: d.attemptId, attemptNo: prev.length + 1, profileId: profile.id, name: profile.name, classCode: profile.classCode,
        skill: 'reading', passageId: P, lessonId: lesson.id, lessonTitle: lesson.title, revision: d.revision, mode: d.mode,
        ...(Number.isInteger(lesson.book) && Number.isInteger(lesson.test) ? { book: lesson.book, test: lesson.test } : {}),
        startedAt: d.startedAt, submittedAt: new Date(d.mode === 'test' && reason === 'timeout' ? Math.min(now, d.deadline) : now).toISOString(),
        durationSec: Math.max(0, Math.round(durationSec)), submitReason: reason, answers, flags: d.flags, highlights: d.highlights, result,
      };
      const w = S.saveAttempt(profile, attempt);
      attempt.savedLocal = w.ok;
      if (w.ok) S.remove(this.key);
      // Chụp hồ sơ tại thời điểm nộp vào hàng đợi (gửi nền, không chặn hiển thị kết quả).
      Sync.enqueue(attempt);
    }); } catch (e) {
      if (!e.lms) throw e;
      S.writeJSON(this.key, d);   // giữ nguyên bài làm; mở lại trang là làm tiếp hoặc nộp lại được
      return window.LMS.notice('Chưa nộp được bài', e.message, [['Tải lại để nộp', () => location.reload()]], true);
    }
    if (held) { this.destroy(); return window.LMS.submitted(held); }
    const kept = attempt && this.ann && this.ann.unsaved();
    if (kept) attempt = { ...attempt, annotations: kept };   // trình duyệt không cho lưu: chỉ giữ trong trang này
    this.destroy();
    if (!attempt) { toast('Bài này đã được làm mới ở tab khác.'); return route(); }
    history.replaceState(null, '', selfHref('&view=review&a=' + encodeURIComponent(attempt.attemptId)));
    showReview(attempt.attemptId, reason === 'timeout' ? 'Hết giờ, bài đã được tự động nộp.' : '', attempt);
  }
}

function mobileTabs(items, current, onSwitch) {
  const nav = el('div', { class: 'ie-mtabs', role: 'tablist', 'aria-label': 'Chuyển khung' }, items.map(([id, label]) =>
    el('button', { type: 'button', role: 'tab', class: 'ie-mtab', 'data-tab': id, id: 'ie-mtab-' + id, 'aria-controls': 'ie-pane-' + id, 'aria-selected': id === current ? 'true' : 'false',
      onclick: (e) => { $$('.ie-mtab', nav).forEach((b) => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); onSwitch(id); } }, label)));
  return nav;
}
const isNarrow = () => window.matchMedia('(max-width: 900px)').matches;
/** Cuộn riêng một khung tới phần tử, để cách mép trên khoảng một phần ba khung. */
function scrollTo(pane, node) {
  const r = node.getBoundingClientRect(), p = pane.getBoundingClientRect();
  pane.scrollTop += r.top - p.top - Math.max(0, Math.min((p.height - r.height) / 2, p.height / 3));
}
/** Gắn thanh chia cột vào khung hai cột của trang làm bài và trang chữa bài. */
function mountSplit(app) {
  const work = $('.ie-split', app);
  const s = createSplitBar({ app, work, value: S.prefs().split, onSave: (v) => S.setPref('split', v) });
  work.children[0].after(s.el);
  return s;
}
const settings = (app, split, actions, help) => settingsButton({
  isNarrow, font: { get: () => parseInt(getComputedStyle(app()).getPropertyValue('--ie-fs'), 10) || 17, step: (d) => fontStep(app(), d) },
  split: { get: () => split().value, set: (v) => split().set(v), presets: [40, 50, 55, 60] }, actions: actions.filter(Boolean), help,
});
function fontStep(app, dir) {
  const cur = parseInt(getComputedStyle(app).getPropertyValue('--ie-fs'), 10) || 17;
  const next = Math.min(24, Math.max(14, cur + dir));
  app.style.setProperty('--ie-fs', next + 'px');
  S.setPref('fontSize', next);
}
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => toast('Trình duyệt không cho phép toàn màn hình.'));
}

// ===================== Xem lại / chữa bài =====================
const STATUS = {
  correct: ['Đúng', 'is-correct'], incorrect: ['Sai', 'is-wrong'], over_limit: ['Vượt giới hạn từ', 'is-wrong'], blank: ['Bỏ trống', 'is-blank'],
};

function showReview(attemptId, notice, memAttempt) {
  const { lesson, profile } = ctx;
  const list = S.attemptsFor(profile, lesson.id, 'full');
  let attempt = memAttempt || (attemptId ? list.find((a) => a.attemptId === attemptId) : list[list.length - 1]);
  if (!attempt) {
    return setRoot(el('div', { class: 'ie-page-narrow' }, el('div', { class: 'ie-card' },
      el('p', {}, 'Chưa có lần nộp nào của học sinh ', el('strong', {}, profile.name), ' cho bài này trên máy này.'),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: selfHref('&start=1') }, 'Làm bài'), el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')))));
  }
  if (memAttempt && !list.some((a) => a.attemptId === memAttempt.attemptId)) list.push(memAttempt);
  new Review(attempt, list, notice).mount();
}

class Review {
  constructor(attempt, list, notice) { this.a = attempt; this.list = list; this.notice = notice; this.off = []; }
  on(t, ev, fn) { t.addEventListener(ev, fn); this.off.push(() => t.removeEventListener(ev, fn)); }
  destroy() { this.off.forEach((f) => f()); if (this.retry) this.retry.destroy(); if (this.rv) this.rv.destroy(); if (this.ann) this.ann.destroy(); }

  mount() {
    const { lesson } = ctx, a = this.a;
    const fs = S.prefs().fontSize || 17;
    const select = this.list.length > 1 ? el('label', { class: 'ie-attempt-pick' }, el('span', { class: 'ie-sr' }, 'Chọn lần nộp'),
      el('select', { class: 'ie-input', 'aria-label': 'Chọn lần nộp', onchange: (e) => { history.replaceState(null, '', selfHref('&view=review&a=' + encodeURIComponent(e.target.value))); showReview(e.target.value); } },
        this.list.slice().reverse().map((x) => el('option', { value: x.attemptId, selected: x.attemptId === a.attemptId },
          `Lần ${x.attemptNo} · ${x.result.correct}/${x.result.total} · ${x.mode === 'test' ? 'Thi thử' : 'Luyện tập'} · ${fmtDate(x.submittedAt)}`)))) : null;
    this.ann = createAnnotations(annOptions(a, {
      mode: 'review', bottomSel: '.ie-rv-foot', fallback: a.annotations,
      reveal: ({ side, item }) => {
        this.goTab(side === 'passage' ? 'passage' : 'questions');
        const q = side === 'questions' && questionOf(lesson, item);
        if (q) { if (this.cur !== 'review') { this.filter = 'all'; this.show('review'); } this.rv.show(q.id); }
      },
    }));
    const app = el('div', { class: 'ie-app ie-review', style: `--ie-fs:${fs}px` },
      el('header', { class: 'ie-topbar' },
        el('a', { class: 'ie-tool ie-back', href: listHref, 'aria-label': 'Về danh sách bài' }, icon('back')),
        el('div', { class: 'ie-top-title' }, el('strong', { title: lesson.title }, lesson.title), el('span', { class: 'ie-mode-tag is-passage' }, ctx.passage.title), el('span', { class: 'ie-mode-tag is-review' }, 'Kết quả lần ' + a.attemptNo)),
        el('div', { class: 'ie-top-tools' }, select,
          el('span', { class: 'ie-font', role: 'group', 'aria-label': 'Cỡ chữ' },
            el('button', { type: 'button', class: 'ie-tool', 'aria-label': 'Giảm cỡ chữ', onclick: () => fontStep(app, -1) }, 'A−'),
            el('button', { type: 'button', class: 'ie-tool', 'aria-label': 'Tăng cỡ chữ', onclick: () => fontStep(app, 1) }, 'A+')),
          settings(() => app, () => this.split, [], ['Trong mục Chữa bài, bấm Xem bằng chứng để tô đoạn liên quan trong bài đọc, rồi bấm Về chỗ đang đọc để quay lại.', 'Phím ← → chuyển câu theo bộ lọc đang chọn.', 'Gạch chân xanh lá là bằng chứng, gạch chân tím là đoạn liên quan. Nền vàng, xanh lá, xanh dương là phần em tự tô; gạch đứt tím là chỗ có ghi chú.']),
          this.ann.button(), el('a', { class: 'btn btn-sm', href: selfHref('&start=1') }, 'Làm lại'))),
      this.notice ? el('div', { class: 'ie-warn-bar is-info', role: 'status' }, this.notice) : null,
      mobileTabs([['passage', 'Bài đọc'], ['questions', 'Kết quả']], 'questions', (t) => { app.dataset.tab = t; if (t === 'passage') this.ev.restore(); }),
      el('div', { class: 'ie-split' },
        this.passagePane = el('section', { class: 'ie-pane ie-pane-passage', id: 'ie-pane-passage', role: 'tabpanel', 'aria-label': 'Bài đọc', tabindex: '-1' }),
        this.rPane = el('section', { class: 'ie-pane ie-pane-questions', id: 'ie-pane-questions', role: 'tabpanel', 'aria-label': 'Kết quả', tabindex: '-1' })),
      this.barHost = el('div', { class: 'ie-rv-foot', hidden: true }));
    app.dataset.tab = 'questions';
    setRoot(app);
    active = this;
    this.app = app;
    this.split = mountSplit(app);
    this.pv = new PassageView(this.passagePane, lesson, { onPaint: (node) => this.ann.repaint(node) });
    this.ann.addRoot(this.passagePane, { part: PART, side: 'passage' });
    const goTab = (t) => { if (isNarrow() && app.dataset.tab !== t) $(`.ie-mtab[data-tab="${t}"]`, app).click(); };
    this.goTab = goTab;
    this.ev = createEvidenceNav({ pane: this.passagePane, isNarrow, toPassage: () => goTab('passage'), toQuestions: () => goTab('questions') });
    this.tabs = [['overview', 'Tổng quan'], ['review', 'Chữa bài'], ['vocab', 'Cụm từ trong đáp án'], ['words', 'Ôn từ vựng'], ['retry', 'Làm lại câu sai']];
    this.tabBar = el('div', { class: 'ie-rtabs', role: 'tablist', 'aria-label': 'Kết quả' }, this.tabs.map(([id, label]) =>
      el('button', { type: 'button', role: 'tab', class: 'ie-rtab', 'data-rtab': id, id: 'ie-rtab-' + id, 'aria-controls': 'ie-rpanel', onclick: () => this.show(id) }, label)));
    this.panel = el('div', { class: 'ie-rpanel', id: 'ie-rpanel', role: 'tabpanel' });
    this.rPane.replaceChildren(this.tabBar, this.ann.layers({ evidence: allQuestions(lesson).some(({ q }) => q.evidence && q.evidence.quote) }), this.panel);
    this.on(this.tabBar, 'keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const ids = this.tabs.map((t) => t[0]); const i = ids.indexOf(this.cur);
      const n = ids[(i + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
      this.show(n); $(`[data-rtab="${n}"]`, this.tabBar).focus();
    });
    // Bài không có bộ từ vựng thì không hiện mục Ôn từ vựng.
    const wordsTab = $('[data-rtab="words"]', this.tabBar);
    wordsTab.hidden = true;
    vocabIds().then((ids) => { this.hasVocab = ids.has(lesson.id); if (this.hasVocab) wordsTab.hidden = false; else this.tabs = this.tabs.filter((t) => t[0] !== 'words'); if (this.rv) this.rv.refreshFoot(); });
    this.unsub = Sync.onSyncChange((id) => { if (id === a.attemptId && this.cur === 'overview') this.show('overview'); });
    this.off.push(() => this.unsub());
    const retryDraft = S.draftsFor(ctx.profile, lesson.id).find((x) => x.d.mode === 'retry' && x.d.parentAttemptId === a.attemptId);
    this.show(retryDraft ? 'retry' : 'overview');
    // Mở từ phần ôn từ vựng: tô đúng vị trí từ trong đoạn (vp = paragraphId, vo = vị trí ký tự, vn = độ dài).
    const vp = param('vp'), vo = Number(param('vo')), vn = Number(param('vn'));
    const para = vp && lesson.paragraphs.find((x) => x.id === vp);
    if (para && Number.isInteger(vo) && Number.isInteger(vn) && vn > 0 && vn < 80) {
      goTab('passage');
      this.pv.showEvidence({ paragraphId: vp, quote: para.text.slice(vo, vo + vn), start: vo, role: 'proof' });
    }
  }

  show(id) {
    this.ann.settle();
    if (this.retry && id !== 'retry') { this.retry.save(true); this.retry.destroy(); this.retry = null; }
    if (this.rv) { this.rv.destroy(); this.rv = null; }
    this.ev.clear();
    this.barHost.hidden = true; this.barHost.replaceChildren();
    this.cur = id;
    $$('.ie-rtab', this.tabBar).forEach((b) => { const on = b.dataset.rtab === id; b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
    this.panel.setAttribute('aria-labelledby', 'ie-rtab-' + id);
    this.panel.replaceChildren(...[].concat(this['tab_' + id]()).filter((x) => x != null && x !== false));
  }

  tab_overview() {
    const { lesson } = ctx, a = this.a, r = a.result;
    const over = r.rows.filter((x) => x.status === 'over_limit').length;
    const byType = {};
    for (const row of r.rows) { const t = byType[row.type] || (byType[row.type] = { c: 0, n: 0 }); t.n++; if (row.status === 'correct') t.c++; }
    const st = Sync.syncState(a.attemptId);
    const lab = a.savedLocal === false ? { cls: 'is-error', text: 'Chưa lưu được trên thiết bị (bộ nhớ đầy hoặc bị chặn). Em hãy chụp màn hình kết quả này.' } : Sync.syncLabel(st);
    return [
      el('div', { class: 'ie-score' },
        el('div', { class: 'ie-score-main' }, el('span', { class: 'ie-score-big' }, `${r.correct}/${r.total}`), el('span', { class: 'ie-score-pct' }, pct(r.correct, r.total) + '%')),
        el('dl', { class: 'ie-score-grid' },
          stat('Đúng', r.correct), stat('Sai', r.wrong + (over ? ` (gồm ${over} vượt giới hạn)` : '')), stat('Bỏ trống', r.blank),
          stat('Thời gian', fmtDuration(a.durationSec)), stat('Chế độ', a.mode === 'test' ? 'Thi thử' : 'Luyện tập'), stat('Nộp lúc', fmtDate(a.submittedAt) + (a.submitReason === 'timeout' ? ' (hết giờ)' : '')))),
      el('p', { class: 'ie-sync ' + lab.cls, role: 'status' }, lab.text,
        (st.state === 'failed' || st.state === 'error') ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => { Sync.retryNow(a.attemptId); } }, ' Gửi lại') : null),
      this.versionNote(),
      el('h3', { class: 'ie-h3' }, 'Kết quả theo dạng câu hỏi'),
      el('table', { class: 'ie-type-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Dạng câu'), el('th', { scope: 'col' }, 'Đúng'), el('th', { scope: 'col' }, 'Tỉ lệ'))),
        el('tbody', {}, Object.entries(byType).map(([t, v]) => el('tr', {}, el('th', { scope: 'row' }, typeLabel(t)), el('td', {}, `${v.c}/${v.n}`), el('td', {}, pct(v.c, v.n) + '%'))))),
      el('p', { class: 'ie-muted ie-small' }, `Điểm luyện tập ${ctx.passage.title} tính 1 điểm mỗi câu, không quy đổi band IELTS. Đây là tài liệu luyện tập, không phải đáp án chính thức.`),
      el('div', { class: 'ie-btn-row' }, el('button', { type: 'button', class: 'btn', onclick: () => this.show('review') }, 'Xem chữa bài'), el('a', { class: 'btn btn-ghost', href: '../so-tay.html?khoa=ielts-reading&bai=' + encodeURIComponent(lesson.id) }, 'Sổ tay câu sai'), el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')),
    ];
  }

  tab_review() {
    const { lesson } = ctx, a = this.a;
    const rows = Object.fromEntries(a.result.rows.map((x) => [x.id, x]));
    const entries = reviewEntries(allQuestions(lesson).sort((x, y) => x.q.number - y.q.number), rows, a.answers, (q) => (a.flags || {})[q.id]);
    this.rv = createReviewer({
      entries, mode: S.prefs().reviewMode === 'list' ? 'list' : 'one', onMode: (m) => S.setPref('reviewMode', m), filter: this.filter || 'all', onFilter: (f) => { this.filter = f; },
      card: (x) => this.entryCard(x, rows),
      onShow: (x, mode) => { this.ev.clear(); this.barHost.hidden = mode !== 'one'; this.goTab('questions'); if (mode === 'one' && this.panel.contains(this.rv && this.rv.body)) this.rPane.scrollTop = 0; },
      foot: () => (this.hasVocab ? el('p', { class: 'ie-rv-more' }, el('a', { href: 'vocab.html?l=' + encodeURIComponent(lesson.id) + '&mode=review&a=' + encodeURIComponent(a.attemptId) }, 'Ôn từ bài này')) : null),
    });
    this.barHost.replaceChildren(this.rv.bar);
    this.rv.start();
    return [this.versionNote(), this.rv.head, this.rv.body];
  }
  versionNote() {
    return this.a.revision !== ctx.lesson.revision ? el('p', { class: 'ie-alert ie-alert-warn' }, 'Lần nộp này làm trên phiên bản cũ của bài; phần chữa bài hiển thị theo nội dung hiện tại.') : null;
  }
  entryCard(x, rows, answers) {
    const card = x.qs ? this.pairItem(x.g, rows, answers) : this.reviewItem(x.g, x.q, rows[x.id] || { status: 'blank' }, answers);
    const sheet = annotatedQuestion({ ann: this.ann, part: PART, lesson: ctx.lesson, g: x.g, qs: x.qs || [x.q], answers: this.a.answers });
    if (sheet) card.append(sheet);
    return card;
  }

  /** Danh sách mục chữa bài; cặp choose_two gộp thành một mục (một lần cho mỗi nhóm). */
  reviewItems(items, rows, answers) {
    const done = new Set();
    return items.map(({ g, q }) => {
      if (g.type !== 'choose_two') return this.reviewItem(g, q, rows[q.id] || { status: 'blank' }, answers);
      if (done.has(g.id)) return null;
      done.add(g.id);
      return this.pairItem(g, rows, answers);
    }).filter(Boolean);
  }

  /** Chữa cặp chọn hai: đáp án theo thứ tự bất kỳ (unorderedAnswers), lời giải gắn theo MÃ chuẩn, không theo vị trí em chọn. */
  pairItem(g, rows, answers) {
    const qs = g.questions.filter((q) => rows[q.id]).sort((x, y) => x.number - y.number);
    return pairCard({ g, qs, rows, answers: answers || this.a.answers, idPrefix: 'ie-r-', optText, withText, evidenceRow: (q) => this.evidenceRow(q, qs[0].number) });
  }

  evidenceRow(q, number = q.number) {
    const ev = q.evidence || {};
    if (!ev.quote) return null;
    const isContext = ev.role === 'context';
    return el('div', { class: 'ie-ev-row' },
      el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: (e) => { this.ann.showEvidenceLayer(); if (!this.ev.open({ pv: this.pv, ev: q.evidence, number, from: e.currentTarget })) toast('Không tìm thấy trích đoạn trong bài đọc.'); } }, isContext ? 'Xem đoạn liên quan' : 'Xem bằng chứng'),
      isContext ? el('p', { class: 'ie-muted ie-small' }, 'Đoạn liên quan: bài đọc không nêu thông tin cần để kết luận câu này. Đoạn được tô là nơi cần đối chiếu, không phải bằng chứng phủ định.') : null,
      ev.verification === 'auto_selected' ? el('p', { class: 'ie-muted ie-small ie-ev-auto' }, 'Trích đoạn gợi ý để tìm đúng đoạn văn, do máy chọn và chưa được giáo viên duyệt.') : null);
  }

  reviewItem(g, q, row, answers) {
    const a = this.a, [label, cls] = STATUS[row.status] || STATUS.blank;
    const mine = String((answers || a.answers)[q.id] || '').trim();
    const [first, ...others] = q.acceptedAnswers;
    const coded = g.options && g.options.length;
    const firstText = optText(g, q, first);
    return el('li', { class: 'ie-ritem ' + cls, id: 'ie-r-' + q.number, 'data-number': q.number },
      el('div', { class: 'ie-ritem-head' }, el('span', { class: 'ie-qnum' }, String(q.number)), el('span', { class: 'ie-badge ' + cls }, label), el('span', { class: 'ie-muted ie-small' }, typeLabel(g.type))),
      el('p', { class: 'ie-ritem-prompt' }, q.rowLabel ? el('em', {}, q.rowLabel + ': ') : null, q.prompt),
      el('dl', { class: 'ie-ritem-ans' },
        el('dt', {}, coded ? 'Em chọn' : 'Em điền'), el('dd', {}, mine ? withText(g, q, mine) : '(bỏ trống)'),
        el('dt', {}, 'Đáp án'), el('dd', {}, el('strong', {}, first), firstText && firstText !== first ? ' – ' + firstText : null,
          others.length ? el('span', { class: 'ie-muted' }, ' · chấp nhận: ' + others.join(', ')) : null)),
      row.status === 'over_limit' && g.limits ? el('p', { class: 'ie-alert ie-alert-warn' }, `Câu trả lời vượt giới hạn của đề: tối đa ${g.limits.maxWords} từ${g.limits.maxNumbers ? ' và ' + g.limits.maxNumbers + ' số' : ''}. Câu vượt giới hạn tính là sai.`) : null,
      q.explanationVi ? el('p', { class: 'ie-explain' }, q.explanationVi) : null,
      q.keywords && q.keywords.length ? el('p', { class: 'ie-kw' }, el('span', { class: 'ie-muted' }, 'Từ khóa: '), q.keywords.map((k) => el('span', { class: 'ie-chip', lang: 'en' }, k))) : null,
      paraphraseList(q),
      this.evidenceRow(q));
  }

  tab_vocab() {
    const v = ctx.lesson.vocabulary || [];
    if (!v.length) return el('p', { class: 'ie-muted' }, 'Bài này chưa có danh sách từ vựng.');
    return el('div', { class: 'ie-table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Từ vựng' }, el('table', { class: 'ie-vocab' },
      el('thead', {}, el('tr', {}, ['Từ/cụm từ', 'Nghĩa (English)', 'Nghĩa tiếng Việt', 'Câu'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, v.map((w) => el('tr', {},
        el('th', { scope: 'row', lang: 'en' }, w.term), el('td', { lang: 'en' }, w.meaningEn), el('td', {}, w.meaningVi),
        el('td', {}, w.question ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => {
          this.filter = 'all'; this.show('review');
          const hit = allQuestions(ctx.lesson).find(({ q }) => q.number === w.question); if (hit) this.rv.show(hit.q.id);
          const t = $('#ie-r-' + w.question, this.app); if (t) { scrollTo(this.rPane, t); t.classList.add('is-flash'); }
        } }, 'Câu ' + w.question) : ''))))));
  }

  tab_words() {
    const a = this.a, lid = ctx.lesson.id;
    const box = el('div', { class: 'ie-vocab-post' }, el('p', { class: 'ie-muted' }, 'Đang kiểm tra bộ từ vựng…'));
    vocabIds().then((ids) => {
      if (!ids.has(lid)) { box.replaceChildren(el('p', { class: 'ie-muted' }, 'Bài này chưa có bộ từ vựng. Danh sách cụm từ dùng trong đáp án nằm ở tab “Cụm từ trong đáp án”.')); return; }
      const v = (extra) => 'vocab.html?l=' + encodeURIComponent(lid) + extra;
      box.replaceChildren(
        el('p', {}, 'Ôn 20 từ của bài theo lần nộp này, ưu tiên từ liên quan tới câu sai hoặc bỏ trống: điền đúng dạng trong câu gốc, chọn nghĩa, chọn cách diễn đạt gần nghĩa và gõ từ gốc. Kết quả lưu riêng, không đổi điểm Reading.'),
        el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: v('&mode=review&a=' + encodeURIComponent(a.attemptId)) }, 'Ôn từ theo lần nộp này'),
          el('a', { class: 'btn btn-ghost', href: v('&mode=flash') }, 'Flashcard'), el('a', { class: 'btn btn-ghost', href: v('') }, 'Tổng quan từ vựng')));
    });
    return box;
  }

  tab_retry() {
    const { lesson, profile } = ctx, a = this.a;
    const ids = a.result.rows.filter((r) => r.status !== 'correct').map((r) => r.id);
    if (!ids.length) return el('div', { class: 'ie-alert ie-alert-ok' }, 'Em đã làm đúng tất cả các câu của lần này, không còn câu cần luyện lại.');
    const nums = a.result.rows.filter((r) => r.status !== 'correct').map((r) => r.number).sort((x, y) => x - y);
    const draftRec = S.draftsFor(profile, lesson.id).find((x) => x.d.mode === 'retry' && x.d.parentAttemptId === a.attemptId);
    const lastRetry = S.attemptsFor(profile, lesson.id, 'retry').filter((x) => x.parentAttemptId === a.attemptId).pop();
    if (draftRec) { this.retry = new RetrySession(this, draftRec.d); return this.retry.render(); }
    return [
      el('p', {}, `Luyện lại ${ids.length} câu sai và bỏ trống: `, el('strong', {}, nums.join(', ')), '. Số câu giữ như đề gốc. Kết quả luyện lại không thay điểm lần nộp này.'),
      lastRetry ? el('p', { class: 'ie-muted' }, `Lần luyện lại gần nhất: đúng ${lastRetry.result.correct}/${lastRetry.result.total} (${fmtDate(lastRetry.submittedAt)}).`) : null,
      el('button', { type: 'button', class: 'btn', onclick: () => {
        const d = newDraft('retry', { parentAttemptId: a.attemptId, include: ids });
        this.retry = new RetrySession(this, d); this.retry.save(true);
        this.panel.replaceChildren(...this.retry.render());
      } }, 'Bắt đầu luyện lại'),
    ];
  }
}

function stat(k, v) { return el('div', {}, el('dt', {}, k), el('dd', {}, String(v))); }

/** Luyện lại câu sai: chỉ hiện và chấm tập câu sai/trống, giữ số gốc, không ảnh hưởng điểm tốt nhất. */
class RetrySession {
  constructor(review, d) {
    this.review = review; this.d = d; this.done = false;
    this.key = S.draftKey(ctx.profile, ctx.lesson.id, d.revision, 'retry');
  }
  save() { if (this.done) return; this.d.updatedAt = new Date().toISOString(); this.d.lastSavedAt = Date.now(); const r = S.writeJSON(this.key, this.d); if (!r.ok) toast('Không lưu được nháp luyện lại trên thiết bị.'); }
  destroy() { clearInterval(this.t); }
  render() {
    const d = this.d;
    const include = new Set(d.include);
    const timer = el('span', { class: 'ie-timer' });
    const tick = () => { timer.textContent = fmtClock((d.elapsedMs + (Date.now() - (d.runningSince || Date.now()))) / 1000); };
    if (!d.runningSince) d.runningSince = Date.now();
    tick(); this.t = setInterval(tick, 1000);
    const rctx = { answers: d.answers, flags: d.flags, include, locked: false,
      onAnswer: (id, v) => { if (String(v).trim()) d.answers[id] = v; else delete d.answers[id]; this.save(); },
      onFlag: (id) => { if (d.flags[id]) delete d.flags[id]; else d.flags[id] = true; this.save(); } };
    const submit = el('button', { type: 'button', class: 'btn', onclick: () => this.submit(submit) }, 'Chấm phần luyện lại');
    return [
      el('div', { class: 'ie-retry-head' }, el('strong', {}, 'Luyện lại câu sai'), el('span', { class: 'ie-timer-wrap' }, icon('clock'), timer)),
      ...renderGroups(ctx.lesson, rctx),
      el('div', { class: 'ie-btn-row' }, submit, el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => { this.save(); this.review.show('overview'); } }, 'Để sau')),
    ];
  }
  async submit(btn) {
    if (this.done) return;
    const { lesson, profile } = ctx, d = this.d;
    const qs = allQuestions(lesson).filter(({ q }) => d.include.includes(q.id));
    const blanks = qs.filter(({ q }) => !String(d.answers[q.id] || '').trim()).map(({ q }) => q.number);
    if (blanks.length) {
      const v = await modal({ title: 'Chấm phần luyện lại?', body: el('p', {}, 'Còn bỏ trống câu: ', el('strong', {}, blanks.join(', ')), '.'), buttons: [{ label: 'Chấm', value: 'ok' }, { label: 'Quay lại', value: null, cls: 'btn-ghost' }] });
      if (v !== 'ok') return;
    }
    if (this.done) return;
    this.done = true; btn.disabled = true; clearInterval(this.t);
    const parent = this.review.a;
    const pool = (g) => {
      if (g.type !== 'choose_two' || !Array.isArray(g.unorderedAnswers)) return g.unorderedAnswers;
      const left = [...g.unorderedAnswers];
      for (const q of g.questions) {
        const row = parent.result.rows.find((r) => r.id === q.id);
        if (d.include.includes(q.id) || !row || row.status !== 'correct') continue;
        const i = left.findIndex((c) => c.toLowerCase() === String(parent.answers[q.id] || '').trim().toLowerCase());
        if (i >= 0) left.splice(i, 1);
      }
      return left;
    };
    const sub = { ...lesson, questionGroups: lesson.questionGroups.map((g) => ({ ...g, unorderedAnswers: pool(g), questions: g.questions.filter((q) => d.include.includes(q.id)) })).filter((g) => g.questions.length) };
    const answers = {}; for (const { q } of qs) if (typeof d.answers[q.id] === 'string') answers[q.id] = d.answers[q.id];
    const result = score(sub, answers);
    const retryNo = S.attemptsFor(profile, lesson.id, 'retry').length + 1;
    const att = { v: 2, kind: 'retry', attemptNo: retryNo, parentAttemptId: d.parentAttemptId, attemptId: d.attemptId, profileId: profile.id, name: profile.name, classCode: profile.classCode,
      passageId: P, lessonId: lesson.id, lessonTitle: lesson.title, revision: d.revision, mode: 'retry', startedAt: d.startedAt, submittedAt: new Date().toISOString(),
      durationSec: Math.round((d.elapsedMs + (Date.now() - (d.runningSince || Date.now()))) / 1000), answers, result };
    S.saveAttempt(profile, att);
    S.remove(this.key);
    // Lần luyện lại câu sai là một dòng RIÊNG (chế độ "Luyện lại câu sai", mẫu số = số câu luyện lại); không đổi điểm toàn bài.
    Sync.enqueue(att);
    const rows = Object.fromEntries(result.rows.map((r) => [r.id, r]));
    // Trạng thái gửi của lần luyện lại (dòng riêng trên Google Sheets)
    const syncLine = el('p', { class: 'ie-sync', role: 'status' });
    const paintSync = () => {
      const st = Sync.syncState(att.attemptId), lab = Sync.syncLabel(st);
      syncLine.className = 'ie-sync ' + lab.cls;
      syncLine.replaceChildren(lab.text, (st.state === 'failed' || st.state === 'error')
        ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => Sync.retryNow(att.attemptId) }, ' Gửi lại') : '');
    };
    paintSync();
    const offSync = Sync.onSyncChange((id) => { if (id === att.attemptId) paintSync(); });
    this.review.off.push(offSync);
    this.review.panel.replaceChildren(
      el('div', { class: 'ie-score' }, el('div', { class: 'ie-score-main' }, el('span', { class: 'ie-score-big' }, `${result.correct}/${result.total}`), el('span', { class: 'ie-score-pct' }, 'câu luyện lại đúng'))),
      el('p', { class: 'ie-muted ie-small' }, 'Kết quả luyện lại không thay điểm của lần nộp gốc và không tính vào điểm tốt nhất.'),
      syncLine,
      el('ol', { class: 'ie-review-list' }, this.review.reviewItems(qs.sort((x, y) => x.q.number - y.q.number), rows, answers)),
      el('div', { class: 'ie-btn-row' }, el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => this.review.show('overview') }, 'Về tổng quan')));
    this.review.retry = null;
  }
}

boot();
