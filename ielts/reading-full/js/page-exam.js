// Trang làm bài IELTS ACADEMIC READING FULL TEST: exam.html?id=CAM15-T01[&mode=practice|mock]
// - Bài đọc + câu hỏi của 3 Passage lấy trực tiếp từ database từng Passage (rf-catalog.js), vẽ bằng CHÍNH renderer
//   (renderers.js) và PassageView (passage-view.js) của trang luyện từng Passage; số câu hiển thị theo ánh xạ toàn đề.
// - Một đồng hồ cho cả đề. Mock: deadline = startedAt + 3 600 000 ms, thời gian còn lại luôn tính từ deadline
//   (không trừ dần bằng setInterval) nên chuyển Passage / tải lại / đổi tab không làm sai giờ; hết giờ tự nộp.
// - Practice: đếm xuôi, tạm dừng / tiếp tục, không tự nộp.
// - Không hiển thị đáp án, giải thích, dẫn chứng, từ vựng hay tín hiệu đúng sai trước khi nộp.
import { el, $, $$, modal, toast, closeAllModals, errorCard, icon, param, fmtClock } from '../../js/ui.js';
import { chooseProfile } from '../../js/profile.js';
import { PassageView } from '../../js/passage-view.js?v=20261222p1';
import { renderGroups, syncInputs } from '../../js/renderers.js?v=20261222p1';
import { createAnswerSheet } from '../../js/full-test/answer-sheet.js';
import { newAttemptId } from '../../js/full-test/attempt-store.mjs';
import { loadFullTestParts, DataError } from './rf-catalog.js';
import { gradeFullTest, isAnswered } from './rf-grading.mjs';
import { RF_CONFIG as CFG } from './rf-config.js';
import { store, sync, currentLearner, listHref, resultHref, modeLabel, pad2 } from './rf-shared.js';
import { createSplitLayout } from './rf-layout.js?v=20261222q';
import { HL_COLORS, typeLabelOf } from './rf-common.js';

