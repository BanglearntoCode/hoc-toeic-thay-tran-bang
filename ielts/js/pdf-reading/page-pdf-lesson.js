// Trang làm bài / xem lại IELTS Reading Passage 2 và Passage 3 (đề dạng PDF, schemaVersion 3).
//   reading-pdf.html?p=<passage>&l=<lessonId>                     làm bài (tiếp tục bản nháp nếu có)
//   reading-pdf.html?p=<passage>&l=<lessonId>&start=1[&m=test]    màn hình bắt đầu (chọn chế độ)
//   reading-pdf.html?p=<passage>&l=<lessonId>&view=review[&a=<attemptId>][&vp=<paragraphId>]   xem lại lần nộp
// Đề hiển thị bằng ảnh trang PDF (nguồn chuẩn). paragraphs/questionPagesText chỉ để tìm kiếm (có lỗi OCR).
// Không đưa đáp án, lời giải hay bằng chứng vào DOM trước khi nộp. Mọi chữ lấy từ dữ liệu đều gán qua textContent.
// Lưu trữ dùng chung store.js của IELTS Reading (khóa theo hồ sơ, lớp, bài, revision, chế độ, attemptId).
import * as X from './logic.mjs';
import { openPdf, PdfPane, PdfLoadError } from './pdf-viewer.js';
import { loadLesson, DataError } from '../catalog.js?v=20261220p2';
import * as S from '../store.js';
import * as Sync from '../sync.js';
import { chooseProfile } from '../profile.js';
import { el, $, $$, modal, closeAllModals, toast, errorCard, icon, param, fmtClock, fmtDuration, fmtDate, pct, typeLabel } from '../ui.js';

const root = document.getElementById('ie-root');
const P = param('p'), L = param('l');
const listHref = 'passage.html?p=' + encodeURIComponent(P);
const selfHref = (extra) => 'reading-pdf.html?p=' + encodeURIComponent(P) + '&l=' + encodeURIComponent(L) + (extra || '');
const MODE_NAME = { practice: 'Luyện tập', test: 'Kiểm tra' };

let ctx = null;      // { lesson, meta, passage, profile, pdfUrl, doc }
let active = null;   // Player | Review đang hiển thị

function setRoot(...nodes) {
  if (active && active.destroy) active.destroy();
  active = null;
  root.replaceChildren(...nodes);
}
const narrow = (...n) => el('div', { class: 'ie-page-narrow' }, ...n);
const bookLabel = (l) => (l.book ? `Cambridge IELTS ${l.book}` : '') + (l.test ? ` · Test ${l.test}` : '');

