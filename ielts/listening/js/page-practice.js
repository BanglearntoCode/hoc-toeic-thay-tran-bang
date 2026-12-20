// Trang làm bài IELTS Listening: practice.html?s=<section>&t=<testId>[&new=1]
import { el, modal, toast } from '../../js/ui.js';
import { loadTest, allQuestions, DataError } from './data-loader.js';
import { renderTest } from './question-renderer.js';
import { createAudioPlayer, fmtTime, svgIcon } from './audio-player.js';
import { createTimer } from './timer.js';
import * as PS from './progress-storage.js';
import { gradeAttempt, answeredNumbers, fillStatus, ScoreError } from './scoring.js';
import { renderResult } from './result-renderer.js';
import * as Sync from './result-sync.js';
import { chooseProfile } from '../../js/profile.js';
import { LISTENING_CONFIG as CFG } from './config.js';
import { guard, qp, sectionHref, resultHref, bookLabel } from './common.js';

const root = document.getElementById('il-root');

async function page() {
  const sid = qp('s'), tid = qp('t');
  if (!sid || !tid) throw new DataError('Đường dẫn bài không hợp lệ. Em mở bài từ danh sách đề nhé.');
  const T = await loadTest(sid, tid);          // chỉ cho phép bài có trong index.json
  const { meta, questions, section } = T;
  document.title = `${bookLabel(meta.book)} Test ${meta.test} – IELTS Listening ${section.title}`;
  let learner = PS.currentLearner();
  const canStore = PS.storageAvailable();
  Sync.startSync();   // gửi tiếp các lần nộp còn chờ (của IELTS Listening) – listener gắn một lần

  // Bài có theo dõi (đã bật gửi kết quả): thiếu hồ sơ thì cho nhập trước khi bắt đầu; đã có hồ sơ hợp lệ thì không hỏi lại.
  // Khách đang có bài làm dở giữ nguyên chế độ khách (không làm mất bản nháp). Hủy → làm ở chế độ khách, chỉ lưu tại máy.
  if (learner.guest && canStore && !PS.getDraft(learner, meta.id) && await Sync.syncActive()) {
    const p = await chooseProfile({ reason: 'Nhập họ tên và chọn lớp IELTS để giáo viên nhận kết quả bài này. Bấm Hủy nếu muốn làm ở chế độ khách (kết quả chỉ lưu trên máy này, không gửi cho giáo viên).' });
    if (p) learner = PS.currentLearner();
  }

  // ---------- Bản nháp ----------
  let draft = PS.getDraft(learner, meta.id);
  const wantsNew = new URLSearchParams(location.search).get('new') === '1';
  if (wantsNew) history.replaceState(null, '', location.pathname + `?s=${encodeURIComponent(sid)}&t=${encodeURIComponent(tid)}`);
  if (draft && !(draft.dbVersion === T.dbVersion)) draft = null;     // database đổi phiên bản → bản nháp cũ không dùng
  if (draft) {
    const choice = await askResume(draft, wantsNew);
    if (choice === 'restart') { PS.clearDraft(learner, meta.id); draft = null; }
  }

  const st = {
    responses: draft && draft.responses && typeof draft.responses === 'object' ? { ...draft.responses } : {},
    flags: new Set(draft && Array.isArray(draft.flags) ? draft.flags.filter(Number.isInteger) : []),
    startedAt: (draft && draft.startedAt) || null,
    current: null,
    submitting: false,
    locked: false,
    started: !!draft,
  };
  const numbers = allQuestions(questions).map((x) => x.q.number);

  // ---------- Giao diện ----------
  const answeredEl = el('span', { class: 'il-top-count' });
  const clockEl = el('span', { class: 'il-top-clock', 'aria-live': 'off' });
  const submitBtn = el('button', { type: 'button', class: 'btn btn-sm il-submit' }, 'Nộp bài');
  const exitLink = el('a', { class: 'btn btn-sm btn-ghost il-exit', href: sectionHref(sid) }, 'Thoát');
  const top = el('header', { class: 'il-topbar' },
    el('a', { class: 'il-brand', href: '../../index.html', title: 'Trang chủ' }, el('img', { src: '../../assets/images/logo.webp', alt: 'Học TIẾNG ANH cùng thầy Trần Bằng – Trang chủ', width: 760, height: 264 })),
    el('div', { class: 'il-top-meta' },
      el('span', { class: 'il-top-skill' }, 'IELTS Listening'),
      el('span', { class: 'il-top-test' }, `Cambridge ${meta.book}`, el('i', { 'aria-hidden': 'true' }, ' | '), `Test ${meta.test}`, el('i', { 'aria-hidden': 'true' }, ' | '), `Section ${meta.section}`)),
    el('div', { class: 'il-top-stats' },
      el('span', { class: 'il-top-stat' }, el('span', { class: 'il-top-lb' }, 'Đã trả lời '), answeredEl),
      el('span', { class: 'il-top-stat' }, el('span', { class: 'il-top-lb' }, 'Thời gian '), clockEl)),
    el('div', { class: 'il-top-actions' }, exitLink, submitBtn));

  const timer = createTimer({ initialSeconds: draft ? draft.elapsedSeconds : 0, onTick: (s) => { clockEl.textContent = fmtTime(s); } });
  clockEl.textContent = fmtTime(timer.seconds);

  const player = createAudioPlayer({
    src: T.audioUrl, durationHint: meta.durationSeconds, startTime: draft ? draft.audioTime : 0, rate: draft ? draft.audioRate : 1,
    title: `Cambridge ${meta.book} Test ${meta.test}`,
    onPlay: () => { begin(); },
    onPause: () => saveNow(),
    onProgress: () => saveNow(),
    onRateChange: () => saveNow(),
  });

  const exam = renderTest(questions, {
    mode: 'practice', baseUrl: meta.questionsUrl, responses: st.responses,
    onInput: (key, value, n) => {
      if (st.locked) return;
      st.responses[key] = value;
      begin();
      refresh();
      scheduleSave();
    },
    onFocusQuestion: (n) => { st.current = n; refreshNav(); },
  });

  const flagBtn = el('button', { type: 'button', class: 'btn btn-sm btn-ghost il-flag-btn', 'aria-pressed': 'false' }, svgIcon('flag'), el('span', { class: 'il-flag-lb' }, 'Đánh dấu xem lại'));
  const navBtns = new Map(numbers.map((n) => [n, el('button', { type: 'button', class: 'il-nav-n', 'data-q': n }, String(n))]));
  const countsEl = el('p', { class: 'il-nav-counts', 'aria-live': 'polite' });
  const nav = el('aside', { class: 'il-nav', 'aria-label': 'Điều hướng câu hỏi' },
    el('div', { class: 'il-nav-inner' },
      el('p', { class: 'il-nav-title' }, 'Câu hỏi'),
      el('div', { class: 'il-nav-grid' }, [...navBtns.values()]),
      countsEl,
      el('div', { class: 'il-nav-tools' }, flagBtn),
      el('ul', { class: 'il-legend', 'aria-label': 'Chú thích màu' },
        el('li', {}, el('i', { class: 'is-blank' }), 'Chưa trả lời'),
        el('li', {}, el('i', { class: 'is-answered' }), 'Đã trả lời'),
        questions.groups.some((g) => g.questions.length && g.questions.every((q) => q.inputType === 'checkbox_group')) ? el('li', {}, el('i', { class: 'is-partial' }), 'Chọn chưa đủ') : null,
        el('li', {}, el('i', { class: 'is-current' }), 'Đang chọn'),
        el('li', {}, el('i', { class: 'is-flagged' }), 'Đánh dấu')),
      el('button', { type: 'button', class: 'btn il-nav-submit' }, 'Nộp bài')));

  const banner = canStore ? (learner.guest && Sync.syncFlagOn() ? el('p', { class: 'ie-alert il-banner', role: 'status' },
    'Em đang làm ở chế độ khách: kết quả chỉ lưu trên máy này, không gửi cho giáo viên. Muốn giáo viên nhận kết quả, em chọn hồ sơ ở trang danh sách đề trước khi làm bài.') : null)
    : el('p', { class: 'ie-alert ie-alert-warn il-banner', role: 'status' },
      'Trình duyệt đang chặn lưu dữ liệu trên máy, nên bài làm sẽ không được lưu khi tải lại trang. Em vẫn làm bài và xem điểm bình thường.');

  const app = el('div', { class: 'il-app' },
    top,
    el('div', { class: 'il-player-bar' }, player.el),
    el('div', { class: 'il-work' },
      el('main', { class: 'il-main', id: 'il-main' }, banner,
        el('article', { class: 'il-paper', 'aria-label': 'Đề bài' }, exam.el),
        el('p', { class: 'il-end-note ie-muted ie-small' }, 'Hết đề. Em kiểm tra lại các câu rồi bấm Nộp bài.')),
      nav));
  root.replaceChildren(app);

  // ---------- Trạng thái ----------
  function begin() {
    if (!st.startedAt) st.startedAt = new Date().toISOString();
    st.started = true;
    if (!st.locked) timer.start();
  }
  function refresh() {
    const ans = answeredNumbers(questions, st.responses);
    answeredEl.textContent = `${ans.size}/${numbers.length}`;
    for (const [n, w] of exam.gaps) { w.classList.toggle('is-answered', ans.has(n)); w.classList.toggle('is-flagged', st.flags.has(n)); }
    refreshNav(ans);
  }
  function refreshNav(ans = answeredNumbers(questions, st.responses)) {
    const fill = fillStatus(questions, st.responses);
    const setOf = new Map(fill.sets.flatMap((x) => x.nums.map((n) => [n, x])));
    for (const [n, b] of navBtns) {
      // Nhóm chọn nhiều đáp án: cả cặp số cùng trạng thái (một phần khi chưa chọn đủ), không gán lựa chọn cho số cụ thể
      const set = setOf.get(n), part = fill.partial.has(n);
      const done = set ? set.picked >= set.need : ans.has(n);
      b.className = 'il-nav-n' + (done ? ' is-answered' : '') + (part ? ' is-partial' : '') + (st.flags.has(n) ? ' is-flagged' : '') + (st.current === n ? ' is-current' : '');
      const stateTxt = set ? `nhóm câu ${set.nums[0]}–${set.nums[set.nums.length - 1]}, đã chọn ${set.picked}/${set.need}` : ans.has(n) ? 'đã trả lời' : 'chưa trả lời';
      b.setAttribute('aria-label', `Câu ${n}: ${stateTxt}${st.flags.has(n) ? ', đã đánh dấu' : ''}`);
      if (st.current === n) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
    const un = numbers.length - ans.size;
    countsEl.replaceChildren(el('span', {}, 'Đã trả lời: ', el('strong', {}, `${ans.size}/${numbers.length}`)), el('span', {}, 'Chưa trả lời: ', el('strong', {}, String(un))), el('span', {}, 'Đánh dấu: ', el('strong', {}, String(st.flags.size))));
    const cur = st.current;
    flagBtn.disabled = cur == null;
    flagBtn.setAttribute('aria-pressed', cur != null && st.flags.has(cur) ? 'true' : 'false');
    const flagLabel = cur == null ? 'Chọn một câu để đánh dấu' : st.flags.has(cur) ? `Bỏ đánh dấu câu ${cur}` : `Đánh dấu xem lại câu ${cur}`;
    flagBtn.querySelector('.il-flag-lb').textContent = flagLabel;
    flagBtn.title = flagLabel;
  }

  // ---------- Lưu tiến trình ----------
  let saveT = 0, warned = false;
  function snapshot() {
    const a = player.state();
    return {
      schemaVersion: CFG.STORAGE_SCHEMA, dbVersion: T.dbVersion, testId: meta.id, sectionId: section.id,
      book: meta.book, test: meta.test, section: meta.section,
      responses: st.responses, flags: [...st.flags].sort((x, y) => x - y),
      audioTime: Math.round((a.time || 0) * 10) / 10, audioRate: a.rate, elapsedSeconds: timer.seconds,
      status: 'in_progress', startedAt: st.startedAt,
    };
  }
  function saveNow() {
    clearTimeout(saveT); saveT = 0;
    if (st.locked || !st.started || !canStore) return;
    const r = PS.saveDraft(learner, snapshot());
    if (!r.ok && !warned) { warned = true; toast(r.reason === 'quota' ? 'Bộ nhớ trình duyệt đã đầy: bài làm chưa được lưu tạm.' : 'Không lưu tạm được bài làm trên máy này.'); }
  }
  function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(saveNow, CFG.SAVE_DEBOUNCE_MS); }
  window.addEventListener('pagehide', saveNow);
  window.addEventListener('beforeunload', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  exitLink.addEventListener('click', saveNow);

  // ---------- Điều hướng câu ----------
  function goTo(n, focus = true) {
    const t = exam.targets.get(n);
    if (!t) return;
    st.current = n; refreshNav();
    t.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (focus) t.focus({ preventScroll: true });
  }
  for (const [n, b] of navBtns) b.addEventListener('click', () => goTo(n));
  flagBtn.addEventListener('click', () => {
    const n = st.current; if (n == null || st.locked) return;
    st.flags.has(n) ? st.flags.delete(n) : st.flags.add(n);
    st.started = true;
    refresh(); saveNow();
    const t = exam.targets.get(n); if (t) t.focus({ preventScroll: true });
  });
  // Enter trong ô nhập → sang câu tiếp theo (không gửi form, không đụng audio)
  exam.el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !(e.target instanceof HTMLInputElement) || e.target.type !== 'text') return;
    e.preventDefault();
    const n = Number(e.target.dataset.q);
    const i = numbers.indexOf(n);
    const nx = numbers[i + 1];
    if (nx != null) goTo(nx); else nav.querySelector('.il-nav-submit').focus();
  });
  // Bàn phím điện thoại: giữ ô đang nhập trong vùng nhìn thấy
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      const a = document.activeElement;
      if (!a || !exam.el.contains(a)) return;
      const r = a.getBoundingClientRect(), vv = window.visualViewport;
      if (r.bottom > vv.height - 8 || r.top < 120) a.scrollIntoView({ block: 'center' });
    });
  }

  // ---------- Nộp bài ----------
  for (const b of [submitBtn, nav.querySelector('.il-nav-submit')]) b.addEventListener('click', () => confirmSubmit());

  async function confirmSubmit() {
    if (st.submitting || st.locked) return;
    const ans = answeredNumbers(questions, st.responses);
    const fill = fillStatus(questions, st.responses);
    const un = fill.blanks;
    const lack = fill.sets.filter((x) => x.picked < x.need);
    const fl = numbers.filter((n) => st.flags.has(n));
    st.submitting = true;
    const v = await modal({
      title: 'XÁC NHẬN NỘP BÀI',
      body: el('div', { class: 'il-confirm' },
        el('p', {}, 'Bạn đã hoàn thành ', el('strong', {}, `${ans.size}/${numbers.length}`), ' câu hỏi.'),
        un.length ? el('p', {}, 'Câu chưa trả lời: ', el('strong', {}, un.join(', ')), '.') : null,
        lack.length ? el('ul', { class: 'il-confirm-sets' }, lack.map((x) => el('li', {}, `Câu ${x.nums[0]}–${x.nums[x.nums.length - 1]}: `,
          el('strong', {}, x.picked ? `còn thiếu ${x.need - x.picked} lựa chọn` : `chưa chọn (cần ${x.need} lựa chọn)`), ` · đã chọn ${x.picked}/${x.need}`))) : null,
        fl.length ? el('p', {}, 'Câu đánh dấu xem lại: ', el('strong', {}, fl.join(', ')), '.') : null,
        el('p', {}, 'Bạn có chắc chắn muốn nộp bài không?')),
      buttons: [{ label: 'Tiếp tục làm bài', value: null, cls: 'btn-ghost' }, { label: 'Xác nhận nộp bài', value: 'ok' }],
    });
    if (v !== 'ok') { st.submitting = false; return; }
    await submit();
  }

  function lock(on) {
    st.locked = on;
    app.classList.toggle('is-locked', on);
    for (const i of exam.el.querySelectorAll('input, select')) { if (i.type === 'text') i.readOnly = on; else i.disabled = on; }
    for (const b of [submitBtn, nav.querySelector('.il-nav-submit'), flagBtn]) b.disabled = on;
    submitBtn.textContent = on ? 'Đang chấm…' : 'Nộp bài';
  }

  async function submit() {
    saveNow();                      // giữ bản nháp phòng khi chấm lỗi
    player.pause();
    timer.stop();
    lock(true);
    let graded;
    try {
      graded = await gradeAttempt({ meta, questions, scorerUrl: T.scorerUrl, responses: st.responses });
    } catch (e) {
      lock(false); st.submitting = false;
      const msg = e instanceof ScoreError ? e.message : 'Lỗi không xác định khi chấm bài.';
      const again = await modal({ title: 'Chưa chấm được bài', body: el('div', {}, el('p', {}, msg), el('p', {}, 'Bài làm của em vẫn được giữ nguyên. Em kiểm tra kết nối mạng rồi thử nộp lại.')),
        buttons: [{ label: 'Tiếp tục làm bài', value: null, cls: 'btn-ghost' }, { label: 'Thử nộp lại', value: 'retry' }] });
      if (again === 'retry') { st.submitting = true; return submit(); }
      return;
    }
    const { result, answers } = graded;
    if (result.status === 'invalid') {
      lock(false); st.submitting = false;
      await modal({ title: 'Dữ liệu trả lời không hợp lệ', body: el('p', {}, 'Một số câu có số lựa chọn vượt quá quy định. Em kiểm tra lại các câu chọn nhiều đáp án rồi nộp lại.') });
      return;
    }
    const prevScored = PS.getHistory(learner, meta.id).filter((a) => a.status === 'scored').length;
    const attempt = {
      attemptId: PS.newId(), attemptNo: prevScored + 1, testId: meta.id, book: meta.book, test: meta.test, section: meta.section, sectionId: section.id, title: meta.title,
      submittedAt: new Date().toISOString(), startedAt: st.startedAt, durationSeconds: timer.seconds,
      status: result.status, correctCount: result.correctCount, maxScore: result.maxScore,
      percentage: result.percentage == null ? null : Math.round(result.percentage * 10) / 10,
      wrongQuestions: result.wrongQuestions || [], unansweredQuestions: result.unansweredQuestions || [], groupResults: result.groupResults || [],
      responses: JSON.parse(JSON.stringify(st.responses)), flags: [...st.flags],
      schemaVersion: CFG.STORAGE_SCHEMA, dbVersion: T.dbVersion,
    };
    // Chỉ lưu lượt đã chấm (scored). needs_review: không ghi điểm, không vào lịch sử, giữ bản nháp.
    const pending = attempt.status !== 'scored';
    const saved = pending ? { ok: false, reason: 'needs_review' } : canStore ? PS.addAttempt(learner, attempt) : { ok: false, reason: 'denied' };
    if (saved.ok) PS.clearDraft(learner, meta.id);
    // Gửi Google Sheets (chỉ lượt đã chấm, chỉ khi bật): ghi hàng đợi TRƯỚC khi chuyển trang; việc gửi/thử lại
    // tiếp tục ở trang kết quả. Không dựa vào fetch bỏ ngỏ khi trang đã chuyển.
    let syncSt = { state: 'local' };
    if (!pending) syncSt = await Sync.enqueueAttempt(attempt, learner, questions);
    window.removeEventListener('pagehide', saveNow);
    window.removeEventListener('beforeunload', saveNow);
    if (saved.ok) { location.replace(resultHref(sid, meta.id, attempt.attemptId)); return; }
    // Không lưu được lịch sử: vẫn hiển thị kết quả ngay trên trang này
    if (!pending) Sync.flushNow();   // ở lại trang này nên gửi ngay tại đây
    player.destroy();
    document.body.classList.remove('il-body-app');
    root.replaceChildren(el('div', { class: 'ie-page il-result-page' }, renderResult({
      sec: T, meta, questions, answers, attempt, audioUrl: T.audioUrl, history: [attempt],
      notice: el('div', {}, el('p', { class: 'ie-alert ie-alert-warn', role: 'status' }, pending
        ? 'Bài này chưa đủ dữ liệu đáp án để chấm nên không có điểm và lượt này không được lưu vào lịch sử. Bài làm của em vẫn được giữ trên máy để làm tiếp.'
        : 'Trình duyệt không cho lưu dữ liệu nên kết quả này chỉ xem được bây giờ (không có trong lịch sử).'),
      pending ? null : syncStatusEl(attempt.attemptId, learner, syncSt)),
    })));
    window.scrollTo(0, 0);
  }

  refresh();
}