const root = document.getElementById('rf-root');
/** Đồng hồ Mock luôn hiện phút:giây (60:00 → 00:00), không đổi sang giờ. */
const fmtLeft = (sec) => { sec = Math.max(0, Math.floor(sec)); return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`; };
const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');

async function boot() {
  root.replaceChildren(el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải đề…'));
  const id = param('id');
  let data;
  try {
    if (!id) throw new DataError('Đường dẫn đề không hợp lệ. Em mở đề từ danh sách Full Test nhé.');
    data = await loadFullTestParts(id);
  } catch (e) {
    root.replaceChildren(el('div', { class: 'rf-narrow' }, errorCard(e instanceof DataError ? e.message : 'Lỗi không xác định khi tải đề.', boot),
      el('p', {}, el('a', { class: 'btn btn-ghost', href: listHref() }, '← Về danh sách đề'))));
    return;
  }
  const { ft } = data;
  document.title = `${ft.title} – IELTS Reading Full Test`;
  let learner = currentLearner();
  const canStore = store.available();
  sync.start();

  if (learner.guest && canStore && !store.getDraft(learner, ft.id)) {
    const p = await chooseProfile({ reason: 'Nhập họ tên và chọn lớp IELTS để lưu kết quả Full Test theo đúng học sinh. Bấm Hủy nếu muốn làm ở chế độ khách (kết quả chỉ lưu trên máy này).' });
    if (p) learner = currentLearner();
  }

  // ---------- Bản nháp ----------
  let draft = store.getDraft(learner, ft.id);
  if (draft && store.findAttempt(learner, draft.attemptId)) { store.clearDraft(learner, ft.id); location.replace(resultHref(ft.id, draft.attemptId)); return; }
  if (draft && (draft.dataVersion !== data.dataVersion || draft.schemaVersion !== CFG.STORAGE_SCHEMA)) {
    store.clearDraft(learner, ft.id); draft = null;
    await modal({ title: 'Dữ liệu đề đã được cập nhật', body: el('p', {}, 'Bản làm dở trước đây dùng dữ liệu cũ nên không tiếp tục được. Em bắt đầu lượt mới nhé.') });
  }
  if (draft && draft.studentId !== learner.key) draft = null;
  if (draft && !draft.locked && !(draft.mode === 'mock' && Date.now() >= draft.deadline)) {
    const choice = await askResume(draft, data);
    if (choice === 'restart') { store.clearDraft(learner, ft.id); draft = null; }
  }
  let mode = draft ? draft.mode : null;
  if (!mode) {
    mode = await chooseMode(data, param('mode'));
    if (!mode) { location.href = listHref(); return; }
  }
  run({ ...data, learner, canStore, draft, mode });
}

/** Màn chọn chế độ (sau khi đã tải đủ dữ liệu). Trả về 'practice' | 'mock' | null. */
function chooseMode({ ft, items }, pre) {
  return new Promise((resolve) => {
    const vocabBox = el('div', { class: 'rf-prevocab', hidden: true });
    const card = (m, title, lines, cta, onGo, extra) => el('li', { class: 'lf-mode' + (pre === m ? ' is-pre' : ''), 'data-mode': m },
      el('h2', {}, title), el('ul', {}, lines.map((x) => el('li', {}, x))), extra || null,
      el('button', { type: 'button', class: 'btn' + (m === 'mock' ? '' : ' btn-outline'), onclick: onGo }, cta));
    const startMock = async () => {
      const ok = await modal({ title: 'Bắt đầu thi thử 60 phút?', body: el('div', {},
        el('p', {}, 'Đồng hồ bắt đầu từ ', el('strong', {}, '60:00'), ' ngay khi em bấm Bắt đầu thi và chạy liên tục, kể cả khi em tải lại trang, chuyển tab hay rời trang.'),
        el('p', {}, 'Không có thêm thời gian chuyển đáp án. Hết 60 phút bài tự động nộp.')),
      buttons: [{ label: 'Bắt đầu thi', value: 'go' }, { label: 'Để sau', value: null, cls: 'btn-ghost' }] });
      if (ok === 'go') resolve('mock');
    };
    root.replaceChildren(el('div', { class: 'lf-start rf-start' },
      el('nav', { class: 'ie-crumbs', 'aria-label': 'Đường dẫn' }, el('a', { href: '../../index.html' }, 'Trang chủ'), ' › ', el('a', { href: '../index.html' }, 'IELTS'), ' › ',
        el('a', { href: '../reading.html' }, 'IELTS Reading'), ' › ', el('a', { href: listHref() }, 'Full Test'), ' › ', el('span', { 'aria-current': 'page' }, ft.title)),
      el('header', { class: 'lf-start-head' },
        el('p', { class: 'ie-eyebrow' }, `Đề ${pad2(ft.displayOrder)} · IELTS Academic Reading Full Test`),
        el('h1', {}, ft.title),
        el('p', { class: 'ie-lead' }, `3 Passages · ${ft.questionCount} Questions · 60 minutes`),
        el('ol', { class: 'rf-start-passages' }, items.map((it) => {
          const nums = it.view.questionGroups.flatMap((g) => g.questions.map((q) => q.number));
          return el('li', {}, el('strong', {}, `Passage ${it.passage}`), ` · ${it.lesson.title} · Questions ${Math.min(...nums)}–${Math.max(...nums)} (${nums.length} câu)`);
        }))),
      el('ul', { class: 'lf-modes' },
        card('practice', 'PRACTICE MODE – Luyện tập', ['Không giới hạn thời gian, hiện thời gian đã làm.', 'Tạm dừng và tiếp tục; tự lưu nháp.', 'Chuyển giữa 3 Passage, tô màu, ghi chú, đánh dấu câu phân vân.', 'Chủ động nộp bài (không tự nộp sau 60 phút).'], 'Bắt đầu làm bài ngay', () => resolve('practice'), vocabBox),
        card('mock', 'MOCK TEST – Thi thử', ['Một đồng hồ 60:00 cho cả 3 Passage, không tạm dừng.', 'Được chuyển Passage, sửa đáp án, tô màu, ghi chú, đánh dấu.', 'Không có đáp án, giải thích, từ vựng hay dịch nghĩa trong giờ thi.', 'Hết 60 phút tự động nộp và chấm.'], 'Bắt đầu thi thử', startMock)),
      el('p', { class: 'ie-muted ie-small' }, 'Bài làm tự lưu trên máy này. Đáp án chỉ hiện sau khi nộp bài.'),
      el('p', {}, el('a', { class: 'btn btn-ghost', href: listHref() }, '← Về danh sách đề'))));
    window.scrollTo(0, 0);
    // Practice: học từ vựng trước (không bắt buộc, không tính giờ). Chỉ hiện bài thực sự có bộ từ vựng.
    import('../../js/vocab/hooks.js').then((V) => V.vocabLessonIds()).then((ids) => {
      const have = items.filter((it) => ids.has(it.lesson.id));
      if (!have.length || !vocabBox.isConnected) return;
      vocabBox.replaceChildren(el('p', { class: 'ie-label' }, 'Học từ vựng trước khi luyện tập (không bắt buộc)'),
        el('div', { class: 'ie-btn-row' }, have.map((it) => el('a', { class: 'btn btn-sm btn-ghost', href: `../vocab.html?l=${encodeURIComponent(it.lesson.id)}&mode=learn&kind=quick` }, `Từ vựng Passage ${it.passage}`))),
        el('p', { class: 'ie-muted ie-small' }, 'Mở bộ từ của từng Passage (học thẻ, quiz, flashcard). Đồng hồ chưa chạy.'));
      vocabBox.hidden = false;
    }).catch(() => {});
  });
}

async function askResume(d, { items }) {
  const n = Object.values(d.responses || {}).filter(isAnswered).length;
  const total = items.reduce((s, it) => s + it.view.questionGroups.reduce((a, g) => a + g.questions.length, 0), 0);
  const info = el('p', {}, `${modeLabel(d.mode)} · đã trả lời ${n}/${total} câu · đang ở Passage ${d.currentPassage || 1}` +
    (d.mode === 'mock' ? ` · còn ${fmtLeft((d.deadline - Date.now()) / 1000)}.` : '.'));
  if (d.mode === 'mock') {
    await modal({ title: 'Em đang có một lượt thi thử chưa nộp', dismissible: false,
      body: el('div', {}, info, el('p', {}, 'Đồng hồ thi thử vẫn chạy trong lúc em rời trang. Muốn làm lượt mới, em nộp lượt này trước.')),
      buttons: [{ label: 'Tiếp tục bài thi', value: 'resume' }] });
    return 'resume';
  }
  for (;;) {
    const v = await modal({ title: 'Em có một bài làm chưa hoàn thành', dismissible: false, body: info,
      buttons: [{ label: 'Làm lại từ đầu', value: 'restart', cls: 'btn-ghost' }, { label: 'Tiếp tục làm bài', value: 'resume' }] });
    if (v !== 'restart') return 'resume';
    const ok = await modal({ title: 'Làm lại từ đầu?', body: el('p', {}, 'Đáp án, câu đánh dấu, tô màu và ghi chú của bản đang làm sẽ bị xóa. Lịch sử các lượt đã nộp vẫn được giữ.'),
      buttons: [{ label: 'Quay lại', value: null, cls: 'btn-ghost' }, { label: 'Xóa bản nháp và làm lại', value: 'yes' }] });
    if (ok === 'yes') return 'restart';
  }
}

function run({ ft, items, map, dataVersion, learner, canStore, draft, mode }) {
  const mock = mode === 'mock';
  const now = Date.now();
  const st = {
    attemptId: draft ? draft.attemptId : newAttemptId('R'),
    startedAt: draft ? draft.startedAt : new Date(now).toISOString(),
    deadline: draft ? draft.deadline : (mock ? now + CFG.DURATION_SECONDS * 1000 : null),
    elapsedMs: draft ? draft.elapsedMs || 0 : 0,
    runningSince: draft ? draft.runningSince : (mock ? null : now),
    paused: !!(draft && draft.paused),
    lastSavedAt: draft ? draft.lastSavedAt || now : now,
    responses: draft && draft.responses && typeof draft.responses === 'object' ? { ...draft.responses } : {},
    flags: {},
    highlights: { 1: [], 2: [], 3: [] },
    passageSeconds: { ...((draft && draft.passageSeconds) || {}) },
    warned: new Set(draft && Array.isArray(draft.warned) ? draft.warned : []),
    current: null,
    locked: !!(draft && draft.locked),
    done: false, submitting: false,
  };
  for (const n of (draft && draft.flaggedQuestions) || []) { const r = map.byNumber.get(n); if (r) st.flags[r.sourceQuestionId] = true; }
  if (draft && draft.highlights) for (const k of [1, 2, 3]) st.highlights[k] = Array.isArray(draft.highlights[k]) ? draft.highlights[k] : [];
  // Practice: tab bị đóng một lúc → không tính khoảng thời gian đóng.
  if (!mock && st.runningSince && !st.paused && now - st.lastSavedAt > 30000) { st.elapsedMs += Math.max(0, st.lastSavedAt - st.runningSince); st.runningSince = now; }

  const allRows = map.rows;
  const numbers = allRows.map((r) => r.fullTestQuestionNumber);
  const pairGroups = new Map();   // groupId → [qid…] của nhóm chọn hai (để đánh dấu "chọn chưa đủ")
  for (const it of items) for (const g of it.lesson.questionGroups) if (g.type === 'choose_two') pairGroups.set(g.id, g.questions.map((q) => q.id));

  // ---------- Header ----------
  const clockLb = el('span', { class: 'rf-clock-lb' }, mock ? 'Còn lại' : 'Đã làm');
  const clockEl = el('strong', { class: 'rf-clock-v', role: 'timer', 'aria-live': 'off' });
  const clock = el('div', { class: 'rf-clock' + (mock ? ' is-mock' : '') }, icon('clock'), el('span', { class: 'rf-clock-txt' }, clockLb, clockEl));
  const progEl = el('strong', { class: 'rf-prog-v' });
  const submitBtn = el('button', { type: 'button', class: 'btn btn-sm rf-submit' }, 'Nộp bài');
  const pauseBtn = mock ? null : el('button', { type: 'button', class: 'rf-tool', title: 'Tạm dừng', 'aria-label': 'Tạm dừng đồng hồ' }, icon('pause'));
  const notesBtn = el('button', { type: 'button', class: 'rf-tool rf-notes-btn', title: 'Ghi chú của em' }, '✎ ', el('span', { class: 'rf-notes-n' }, '0'));
  const settingsHost = el('span', {});
  const exitLink = el('a', { class: 'rf-tool rf-exit', href: listHref(), title: 'Thoát (bài làm được lưu nháp)', 'aria-label': 'Thoát về danh sách đề, bài làm được lưu nháp' }, icon('back'));
  const toolsHost = el('div', { class: 'rf-top-tools' });
  const topbar = el('header', { class: 'rf-top' },
    exitLink,
    el('div', { class: 'rf-top-meta' },
      el('span', { class: 'rf-top-skill' }, 'IELTS Academic Reading · Full Test', el('span', { class: 'lf-mode-badge is-' + mode }, modeLabel(mode))),
      el('span', { class: 'rf-top-title' }, ft.title)),
    clock,
    el('div', { class: 'rf-prog' }, el('span', { class: 'rf-prog-lb' }, 'Đã làm'), progEl),
    toolsHost,
    el('div', { class: 'rf-top-actions' }, notesBtn, pauseBtn, settingsHost, submitBtn));

  // ---------- Bài đọc + câu hỏi từng Passage (vẽ một lần) ----------
  const views = new Map();
  const qHosts = new Map();
  const rctx = {
    answers: st.responses, flags: st.flags, locked: st.locked, include: null,
    onAnswer: (qid, v) => {
      if (st.locked || st.done) return;
      if (isAnswered(v)) st.responses[qid] = String(v); else delete st.responses[qid];
      refresh(); scheduleSave();
    },
    onFlag: (qid) => { if (st.locked) return; if (st.flags[qid]) delete st.flags[qid]; else st.flags[qid] = true; refresh(); saveNow(); },
  };
  const passages = items.map((it) => {
    const [a, b] = map.ranges[it.passage - 1];
    const pHost = el('div', { class: 'rf-passage-host' });
    const qHost = el('div', { class: 'rf-q-host' },
      el('header', { class: 'rf-q-head' }, el('p', { class: 'rf-kicker' }, `Passage ${it.passage}`), el('h2', {}, `Questions ${a}–${b}`)),
      ...renderGroups(it.view, rctx),
      el('div', { class: 'rf-q-end' }, it.passage < 3
        ? el('button', { type: 'button', class: 'btn btn-outline', onclick: () => layout.setPassage(it.passage + 1) }, `Sang Passage ${it.passage + 1} →`)
        : el('button', { type: 'button', class: 'btn', onclick: () => confirmSubmit() }, 'Nộp bài')));
    qHosts.set(it.passage, qHost);
    return { passage: it.passage, label: `Passage ${it.passage}`, range: [a, b], passageNode: el('div', {}, el('p', { class: 'rf-kicker' }, `Reading Passage ${it.passage}`), pHost), questionNode: qHost, pHost, it };
  });

  // ---------- Answer Sheet ----------
  const flagBtn = el('button', { type: 'button', class: 'btn btn-sm btn-ghost rf-flag-cur', 'aria-pressed': 'false' }, '⚑ ', el('span', { class: 'rf-flag-lb' }, 'Chọn một câu để đánh dấu'));
  const sheetToggle = el('button', { type: 'button', class: 'rf-sheet-toggle', 'aria-expanded': 'true' }, el('span', { class: 'rf-sheet-tg-lb' }, 'Answer Sheet'), el('span', { class: 'rf-sheet-tg-n' }));
  const sheet = createAnswerSheet({
    parts: items.map((it) => ({ part: it.passage, label: `Passage ${it.passage}`, numbers: allRows.filter((r) => r.passage === it.passage).map((r) => r.fullTestQuestionNumber) })),
    onPick: (n) => goTo(n), hasSets: pairGroups.size > 0, title: 'Answer Sheet · 40 câu',
    footer: el('div', { class: 'rf-sheet-foot' }, flagBtn),
  });
  const sheetWrap = el('div', { class: 'rf-sheet' }, sheetToggle, sheet.el);
  sheetToggle.addEventListener('click', () => setSheetOpen(sheetWrap.classList.contains('is-closed')));
  function setSheetOpen(on) { sheetWrap.classList.toggle('is-closed', !on); sheetToggle.setAttribute('aria-expanded', String(on)); }

  const banner = !canStore ? el('p', { class: 'ie-alert ie-alert-warn rf-banner', role: 'status' }, 'Trình duyệt đang chặn lưu dữ liệu trên máy nên bài làm sẽ không được lưu khi tải lại trang.')
    : learner.guest ? el('p', { class: 'ie-alert rf-banner', role: 'status' }, 'Chế độ khách: kết quả chỉ lưu trên máy này, không gửi cho giáo viên.') : null;

  const layout = createSplitLayout({
    topbar, toolsHost, settingsHost, passages, footer: sheetWrap, banner, className: mock ? 'is-mock' : 'is-practice',
    current: draft && draft.currentPassage ? draft.currentPassage : 1,
    scroll: draft ? { reading: draft.readingScrollPositions || {}, questions: draft.questionScrollPositions || {} } : null,
    actions: [{ label: () => (layout.app.classList.contains('is-focus') ? 'Tắt chế độ tập trung' : 'Chế độ tập trung'), onclick: () => toggleFocus() },
      { label: () => `Ghi chú của em (${notesBtn.querySelector('.rf-notes-n').textContent})`, onclick: () => notesBtn.click() }],
    help: ['Bôi chọn chữ trong bài đọc để tô màu hoặc ghi chú.', 'Bấm ⚑ để đánh dấu câu phân vân.', 'Bấm số câu trong Answer Sheet để tới câu đó, kể cả câu ở Passage khác.',
      'Kéo thanh ở giữa, hoặc chọn thanh rồi bấm ← →, để đổi độ rộng hai cột.', 'Chế độ tập trung thu gọn tiến độ và Answer Sheet.', 'Tô màu, ghi chú và vị trí đọc của từng Passage được giữ riêng.'],
    onPassage: () => { refresh(); scheduleSave(); },
    onScroll: () => scheduleSave(),
  });
  root.replaceChildren(layout.app);
  document.body.classList.add('rf-body-app');

  // PassageView sau khi đã gắn vào DOM (cần document để tô / chọn chữ)
  for (const p of passages) {
    const pv = new PassageView(p.pHost, p.it.lesson, {
      highlights: st.highlights[p.passage], editable: true, colors: HL_COLORS, noteColor: 'blue',
      onChange: (hs) => { st.highlights[p.passage] = hs.map((h) => ({ ...h, passageId: p.it.passageId, sourceId: p.it.lesson.id })); refreshNotes(); saveNow(); },
    });
    views.set(p.passage, pv);
  }
  layout.init();
  if (window.matchMedia('(max-width: 900px)').matches) setSheetOpen(false);

  // ---------- Trạng thái & Answer Sheet ----------
  function sheetState() {
    const answered = new Set(), partial = new Set(), flagged = new Set();
    for (const r of allRows) {
      if (isAnswered(st.responses[r.sourceQuestionId])) answered.add(r.fullTestQuestionNumber);
      if (st.flags[r.sourceQuestionId]) flagged.add(r.fullTestQuestionNumber);
    }
    for (const ids of pairGroups.values()) {
      const got = ids.filter((id) => isAnswered(st.responses[id])).length;
      if (got > 0 && got < ids.length) for (const id of ids) if (!isAnswered(st.responses[id])) partial.add(map.byId.get(id).fullTestQuestionNumber);
    }
    return { answered, partial, flagged, current: st.current };
  }
  function refresh() {
    const s = sheetState();
    sheet.update(s);
    progEl.textContent = `${s.answered.size}/${numbers.length}`;
    sheetToggle.querySelector('.rf-sheet-tg-n').textContent = ` · ${s.answered.size}/${numbers.length} · ⚑ ${s.flagged.size}`;
    for (const it of items) {
      const nums = allRows.filter((r) => r.passage === it.passage).map((r) => r.fullTestQuestionNumber);
      const done = nums.filter((n) => s.answered.has(n)).length;
      layout.setTabProgress(it.passage, ` · ${done}/${nums.length}`, done === nums.length);
      layout.tabs.get(it.passage).setAttribute('aria-label', `Passage ${it.passage}, câu ${nums[0]} đến ${nums[nums.length - 1]}, đã làm ${done} trên ${nums.length}`);
    }
    // Ô trả lời đã nhập / đánh dấu (chỉ class, không đổi nội dung)
    for (const [p, host] of qHosts) host.querySelectorAll('[data-qid][data-number]').forEach((n) => {
      const q = n.dataset.qid; n.classList.toggle('is-answered', isAnswered(st.responses[q])); n.classList.toggle('is-flagged', !!st.flags[q]);
    });
    const cur = st.current, r = cur != null ? map.byNumber.get(cur) : null;
    flagBtn.disabled = !r || st.locked;
    flagBtn.setAttribute('aria-pressed', String(!!(r && st.flags[r.sourceQuestionId])));
    flagBtn.querySelector('.rf-flag-lb').textContent = !r ? 'Chọn một câu để đánh dấu' : st.flags[r.sourceQuestionId] ? `Bỏ đánh dấu câu ${cur}` : `Đánh dấu câu ${cur}`;
    flagBtn.title = flagBtn.querySelector('.rf-flag-lb').textContent;
  }
  function refreshNotes() {
    const n = [1, 2, 3].reduce((s, k) => s + (st.highlights[k] || []).filter((h) => h.note).length, 0);
    notesBtn.querySelector('.rf-notes-n').textContent = String(n);
    notesBtn.setAttribute('aria-label', `Ghi chú của em: ${n}`);
  }
  flagBtn.addEventListener('click', () => {
    const r = st.current != null ? map.byNumber.get(st.current) : null; if (!r || st.locked) return;
    rctx.onFlag(r.sourceQuestionId);
    const b = qHosts.get(r.passage).querySelector(`[data-flag="${CSS.escape(r.sourceQuestionId)}"]`);
    if (b) { const on = !!st.flags[r.sourceQuestionId]; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }
  });
  layout.questionPane.addEventListener('focusin', (e) => {
    const q = e.target.closest('[data-number]');
    if (q) { st.current = Number(q.dataset.number); refresh(); }
    // Điện thoại: giữ ô nhập trong vùng nhìn thấy khi bàn phím ảo mở
    if (layout.isNarrow() && e.target.matches('input[type="text"]')) setTimeout(() => e.target.scrollIntoView({ block: 'center' }), 250);
  });
  // Enter trong ô điền từ → câu tiếp theo
  layout.questionPane.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !(e.target instanceof HTMLInputElement) || e.target.type !== 'text') return;
    e.preventDefault();
    const r = map.byId.get(e.target.dataset.qid); if (!r) return;
    const nx = numbers[numbers.indexOf(r.fullTestQuestionNumber) + 1];
    if (nx != null) goTo(nx); else submitBtn.focus();
  });

  /** Answer Sheet → đúng Passage, cuộn cột câu hỏi tới câu, focus ô trả lời. KHÔNG cuộn bài đọc tới dẫn chứng. */
  function goTo(n) {
    const r = map.byNumber.get(n); if (!r) return;
    if (layout.passage !== r.passage) layout.setPassage(r.passage);
    if (layout.isNarrow()) layout.setMobileTab('questions');
    const host = qHosts.get(r.passage);
    const node = host.querySelector(`#ie-q-${n}`) || host.querySelector(`[data-qid="${CSS.escape(r.sourceQuestionId)}"]`);
    st.current = n; refresh();
    if (!node) return;
    const pane = layout.questionPane;
    const top = node.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - pane.clientHeight / 3;
    pane.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
    const f = node.matches('input, select') ? node : (node.querySelector('input:checked') || node.querySelector('input:not([disabled]), select') || (node.closest('.ie-q-pair') || node).querySelector('input, select'));
    if (f) f.focus({ preventScroll: true });
  }

  // ---------- Ghi chú ----------
  notesBtn.addEventListener('click', async () => {
    const list = [];
    for (const it of items) for (const h of st.highlights[it.passage] || []) if (h.note) {
      const para = it.lesson.paragraphs.find((x) => x.id === h.pid);
      list.push({ it, h, quote: para ? para.text.slice(h.start, h.end) : '' });
    }
    const body = list.length ? el('ul', { class: 'rf-note-list' }, list.map(({ it, h, quote }) => el('li', {},
      el('p', { class: 'rf-note-where' }, `Passage ${it.passage}`, ' · ', el('q', {}, quote.length > 90 ? quote.slice(0, 90) + '…' : quote)),
      el('p', { class: 'rf-note-text' }, h.note),
      el('div', { class: 'ie-btn-row' },
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', 'data-go': `${it.passage}:${h.id}` }, 'Xem trong bài'),
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', 'data-edit': `${it.passage}:${h.id}` }, 'Sửa / xóa')))))
      : el('p', {}, 'Em chưa có ghi chú nào. Bôi chọn chữ trong bài đọc rồi bấm "Ghi chú".');
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go],[data-edit]'); if (!b) return;
      const [p, hid] = (b.dataset.go || b.dataset.edit).split(':');
      closeAllModals();
      layout.setPassage(Number(p));
      if (layout.isNarrow()) layout.setMobileTab('passage');
      const mark = views.get(Number(p)).host.querySelector(`[data-hl="${CSS.escape(hid)}"]`);
      if (mark) mark.scrollIntoView({ block: 'center' });
      if (b.dataset.edit) setTimeout(() => views.get(Number(p)).editNote(hid), 50);
    });
    await modal({ title: 'Ghi chú của em (lượt làm này)', body, buttons: [{ label: 'Đóng', value: null }] });
  });

  // ---------- Chế độ tập trung ----------
  function toggleFocus() {
    const on = !layout.app.classList.contains('is-focus');
    layout.app.classList.toggle('is-focus', on);
    setSheetOpen(!on);
  }

  // ---------- Đồng hồ ----------
  const remaining = () => (st.deadline - Date.now()) / 1000;
  const elapsedSec = () => (mock ? (Math.min(Date.now(), st.deadline) - Date.parse(st.startedAt)) / 1000
    : (st.elapsedMs + (st.runningSince && !st.paused ? Date.now() - st.runningSince : 0)) / 1000);
  let lastTick = Date.now();
  function tick() {
    if (st.done) return;
    const t = Date.now();
    // Thời gian mở từng Passage (chỉ khi trang đang hiện, chưa tạm dừng; bỏ qua khoảng máy ngủ > 2 giây)
    if (document.visibilityState === 'visible' && !st.paused && !st.locked) {
      const d = Math.min(2, (t - lastTick) / 1000);
      if (d > 0) st.passageSeconds[layout.passage] = Math.round(((st.passageSeconds[layout.passage] || 0) + d) * 10) / 10;
    }
    lastTick = t;
    if (mock) {
      const left = remaining();
      clockEl.textContent = fmtLeft(Math.ceil(Math.max(0, left)));
      clock.classList.toggle('is-urgent', left <= CFG.URGENT_SECONDS);
      clock.setAttribute('aria-label', 'Thời gian còn lại ' + fmtLeft(Math.ceil(Math.max(0, left))));
      for (const m of CFG.WARN_MINUTES) {
        if (st.warned.has(m) || left > m * 60) continue;
        st.warned.add(m);
        if (left > m * 60 - 20) toast(m === 1 ? 'Còn 1 phút. Bài sẽ tự động nộp khi hết giờ.' : `Còn ${m} phút làm bài.`);
      }
      if (left <= 0) autoSubmit();
    } else {
      clockEl.textContent = fmtClock(elapsedSec());
      clock.setAttribute('aria-label', 'Thời gian đã làm ' + fmtClock(elapsedSec()));
    }
  }
  const iv = setInterval(tick, 500);
  document.addEventListener('visibilitychange', () => { tick(); if (document.visibilityState === 'hidden') saveNow(); });
  window.addEventListener('focus', tick);
  window.addEventListener('pageshow', tick);

  // ---------- Tạm dừng (Practice) ----------
  function pause() {
    if (mock || st.paused || st.locked) return;
    st.elapsedMs += Date.now() - (st.runningSince || Date.now()); st.runningSince = null; st.paused = true;
    saveNow(); tick(); showPause();
  }
  function showPause() {
    const ov = el('div', { class: 'ie-pause rf-pause', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Đang tạm dừng' },
      el('div', { class: 'ie-card' }, el('p', { class: 'ie-pause-title' }, 'Đang tạm dừng'), el('p', {}, 'Đồng hồ đã dừng ở ' + fmtClock(elapsedSec()) + '.'),
        el('button', { type: 'button', class: 'btn btn-lg', onclick: () => { st.paused = false; st.runningSince = Date.now(); saveNow(); ov.remove(); tick(); } }, 'Tiếp tục làm bài')));
    layout.app.append(ov);
    ov.querySelector('button').focus();
  }
  if (pauseBtn) pauseBtn.addEventListener('click', pause);

  // ---------- Lưu nháp ----------
  let saveT = 0, warnedSave = false;
  function snapshot() {
    const sc = layout.scrollState();
    const flagged = allRows.filter((r) => st.flags[r.sourceQuestionId]).map((r) => r.fullTestQuestionNumber);
    return {
      schemaVersion: CFG.STORAGE_SCHEMA, dataVersion,
      attemptId: st.attemptId, studentId: learner.key, skill: CFG.SKILL, kind: CFG.KIND, fullTestId: ft.id, book: ft.book, test: ft.test, mode,
      startedAt: st.startedAt, deadline: st.deadline, elapsedMs: st.elapsedMs, runningSince: st.runningSince, paused: st.paused, lastSavedAt: Date.now(),
      currentPassage: layout.passage, responses: st.responses, flaggedQuestions: flagged,
      highlights: st.highlights, notes: notesOf(st.highlights, items),
      readingScrollPositions: sc.reading, questionScrollPositions: sc.questions, passageSeconds: st.passageSeconds,
      warned: [...st.warned], locked: st.locked, submissionStatus: 'in_progress',
    };
  }
  function saveNow() {
    clearTimeout(saveT); saveT = 0;
    if (!canStore || st.done) return;
    const r = store.saveDraft(learner, snapshot());
    if (!r.ok && !warnedSave) { warnedSave = true; toast(r.reason === 'quota' ? 'Bộ nhớ trình duyệt đã đầy: bài làm chưa được lưu tạm.' : 'Không lưu tạm được bài làm trên máy này.'); }
  }
  function scheduleSave() { if (!saveT) saveT = setTimeout(saveNow, 400); }
  window.addEventListener('pagehide', saveNow);
  exitLink.addEventListener('click', saveNow);
  if (!mock) setInterval(() => { if (!st.paused && !st.done) saveNow(); }, 10000);

  // Tab khác nộp / làm mới cùng đề
  const myDraftKey = `${CFG.STORAGE_PREFIX}${enc(learner.key)}:${enc(ft.id)}:draft`;
  window.addEventListener('storage', (e) => {
    if (e.key !== myDraftKey || st.done) return;
    let other = null; try { other = e.newValue ? JSON.parse(e.newValue) : null; } catch (err) { /* bỏ qua */ }
    if (!other || other.attemptId !== st.attemptId) {
      const a = store.findAttempt(learner, st.attemptId);
      st.done = true; clearInterval(iv);
      if (a) location.replace(resultHref(ft.id, a.attemptId));
      else { toast('Bài này vừa được làm mới ở một tab khác.'); setTimeout(() => location.reload(), 800); }
      return;
    }
    // Đồng bộ đáp án / đánh dấu từ tab khác (cập nhật tại chỗ)
    const refill = (obj, src) => { for (const k of Object.keys(obj)) delete obj[k]; Object.assign(obj, src || {}); };
    refill(st.responses, other.responses);
    const fl = {}; for (const n of other.flaggedQuestions || []) { const r = map.byNumber.get(n); if (r) fl[r.sourceQuestionId] = true; }
    refill(st.flags, fl);
    for (const host of qHosts.values()) {
      syncInputs(host, st.responses);
      $$('[data-flag]', host).forEach((b) => { const on = !!st.flags[b.dataset.flag]; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    }
    refresh();
  });

  // ---------- Nộp bài ----------
  submitBtn.addEventListener('click', () => confirmSubmit());
  async function confirmSubmit() {
    if (st.submitting || st.locked || st.done) return;
    const s = sheetState();
    const un = numbers.filter((n) => !s.answered.has(n));
    const fl = numbers.filter((n) => s.flagged.has(n));
    st.submitting = true;
    const v = await modal({
      title: 'XÁC NHẬN NỘP BÀI',
      body: el('div', { class: 'lf-confirm rf-confirm' },
        el('ul', { class: 'lf-confirm-nums' },
          el('li', {}, 'Đã trả lời: ', el('strong', {}, `${s.answered.size}/${numbers.length}`)),
          el('li', {}, 'Chưa trả lời: ', el('strong', {}, String(un.length))),
          el('li', {}, 'Đánh dấu: ', el('strong', {}, String(fl.length)))),
        un.length ? el('p', {}, 'Câu bỏ trống: ', el('strong', {}, un.join(', ')), '.') : el('p', {}, `Em đã trả lời đủ ${numbers.length} câu.`),
        s.partial.size ? el('p', { class: 'ie-muted' }, 'Có nhóm câu chọn hai đáp án em mới chọn một.') : null,
        fl.length ? el('p', {}, 'Câu đánh dấu: ', el('strong', {}, fl.join(', ')), '.') : null,
        el('p', {}, mock ? ['Thời gian còn lại: ', el('strong', {}, fmtLeft(remaining()))] : ['Thời gian đã làm: ', el('strong', {}, fmtClock(elapsedSec()))]),
        el('p', { class: 'ie-muted ie-small' }, 'Sau khi nộp, đáp án của lượt này được khóa lại.')),
      buttons: [
        { label: 'Tiếp tục làm bài', value: null, cls: 'btn-ghost' },
        un.length ? { label: 'Xem câu chưa làm', value: 'blank', cls: 'btn-outline' } : null,
        { label: 'Xác nhận nộp bài', value: 'ok' }].filter(Boolean),
    });
    st.submitting = false;
    if (v === 'blank') { goTo(un[0]); return; }
    if (v === 'ok') await submit(false);
  }
  function autoSubmit() {
    if (st.done || st.finishing) return;
    closeAllModals();
    submit(true);
  }
  function lock(on) {
    st.locked = on; rctx.locked = on;
    layout.app.classList.toggle('is-locked', on);
    for (const host of qHosts.values()) host.querySelectorAll('input, select, button').forEach((i) => { i.disabled = on; });
    for (const b of [submitBtn, flagBtn, pauseBtn]) if (b) b.disabled = on;
    submitBtn.textContent = on ? 'Đang chấm…' : 'Nộp bài';
  }

  async function submit(auto) {
    if (st.done || st.finishing) return;
    st.finishing = true;
    lock(true);
    const nowMs = Date.now();
    if (!mock && st.runningSince && !st.paused) { st.elapsedMs += nowMs - st.runningSince; st.runningSince = null; }
    saveNow();          // bản nháp (đã khóa) giữ bài làm phòng khi chấm lỗi
    const graded = gradeFullTest(items, st.responses, map);
    const submittedAt = new Date(mock && auto ? Math.min(nowMs, st.deadline) : nowMs).toISOString();
    const prev = store.attemptsFor(learner, ft.id).filter((a) => a.status === 'scored').length;
    const durationSeconds = Math.max(0, Math.round(mock ? (Math.min(nowMs, st.deadline) - Date.parse(st.startedAt)) / 1000 : st.elapsedMs / 1000));
    const rowsByNum = new Map(graded.rows.map((r) => [r.number, r]));
    const attempt = {
      attemptId: st.attemptId, attemptNo: prev + 1, studentId: learner.key, studentName: learner.name || '', classCode: learner.classCode || '',
      skill: CFG.SKILL, kind: CFG.KIND, fullTestId: ft.id, title: ft.title, book: ft.book, test: ft.test, mode,
      startedAt: st.startedAt, submittedAt, durationSeconds, autoSubmitted: !!auto, submitReason: auto ? 'timeout' : 'manual',
      status: graded.status, rawScore: graded.rawScore, maxScore: 40, bandScore: graded.bandScore, bandLabel: graded.bandLabel,
      accuracy: graded.status === 'scored' ? graded.accuracy : null,
      parts: graded.parts, rows: graded.rows, wrongNumbers: graded.wrongNumbers || [], blankNumbers: graded.blankNumbers || [],
      counts: graded.counts || null, problems: graded.problems,
      typeStats: (graded.typeStats || []).map((t) => ({ ...t, label: typeLabelOf(t.type) })),
      multiResults: multiResults(items, map, rowsByNum, st.responses),
      passages: items.map((it) => ({ passage: it.passage, passageId: it.passageId, sourceId: it.lesson.id, title: it.lesson.title, revision: it.lesson.revision ?? null })),
      passageSeconds: st.passageSeconds,
      responses: JSON.parse(JSON.stringify(st.responses)),
      flaggedQuestions: allRows.filter((r) => st.flags[r.sourceQuestionId]).map((r) => r.fullTestQuestionNumber),
      highlights: JSON.parse(JSON.stringify(st.highlights)), notes: notesOf(st.highlights, items),
      answerList: allRows.map((r) => st.responses[r.sourceQuestionId] || ''),
      dataVersion, schemaVersion: CFG.STORAGE_SCHEMA, submissionStatus: 'submitted',
    };
    const saved = canStore ? store.addAttempt(learner, attempt) : { ok: false, reason: 'denied' };
    st.done = true; clearInterval(iv);
    window.removeEventListener('pagehide', saveNow);
    if (saved.ok) store.clearDraft(learner, ft.id);
    if (attempt.status === 'scored') await sync.enqueue(attempt, learner);   // vào hàng đợi TRƯỚC khi chuyển trang
    for (const v of views.values()) v.destroy();
    if (saved.ok) { location.replace(resultHref(ft.id, attempt.attemptId, auto ? '&timeout=1' : '')); return; }
    try { sessionStorage.setItem(CFG.STORAGE_PREFIX + 'last', JSON.stringify(attempt)); } catch (e) { /* bỏ qua */ }
    location.replace(resultHref(ft.id, attempt.attemptId, '&tmp=1' + (auto ? '&timeout=1' : '')));
  }

  // ---------- Khởi tạo ----------
  refresh(); refreshNotes(); tick();
  if (st.locked || (mock && remaining() <= 0)) { autoSubmit(); return; }
  if (st.paused) showPause();
  saveNow();
}

/** Ghi chú cá nhân của lượt làm (để xem lại) – không gửi Google Sheets. */
function notesOf(highlights, items) {
  const out = [];
  for (const it of items) for (const h of highlights[it.passage] || []) if (h.note) {
    const para = it.lesson.paragraphs.find((x) => x.id === h.pid);
    out.push({ passage: it.passage, passageId: it.passageId, paragraphId: h.pid, startOffset: h.start, endOffset: h.end, selectedText: para ? para.text.slice(h.start, h.end) : '', color: h.color, note: h.note });
  }
  return out;
}

/** Kết quả các nhóm chọn hai (gửi kèm bản tổng hợp). */
function multiResults(items, map, rowsByNum, responses) {
  const out = [];
  for (const it of items) for (const g of it.lesson.questionGroups) {
    if (g.type !== 'choose_two') continue;
    const ns = g.questions.map((q) => map.byId.get(q.id).fullTestQuestionNumber).sort((a, b) => a - b);
    out.push({ passage: it.passage, groupId: g.id, from: ns[0], to: ns[ns.length - 1], max: ns.length,
      correct: ns.filter((n) => (rowsByNum.get(n) || {}).status === 'correct').length,
      picked: g.questions.filter((q) => isAnswered(responses[q.id])).length });
  }
  return out;
}

boot();
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
