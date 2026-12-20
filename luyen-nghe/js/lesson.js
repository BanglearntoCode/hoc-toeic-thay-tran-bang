// Trang làm bài, nộp bài, chữa bài và luyện câu sai của khóa Luyện nghe.
// - Render groups đúng thứ tự trong JSON; single_choice lưu chuỗi phương án nguyên văn; dictation/cloze lưu chuỗi người học nhập.
// - Trước khi nộp KHÔNG hiển thị đáp án, transcript hay khóa (chỉ ảnh trang sách khi requiresBookPage).
// - Chấm bằng grade(lesson, responses[, wrongIds]) của grade.mjs; luyện câu sai không ghi đè điểm toàn bài.
import * as S from './store.js?v=20261220s';
import { lessonAccess } from './config.js?v=20261220s';
import { resolveAsset } from './data.js?v=20261220s';
import { createPlayer, stopActivePlayer } from './player.js?v=20261220s';
import { el, icon, mmss, fmtDuration, fmtDate, fmtScore, pct, modal, toast, pageThumb } from './dom.js?v=20261220s';
import * as Sync from './sync.js?v=20261220s';

const pad2 = (n) => String(n).padStart(2, '0');

/** Nhãn từng mục chấm: "Câu 3" hoặc "Phần 2 · Câu 3" khi bài có nhiều phần. */
export function questionInfo(lesson) {
  const info = new Map();
  const many = lesson.groups.length > 1;
  lesson.groups.forEach((g, gi) => g.questions.forEach((q, qi) => {
    info.set(q.id, { gi, qi, group: g, q, label: (many ? `Phần ${gi + 1} · ` : '') + (g.type === 'cloze' ? `Ô ${q.number}` : `Câu ${q.number}`) });
  }));
  return info;
}

