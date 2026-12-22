// Trang làm bài, nộp bài, chữa bài và luyện câu sai của khóa Luyện nghe.
// - Render groups đúng thứ tự trong JSON; single_choice lưu chuỗi phương án nguyên văn; dictation/cloze lưu chuỗi người học nhập.
// - Trước khi nộp KHÔNG hiển thị đáp án, transcript hay khóa (chỉ ảnh trang sách khi requiresBookPage).
// - Chấm bằng grade(lesson, responses[, wrongIds]) của grade.mjs; luyện câu sai không ghi đè điểm toàn bài.
import * as S from './store.js?v=20261220u';
import { lessonAccess } from './config.js?v=20261220u';
import { resolveAsset } from './data.js?v=20261220u';
import { createPlayer, stopActivePlayer } from './player.js?v=20261222q';
import { el, icon, mmss, fmtDuration, fmtDate, fmtScore, pct, modal, toast, pageThumb } from './dom.js?v=20261222r';
import * as Sync from './sync.js?v=20261220u';

/** Độ tin cậy của mốc: chỉ audio dựng bằng giọng máy có mốc chính xác, còn lại là mốc máy tìm (chưa ai nghe duyệt). */
const markOf = (sg) => (sg.verified === true ? 'mốc đã xác minh' : sg.method === 'synthesis' ? 'mốc chính xác theo audio dựng sẵn' : 'mốc ước lượng');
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