// ===================== Khởi động =====================
async function boot() {
  setRoot(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải bài đọc…'));
  try { ctx = await loadLesson(P, L); }
  catch (e) {
    return setRoot(narrow(errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải bài.', boot),
      el('p', {}, el('a', { href: listHref }, '← Về danh sách bài'))));
  }
  if (ctx.schemaVersion !== X.PDF_SCHEMA) { location.replace(location.href.replace('reading-pdf.html', 'lesson.html')); return; }
  document.title = ctx.lesson.title + ' – IELTS Reading ' + ctx.passage.title + ' – Học TIẾNG ANH cùng thầy Trần Bằng';
  let profile = S.activeProfile();
  if (!profile) profile = await chooseProfile({ reason: 'Trước khi bắt đầu, em nhập họ tên và chọn lớp. Thông tin dùng để lưu kết quả của riêng em trên máy này.' });
  if (!profile) {
    return setRoot(narrow(el('div', { class: 'ie-card' }, el('p', {}, 'Em cần nhập họ tên và lớp để làm bài.'),
      el('div', { class: 'ie-btn-row' }, el('button', { class: 'btn', type: 'button', onclick: boot }, 'Nhập thông tin'), el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')))));
  }
  ctx.profile = profile;
  Sync.startSync();
  route();
}

function route() {
  if (param('view') === 'review') return showReview(param('a'));
  const drafts = S.draftsFor(ctx.profile, ctx.lesson.id).filter((x) => x.d.mode !== 'retry');
  const current = drafts.find((x) => x.d.revision === ctx.lesson.revision);
  const stale = drafts.filter((x) => x.d.revision !== ctx.lesson.revision);
  if (current && !param('start')) return resume(current.d);
  showStart(current ? current.d : null, stale);
}

/** Tải PDF (một lần cho trang). Lỗi → ném PdfLoadError để giao diện cho thử lại. */
async function pdfDoc() {
  if (ctx.doc) return ctx.doc;
  ctx.doc = await openPdf(ctx.pdfUrl);
  return ctx.doc;
}

/** Tiếp tục bản nháp: tải PDF trước; lỗi thì cho thử lại (bài Luyện tập không tính giờ khi chưa hiện đề). */
async function resume(d) {
  if (d.mode === 'test' && Date.now() >= d.deadline) return new Player(d, null).finalize('timeout');
  setRoot(narrow(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải đề PDF…')));
  try { await pdfDoc(); }
  catch (e) {
    return setRoot(narrow(errorCard((e instanceof PdfLoadError ? e.message : 'Không tải được đề.') + (d.mode === 'test' ? ' Lưu ý: bài Kiểm tra vẫn tính giờ theo hạn đã đặt.' : ' Đồng hồ Luyện tập chưa chạy.'), () => resume(d)),
      el('p', {}, el('a', { href: ctx.pdfUrl.href, target: '_blank', rel: 'noopener' }, 'Mở file PDF trong tab mới'), ' · ', el('a', { href: listHref }, 'Về danh sách bài'))));
  }
  new Player(d, ctx.doc).mount();
}

// ===================== Màn hình bắt đầu =====================
function showStart(existing, stale) {
  const { lesson, profile } = ctx;
  const mins = Math.round((lesson.recommendedTimeSeconds || 1200) / 60);
  const types = [...new Set(lesson.questionGroups.map((g) => typeLabel(g.type)))];
  const prev = S.attemptsFor(profile, lesson.id, 'full');
  const nums = lesson.questionGroups.flatMap((g) => g.questions.map((q) => q.number));
  const want = param('m') === 'test' ? 'test' : 'practice';
  const mode = (m) => el('label', { class: 'ie-mode' },
    el('input', { type: 'radio', name: 'ie-mode', value: m, checked: m === want }),
    el('span', { class: 'ie-mode-body' },
      el('strong', {}, m === 'practice' ? 'Luyện tập (không giới hạn giờ)' : `Kiểm tra (${mins} phút)`),
      el('span', {}, m === 'practice' ? 'Đồng hồ đếm xuôi để em biết thời gian đã làm, có thể tạm dừng.' : `Đếm ngược ${mins} phút, không tạm dừng; tải lại trang vẫn giữ giờ. Hết giờ bài tự nộp.`)));
  const pdfState = el('p', { class: 'ie-muted ie-small', role: 'status' }, 'Đang tải đề PDF…');
  const vocabBox = el('div', { class: 'ie-vocab-pre', hidden: true });
  const startBtn = el('button', { class: 'btn btn-lg', type: 'button', disabled: true, onclick: async () => {
    if (existing) {
      const ok = await modal({ title: 'Bỏ bài đang làm?', body: el('p', {}, 'Em đang có một bài làm dở cho bài này. Làm mới sẽ bỏ bài làm dở đó (các lần đã nộp vẫn giữ nguyên).'),
        buttons: [{ label: 'Bỏ bài làm dở và làm mới', value: 'ok' }, { label: 'Không', value: null, cls: 'btn-ghost' }] });
      if (ok !== 'ok') return;
    }
    startBtn.disabled = true;
    const m = (root.querySelector('input[name="ie-mode"]:checked') || {}).value === 'test' ? 'test' : 'practice';
    S.draftsFor(profile, lesson.id).filter((x) => x.d.mode !== 'retry').forEach((x) => S.remove(x.key));
    const d = newDraft(m);
    history.replaceState(null, '', selfHref());
    new Player(d, ctx.doc).mount();
  } }, 'Bắt đầu làm bài');

  setRoot(narrow(
    el('nav', { class: 'ie-crumbs', 'aria-label': 'Đường dẫn' }, el('a', { href: '../index.html' }, 'Trang chủ'), ' / ', el('a', { href: 'index.html' }, 'IELTS'), ' / ',
      el('a', { href: 'reading.html' }, 'Reading'), ' / ', el('a', { href: listHref }, ctx.passage.title)),
    el('div', { class: 'ie-card ie-start' },
      el('p', { class: 'ie-eyebrow' }, 'IELTS Academic Reading · ' + ctx.passage.title + ' · ' + bookLabel(lesson)),
      el('h1', {}, lesson.title),
      el('ul', { class: 'ie-facts' }, el('li', {}, `${lesson.questionCount} câu (số ${Math.min(...nums)}–${Math.max(...nums)})`), el('li', {}, `${mins} phút đề xuất`), el('li', {}, types.join(' · '))),
      el('p', { class: 'ie-muted' }, 'Học sinh: ', el('strong', {}, profile.name), ' · Lớp ', el('strong', {}, profile.classCode),
        ' · ', el('button', { type: 'button', class: 'ie-linkbtn', onclick: async () => { const p = await chooseProfile(); if (p) { ctx.profile = p; route(); } } }, 'Đổi học sinh')),
      el('p', { class: 'ie-small' }, 'Đề hiển thị nguyên trang sách (PDF): bài đọc bên trái, trang câu hỏi bên phải; em trả lời ở phiếu trả lời. Trên điện thoại dùng hai thẻ Đề đọc / Câu hỏi.'),
      stale.length ? el('p', { class: 'ie-alert ie-alert-warn' }, 'Bài này vừa được cập nhật nội dung nên bài làm dở của phiên bản cũ không dùng tiếp được.') : null,
      existing ? el('p', { class: 'ie-alert ie-alert-warn' }, 'Em đang có bài làm dở (' + MODE_NAME[existing.mode] + '). ', el('a', { href: selfHref() }, 'Tiếp tục bài đó')) : null,
      el('fieldset', { class: 'ie-modes' }, el('legend', {}, 'Chọn chế độ'), mode('practice'), mode('test')),
      pdfState, vocabBox,
      el('div', { class: 'ie-btn-row' }, startBtn, prev.length ? el('a', { class: 'btn btn-ghost', href: selfHref('&view=review') }, 'Xem lần nộp trước') : null,
        el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')))));

  const load = () => {
    pdfState.className = 'ie-muted ie-small'; pdfState.replaceChildren('Đang tải đề PDF…'); startBtn.disabled = true;
    pdfDoc().then((doc) => { if (!pdfState.isConnected) return; pdfState.replaceChildren(`Đề PDF đã sẵn sàng (${doc.numPages} trang). Đồng hồ chỉ chạy khi em bấm Bắt đầu.`); startBtn.disabled = false; })
      .catch((e) => {
        if (!pdfState.isConnected) return;
        pdfState.className = 'ie-alert ie-alert-warn';
        pdfState.replaceChildren((e instanceof PdfLoadError ? e.message : 'Không tải được đề.') + ' Đồng hồ chưa chạy. ',
          el('button', { type: 'button', class: 'btn btn-sm', onclick: load }, 'Thử lại'), ' ',
          el('a', { href: ctx.pdfUrl.href, target: '_blank', rel: 'noopener' }, 'Mở PDF trong tab mới'));
      });
  };
  load();
  // Trước khi đọc (không bắt buộc): chỉ liên kết, không nghĩa từ hay đáp án; đồng hồ chưa chạy. Lỗi từ vựng không chặn Reading.
  import('../vocab/hooks.js').then((V) => V.vocabLessonIds()).then((ids) => {
    if (!ids.has(lesson.id) || !vocabBox.isConnected) return;
    const v = (m) => 'vocab.html?l=' + encodeURIComponent(lesson.id) + (m ? '&mode=' + m : '');
    vocabBox.replaceChildren(el('p', { class: 'ie-label' }, 'Trước khi đọc (không bắt buộc)'),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn btn-sm btn-outline', href: v('learn') + '&kind=quick' }, 'Học nhanh 20 từ'),
        el('a', { class: 'btn btn-sm btn-outline', href: v('quiz') }, 'Quiz từ vựng'), el('a', { class: 'btn btn-sm btn-ghost', href: v('flash') }, 'Flashcard'), el('a', { class: 'btn btn-sm btn-ghost', href: v() }, 'Tổng quan từ vựng')),
      el('p', { class: 'ie-muted ie-small' }, 'Học từ không tính giờ và không ảnh hưởng điểm Reading. Em có thể bắt đầu đọc ngay.'));
    vocabBox.hidden = false;
  }).catch(() => {});
}

function newDraft(mode) {
  const { lesson, profile } = ctx;
  const now = Date.now();
  return {
    v: 3, attemptId: S.uid('a-'), profileId: profile.id, name: profile.name, classCode: profile.classCode,
    lessonId: lesson.id, revision: lesson.revision, mode, startedAt: new Date(now).toISOString(),
    deadline: mode === 'test' ? now + (lesson.recommendedTimeSeconds || 1200) * 1000 : null,
    elapsedMs: 0, runningSince: mode === 'test' ? null : now, paused: false, lastSavedAt: now,
    answers: {}, flags: {}, tab: 'read', trayOpen: true, view: { read: { zoom: 1, scrollTop: 0 }, q: { zoom: 1, scrollTop: 0 }, tray: 0 },
  };
}

const allQs = (lesson) => lesson.questionGroups.flatMap((g) => g.questions.map((q) => ({ g, q }))).sort((a, b) => a.q.number - b.q.number);

// ===================== Phiên làm bài =====================
class Player {
  constructor(draft, doc) {
    this.d = draft; this.doc = doc;
    this.d.view = this.d.view || { read: { zoom: 1, scrollTop: 0 }, q: { zoom: 1, scrollTop: 0 }, tray: 0 };
    this.key = S.draftKey(ctx.profile, ctx.lesson.id, draft.revision, draft.mode);
    this.finalizing = false; this.timers = []; this.off = []; this.panes = [];
  }
  on(t, ev, fn, opt) { t.addEventListener(ev, fn, opt); this.off.push(() => t.removeEventListener(ev, fn, opt)); }
  destroy() { this.timers.forEach(clearInterval); clearTimeout(this.saveT); this.off.forEach((f) => f()); this.panes.forEach((p) => p.destroy()); }

  save(immediate) {
    clearTimeout(this.saveT);
    const run = () => {
      if (this.finalizing) return;
      this.d.updatedAt = new Date().toISOString(); this.d.lastSavedAt = Date.now();
      const r = S.writeJSON(this.key, this.d);
      const bar = $('.ie-warn-bar', root);
      if (bar) {
        if (r.ok) { if (bar.dataset.kind === 'save') bar.hidden = true; }
        else { bar.dataset.kind = 'save'; bar.hidden = false; bar.textContent = (r.reason === 'quota' ? 'Bộ nhớ trình duyệt đã đầy' : 'Trình duyệt đang chặn lưu dữ liệu') + ' nên bài làm chưa được lưu nháp. Em vẫn làm bài và xem điểm bình thường, nhưng tải lại trang sẽ mất bài làm.'; }
      }
    };
    if (immediate) run(); else this.saveT = setTimeout(run, 250);
  }
  elapsedSec() {
    const d = this.d, now = Date.now();
    if (d.mode === 'test') return (Math.min(now, d.deadline) - Date.parse(d.startedAt)) / 1000;
    return (d.elapsedMs + (d.runningSince && !d.paused ? now - d.runningSince : 0)) / 1000;
  }
  remainingSec() { return (this.d.deadline - Date.now()) / 1000; }

  mount() {
    const d = this.d, { lesson } = ctx;
    if (d.mode === 'test' && Date.now() >= d.deadline) { this.finalize('timeout'); return; }
    if (d.mode !== 'test' && d.runningSince && !d.paused && Date.now() - (d.lastSavedAt || 0) > 30000) {
      d.elapsedMs += Math.max(0, (d.lastSavedAt || d.runningSince) - d.runningSince); d.runningSince = Date.now();
    }
    const pages = X.pagesOf(lesson);
    this.timerEl = el('span', { class: 'ie-timer', role: 'timer', 'aria-live': 'off' });
    this.progressEl = el('span', { class: 'ie-progress', 'aria-live': 'polite' });
    this.submitBtn = el('button', { type: 'button', class: 'btn ie-submit', onclick: () => this.confirmSubmit() }, 'Nộp bài');
    const pauseBtn = d.mode === 'test' ? null : el('button', { type: 'button', class: 'ie-tool', 'aria-label': 'Tạm dừng', title: 'Tạm dừng', onclick: () => this.pause() }, icon('pause'));
    this.readHost = el('section', { class: 'pr-col pr-col-read', id: 'pr-pane-read', role: 'tabpanel', 'aria-label': 'Đề đọc' });
    this.qHost = el('section', { class: 'pr-col pr-col-q', id: 'pr-pane-q', role: 'tabpanel', 'aria-label': 'Trang câu hỏi' });
    this.tray = el('section', { class: 'pr-tray' + (d.trayOpen === false ? ' is-closed' : ''), 'aria-label': 'Phiếu trả lời' });
    const app = el('div', { class: 'ie-app pr-app' },
      el('header', { class: 'ie-topbar' },
        el('a', { class: 'ie-tool ie-back', href: listHref, 'aria-label': 'Về danh sách bài (bài làm được lưu nháp)' }, icon('back')),
        el('div', { class: 'ie-top-title' }, el('strong', {}, lesson.title), el('span', { class: 'ie-mode-tag' }, MODE_NAME[d.mode])),
        el('div', { class: 'ie-top-tools' }, el('span', { class: 'ie-timer-wrap' }, icon('clock'), this.timerEl), this.progressEl, pauseBtn, this.submitBtn)),
      el('div', { class: 'ie-warn-bar', role: 'alert', hidden: true }),
      this.tabsEl = mobileTabs([['read', 'Đề đọc'], ['q', 'Câu hỏi']], d.tab === 'q' ? 'q' : 'read', (t) => this.switchTab(t)),
      el('div', { class: 'pr-body' }, this.readHost, this.qHost, this.tray));
    setRoot(app);
    active = this; this.app = app;
    app.dataset.tab = d.tab === 'q' ? 'q' : 'read';
    const href = ctx.pdfUrl.href;
    this.readPane = new PdfPane(this.readHost, { doc: this.doc, pages: pages.reading, label: 'Bài đọc', pdfHref: href, idPrefix: 'pr-read', zoom: d.view.read.zoom, scrollTop: d.view.read.scrollTop, onState: (s) => { d.view.read = s; this.save(); } });
    this.qPane = new PdfPane(this.qHost, { doc: this.doc, pages: pages.questions, label: 'Câu hỏi', pdfHref: href, idPrefix: 'pr-q', zoom: d.view.q.zoom, scrollTop: d.view.q.scrollTop, onState: (s) => { d.view.q = s; this.save(); } });
    this.panes.push(this.readPane, this.qPane);
    this.renderTray();

    const tick = () => {
      if (this.finalizing) return;
      if (d.mode === 'test') {
        const left = this.remainingSec();
        this.timerEl.textContent = fmtClock(Math.ceil(Math.max(0, left)));
        this.timerEl.parentElement.classList.toggle('is-low', left <= 300);
        this.timerEl.setAttribute('aria-label', 'Còn lại ' + fmtClock(Math.ceil(Math.max(0, left))));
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
    this.on(window, 'storage', (e) => this.onStorage(e));
    this.save(true);
    if (d.paused) this.showPause();
  }

  switchTab(t) {
    this.d.tab = t; this.app.dataset.tab = t;
    if (t === 'read') this.readPane.shown(this.d.view.read.scrollTop); else this.qPane.shown(this.d.view.q.scrollTop);
    this.save();
  }
  isMobile() { return getComputedStyle(this.tabsEl).display !== 'none'; }
  showQuestionPage(page) {
    if (this.isMobile() && this.d.tab !== 'q') $('.ie-mtab[data-tab="q"]', this.app).click();
    requestAnimationFrame(() => this.qPane.goToPage(page));
  }

  // ---------- Phiếu trả lời ----------
  renderTray() {
    const d = this.d, { lesson } = ctx;
    this.trayToggle = el('button', { type: 'button', class: 'pr-tray-toggle', 'aria-expanded': d.trayOpen === false ? 'false' : 'true', 'aria-controls': 'pr-tray-body',
      onclick: () => this.setTray(this.tray.classList.contains('is-closed')) },
      el('span', { class: 'pr-tray-title' }, 'Phiếu trả lời'), this.trayCount = el('span', { class: 'pr-tray-count' }), el('span', { class: 'pr-tray-arrow', 'aria-hidden': 'true' }));
    this.nav = el('div', { class: 'pr-qnav', role: 'group', 'aria-label': 'Chuyển nhanh tới câu' }, allQs(lesson).map(({ q }) =>
      el('button', { type: 'button', class: 'ie-qbtn', 'data-qid': q.id, onclick: () => this.goTo(q.id) }, el('span', { class: 'ie-qbtn-num' }, String(q.number)), el('span', { class: 'ie-qbtn-ico', 'aria-hidden': 'true' }))));
    this.trayBody = el('div', { class: 'pr-tray-body', id: 'pr-tray-body' },
      lesson.questionGroups.map((g) => this.groupBlock(g)),
      el('div', { class: 'ie-btn-row pr-tray-end' }, el('button', { type: 'button', class: 'btn', onclick: () => this.confirmSubmit() }, 'Nộp bài')));
    this.tray.replaceChildren(el('div', { class: 'pr-tray-head' }, this.trayToggle, this.nav), this.trayBody);
    this.trayBody.scrollTop = d.view.tray || 0;
    this.on(this.trayBody, 'scroll', () => { clearTimeout(this.tst); this.tst = setTimeout(() => { if (this.trayBody.clientHeight) { d.view.tray = this.trayBody.scrollTop; this.save(); } }, 300); }, { passive: true });
    this.on(this.trayBody, 'focusin', (e) => { const q = e.target.closest('[data-qid]'); if (q) this.setCurrent(q.dataset.qid); });
    this.updateNav();
  }
  setTray(open) {
    this.d.trayOpen = open; this.tray.classList.toggle('is-closed', !open);
    this.trayToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    this.save();
  }
  groupBlock(g) {
    const nums = g.questions.map((q) => q.number);
    const head = nums.length > 1 ? `Questions ${Math.min(...nums)}–${Math.max(...nums)}` : `Question ${nums[0]}`;
    const hint = X.wordHint(g);
    return el('section', { class: 'pr-group', 'data-group': g.id, 'aria-labelledby': 'pr-gh-' + g.id },
      el('div', { class: 'pr-group-head' },
        el('h3', { class: 'pr-group-title', id: 'pr-gh-' + g.id }, head, el('span', { class: 'pr-group-type' }, ' · ' + typeLabel(g.type))),
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost pr-see', onclick: () => this.showQuestionPage(g.startPage) }, 'Xem đề trang ' + g.startPage)),
      hint ? el('p', { class: 'pr-hint' }, hint) : null,
      X.isPair(g) ? this.pairRow(g) : g.questions.map((q) => this.qRow(g, q)));
  }
  flagBtn(q) {
    const on = !!this.d.flags[q.id];
    return el('button', { type: 'button', class: 'ie-flag' + (on ? ' is-on' : ''), 'aria-pressed': on ? 'true' : 'false', 'data-flag': q.id,
      'aria-label': `Đánh dấu câu ${q.number} để xem lại`, title: 'Đánh dấu để xem lại',
      onclick: (e) => { if (this.finalizing) return; if (this.d.flags[q.id]) delete this.d.flags[q.id]; else this.d.flags[q.id] = true; const v = !!this.d.flags[q.id]; e.currentTarget.classList.toggle('is-on', v); e.currentTarget.setAttribute('aria-pressed', v ? 'true' : 'false'); this.updateNav(); this.save(); } }, '⚑');
  }
  setAnswer(id, v) {
    if (this.finalizing) return;
    if (X.isBlank(v)) delete this.d.answers[id]; else this.d.answers[id] = String(v);
    this.updateNav(); this.save();
  }
  qRow(g, q) {
    const kind = X.controlKind(g, q), opts = X.optionsOf(g, q), cur = this.d.answers[q.id] || '';
    let control;
    if (kind === 'chips') {
      const name = 'pr-r-' + q.id;
      const clear = el('button', { type: 'button', class: 'pr-clear', 'aria-label': `Xóa lựa chọn câu ${q.number}`, title: 'Xóa lựa chọn', hidden: !cur,
        onclick: () => { $$('input', control).forEach((i) => { i.checked = false; }); clear.hidden = true; this.setAnswer(q.id, ''); } }, '×');
      control = el('div', { class: 'pr-chips', role: 'radiogroup', 'aria-label': `Câu ${q.number}` }, opts.map((o) => {
        const input = el('input', { type: 'radio', name, value: o, 'data-qid': q.id });
        input.checked = cur === o;
        input.addEventListener('change', () => { if (input.checked) { clear.hidden = false; this.setAnswer(q.id, o); } });
        return el('label', { class: 'pr-chip' }, input, el('span', {}, o));
      }), clear);
    } else if (kind === 'select') {
      control = el('select', { class: 'ie-input ie-input-sm pr-select', 'data-qid': q.id, 'aria-label': `Câu ${q.number}` },
        el('option', { value: '' }, '— chọn —'), opts.map((o) => el('option', { value: o }, o)));
      control.value = cur;
      control.addEventListener('change', () => this.setAnswer(q.id, control.value));
    } else {
      const lim = Number(g.maxWords) || 0;
      control = el('input', { type: 'text', class: 'ie-input pr-text', 'data-qid': q.id, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 80,
        'aria-label': `Câu ${q.number}` + (lim ? ` (tối đa ${lim} từ${g.allowNumber ? ' và/hoặc một số' : ''})` : '') });
      control.value = cur;
      control.addEventListener('input', () => this.setAnswer(q.id, control.value));
    }
    return el('div', { class: 'pr-q', 'data-qid': q.id, 'data-number': q.number, id: 'pr-q-' + q.number },
      el('span', { class: 'ie-qnum' }, String(q.number)), control, this.flagBtn(q));
  }
  pairRow(g) {
    const ids = g.questions.map((q) => q.id), nums = g.questions.map((q) => q.number);
    const order = () => X.pairOrder(g, this.d.answers);
    const status = el('span', { class: 'pr-pair-status', 'aria-live': 'polite' });
    const paint = () => { const o = order(); status.textContent = o.length ? `Đã chọn: ${o.join(', ')} (${o.length}/2)` : 'Chưa chọn (0/2)'; };
    const box = el('div', { class: 'pr-chips pr-pair', role: 'group', 'aria-label': `Câu ${nums.join(' và ')}: chọn hai đáp án` }, X.optionsOf(g).map((o) => {
      const input = el('input', { type: 'checkbox', value: o, 'data-qid': ids[0], 'data-pair': g.id });
      input.checked = order().includes(o);
      input.addEventListener('change', () => {
        if (this.finalizing) { input.checked = !input.checked; return; }
        const r = X.togglePair(order(), o, input.checked);
        if (r.rejected) { input.checked = false; toast('Chỉ chọn tối đa HAI đáp án. Bỏ một lựa chọn trước khi chọn đáp án khác.'); return; }
        const a = X.pairAnswers(g, r.order);
        for (const id of ids) { if (a[id]) this.d.answers[id] = a[id]; else delete this.d.answers[id]; }
        paint(); this.updateNav(); this.save();
      });
      return el('label', { class: 'pr-chip' }, input, el('span', {}, o));
    }));
    paint();
    return el('div', { class: 'pr-q pr-q-pair', 'data-qid': ids[0], 'data-number': nums[0], id: 'pr-q-' + nums[0] },
      el('span', { class: 'ie-qnum' }, nums.join('–')), el('div', { class: 'pr-pair-wrap' }, box, status),
      el('span', { class: 'pr-flags' }, g.questions.map((q) => this.flagBtn(q))),
      g.questions.slice(1).map((q) => el('span', { id: 'pr-q-' + q.number, 'data-qid': q.id, class: 'pr-anchor' })));
  }
  questions() { return allQs(ctx.lesson).map((x) => x.q); }
  updateNav() {
    const qs = this.questions(); let done = 0;
    for (const q of qs) {
      const b = this.nav.querySelector(`[data-qid="${CSS.escape(q.id)}"]`); if (!b) continue;
      const ans = !X.isBlank(this.d.answers[q.id]), fl = !!this.d.flags[q.id], cur = this.current === q.id;
      if (ans) done++;
      b.classList.toggle('is-done', ans); b.classList.toggle('is-flag', fl);
      if (cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.querySelector('.ie-qbtn-ico').textContent = fl ? '⚑' : ans ? '✓' : '○';
      b.setAttribute('aria-label', `Câu ${q.number}: ${ans ? 'đã làm' : 'bỏ trống'}${fl ? ', đã đánh dấu' : ''}${cur ? ', đang xem' : ''}`);
    }
    this.progressEl.textContent = `${done}/${qs.length}`;
    this.progressEl.setAttribute('aria-label', `Đã làm ${done} trên ${qs.length} câu`);
    this.trayCount.textContent = ` · đã làm ${done}/${qs.length} · còn trống ${qs.length - done}`;
  }
  setCurrent(id) { if (this.current === id) return; this.current = id; this.updateNav(); }
  goTo(id) {
    if (!this.tray.classList.contains('is-closed')) { /* đang mở */ } else this.setTray(true);
    const row = this.trayBody.querySelector(`[data-qid="${CSS.escape(id)}"]`);
    if (!row) return;
    const holder = row.closest('.pr-q') || row;
    holder.scrollIntoView({ block: 'nearest' });
    const f = holder.querySelector('input:checked, select, input[type="text"], input');
    if (f) f.focus({ preventScroll: true });
    this.setCurrent(id);
    const g = ctx.lesson.questionGroups.find((x) => x.questions.some((q) => q.id === id));
    if (g && !this.isMobile()) this.qPane.goToPage(g.startPage);
  }

  pause() {
    const d = this.d; if (d.mode === 'test' || d.paused) return;
    d.elapsedMs += Date.now() - (d.runningSince || Date.now()); d.runningSince = null; d.paused = true;
    this.save(true); this.showPause();
  }
  showPause() {
    const ov = el('div', { class: 'ie-pause', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Đang tạm dừng' },
      el('div', { class: 'ie-card' }, el('p', { class: 'ie-pause-title' }, 'Đang tạm dừng'), el('p', {}, 'Đồng hồ đã dừng ở ' + fmtClock(this.elapsedSec()) + '.'),
        el('button', { type: 'button', class: 'btn btn-lg', onclick: () => { const d = this.d; d.paused = false; d.runningSince = Date.now(); this.save(true); ov.remove(); } }, 'Tiếp tục làm bài')));
    this.app.append(ov);
    ov.querySelector('button').focus();
  }

  async confirmSubmit() {
    if (this.finalizing || this.confirming) return;
    this.confirming = true; this.submitBtn.disabled = true;
    const qs = this.questions();
    const blanks = qs.filter((q) => X.isBlank(this.d.answers[q.id])).map((q) => q.number);
    const flagged = qs.filter((q) => this.d.flags[q.id]).map((q) => q.number);
    const v = await modal({
      title: 'Nộp bài?',
      body: el('div', {},
        blanks.length ? el('p', {}, `Em còn ${blanks.length} câu bỏ trống: `, el('strong', {}, blanks.join(', ')), '.') : el('p', {}, 'Em đã trả lời tất cả các câu.'),
        flagged.length ? el('p', {}, 'Câu đang đánh dấu: ', el('strong', {}, flagged.join(', ')), '.') : null,
        el('p', { class: 'ie-muted' }, 'Sau khi nộp, câu trả lời của lần này được khóa lại.')),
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
    Object.assign(this.d, { answers: other.answers || {}, flags: other.flags || {}, paused: other.paused, elapsedMs: other.elapsedMs, runningSince: other.runningSince, updatedAt: other.updatedAt });
    const keep = this.trayBody.scrollTop;
    this.renderTray(); this.trayBody.scrollTop = keep;
  }

  /** Chốt bài đúng MỘT lần (nộp tay, hết giờ, nhiều tab). Kết quả hiện ngay, không chờ mạng. */
  async finalize(reason) {
    if (this.finalizing) return;
    this.finalizing = true;
    clearTimeout(this.saveT);
    this.timers.forEach(clearInterval);
    closeAllModals();
    if (this.submitBtn) this.submitBtn.disabled = true;
    $$('input, select', root).forEach((i) => { i.disabled = true; });
    const { lesson, profile } = ctx, d = this.d;
    let attempt = null;
    await S.withLock(lesson.id, async () => {
      const done = S.findAttempt(profile, lesson.id, d.attemptId);
      if (done) { attempt = done; return; }
      const stored = S.readJSON(this.key);
      if (stored && stored.attemptId === d.attemptId && (stored.updatedAt || '') > (d.updatedAt || '')) Object.assign(d, { answers: stored.answers, flags: stored.flags });
      if (stored && stored.attemptId !== d.attemptId) { attempt = null; return; }
      const now = Date.now();
      if (d.mode !== 'test' && d.runningSince && !d.paused) { d.elapsedMs += now - d.runningSince; d.runningSince = null; }
      const durationSec = d.mode === 'test' ? (Math.min(now, d.deadline) - Date.parse(d.startedAt)) / 1000 : d.elapsedMs / 1000;
      const answers = {};
      for (const { q } of allQs(lesson)) if (typeof d.answers[q.id] === 'string' && !X.isBlank(d.answers[q.id])) answers[q.id] = d.answers[q.id];
      const result = X.toResult(lesson, answers);
      const prev = S.attemptsFor(profile, lesson.id, 'full');
      attempt = {
        v: 3, kind: 'full', attemptId: d.attemptId, attemptNo: prev.length + 1, profileId: profile.id, name: profile.name, classCode: profile.classCode,
        skill: 'reading', passageId: P, book: lesson.book, test: lesson.test, lessonId: lesson.id, lessonTitle: lesson.title, revision: d.revision, mode: d.mode,
        startedAt: d.startedAt, submittedAt: new Date(d.mode === 'test' && reason === 'timeout' ? Math.min(now, d.deadline) : now).toISOString(),
        durationSec: Math.max(0, Math.round(durationSec)), submitReason: reason, answers, flags: d.flags, result,
      };
      const w = S.saveAttempt(profile, attempt);
      attempt.savedLocal = w.ok;
      if (w.ok) S.remove(this.key);
      Sync.enqueue(attempt);
    });
    this.destroy();
    if (!attempt) { toast('Bài này đã được làm mới ở tab khác.'); return route(); }
    history.replaceState(null, '', selfHref('&view=review&a=' + encodeURIComponent(attempt.attemptId)));
    showReview(attempt.attemptId, reason === 'timeout' ? 'Hết giờ, bài đã được tự động nộp.' : '', attempt);
  }
}

function mobileTabs(items, current, onSwitch) {
  const nav = el('div', { class: 'ie-mtabs', role: 'tablist', 'aria-label': 'Chuyển khung' }, items.map(([id, label]) =>
    el('button', { type: 'button', role: 'tab', class: 'ie-mtab', 'data-tab': id, id: 'pr-mtab-' + id, 'aria-controls': 'pr-pane-' + id, 'aria-selected': id === current ? 'true' : 'false',
      onclick: (e) => { $$('.ie-mtab', nav).forEach((b) => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); onSwitch(id); } }, label)));
  return nav;
}

// ===================== Xem lại / chữa bài =====================
const STATUS = { correct: ['Đúng', 'is-correct'], incorrect: ['Sai', 'is-wrong'], blank: ['Bỏ trống', 'is-blank'] };

async function showReview(attemptId, notice, memAttempt) {
  const { lesson, profile } = ctx;
  const list = S.attemptsFor(profile, lesson.id, 'full');
  const attempt = memAttempt || (attemptId ? list.find((a) => a.attemptId === attemptId) : list[list.length - 1]);
  if (!attempt) {
    return setRoot(narrow(el('div', { class: 'ie-card' },
      el('p', {}, 'Chưa có lần nộp nào của học sinh ', el('strong', {}, profile.name), ' cho bài này trên máy này.'),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: selfHref('&start=1') }, 'Làm bài'), el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')))));
  }
  if (memAttempt && !list.some((a) => a.attemptId === memAttempt.attemptId)) list.push(memAttempt);
  // Kết quả hiện ngay; PDF tải song song (lỗi PDF không chặn phần chữa bài).
  const r = new Review(attempt, list, notice);
  r.mount();
  try { await pdfDoc(); if (active === r) r.attachPdf(); }
  catch (e) { if (active === r) r.pdfError(e); }
}

class Review {
  constructor(attempt, list, notice) { this.a = attempt; this.list = list; this.notice = notice; this.off = []; this.filter = 'all'; }
  on(t, ev, fn) { t.addEventListener(ev, fn); this.off.push(() => t.removeEventListener(ev, fn)); }
  destroy() { this.off.forEach((f) => f()); if (this.pane) this.pane.destroy(); }

  mount() {
    const { lesson } = ctx, a = this.a;
    const select = this.list.length > 1 ? el('label', { class: 'ie-attempt-pick' }, el('span', { class: 'ie-sr' }, 'Chọn lần nộp'),
      el('select', { class: 'ie-input', 'aria-label': 'Chọn lần nộp', onchange: (e) => { history.replaceState(null, '', selfHref('&view=review&a=' + encodeURIComponent(e.target.value))); showReview(e.target.value); } },
        this.list.slice().reverse().map((x) => el('option', { value: x.attemptId, selected: x.attemptId === a.attemptId },
          `Lần ${x.attemptNo} · ${x.result.correct}/${x.result.total} · ${MODE_NAME[x.mode] || x.mode} · ${fmtDate(x.submittedAt)}`)))) : null;
    this.pdfHost = el('section', { class: 'pr-col pr-col-read', id: 'pr-pane-read', role: 'tabpanel', 'aria-label': 'Đề PDF' }, el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải đề PDF…'));
    this.rPane = el('section', { class: 'pr-col pr-col-result', id: 'pr-pane-q', role: 'tabpanel', 'aria-label': 'Kết quả', tabindex: '-1' });
    this.tabsEl = mobileTabs([['read', 'Đề (PDF)'], ['q', 'Kết quả']], 'q', (t) => { this.app.dataset.tab = t; if (t === 'read' && this.pane) this.pane.shown(); });
    this.app = el('div', { class: 'ie-app pr-app pr-review' },
      el('header', { class: 'ie-topbar' },
        el('a', { class: 'ie-tool ie-back', href: listHref, 'aria-label': 'Về danh sách bài' }, icon('back')),
        el('div', { class: 'ie-top-title' }, el('strong', {}, lesson.title), el('span', { class: 'ie-mode-tag is-review' }, 'Kết quả lần ' + a.attemptNo)),
        el('div', { class: 'ie-top-tools' }, select)),
      this.notice ? el('div', { class: 'ie-warn-bar is-info', role: 'status' }, this.notice) : null,
      this.tabsEl,
      el('div', { class: 'pr-body pr-body-review' }, this.pdfHost, this.rPane));
    this.app.dataset.tab = 'q';
    setRoot(this.app);
    active = this;
    this.tabs = [['overview', 'Tổng quan'], ['review', 'Chữa bài'], ['search', 'Tìm trong đề'], ['words', 'Ôn từ vựng']];
    this.tabBar = el('div', { class: 'ie-rtabs', role: 'tablist', 'aria-label': 'Kết quả' }, this.tabs.map(([id, label]) =>
      el('button', { type: 'button', role: 'tab', class: 'ie-rtab', 'data-rtab': id, id: 'ie-rtab-' + id, 'aria-controls': 'ie-rpanel', onclick: () => this.show(id) }, label)));
    this.panel = el('div', { class: 'ie-rpanel', id: 'ie-rpanel', role: 'tabpanel' });
    this.rPane.replaceChildren(this.tabBar, this.panel);
    this.on(this.tabBar, 'keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const ids = this.tabs.map((t) => t[0]); const i = ids.indexOf(this.cur);
      const n = ids[(i + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
      this.show(n); $(`[data-rtab="${n}"]`, this.tabBar).focus();
    });
    const unsub = Sync.onSyncChange((id) => { if (id === a.attemptId && this.cur === 'overview') this.show('overview'); });
    this.off.push(unsub);
    this.show('overview');
  }
  attachPdf() {
    const pages = X.pagesOf(ctx.lesson).all;
    this.pane = new PdfPane(this.pdfHost, { doc: ctx.doc, pages, label: 'Đề PDF', pdfHref: ctx.pdfUrl.href, idPrefix: 'pr-rv' });
    // Mở từ phần ôn từ vựng: định vị GẦN ĐÚNG theo trang của đoạn (không tô chữ trên ảnh PDF).
    const vp = param('vp');
    const page = vp ? X.paragraphPage(ctx.lesson, vp) : null;
    if (page) { this.goPage(page); toast(`Đoạn chứa từ nằm ở trang ${page} (vị trí gần đúng).`); }
  }
  pdfError(e) {
    this.pdfHost.replaceChildren(errorCard(e instanceof PdfLoadError ? e.message : 'Không tải được đề PDF.', async () => {
      this.pdfHost.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải đề PDF…'));
      try { await pdfDoc(); if (active === this) this.attachPdf(); } catch (x) { if (active === this) this.pdfError(x); }
    }), el('p', {}, el('a', { href: ctx.pdfUrl.href, target: '_blank', rel: 'noopener' }, 'Mở PDF trong tab mới')));
  }
  goPage(n) {
    if (getComputedStyle(this.tabsEl).display !== 'none') { $('.ie-mtab[data-tab="read"]', this.app).click(); }
    if (!this.pane) { toast('Đề PDF chưa tải xong.'); return; }
    requestAnimationFrame(() => this.pane.goToPage(n));
  }

  show(id) {
    this.cur = id;
    $$('.ie-rtab', this.tabBar).forEach((b) => { const on = b.dataset.rtab === id; b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
    this.panel.setAttribute('aria-labelledby', 'ie-rtab-' + id);
    this.panel.replaceChildren(...[].concat(this['tab_' + id]()).filter((x) => x != null && x !== false));
  }

  tab_overview() {
    const { lesson } = ctx, a = this.a, r = a.result;
    const byType = {};
    for (const row of r.rows) { const t = byType[row.type] || (byType[row.type] = { c: 0, n: 0 }); t.n++; if (row.status === 'correct') t.c++; }
    const st = Sync.syncState(a.attemptId);
    const lab = a.savedLocal === false ? { cls: 'is-error', text: 'Chưa lưu được trên thiết bị (bộ nhớ đầy hoặc bị chặn). Em hãy chụp màn hình kết quả này.' } : Sync.syncLabel(st);
    const stat = (k, v) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v)));
    return [
      el('div', { class: 'ie-score' },
        el('div', { class: 'ie-score-main' }, el('span', { class: 'ie-score-big' }, `${r.correct}/${r.total}`), el('span', { class: 'ie-score-pct' }, pct(r.correct, r.total) + '%')),
        el('dl', { class: 'ie-score-grid' },
          stat('Đúng', r.correct), stat('Sai', r.wrong), stat('Bỏ trống', r.blank),
          stat('Thời gian', fmtDuration(a.durationSec)), stat('Chế độ', MODE_NAME[a.mode] || a.mode), stat('Nộp lúc', fmtDate(a.submittedAt) + (a.submitReason === 'timeout' ? ' (hết giờ)' : '')))),
      el('p', { class: 'ie-sync ' + lab.cls, role: 'status' }, lab.text,
        (st.state === 'failed' || st.state === 'error') ? el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => { Sync.retryNow(a.attemptId); } }, ' Gửi lại') : null),
      a.revision !== lesson.revision ? el('p', { class: 'ie-alert ie-alert-warn' }, 'Lần nộp này làm trên phiên bản cũ của bài; phần chữa bài hiển thị theo nội dung hiện tại.') : null,
      el('h3', { class: 'ie-h3' }, 'Kết quả theo dạng câu hỏi'),
      el('table', { class: 'ie-type-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Dạng câu'), el('th', { scope: 'col' }, 'Đúng'), el('th', { scope: 'col' }, 'Tỉ lệ'))),
        el('tbody', {}, Object.entries(byType).map(([t, v]) => el('tr', {}, el('th', { scope: 'row' }, typeLabel(t)), el('td', {}, `${v.c}/${v.n}`), el('td', {}, pct(v.c, v.n) + '%'))))),
      el('p', { class: 'ie-muted ie-small' }, `Điểm luyện tập ${ctx.passage.title}: mỗi câu đúng 1 điểm, tổng ${r.total} câu. Không quy đổi band IELTS từ một passage. Đáp án là tài liệu luyện tập, không phải đáp án chính thức.`),
      el('div', { class: 'ie-btn-row' }, el('button', { type: 'button', class: 'btn', onclick: () => this.show('review') }, 'Xem chữa bài'),
        el('a', { class: 'btn btn-outline', href: selfHref('&start=1') }, 'Làm lại bài'), el('a', { class: 'btn btn-ghost', href: listHref }, 'Về danh sách bài')),
    ];
  }

  tab_review() {
    const { lesson } = ctx, a = this.a;
    const rows = Object.fromEntries(a.result.rows.map((x) => [x.id, x]));
    const want = (s) => this.filter === 'all' || (this.filter === 'wrong' ? s === 'incorrect' : s === 'blank');
    const fbtn = (v, label) => el('label', { class: 'ie-chip-radio' }, el('input', { type: 'radio', name: 'ie-filter', value: v, checked: this.filter === v, onchange: () => { this.filter = v; this.show('review'); } }), label);
    const items = [];
    for (const g of lesson.questionGroups) {
      if (X.isPair(g)) { if (g.questions.some((q) => want((rows[q.id] || {}).status || 'blank'))) items.push(this.pairItem(g, rows)); }
      else for (const q of g.questions) { const row = rows[q.id] || { status: 'blank' }; if (want(row.status)) items.push(this.reviewItem(g, q, row)); }
    }
    return [
      el('fieldset', { class: 'ie-filter' }, el('legend', { class: 'ie-sr' }, 'Lọc câu'), fbtn('all', 'Tất cả'), fbtn('wrong', 'Câu sai'), fbtn('blank', 'Câu bỏ trống')),
      el('p', { class: 'ie-muted ie-small' }, 'Nội dung câu hỏi và các lựa chọn xem trên đề PDF. “Gợi ý vị trí” chỉ là gợi ý để tìm trong bài, chưa phải trích dẫn đã xác minh.'),
      items.length ? el('ol', { class: 'ie-review-list' }, items) : el('p', { class: 'ie-muted' }, this.filter === 'blank' ? 'Không có câu bỏ trống.' : 'Không có câu sai.'),
    ];
  }
  hints(q) {
    const ev = q.evidence;
    return [
      q.keywords && q.keywords.length ? el('p', { class: 'ie-kw' }, el('span', { class: 'ie-muted' }, 'Từ khóa: '),
        q.keywords.map((k) => el('button', { type: 'button', class: 'ie-chip pr-kw', lang: 'en', title: 'Tìm từ khóa trong văn bản trích xuất', onclick: () => { this.query = k; this.show('search'); } }, k))) : null,
      ev && ev.page ? el('div', { class: 'ie-ev-row' },
        el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => this.goPage(ev.page) }, 'Gợi ý vị trí: trang ' + ev.page),
        ev.quote ? el('p', { class: 'ie-muted ie-small' }, 'Gợi ý tìm kiếm (chưa xác minh, có thể lỗi OCR): “', el('span', { lang: 'en' }, ev.quote), '”') : null) : null,
    ];
  }
  reviewItem(g, q, row) {
    const a = this.a, [label, cls] = STATUS[row.status] || STATUS.blank;
    const mine = String(a.answers[q.id] || '').trim();
    const [first, ...others] = q.acceptedAnswers;
    return el('li', { class: 'ie-ritem ' + cls, id: 'ie-r-' + q.number, 'data-number': q.number },
      el('div', { class: 'ie-ritem-head' }, el('span', { class: 'ie-qnum' }, String(q.number)), el('span', { class: 'ie-badge ' + cls }, label), el('span', { class: 'ie-muted ie-small' }, typeLabel(g.type)),
        el('button', { type: 'button', class: 'ie-linkbtn pr-ritem-page', onclick: () => this.goPage(g.startPage) }, 'Đề: trang ' + g.startPage)),
      el('dl', { class: 'ie-ritem-ans' },
        el('dt', {}, X.optionsOf(g, q).length ? 'Em chọn' : 'Em điền'), el('dd', {}, mine || '(bỏ trống)'),
        el('dt', {}, others.length ? 'Đáp án được chấp nhận' : 'Đáp án'), el('dd', {}, el('strong', {}, first), others.length ? el('span', { class: 'ie-muted' }, ' · ' + others.join(' · ')) : null)),
      el('p', { class: 'ie-explain' }, q.explanationVi || ''),
      this.hints(q));
  }
  pairItem(g, rows) {
    const a = this.a, pr = X.pairReview(g, a.answers);
    const nums = g.questions.map((q) => q.number);
    const st = g.questions.map((q) => (rows[q.id] || {}).status || 'blank');
    const cls = pr.correct === g.questions.length ? 'is-correct' : st.every((s) => s === 'blank') ? 'is-blank' : 'is-wrong';
    return el('li', { class: 'ie-ritem pr-pair-item ' + cls, id: 'ie-r-' + nums[0], 'data-number': nums[0] },
      el('div', { class: 'ie-ritem-head' }, el('span', { class: 'ie-qnum' }, nums.join('–')), el('span', { class: 'ie-badge ' + cls }, `${pr.correct}/${g.questions.length} điểm`), el('span', { class: 'ie-muted ie-small' }, typeLabel(g.type) + ' · chấm theo cặp, không xét thứ tự'),
        el('button', { type: 'button', class: 'ie-linkbtn pr-ritem-page', onclick: () => this.goPage(g.startPage) }, 'Đề: trang ' + g.startPage)),
      el('dl', { class: 'ie-ritem-ans' },
        el('dt', {}, 'Em chọn'), el('dd', {}, pr.picked.length ? pr.picked.join(', ') : '(bỏ trống)'),
        el('dt', {}, 'Đáp án (2 mã, thứ tự nào cũng được)'), el('dd', {}, el('strong', {}, g.unorderedAnswers.join(', ')))),
      el('ul', { class: 'pr-pair-codes' }, pr.canon.map((c) => el('li', { class: c.picked ? 'is-ok' : 'is-miss' },
        el('p', {}, el('strong', {}, c.code), c.picked ? ' · ✓ em đã chọn (1 điểm)' : ' · ✗ em chưa chọn mã này'),
        el('p', { class: 'ie-explain' }, c.question.explanationVi || ''),
        this.hints(c.question)))),
      pr.extra.length ? el('p', { class: 'ie-small' }, 'Mã em chọn nhưng không thuộc đáp án: ', el('strong', {}, pr.extra.join(', ')), '.') : null);
  }

  tab_search() {
    const input = el('input', { type: 'search', class: 'ie-input', id: 'pr-search', placeholder: 'Nhập từ khóa tiếng Anh', value: this.query || '' });
    const out = el('div', { class: 'pr-search-out', 'aria-live': 'polite' });
    const run = () => {
      this.query = input.value;
      const hits = X.searchText(ctx.lesson, input.value);
      if (String(input.value).trim().length < 2) { out.replaceChildren(el('p', { class: 'ie-muted ie-small' }, 'Nhập ít nhất 2 ký tự.')); return; }
      out.replaceChildren(el('p', { class: 'ie-muted ie-small' }, hits.length ? `${hits.length} kết quả${hits.length >= 30 ? ' (hiện 30 kết quả đầu)' : ''}` : 'Không tìm thấy trong văn bản trích xuất. Văn bản có thể lỗi OCR, em thử từ khác hoặc xem trực tiếp trên PDF.'),
        el('ol', { class: 'pr-hits' }, hits.map((h) => el('li', {},
          el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => this.goPage(h.page) }, 'Trang ' + h.page),
          el('span', { class: 'ie-muted ie-small' }, ' ' + h.source + ': '),
          el('span', { lang: 'en' }, '…' + h.before, el('mark', {}, h.match), h.after + '…')))));
    };
    input.addEventListener('input', () => { clearTimeout(this.sq); this.sq = setTimeout(run, 150); });
    setTimeout(() => { run(); input.focus(); }, 0);
    return [
      el('label', { for: 'pr-search', class: 'ie-label' }, 'Tìm trong văn bản của đề'), input,
      el('p', { class: 'ie-muted ie-small' }, 'Tìm trên văn bản trích xuất tự động từ PDF (có thể sai chính tả do OCR). Khi khác với PDF, PDF là bản đúng. Bấm “Trang …” để mở đúng trang.'),
      out,
    ];
  }

  tab_words() {
    const a = this.a, lid = ctx.lesson.id;
    const box = el('div', { class: 'ie-vocab-post' }, el('p', { class: 'ie-muted' }, 'Đang kiểm tra bộ từ vựng…'));
    import('../vocab/hooks.js').then((V) => V.vocabLessonIds()).then((ids) => {
      if (!ids.has(lid)) { box.replaceChildren(el('p', { class: 'ie-muted' }, 'Bài này chưa có bộ từ vựng.')); return; }
      const v = (extra) => 'vocab.html?l=' + encodeURIComponent(lid) + extra;
      box.replaceChildren(
        el('p', {}, 'Ôn 20 từ của bài theo lần nộp này, ưu tiên từ liên quan tới câu sai hoặc bỏ trống. Kết quả lưu riêng, không đổi điểm Reading.'),
        el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: v('&mode=review&a=' + encodeURIComponent(a.attemptId)) }, 'Ôn từ theo lần nộp này'),
          el('a', { class: 'btn btn-ghost', href: v('&mode=flash') }, 'Flashcard'), el('a', { class: 'btn btn-ghost', href: v('') }, 'Tổng quan từ vựng')));
    }).catch(() => box.replaceChildren(el('p', { class: 'ie-muted' }, 'Không tải được dữ liệu từ vựng. Phần Reading vẫn dùng bình thường.')));
    return box;
  }
}

boot();
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