const inputAttrs = { type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next' };

/**
 * Vẽ các nhóm câu hỏi.
 * opts.mode: 'work' (nhập bài) | 'review' (chữa bài, chỉ đọc)
 * opts.only: Set id câu được làm (luyện câu sai); câu khác trong cloze hiện chỉ đọc để giữ ngữ cảnh.
 * opts.responses, opts.onInput(id, value), opts.result (khi review: {wrong:Set}), opts.answers (khi review)
 */
export function renderGroups(lesson, opts) {
  const { mode, only, responses = {}, onInput } = opts;
  const review = mode === 'review';
  const segBtn = (q, label) => (review && opts.segmentButton ? opts.segmentButton(q, label) : null);
  const segText = (q) => (review && opts.segmentText ? opts.segmentText(q) : null);
  const wrap = el('div', { class: 'ln-groups' });
  const answerOf = (id) => (lesson.answers[id] || []);
  const mark = (id) => {
    if (!review) return null;
    const ok = !opts.wrong.has(id);
    const given = String(responses[id] ?? '').trim();
    const acc = answerOf(id);
    return el('span', { class: 'ln-mark ' + (ok ? 'is-ok' : given ? 'is-bad' : 'is-blank') },
      icon(ok ? 'check' : 'x'), el('span', { class: 'ln-sr' }, ok ? 'Đúng.' : given ? 'Sai.' : 'Bỏ trống.'),
      ok ? null : el('span', {}, ' Đáp án: ', el('strong', {}, acc[0] || '')),
      acc.length > 1 ? el('span', { class: 'ln-muted ln-small' }, ' (chấp nhận: ' + acc.slice(ok ? 0 : 1).join(' · ') + ')') : null);
  };

  lesson.groups.forEach((g, gi) => {
    const qs = g.questions.filter((q) => !only || only.has(q.id) || g.type === 'cloze');
    if (only && !g.questions.some((q) => only.has(q.id))) return;
    if (!qs.length) return;
    const sec = el('section', { class: 'ln-group ln-group-' + g.type, 'aria-labelledby': `ln-g${gi}-h` },
      el('h3', { class: 'ln-group-h', id: `ln-g${gi}-h` }, lesson.groups.length > 1 ? `Phần ${gi + 1}. ` : '', g.instructionVi || ''));

    if (g.type === 'cloze' && typeof g.template === 'string') {
      const parts = g.template.split('{{blank}}');
      const p = el('p', { class: 'ln-cloze', lang: 'en' });
      parts.forEach((txt, i) => {
        p.append(document.createTextNode(txt));
        const q = g.questions[i];
        if (!q) return;
        const editable = !review && (!only || only.has(q.id));
        const label = (lesson.groups.length > 1 ? `Phần ${gi + 1}, ` : '') + `ô trống ${q.number}`;
        if (editable) {
          const inp = el('input', { ...inputAttrs, class: 'ln-blank', id: 'ln-in-' + q.id, 'data-qid': q.id, 'aria-label': label, value: responses[q.id] ?? '' });
          inp.addEventListener('input', () => onInput(q.id, inp.value));
          p.append(el('span', { class: 'ln-blank-wrap' }, el('span', { class: 'ln-blank-n', 'aria-hidden': 'true' }, q.number), inp));
        } else {
          const given = String(responses[q.id] ?? '');
          const ctx = only && !only.has(q.id);
          p.append(el('span', { class: 'ln-blank-wrap is-ro' + (ctx ? ' is-ctx' : '') },
            el('span', { class: 'ln-blank-n', 'aria-hidden': 'true' }, q.number),
            el('span', { class: 'ln-blank-val', 'aria-label': label + ': ' + (given || 'bỏ trống') }, given || '—'),
            review && (!only || only.has(q.id)) ? mark(q.id) : null,
            review && (!only || only.has(q.id)) ? segBtn(q, label) : null));
        }
      });
      sec.append(p);
      if (review) {
        // Trích đoạn lời nghe (nếu dữ liệu có) cho các ô của đoạn văn, mỗi đoạn một lần, theo thứ tự ô
        const seen = new Set(), texts = [];
        for (const q of g.questions) {
          if (only && !only.has(q.id)) continue;
          const t = opts.segmentOf && opts.segmentOf(q);
          if (t && t.text && !seen.has(t.id)) { seen.add(t.id); texts.push(t.text); }
        }
        if (texts.length) sec.append(el('div', { class: 'ln-seg-texts' }, el('p', { class: 'ln-muted ln-small' }, 'Trích đoạn lời nghe:'), texts.map((t) => el('p', { class: 'ln-seg-text', lang: 'en' }, t))));
      }
    } else if (g.type === 'single_choice') {
      for (const q of qs) {
        const name = 'ln-r-' + q.id;
        const fs = el('fieldset', { class: 'ln-choice', 'data-qid': q.id },
          el('legend', {}, (lesson.groups.length > 1 ? `Phần ${gi + 1} · ` : '') + `Câu ${q.number}`));
        const opts2 = el('div', { class: 'ln-opts' });
        q.options.forEach((o, k) => {
          const id = name + '-' + k;
          const checked = String(responses[q.id] ?? '') === o;
          const inp = el('input', { type: 'radio', name, id, value: o, checked, disabled: review });
          if (!review) inp.addEventListener('change', () => { if (inp.checked) onInput(q.id, o); });
          const isKey = review && answerOf(q.id).includes(o);
          opts2.append(el('label', { for: id, class: 'ln-opt' + (review && checked ? (isKey ? ' is-ok' : ' is-bad') : '') + (isKey ? ' is-key' : '') }, inp, el('span', { lang: 'en' }, o)));
        });
        fs.append(opts2);
        if (review) fs.append(el('div', { class: 'ln-review-row' }, mark(q.id), segBtn(q, (lesson.groups.length > 1 ? `Phần ${gi + 1}, ` : '') + `câu ${q.number}`)), segText(q));
        sec.append(fs);
      }
    } else {
      // dictation (và dự phòng cho dạng chưa biết): ô nhập theo thứ tự, giữ nguyên số 0 đầu
      const ol = el('ol', { class: 'ln-dict' });
      for (const q of qs) {
        const id = 'ln-in-' + q.id;
        const label = (lesson.groups.length > 1 ? `Phần ${gi + 1} · ` : '') + `Câu ${q.number}`;
        ol.append(el('li', { class: 'ln-dict-row' },
          el('label', { for: id, class: 'ln-dict-n' }, label),
          review
            ? el('span', { class: 'ln-dict-val', id }, String(responses[q.id] ?? '') || '—')
            : (() => {
              // Câu dictation có options (ví dụ Unit 2 Names đọc theo cột): vẫn là ô nhập chữ, các phương án hiện làm gợi ý + datalist.
              const hasOpts = (q.options || []).length > 0;
              const inp = el('input', { ...inputAttrs, class: 'ln-input ln-dict-in', id, 'data-qid': q.id, value: responses[q.id] ?? '', list: hasOpts ? id + '-dl' : null, 'aria-describedby': hasOpts ? id + '-hint' : null });
              inp.addEventListener('input', () => onInput(q.id, inp.value));
              return hasOpts ? [inp, el('datalist', { id: id + '-dl' }, q.options.map((o) => el('option', { value: o }))),
                el('span', { class: 'ln-dict-hint ln-small ln-muted', id: id + '-hint', lang: 'en' }, q.options.join(' · '))] : inp;
            })(),
          mark(q.id), segBtn(q, label), segText(q)));
      }
      sec.append(ol);
    }
    wrap.append(sec);
  });
  return wrap;
}

function pagesBlock(course, list, title) {
  if (!list || !list.length) return null;
  return el('div', { class: 'ln-pages' }, el('h3', { class: 'ln-h3' }, title),
    el('div', { class: 'ln-pages-grid' }, list.map((rel) => pageThumb(resolveAsset(course, rel), title + ' · trang ' + (rel.match(/(\d+)\.\w+$/) || [, rel])[1]))));
}

function lessonHeader(ctx, extra) {
  const { entry, level } = ctx;
  const { meta, unit, topic } = entry;
  const acc = lessonAccess(meta);
  return el('div', { class: 'ln-card ln-lesson-head' },
    el('nav', { class: 'ln-crumbs', 'aria-label': 'Đường dẫn' },
      el('a', { href: '#/' }, 'Luyện nghe'), ' / ', el('a', { href: `#/${level.id}` }, level.title), ' / ',
      el('a', { href: `#/${level.id}?unit=${encodeURIComponent(unit.id)}` }, 'Unit ' + pad2(unit.number))),
    el('p', { class: 'ln-eyebrow' }, 'Unit ', pad2(unit.number), ' · ', topic ? topic.title : '', topic && topic.titleVi ? ' (' + topic.titleVi + ')' : ''),
    el('h1', { class: 'ln-h1' }, meta.titleVi),
    el('ul', { class: 'ln-meta' },
      el('li', {}, 'Activity ', meta.activity),
      el('li', {}, meta.itemCount, ' câu'),
      el('li', {}, mmss(meta.durationSec)),
      (acc.badges || []).map((b) => el('li', {}, el('span', { class: 'ln-badge ' + b.cls }, b.text))),
      acc.label ? el('li', {}, el('span', { class: 'ln-badge is-locked' }, acc.label)) : null),
    extra || null);
}

/** Lịch sử của version dữ liệu cũ (V1): CHỈ XEM, không nạp đáp án cũ vào đề hiện tại. */
function legacyBlock(ctx) {
  const list = S.legacyHistories(ctx.version, ctx.profile.id, ctx.lesson.id);
  if (!list.length) return null;
  return el('details', { class: 'ln-card ln-legacy' },
    el('summary', {}, 'Lịch sử bản cũ (chỉ xem): ', list.map((x) => `V${x.version} · ${x.history.length} lần nộp`).join(' · ')),
    el('p', { class: 'ln-muted ln-small' }, 'Đề và đáp án đã được cập nhật lên bản ' + ctx.version + '. Điểm bản cũ giữ lại để em xem, không chuyển sang đề mới và không tính vào tiến độ hiện tại.'),
    list.map((x) => el('div', { class: 'ln-table-wrap' }, el('table', { class: 'ln-table' },
      el('caption', { class: 'ln-small' }, 'Bản ' + x.version),
      el('thead', {}, el('tr', {}, ['Thời gian', 'Kiểu', 'Đúng', 'Điểm'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, x.history.slice().reverse().map((a) => el('tr', {},
        el('td', {}, fmtDate(a.submittedAt)), el('td', {}, a.mode === 'wrong' ? 'Luyện sai' : 'Cả bài'),
        el('td', {}, `${a.correct}/${a.total}`), el('td', {}, fmtScore(a.score)))))))));
}

/** Trang khóa: bài chưa mở luyện / thiếu audio. */
export function renderLocked(ctx) {
  const acc = lessonAccess(ctx.entry.meta);
  return el('div', {}, lessonHeader(ctx),
    el('div', { class: 'ln-card ln-locked' }, icon('lock'), el('div', {}, el('p', { class: 'ln-strong' }, 'Bài tạm khóa'), el('p', {}, acc.note),
      el('p', { class: 'ln-muted ln-small' }, 'Bài này không tính vào tiến độ.'))),
    el('div', { class: 'ln-actions' }, el('a', { class: 'btn btn-outline', href: `#/${ctx.level.id}?unit=${encodeURIComponent(ctx.entry.unit.id)}` }, icon('back'), ' Về Unit')));
}

/**
 * Trang làm bài. mode: 'full' | 'wrong'.
 * ctx: { course, level, entry, lesson, profile, version, grade, nextId, go(hash) }
 */
export function renderWork(ctx, mode = 'full') {
  const { course, level, entry, lesson, profile, version } = ctx;
  const sid = profile.id;
  const draftId = mode === 'wrong' ? lesson.id + ':wrong' : lesson.id;
  const hist = S.history(version, sid, lesson.id);
  const info = questionInfo(lesson);

  let only = null, baseResponses = {};
  if (mode === 'wrong') {
    const last = hist[hist.length - 1];
    if (!last || !last.wrongIds || !last.wrongIds.length) { ctx.go(`#/${level.id}/bai/${lesson.id}`); return el('div'); }
    only = new Set(last.wrongIds.filter((id) => info.has(id)));
    baseResponses = last.responses || {};
  }

  const saved = S.readDraft(version, sid, draftId);
  const fresh = !saved || (mode === 'wrong' && saved.sourceId !== (hist[hist.length - 1] || {}).submissionId);
  const draft = fresh ? { responses: {}, audioTime: 0, playCount: 0, elapsed: 0, startedAt: new Date().toISOString() } : saved;
  if (mode === 'wrong') draft.sourceId = (hist[hist.length - 1] || {}).submissionId;
  const responses = draft.responses || (draft.responses = {});
  let submitting = false, dirty = false, saveTimer = 0, disposed = false, player = null;
  let visibleSince = document.hidden ? 0 : Date.now();

  const elapsedNow = () => (draft.elapsed || 0) + (visibleSince ? (Date.now() - visibleSince) / 1000 : 0);
  const persist = () => {
    clearTimeout(saveTimer);
    const st = player ? player.state() : null;
    if (st) { draft.audioTime = st.currentTime; draft.playCount = st.playCount; }
    const r = S.saveDraft(version, sid, draftId, { ...draft, elapsed: elapsedNow() });
    saveNote.textContent = r.ok ? 'Đã tự lưu nháp ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Không lưu được nháp trên máy này (bộ nhớ đầy hoặc bị chặn).';
    dirty = false;
  };
  const schedule = () => { if (disposed || submitting) return; dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(persist, 400); };
  const onVis = () => { if (document.hidden) { if (visibleSince) draft.elapsed = (draft.elapsed || 0) + (Date.now() - visibleSince) / 1000; visibleSince = 0; persist(); } else visibleSince = Date.now(); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pagehide', persist);

  const saveNote = el('p', { class: 'ln-save-note ln-muted ln-small', role: 'status' });
  const acc = lessonAccess(entry.meta);
  const root = el('div', { class: 'ln-work' });
  const notes = [];
  // Nhãn giọng máy hiện TRƯỚC khi nghe; reviewNoteVi KHÔNG hiện trước khi nộp (có thể lộ đáp án).
  if (acc.synthetic) notes.push(el('p', { class: 'ln-alert ln-alert-warn ln-synth-note' }, el('strong', {}, 'Giọng máy • Bài bổ sung. '), acc.note));
  else if (acc.note) notes.push(el('p', { class: 'ln-alert ln-alert-info' }, acc.note));
  if (!fresh && Object.keys(responses).length) {
    notes.push(el('p', { class: 'ln-alert ln-alert-ok' }, 'Đã khôi phục bài làm dở' + (saved.updatedAt ? ' lúc ' + fmtDate(saved.updatedAt) : '') + (draft.audioTime > 1 ? ', audio tiếp từ ' + mmss(draft.audioTime) : '') + '. ',
      el('button', { type: 'button', class: 'ln-linkbtn', onclick: () => { S.clearDraft(version, sid, draftId); ctx.go(location.hash, true); } }, 'Xóa và làm lại từ đầu')));
  }
  if (mode === 'wrong') notes.push(el('p', { class: 'ln-alert ln-alert-info' }, `Luyện lại ${only.size} mục sai của lần nộp gần nhất. Kết quả lần này lưu riêng, không thay đổi điểm toàn bài.`));
  const topicId = entry.topic && entry.topic.id;
  const vs = topicId ? S.vocabState(version, sid, topicId) : null;
  const vocabLink = topicId && mode === 'full' ? el('p', { class: 'ln-vocab-link' }, icon('book'), ' ',
    el('a', { href: `#/${level.id}/tu-vung/${encodeURIComponent(topicId)}?bai=${encodeURIComponent(lesson.id)}` }, 'Học từ trước: ' + entry.topic.title),
    vs && vs.hard.length ? el('span', { class: 'ln-muted ln-small' }, ` · ${vs.hard.length} từ khó đã lưu`) : null) : null;

  root.append(lessonHeader(ctx, vocabLink), ...notes);
  if (mode === 'full') { const lg = legacyBlock(ctx); if (lg) root.append(lg); }

  if (lesson.requiresBookPage) {
    root.append(el('div', { class: 'ln-card' }, pagesBlock(course, lesson.bookPages, 'Trang sách để đối chiếu'),
      el('p', { class: 'ln-muted ln-small' }, 'Bài này cần nhìn trang sách (biển hiệu, hình) trong khi nghe. Bấm vào ảnh để phóng to.')));
  }

  const form = el('form', { class: 'ln-card ln-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(); } });
  const initial = mode === 'wrong' ? { ...baseResponses, ...Object.fromEntries([...only].map((id) => [id, responses[id] ?? ''])) } : responses;
  form.append(renderGroups(lesson, { mode: 'work', only, responses: initial, onInput: (id, v) => { responses[id] = v; schedule(); } }));
  const submitBtn = el('button', { type: 'submit', class: 'btn btn-lg' }, mode === 'wrong' ? 'Nộp phần luyện câu sai' : 'Nộp bài');
  form.append(el('div', { class: 'ln-submit-row' }, submitBtn, saveNote));
  root.append(form);

  player = createPlayer({
    src: resolveAsset(course, lesson.audio), title: lesson.titleVi, durationHint: lesson.durationSec,
    startTime: draft.audioTime, playCount: draft.playCount,
    onChange: (st) => { draft.audioTime = st.currentTime; draft.playCount = st.playCount; schedule(); },
  });
  root.append(player.el);
  root.classList.add('has-player');

  async function submit() {
    if (submitting) return;
    const ids = mode === 'wrong' ? [...only] : lesson.groups.flatMap((g) => g.questions.map((q) => q.id));
    const blanks = ids.filter((id) => !String(responses[id] ?? '').trim());
    if (blanks.length) {
      const list = el('p', { class: 'ln-small' }, blanks.slice(0, 12).map((id) => info.get(id).label).join(', ') + (blanks.length > 12 ? '…' : ''));
      const v = await modal({ title: 'Còn mục bỏ trống', body: el('div', {}, el('p', {}, `Em còn ${blanks.length}/${ids.length} mục chưa trả lời. Mục bỏ trống tính là sai.`), list),
        buttons: [{ label: 'Vẫn nộp bài', value: 'ok' }, { label: 'Làm tiếp', value: null, cls: 'btn-ghost' }] });
      if (v !== 'ok') { const first = form.querySelector(`[data-qid="${CSS.escape(blanks[0])}"]`); if (first) (first.matches('input') ? first : first.querySelector('input')).focus(); return; }
    }
    if (submitting) return;
    submitting = true; submitBtn.disabled = true; submitBtn.textContent = 'Đang chấm…';
    try {
      await S.withLock('submit:' + lesson.id, async () => {
        const clean = {};
        for (const id of ids) clean[id] = String(responses[id] ?? '');
        const r = mode === 'wrong' ? ctx.grade(lesson, clean, ids) : ctx.grade(lesson, clean);
        const st = player.state();
        const fullCount = hist.filter((a) => a.mode === 'full').length;
        const attempt = {
          submissionId: S.uid('ln-'), submittedAt: new Date().toISOString(), mode,
          attemptNo: mode === 'full' ? fullCount + 1 : hist.filter((a) => a.mode === 'wrong').length + 1,
          name: profile.name, classCode: profile.classCode,
          level: level.id, unitId: entry.unit.id, lessonId: lesson.id, version, mappingStatus: lesson.mappingStatus,
          correct: r.correct, total: r.total, score: r.score, wrongIds: r.wrong,
          blankIds: ids.filter((id) => !clean[id].trim()),
          responses: mode === 'wrong' ? { ...baseResponses, ...clean } : clean, scoredIds: ids,
          durationSec: Math.round(elapsedNow()), playCount: st.playCount,
        };
        const w = S.addAttempt(version, sid, lesson.id, attempt);
        if (!w.ok) toast('Không lưu được lịch sử trên máy này, nhưng em vẫn xem được kết quả.');
        // Ghi hàng đợi gửi kết quả (nếu đã bật) TRƯỚC khi chuyển sang trang kết quả; gửi/thử lại chạy nền.
        await Sync.enqueue(attempt, { lesson, meta: entry.meta, unit: entry.unit });
        S.clearDraft(version, sid, draftId);
        dirty = false; clearTimeout(saveTimer);
        ctx.afterSubmit = true;
        ctx.go(`#/${level.id}/bai/${lesson.id}/ket-qua`);
      });
    } catch (e) {
      submitting = false; submitBtn.disabled = false; submitBtn.textContent = 'Nộp bài';
      toast('Chưa chấm được: ' + e.message);
    }
  }

  root.dispose = () => {
    if (!submitting) persist();
    disposed = true; clearTimeout(saveTimer);
    if (ctx.afterSubmit) S.clearDraft(version, sid, draftId);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pagehide', persist);
    player.destroy();
  };
  return root;
}

/** Trang kết quả của lần nộp gần nhất + chữa bài + lịch sử. */
export function renderResult(ctx) {
  const { course, level, entry, lesson, profile, version } = ctx;
  const hist = S.history(version, profile.id, lesson.id);
  const a = hist[hist.length - 1];
  if (!a) { ctx.go(`#/${level.id}/bai/${lesson.id}`); return el('div'); }
  const info = questionInfo(lesson);
  const sum = S.summary(hist);
  const scored = new Set(a.scoredIds || lesson.groups.flatMap((g) => g.questions.map((q) => q.id)));
  const wrong = new Set(a.wrongIds);
  const blanks = (a.blankIds || []);
  const wrongNotBlank = a.wrongIds.filter((id) => !blanks.includes(id));
  const root = el('div', { class: 'ln-result' });
  const labelList = (ids) => ids.length ? ids.map((id) => (info.get(id) || { label: id }).label).join(', ') : 'Không có';

  const syncP = el('p', { class: 'ln-muted ln-small ln-sync', role: 'status' });
  const paintSync = () => {
    const st = Sync.syncState(a.submissionId, entry.meta);
    syncP.replaceChildren(Sync.syncLabel(st), st.state === 'failed' || st.state === 'error'
      ? el('button', { type: 'button', class: 'ln-linkbtn', onclick: () => Sync.retryNow(a.submissionId) }, ' Gửi lại') : '');
  };
  paintSync();
  const off = Sync.onSync((id) => { if (id === a.submissionId) paintSync(); });

  root.append(lessonHeader(ctx),
    el('section', { class: 'ln-card ln-scorecard', 'aria-labelledby': 'ln-score-h' },
      el('h2', { id: 'ln-score-h', class: 'ln-h2' }, a.mode === 'wrong' ? 'Kết quả luyện câu sai' : 'Kết quả bài làm'),
      el('div', { class: 'ln-score-grid' },
        el('div', { class: 'ln-score-big' }, el('span', { class: 'ln-score-num' }, fmtScore(a.score)), el('span', { class: 'ln-score-of' }, '/10')),
        el('dl', { class: 'ln-score-dl' },
          el('div', {}, el('dt', {}, 'Đúng'), el('dd', {}, `${a.correct}/${a.total}`)),
          el('div', {}, el('dt', {}, 'Tỷ lệ'), el('dd', {}, pct(a.correct, a.total).toLocaleString('vi-VN') + '%')),
          el('div', {}, el('dt', {}, 'Thời gian'), el('dd', {}, fmtDuration(a.durationSec))),
          el('div', {}, el('dt', {}, 'Lượt nghe'), el('dd', {}, a.playCount)))),
      el('p', {}, el('strong', {}, `Bỏ trống (${blanks.length}): `), labelList(blanks)),
      el('p', {}, el('strong', {}, `Sai (${wrongNotBlank.length}): `), labelList(wrongNotBlank)),
      a.mode === 'wrong' ? el('p', { class: 'ln-muted ln-small' }, 'Lần luyện câu sai chỉ chấm các mục đã sai, không thay đổi điểm toàn bài.') : null,
      el('p', { class: 'ln-muted ln-small' }, lessonAccess(entry.meta).official ? 'Bài đã được giáo viên duyệt cho chấm chính thức.' : 'Bài luyện tập: đề và audio được đối chiếu tự động bằng máy, chưa được giáo viên duyệt cho thi; điểm dùng để tự luyện và để giáo viên theo dõi, không phải điểm thi.'),
      syncP,
      el('div', { class: 'ln-actions' },
        el('a', { class: 'btn', href: `#/${level.id}/bai/${lesson.id}`, onclick: () => S.clearDraft(version, profile.id, lesson.id) }, icon('retry'), ' Làm lại cả bài'),
        a.wrongIds.length ? el('a', { class: 'btn btn-outline', href: `#/${level.id}/bai/${lesson.id}/luyen-sai` }, 'Chỉ luyện câu sai (' + a.wrongIds.length + ')') : null,
        ctx.nextId ? el('a', { class: 'btn btn-outline', href: `#/${level.id}/bai/${ctx.nextId}` }, 'Bài kế tiếp ', icon('arrow')) : null,
        el('a', { class: 'btn btn-ghost', href: `#/${level.id}?unit=${encodeURIComponent(entry.unit.id)}` }, icon('back'), ' Về Unit'))));

  // Nghe lại đoạn: question.segmentId → lesson.segments[].id (nhiều câu có thể chung một đoạn, không giả định 1-1).
  const segById = new Map((lesson.segments || []).map((sg) => [sg.id, sg]));
  const segmentOf = (q) => (q && q.segmentId && segById.get(q.segmentId)) || null;
  const player = createPlayer({ src: resolveAsset(course, lesson.audio), title: lesson.titleVi, durationHint: lesson.durationSec });
  let activeSegBtn = null;
  const resetSegBtn = (b) => { if (!b) return; b.setAttribute('aria-pressed', 'false'); b.classList.remove('is-playing'); b.lastChild.textContent = 'Nghe lại đoạn này'; };
  const segmentButton = (q, label) => {
    const sg = segmentOf(q);
    if (!sg || !(Number(sg.end) > Number(sg.start))) return null;
    const b = el('button', { type: 'button', class: 'ln-segbtn', 'aria-pressed': 'false', 'data-seg': sg.id,
      'aria-label': `Nghe lại đoạn này (${label}, ${mmss(sg.start)}–${mmss(sg.end)})`, title: `${mmss(sg.start)}–${mmss(sg.end)} (mốc ước lượng)` },
      icon('headphones'), el('span', {}, 'Nghe lại đoạn này'));
    b.addEventListener('click', () => {
      if (activeSegBtn === b) { player.cancelSegment(); player.pause(); return; }
      const prev = activeSegBtn; activeSegBtn = null; resetSegBtn(prev);
      player.cancelSegment();
      activeSegBtn = b; b.setAttribute('aria-pressed', 'true'); b.classList.add('is-playing'); b.lastChild.textContent = 'Đang phát… (bấm để dừng)';
      player.playSegment(sg.start, sg.end, () => { if (activeSegBtn === b) { activeSegBtn = null; resetSegBtn(b); } });
    });
    return b;
  };
  const segmentText = (q) => { const sg = segmentOf(q); return sg && sg.text ? el('p', { class: 'ln-seg-text', lang: 'en' }, el('span', { class: 'ln-muted ln-small' }, 'Trích đoạn: '), sg.text) : null; };

  // Chữa bài: đáp án từng ô cạnh bài làm
  const onlyScored = a.mode === 'wrong' ? scored : null;
  root.append(el('section', { class: 'ln-card', 'aria-labelledby': 'ln-review-h' },
    el('h2', { id: 'ln-review-h', class: 'ln-h2' }, 'Chữa bài'),
    el('p', { class: 'ln-muted ln-small' }, 'Đáp án tương tác lấy từ dữ liệu answers của bài (có thể gồm cả các cách viết được chấp nhận). Nút “Nghe lại đoạn này” phát đoạn audio chứa câu đó rồi tự dừng; mốc thời gian là ước lượng, có thể nghe lẫn sang câu bên cạnh.'),
    lesson.reviewNoteVi ? el('p', { class: 'ln-alert ln-alert-info ln-review-note' }, el('strong', {}, 'Ghi chú bài: '), lesson.reviewNoteVi) : null,
    renderGroups(lesson, { mode: 'review', only: onlyScored, responses: a.responses || {}, wrong, segmentButton, segmentText, segmentOf })));

  // Nghe lại: player + lặp A–B tự chọn
  root.append(el('section', { class: 'ln-card' }, el('h2', { class: 'ln-h2' }, 'Nghe lại'),
    el('p', { class: 'ln-muted ln-small' }, 'Dùng nút A và B trên thanh audio để tự chọn đoạn cần nghe nhắc lại, hoặc bấm “Nghe lại đoạn này” cạnh từng câu ở phần chữa bài.')));
  root.append(player.el); root.classList.add('has-player');

  root.append(el('section', { class: 'ln-card', 'aria-labelledby': 'ln-pages-h' },
    el('h2', { id: 'ln-pages-h', class: 'ln-h2' }, 'Transcript, khóa in và trang sách'),
    el('p', { class: 'ln-muted ln-small' }, 'Khóa in (answer key) là đáp án của bài gốc trong sách; bài trên web có thể đã rút gọn, đổi dạng hoặc sửa theo audio, nên điểm được chấm theo đáp án tương tác ở trên. Ảnh nguyên trang có thể có thêm nội dung không có trong audio. Bấm vào ảnh để phóng to.'),
    pagesBlock(course, lesson.transcriptPages, 'Transcript'),
    pagesBlock(course, lesson.keyPages, 'Khóa in'),
    pagesBlock(course, lesson.bookPages, 'Trang sách')));

  // Lịch sử
  const full = hist.filter((x) => x.mode === 'full');
  root.append(el('section', { class: 'ln-card', 'aria-labelledby': 'ln-hist-h' },
    el('h2', { id: 'ln-hist-h', class: 'ln-h2' }, 'Lịch sử'),
    sum.count ? el('ul', { class: 'ln-meta' },
      el('li', {}, 'Lần đầu: ', el('strong', {}, fmtScore(sum.first.score))),
      el('li', {}, 'Cao nhất: ', el('strong', {}, fmtScore(sum.best.score))),
      el('li', {}, 'Gần nhất: ', el('strong', {}, fmtScore(sum.last.score))),
      el('li', {}, `${full.length} lần làm cả bài · ${sum.retries} lần luyện câu sai`)) : el('p', { class: 'ln-muted' }, 'Chưa có lần làm cả bài.'),
    el('div', { class: 'ln-table-wrap' }, el('table', { class: 'ln-table' },
      el('thead', {}, el('tr', {}, ['Thời gian', 'Kiểu', 'Đúng', 'Điểm', 'Lượt nghe'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, hist.slice().reverse().map((x) => el('tr', {},
        el('td', {}, fmtDate(x.submittedAt)), el('td', {}, x.mode === 'full' ? 'Cả bài #' + x.attemptNo : 'Luyện sai'),
        el('td', {}, `${x.correct}/${x.total}`), el('td', {}, fmtScore(x.score)), el('td', {}, x.playCount))))))));

  const lg = legacyBlock(ctx); if (lg) root.append(lg);
  root.dispose = () => { off(); player.destroy(); };
  return root;
}

export { stopActivePlayer };