/** Dòng trạng thái gửi kết quả (dùng khi không lưu được lịch sử và kết quả hiện ngay trên trang này). */
function syncStatusEl(attemptId, learner, first) {
  const p = el('p', { class: 'ie-sync', role: 'status' });
  const paint = (st) => {
    const lab = Sync.syncLabel(st && st.state && st.state !== 'off' && st.state !== 'not_scored' && st.state !== 'invalid' ? st : Sync.syncState(attemptId, learner));
    p.className = 'ie-sync ' + lab.cls;
    p.textContent = lab.text;
  };
  paint(first);
  Sync.onSyncChange((id, st) => { if (id === attemptId) paint(st); });
  return p;
}

/** Hỏi tiếp tục hay làm lại khi có bài chưa hoàn thành. Trả về 'resume' | 'restart'. */
async function askResume(draft, wantsNew) {
  for (;;) {
    const ans = Object.values(draft.responses || {}).filter((v) => (Array.isArray(v) ? v.length : String(v || '').trim())).length;
    const v = await modal({
      title: 'Bạn có một bài làm chưa hoàn thành.',
      dismissible: false,
      body: el('div', {},
        el('p', {}, `Đã trả lời ${ans} câu · Thời gian đã làm ${fmtTime(draft.elapsedSeconds || 0)} · Audio dừng ở ${fmtTime(draft.audioTime || 0)}.`),
        wantsNew ? el('p', { class: 'ie-muted ie-small' }, 'Em vừa chọn làm lại bài này nhưng vẫn còn bản đang làm dở.') : null),
      buttons: [{ label: 'Làm lại từ đầu', value: 'restart', cls: 'btn-ghost' }, { label: 'Tiếp tục làm bài', value: 'resume' }],
    });
    if (v !== 'restart') return 'resume';
    const ok = await modal({
      title: 'Làm lại từ đầu?',
      body: el('p', {}, 'Các đáp án đang nhập, câu đánh dấu, thời gian và vị trí audio của bản đang làm sẽ bị xóa. Lịch sử các lần đã nộp vẫn được giữ.'),
      buttons: [{ label: 'Quay lại', value: null, cls: 'btn-ghost' }, { label: 'Xóa bản nháp và làm lại', value: 'yes' }],
    });
    if (ok === 'yes') return 'restart';
  }
}

document.body.classList.add('il-body-app');
guard(root, page);