/** Đầu trang gọn khi làm bài và chữa bài: đường về Unit, tên bài, nhãn audio, rồi các nút của trang. */
function compactHead({ entry, level, lesson }, ...tools) {
  const { meta, unit } = entry;
  return el('header', { class: 'ln-whead' },
    el('a', { class: 'ln-whead-back', href: `#/${level.id}?unit=${encodeURIComponent(unit.id)}`, 'aria-label': 'Về Unit ' + pad2(unit.number) }, icon('back')),
    el('div', { class: 'ln-whead-main' },
      el('p', { class: 'ln-whead-sub' }, `${lesson.level || level.title} · Unit ${pad2(unit.number)} · Activity ${meta.activity}`, (lessonAccess(meta).badges || []).map((b) => [' ', el('span', { class: 'ln-badge ' + b.cls }, b.text)])),
      el('h1', { class: 'ln-whead-h' }, meta.titleVi)),
    tools);
}
const helpButton = (title, lines) => el('button', { type: 'button', class: 'ln-hbtn', 'aria-label': 'Trợ giúp', title: 'Trợ giúp', onclick: () => modal({ title, body: el('ul', { class: 'ln-help' }, lines.filter(Boolean).map((t) => el('li', {}, t))) }) }, '?');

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
    saveNote.classList.toggle('is-error', !r.ok);
    saveNote.textContent = r.ok ? 'Đã tự lưu nháp ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Không lưu được nháp trên máy này (bộ nhớ đầy hoặc bị chặn).';
    dirty = false;
  };
  const schedule = () => { if (disposed || submitting) return; dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(persist, 400); };
  const onVis = () => { if (document.hidden) { if (visibleSince) draft.elapsed = (draft.elapsed || 0) + (Date.now() - visibleSince) / 1000; visibleSince = 0; persist(); } else visibleSince = Date.now(); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pagehide', persist);

  const saveNote = el('p', { class: 'ln-save-note ln-muted ln-small', role: 'status' });
  const acc = lessonAccess(entry.meta);
  const root = el('div', { class: 'ln-work ln-wide' });
  const notes = [];
  // Nhãn giọng máy nằm trên đầu trang (hiện TRƯỚC khi nghe), giải thích trong Trợ giúp; reviewNoteVi KHÔNG hiện trước khi nộp (có thể lộ đáp án).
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

  const ids = mode === 'wrong' ? [...only] : lesson.groups.flatMap((g) => g.questions.map((q) => q.id));
  const submitBtn = el('button', { type: 'submit', form: 'ln-form', class: 'btn' }, 'Nộp bài');
  const doneNote = el('span', { class: 'ln-done' });
  if (mode === 'full' && window.LMS && window.LMS.on) window.LMS.track(lesson.id, ids.length, () => ids.filter((id) => String(responses[id] || '').trim()).length);
  // Bảng số câu: cột phải trên máy tính, đóng mở trên điện thoại.
  const jump = (id) => { const t = form.querySelector(`[data-qid="${CSS.escape(id)}"]`); const f = t && (t.matches('input') ? t : t.querySelector('input:checked') || t.querySelector('input')); if (!f) return; toggleNav(false); f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'center' }); };
  const navBtns = new Map(ids.map((id) => [id, el('button', { type: 'button', class: 'rn-n', onclick: () => jump(id) }, String(info.get(id).q.number))]));
  const nav = el('aside', { class: 'ln-card ln-nav', id: 'ln-nav', 'aria-label': 'Bảng số câu' },
    lesson.groups.map((g, gi) => { const own = g.questions.filter((q) => navBtns.has(q.id)); return own.length ? [lesson.groups.length > 1 ? el('p', { class: 'ln-nav-h' }, 'Phần ' + (gi + 1)) : null, el('div', { class: 'rn-grid' }, own.map((q) => navBtns.get(q.id)))] : null; }));
  const navToggle = el('button', { type: 'button', class: 'ln-hbtn ln-nav-toggle', 'aria-expanded': 'false', 'aria-controls': 'ln-nav', onclick: () => toggleNav(!root.classList.contains('is-nav')) }, 'Bảng câu');
  const toggleNav = (on) => { root.classList.toggle('is-nav', on); navToggle.setAttribute('aria-expanded', String(on)); };
  const paintDone = () => {
    let n = 0;
    for (const [id, b] of navBtns) { const has = !!String(responses[id] ?? '').trim(); n += has; b.classList.toggle('is-done', has); b.setAttribute('aria-label', info.get(id).label + (has ? ', đã làm' : ', chưa làm')); }
    doneNote.replaceChildren(el('span', { class: 'ln-done-t' }, 'Đã làm '), `${n}/${ids.length}`);
  };
  root.append(el('div', { class: 'ln-wtop' }, compactHead(ctx, doneNote, navToggle,
    helpButton('Cách làm bài', ['Bấm nút phát để nghe. Em được nghe lại, tua 5 giây và đổi tốc độ.', 'Bấm "Lặp A–B" nếu muốn nghe lặp một đoạn: đặt điểm A, nghe tiếp rồi đặt điểm B.', 'Khi gõ, bấm Enter để sang ô tiếp theo.', 'Bài làm tự lưu trên máy này. Em có thể đóng trang rồi quay lại làm tiếp.', acc.note]),
    submitBtn), saveNote), vocabLink || '', ...notes);

  if (lesson.requiresBookPage) {
    root.append(el('div', { class: 'ln-card' }, pagesBlock(course, lesson.bookPages, 'Trang sách để đối chiếu'),
      el('p', { class: 'ln-muted ln-small' }, 'Bài này cần nhìn trang sách (biển hiệu, hình) trong khi nghe. Bấm vào ảnh để phóng to.')));
  }

  const form = el('form', { class: 'ln-card ln-form', id: 'ln-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(); } });
  const initial = mode === 'wrong' ? { ...baseResponses, ...Object.fromEntries([...only].map((id) => [id, responses[id] ?? ''])) } : responses;
  form.append(renderGroups(lesson, { mode: 'work', only, responses: initial, onInput: (id, v) => { responses[id] = v; paintDone(); schedule(); } }));
  // Enter trong ô nhập: sang ô kế tiếp (đúng nhãn "tiếp" của bàn phím), ô cuối thì tới nút Nộp bài.
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !e.target.matches('input[type="text"]')) return;
    e.preventDefault();
    const all = [...form.querySelectorAll('input[type="text"]')], nx = all[all.indexOf(e.target) + 1];
    (nx || submitBtn).focus();
  });
  root.append(el('div', { class: 'ln-wgrid' }, form, nav));
  paintDone();
  if (mode === 'full') { const lg = legacyBlock(ctx); if (lg) root.append(lg); }

  player = createPlayer({
    src: resolveAsset(course, lesson.audio), title: lesson.titleVi, durationHint: lesson.durationSec,
    startTime: draft.audioTime, playCount: draft.playCount,
    onChange: (st) => { draft.audioTime = st.currentTime; draft.playCount = st.playCount; schedule(); },
  });
  root.append(player.el);
  root.classList.add('has-player');

  async function submit() {
    if (submitting) return;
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
        const lmsId = draft.lmsId || (draft.lmsId = S.uid('ln-'));
        if (window.LMS && window.LMS.on && mode === 'full') {   // [LMS] máy chủ nhận bài rồi mới mở đáp án
          persist();
          const res = await window.LMS.submit(lesson.id, { clientId: lmsId, answers: clean, seconds: elapsedNow() });
          if (!res.released) { S.clearDraft(version, sid, draftId); dirty = false; clearTimeout(saveTimer); ctx.afterSubmit = true; return window.LMS.submitted(res); }
          await window.LMS.reload(lesson, resolveAsset(course, entry.meta.file));
        }
        const r = mode === 'wrong' ? ctx.grade(lesson, clean, ids) : ctx.grade(lesson, clean);
        const st = player.state();
        const fullCount = hist.filter((a) => a.mode === 'full').length;
        const attempt = {
          submissionId: lmsId, submittedAt: new Date().toISOString(), mode,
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
  const latest = hist[hist.length - 1];
  const a = (ctx.view && hist.find((x) => x.submissionId === ctx.view)) || latest;
  if (!a) { ctx.go(`#/${level.id}/bai/${lesson.id}`); return el('div'); }
  const info = questionInfo(lesson);
  const sum = S.summary(hist);
  const scored = new Set(a.scoredIds || lesson.groups.flatMap((g) => g.questions.map((q) => q.id)));
  const wrong = new Set(a.wrongIds);
  const blanks = new Set(a.blankIds || []);
  const root = el('div', { class: 'ln-result ln-wide' });
  const syncP = el('p', { class: 'ln-muted ln-small ln-sync', role: 'status' });
  const paintSync = () => {
    const st = Sync.syncState(a.submissionId, entry.meta);
    syncP.replaceChildren(Sync.syncLabel(st), st.state === 'failed' || st.state === 'error'
      ? el('button', { type: 'button', class: 'ln-linkbtn', onclick: () => Sync.retryNow(a.submissionId) }, ' Gửi lại') : '');
  };
  paintSync();
  const off = Sync.onSync((id) => { if (id === a.submissionId) paintSync(); });

  const self = `#/${level.id}/bai/${lesson.id}`;
  root.append(compactHead(ctx, helpButton('Về phần chữa bài', [
    'Đáp án dùng để chấm là đáp án của bài trên web, gồm cả các cách viết được chấp nhận.',
    'Khóa in là đáp án của bài gốc trong sách. Bài trên web có thể đã rút gọn hoặc đổi dạng nên hai bên có thể khác nhau.',
    'Mốc ước lượng là mốc do máy tìm, có thể nghe lẫn sang câu bên cạnh.', 'Nghe lại không làm thay đổi điểm.'])),
    el('section', { class: 'ln-card ln-scorecard', 'aria-labelledby': 'ln-score-h' },
      el('h2', { id: 'ln-score-h', class: 'ln-sr' }, a.mode === 'wrong' ? 'Kết quả luyện câu sai' : 'Kết quả bài làm'),
      el('div', { class: 'ln-score-grid' },
        el('div', { class: 'ln-score-big' }, el('span', { class: 'ln-score-num' }, fmtScore(a.score)), el('span', { class: 'ln-score-of' }, '/10')),
        el('dl', { class: 'ln-score-dl' },
          el('div', {}, el('dt', {}, 'Đúng'), el('dd', {}, `${a.correct}/${a.total}`)),
          el('div', {}, el('dt', {}, 'Bỏ trống'), el('dd', {}, blanks.size)),
          el('div', {}, el('dt', {}, 'Thời gian'), el('dd', {}, fmtDuration(a.durationSec))),
          el('div', {}, el('dt', {}, 'Lượt nghe'), el('dd', {}, a.playCount))),
        el('div', { class: 'ln-actions' },
          latest.wrongIds.length ? el('a', { class: 'btn', href: self + '/luyen-sai' }, 'Luyện câu sai (' + latest.wrongIds.length + ')') : null,
          el('a', { class: 'btn btn-outline', href: self, onclick: () => S.clearDraft(version, profile.id, lesson.id) }, icon('retry'), ' Làm lại cả bài'),
          latest.wrongIds.length ? el('a', { class: 'btn btn-ghost', href: `../so-tay.html?khoa=nghe-${level.id}&bai=${encodeURIComponent(lesson.id)}` }, 'Sổ tay câu sai') : null,
          ctx.nextId ? el('a', { class: 'btn btn-outline', href: `#/${level.id}/bai/${ctx.nextId}` }, 'Bài kế tiếp ', icon('arrow')) : null)),
      a !== latest ? el('p', { class: 'ln-alert ln-alert-info' }, `Em đang xem lần nộp lúc ${fmtDate(a.submittedAt)}. `, el('a', { href: self + '/ket-qua' }, 'Xem lần gần nhất')) : null,
      el('div', { class: 'ln-score-foot' }, syncP, el('p', { class: 'ln-muted ln-small' }, a.mode === 'wrong' ? 'Lần này chỉ chấm các mục đã sai, không đổi điểm toàn bài.' : lessonAccess(entry.meta).official ? 'Bài đã được giáo viên duyệt cho chấm chính thức.' : 'Điểm để tự luyện, không phải điểm thi.'))));

  // Nghe lại đoạn: question.segmentId → lesson.segments[].id (nhiều câu có thể chung một đoạn, không giả định 1-1).
  const segById = new Map((lesson.segments || []).map((sg) => [sg.id, sg]));
  const segmentOf = (q) => (q && q.segmentId && segById.get(q.segmentId)) || null;
  const player = createPlayer({ src: resolveAsset(course, lesson.audio), title: lesson.titleVi, durationHint: lesson.durationSec, showAB: true, onLoopClear: () => paintLoop(false) });
  let activeSegBtn = null;
  const resetSegBtn = (b) => { if (!b) return; b.setAttribute('aria-pressed', 'false'); b.classList.remove('is-playing'); b.lastChild.textContent = 'Nghe lại đoạn này'; };
  const segmentButton = (q, label) => {
    const sg = segmentOf(q);
    if (!sg || !(Number(sg.end) > Number(sg.start))) return null;
    const b = el('button', { type: 'button', class: 'ln-segbtn', 'aria-pressed': 'false', 'data-seg': sg.id,
      'aria-label': `Nghe lại đoạn này (${label}, ${mmss(sg.start)}–${mmss(sg.end)})`, title: `${mmss(sg.start)}–${mmss(sg.end)} (${markOf(sg)})` },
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

  // ---- Chữa từng câu: trái là câu, phải là một trình phát dùng chung cho mọi câu.
  const onlyScored = a.mode === 'wrong' ? scored : null;
  const many = lesson.groups.length > 1;
  const items = lesson.groups.flatMap((g, gi) => g.questions.filter((q) => !onlyScored || onlyScored.has(q.id)).map((q) => ({
    id: q.id, q, g, number: many ? `${gi + 1}.${q.number}` : q.number, label: many ? info.get(q.id).label : '',
    status: blanks.has(q.id) || (wrong.has(q.id) && !String((a.responses || {})[q.id] ?? '').trim()) ? 'blank' : wrong.has(q.id) ? 'wrong' : 'correct',
  })));
  const card = el('div', { class: 'ln-rvcard' });
  const listen = el('div', { class: 'ln-listen' });
  let loopBtn = null;
  function paintLoop(on) { if (loopBtn) { loopBtn.setAttribute('aria-pressed', String(on)); loopBtn.textContent = on ? 'Dừng lặp' : 'Lặp đoạn này'; } }
  const isBad = (x) => x.status !== 'correct';
  function nextWrong() {
    const i = items.indexOf(nav.current), x = items.slice(i + 1).find(isBad);
    if (!x) return;
    if (!nav.visible().includes(x)) nav.setFilter('all');
    nav.show(x);
  }
  function contextOf({ q, g }) {
    const mine = a.responses || {};
    if (g.type === 'cloze' && typeof g.template === 'string') {
      const p = el('p', { class: 'ln-cloze ln-rvctx', lang: 'en' });
      g.template.split('{{blank}}').forEach((txt, i) => {
        p.append(document.createTextNode(txt));
        const b = g.questions[i]; if (!b) return;
        const given = String(mine[b.id] ?? '').trim();
        p.append(el('span', { class: 'ln-blank-wrap' + (b === q ? ' is-current' : ''), 'aria-label': `ô trống ${b.number}: ${given || 'bỏ trống'}` }, el('span', { class: 'ln-blank-n', 'aria-hidden': 'true' }, b.number), el('span', { class: 'ln-blank-val' }, given || '—')));
      });
      return p;
    }
    if (g.type === 'single_choice') return el('ul', { class: 'ln-rvopts' }, q.options.map((o) => {
      const key = (lesson.answers[q.id] || []).includes(o), pick = String(mine[q.id] ?? '') === o;
      return el('li', { class: 'ln-opt' + (key ? ' is-key' : pick ? ' is-bad' : '') }, el('span', { lang: 'en' }, o), pick ? el('span', { class: 'ln-tag' }, 'Em chọn') : null, key ? el('span', { class: 'ln-tag is-ok' }, 'Đáp án') : null);
    }));
    return null;
  }
  function showItem(x) {
    player.reset();                              // đổi câu: dừng đoạn và vòng lặp cũ, giữ tốc độ
    if (!x) { card.replaceChildren(nav.emptyBox()); listen.replaceChildren(); loopBtn = null; return; }
    const { q, g } = x, acc = lesson.answers[q.id] || [], given = String((a.responses || {})[q.id] ?? '').trim();
    card.replaceChildren(...[
      el('div', { class: 'ln-rvhead' }, el('h3', {}, info.get(q.id).label), el('span', { class: 'ln-rvst is-' + x.status }, window.ReviewNav.statusText(x.status))),
      g.instructionVi ? el('p', { class: 'ln-muted' }, g.instructionVi) : null,
      contextOf(x),
      el('dl', { class: 'ln-rvans' },
        el('div', { class: 'is-' + x.status }, el('dt', {}, 'Em trả lời'), el('dd', { lang: 'en' }, given || 'Bỏ trống')),
        el('div', { class: 'is-correct' }, el('dt', {}, 'Đáp án'), el('dd', { lang: 'en' }, acc[0] || 'Chưa có')),
        acc.length > 1 ? el('div', {}, el('dt', {}, 'Cũng được chấp nhận'), el('dd', { lang: 'en' }, acc.slice(1).join(' · '))) : null),
    ].filter(Boolean));
    const cur = card.querySelector('.is-current'); if (cur) { const c = cur.closest('.ln-rvctx'), r = cur.getBoundingClientRect(), b = c.getBoundingClientRect(); if (r.bottom > b.bottom || r.top < b.top) c.scrollTop += r.top - b.top - b.height / 3; }
    const sg = segmentOf(q), ok = sg && Number(sg.end) > Number(sg.start);
    loopBtn = ok ? el('button', { type: 'button', class: 'btn btn-outline btn-sm ln-loopseg', 'aria-pressed': 'false', onclick: () => { if (loopBtn.getAttribute('aria-pressed') === 'true') player.reset(); else { player.loopSegment(Number(sg.start), Number(sg.end)); paintLoop(true); } } }, 'Lặp đoạn này') : null;
    listen.replaceChildren(...(ok ? [
      el('div', { class: 'ln-listen-row' }, segmentButton(q, info.get(q.id).label), loopBtn),
      el('p', { class: 'ln-muted ln-small' }, `${mmss(sg.start)}–${mmss(sg.end)} · ${markOf(sg)}`),
      sg.text ? el('div', { class: 'ln-seg-texts' }, el('p', { class: 'ln-muted ln-small' }, 'Lời nghe của đoạn'), el('p', { lang: 'en' }, sg.text)) : null,
    ] : [el('p', {}, 'Câu này chưa có mốc thời gian.'), el('button', { type: 'button', class: 'btn btn-sm', onclick: () => player.playAll() }, 'Nghe cả bài')]).filter(Boolean),
      (sg && sg.text) || !(lesson.transcriptPages || []).length ? '' : el('button', { type: 'button', class: 'ln-linkbtn', onclick: () => setTab('docs') }, 'Xem transcript trong Tài liệu gốc'));
    wrongBtn.disabled = !items.slice(items.indexOf(x) + 1).some(isBad);
  }
  const wrongBtn = el('button', { type: 'button', class: 'rn-step ln-nextwrong', onclick: nextWrong }, 'Sai tiếp theo');
  const nav = window.ReviewNav.create({ items, filters: ['all', 'wrong', 'blank'], onShow: showItem, start: (items.find(isBad) || items[0] || {}).id });

  const docs = () => [el('p', { class: 'ln-muted ln-small' }, 'Ảnh chụp sách gốc, bấm để phóng to. Khóa in có thể khác bài trên web vì đề đã được rút gọn; điểm chấm theo đáp án ở phần chữa bài.'),
    pagesBlock(course, lesson.transcriptPages, 'Transcript'), pagesBlock(course, lesson.keyPages, 'Khóa in'), pagesBlock(course, lesson.bookPages, 'Trang sách')];
  const TABS = [
    ['one', 'Từng câu', () => [nav.filterBar, nav.grid, card, el('div', { class: 'ln-rvfoot' }, nav.stepper, items.some(isBad) ? wrongBtn : null)]],
    ['all', 'Cả bài', () => renderGroups(lesson, { mode: 'review', only: onlyScored, responses: a.responses || {}, wrong, segmentButton, segmentText, segmentOf })],
    ['docs', 'Tài liệu gốc', docs],
    ['hist', 'Lịch sử', () => historyPanel()],
  ];
  const panels = TABS.map(([id]) => el('div', { class: 'ln-rvpanel', role: 'tabpanel', id: 'ln-p-' + id, 'aria-labelledby': 'ln-t-' + id, hidden: true }));
  const tabs = TABS.map(([id, t]) => el('button', { type: 'button', role: 'tab', class: 'ln-tab', id: 'ln-t-' + id, 'aria-controls': 'ln-p-' + id, onclick: () => setTab(id) }, t));
  function setTab(id) {
    if (id !== 'one') player.reset();
    TABS.forEach(([k, , build], i) => {
      const on = k === id;
      if (on && !panels[i].childElementCount) panels[i].append(...[build()].flat().filter(Boolean));   // ảnh sách chỉ tải khi mở tab
      panels[i].hidden = !on; tabs[i].setAttribute('aria-selected', String(on)); tabs[i].tabIndex = on ? 0 : -1;
    });
    root.classList.toggle('is-one', id === 'one');
  }
  const tablist = el('div', { class: 'ln-tabs', role: 'tablist', 'aria-label': 'Xem lại bài' }, tabs);
  tablist.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement), n = tabs.length, j = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault(); tabs[j].focus(); setTab(TABS[j][0]);
  });
  root.append(el('div', { class: 'ln-rv' },
    el('section', { class: 'ln-card ln-rvmain', 'aria-label': 'Chữa bài' }, tablist,
      lesson.reviewNoteVi ? el('p', { class: 'ln-alert ln-alert-info ln-review-note' }, el('strong', {}, 'Ghi chú bài: '), lesson.reviewNoteVi) : null, panels),
    el('section', { class: 'ln-card ln-rvside', 'aria-label': 'Nghe lại' }, el('h2', { class: 'ln-h2' }, 'Nghe lại'), player.el, listen)));
  root.classList.add('has-player');
  setTab('one');

  // Lịch sử
  function historyPanel() {
    const full = hist.filter((x) => x.mode === 'full');
    return [
    sum.count ? el('ul', { class: 'ln-meta' },
      el('li', {}, 'Lần đầu: ', el('strong', {}, fmtScore(sum.first.score))),
      el('li', {}, 'Cao nhất: ', el('strong', {}, fmtScore(sum.best.score))),
      el('li', {}, 'Gần nhất: ', el('strong', {}, fmtScore(sum.last.score))),
      el('li', {}, `${full.length} lần làm cả bài · ${sum.retries} lần luyện câu sai`)) : el('p', { class: 'ln-muted' }, 'Chưa có lần làm cả bài.'),
    el('div', { class: 'ln-table-wrap' }, el('table', { class: 'ln-table' },
      el('thead', {}, el('tr', {}, ['Thời gian', 'Kiểu', 'Đúng', 'Điểm', 'Lượt nghe', ''].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, hist.slice().reverse().map((x) => el('tr', {},
        el('td', {}, fmtDate(x.submittedAt)), el('td', {}, x.mode === 'full' ? 'Cả bài #' + x.attemptNo : 'Luyện sai'),
        el('td', {}, `${x.correct}/${x.total}`), el('td', {}, fmtScore(x.score)), el('td', {}, x.playCount),
          el('td', {}, x === a ? 'Đang xem' : el('a', { href: `${self}/ket-qua?lan=${encodeURIComponent(x.submissionId)}`, 'aria-label': 'Xem lại lần nộp lúc ' + fmtDate(x.submittedAt) }, 'Xem lại'))))))),
    legacyBlock(ctx)];
  }
  nav.start();
  root.dispose = () => { off(); nav.destroy(); player.destroy(); };
  return root;
}

export { stopActivePlayer };
