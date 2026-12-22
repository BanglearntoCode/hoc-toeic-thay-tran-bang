/*
 * MỞ MỘT MỤC CỦA SỔ TAY ĐỂ ÔN: lấy đúng tài liệu gốc (tranh, đoạn văn, bảng, bản đồ, audio) và đúng thứ tự phương án của lượt làm.
 *   open(entry) → { material, work, get(), set(v), empty(), check(), reveal(status), lock(), notes, destroy() }
 * - Đáp án, giải thích, dẫn chứng, lời nghe KHÔNG có trong trang cho tới khi gọi reveal() (sau khi thử lại hoặc bấm Xem đáp án).
 * - So đáp án bằng chính bộ chấm / đáp án của từng khóa. Không đổi lượt cũ, không lưu điểm, không gửi Google Sheets.
 * - Đề đã đổi phiên bản hoặc thiếu tài nguyên → ném StaleError / lỗi thường; giao diện báo và không đối chiếu nhầm.
 */
import { ROOT, getJson, pad2 } from './nguon.mjs';
const App = window.App, el = App.el;
export class StaleError extends Error {}
const url = (p) => new URL(p, ROOT).href;
const css = new Map();
function style(path) {
  if (!css.has(path)) css.set(path, new Promise((done) => { const l = el('link', { rel: 'stylesheet', href: url(path) }); l.onload = l.onerror = done; document.head.append(l); }));
  return css.get(path);
}
const txt = (v) => String(v ?? '').trim();
const row = (label, value, cls) => el('div', { class: 'st-row ' + (cls || '') }, el('dt', {}, label), el('dd', {}, value));
const block = (title, ...body) => el('div', { class: 'st-block' }, el('h4', {}, title), ...body);
const compare = (before, now, key, status) => el('dl', { class: 'st-compare' }, row('Lượt gốc', before || 'Bỏ trống', 'is-bad'), row('Lần này', now || 'Chưa trả lời', status === 'correct' ? 'is-ok' : now ? 'is-bad' : ''), row('Đáp án', key, 'is-ok'));

/** Một audio, phát đúng đoạn khi dữ liệu có mốc. Không tự phát. */
function audioBox(src, o = {}) {
  const a = el('audio', { controls: true, preload: 'none', src });
  const err = el('p', { class: 'field-error', role: 'alert' });
  const seg = Number.isFinite(o.start) && Number.isFinite(o.end) && o.end > o.start;
  let stop = null;
  const play = () => { err.textContent = ''; const p = a.play(); if (p) p.catch((e) => { if (e.name !== 'AbortError') err.textContent = 'Không phát được audio. Em kiểm tra mạng rồi bấm lại.'; }); };
  a.addEventListener('timeupdate', () => { if (stop != null && a.currentTime >= stop) { a.pause(); stop = null; } });
  a.addEventListener('error', () => { err.textContent = 'Không tải được audio. Em kiểm tra mạng rồi bấm lại.'; });
  const btn = seg ? el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => {
    const go = () => { a.currentTime = o.start; stop = o.end; play(); };
    if (a.error) a.load();
    if (a.readyState) go(); else { a.addEventListener('loadedmetadata', go, { once: true }); a.preload = 'metadata'; a.load(); }
  } }, 'Nghe đoạn của câu này') : null;
  const box = el('div', { class: 'st-audio' }, btn, a, o.note ? el('p', { class: 'vh-meta' }, o.note) : null, err);
  return { box, destroy: () => { a.pause(); a.removeAttribute('src'); a.load(); } };
}
/** Trắc nghiệm một đáp án. opts: [[mã gốc, nhãn thấy khi làm, nội dung]]. */
function radios(opts, legend) {
  const name = 'st-' + Math.random().toString(36).slice(2);
  const node = el('fieldset', { class: 'st-choices' }, el('legend', { lang: 'en' }, legend), opts.map(([code, label, text]) => el('label', { class: 'choice' }, el('input', { type: 'radio', name, value: code }), el('strong', {}, label + '.'), text ? el('span', { lang: 'en' }, ' ' + text) : null)));
  const inputs = [...node.querySelectorAll('input')];
  const say = (code) => { const o = opts.find((x) => x[0] === code); return o ? `${o[1]}${o[2] ? '. ' + o[2] : ''}` : txt(code); };
  return { node, say, get: () => (inputs.find((i) => i.checked) || {}).value || '', set: (v) => inputs.forEach((i) => { i.checked = i.value === v; }) };
}
const lockAll = (n) => n.querySelectorAll('input, select, textarea').forEach((i) => { i.disabled = true; });
const fileOf = (id) => 'test_' + pad2(Number((/(\d+)\D*$/.exec(id) || [])[1]));

// ---------------------------------------------------------------- 25 chuyên đề, 12 thì
async function openLesson(e) {
  const cfg = window.SITE_CONFIG.COURSES[e.course], Course = App.Course;
  const { list } = await Course.loadCourse(cfg);
  const entry = list.find((l) => l.lesson_id === e.lessonId);
  const res = entry ? await Course.loadLesson(entry, cfg) : { ok: false };
  if (!res.ok) throw new Error('Không tải được đề của buổi này.');
  const it = e.attempt.raw.items.find((x) => x.id === e.ref.id), q = res.lesson.byId[e.ref.id];
  if (!q) throw new StaleError();
  const Store = App.LessonStore, mc = it.type === 'multiple_choice';
  const optText = (o) => (typeof o === 'string' ? o : o.text);
  let c;
  if (mc) {
    const opts = Array.isArray(q.options) ? q.options.map((o, i) => [o.id || o.key || 'ABCD'[i], o.id || o.key || 'ABCD'[i], optText(o)]) : Object.entries(q.options || {}).map(([k, v]) => [k, k, v]);
    if (!opts.some((o) => o[0] === it.correctOption)) throw new StaleError();
    c = radios(opts, q.prompt);
  } else {
    const inp = el('input', { class: 'input', type: 'text', maxlength: '200', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Câu trả lời' });
    c = { node: el('div', { class: 'st-fill' }, el('p', { class: 'st-q', lang: 'en' }, q.prompt), inp), say: (v) => txt(v), get: () => inp.value, set: (v) => { inp.value = v || ''; } };
  }
  return { work: c.node, get: c.get, set: c.set, empty: () => !txt(c.get()), check: async () => (Store.isRight(it, c.get()) ? 'correct' : 'wrong'),
    reveal: async (s) => [compare(c.say(it.answer), c.say(c.get()), mc ? c.say(it.correctOption) : it.accepted.join(' / '), s), it.explanation ? block('Giải thích', el('p', {}, it.explanation)) : null] };
}

// ---------------------------------------------------------------- TOEIC
// Phiên bản bộ câu hỏi Part 1–4 khai báo trong part-1.js … part-4.js (kiểm thử p13 đối chiếu hai nơi).
export const DATA_VERSION = { 1: 'P1-2026-12-15', 2: 'P2-2026-12-15', 3: 'P3-2026-12-15', 4: 'P4-2026-12-15' };
const T = 'data/KHOA_LUYEN_DE_TOEIC/';
const lines = (v) => (Array.isArray(v) ? v : [v]).filter(Boolean).map((t) => el('p', { lang: 'en' }, t));
async function openToeic(e) {
  const part = Number(e.course.slice(-1)), raw = e.attempt.raw, id = e.ref.id;
  const dir = `${T}${part < 5 ? 'LISTENING' : 'READING'}/PART_${part}/${fileOf(e.lessonId)}/`;
  if (part < 5) {
    if (raw.dataVersion !== DATA_VERSION[part]) throw new StaleError();
    const d = await getJson(dir + 'data.json'), q = d.questions.find((x) => x.id === id);
    if (!q || !q.correctAnswer) throw new StaleError();
    const opts = (Array.isArray(q.options) ? q.options.map((o) => [o, o, '']) : Object.entries(q.options).map(([k, v]) => [k, k, v]));
    const c = radios(opts, part === 1 ? 'Câu nào tả đúng bức tranh?' : part === 2 ? 'Nghe câu hỏi và chọn lời đáp phù hợp' : q.question);
    const a = audioBox(url(dir + d.audio), { start: q.startSec, end: q.endSec, note: Number.isFinite(q.startSec) ? '' : `Audio của cả đề. Câu này là tranh số ${Number(/(\d+)$/.exec(id)[1])}; dữ liệu chưa có mốc riêng cho từng tranh.` });
    const img = part === 1 ? el('img', { class: 'st-photo', src: url(dir + q.image.replace(/^questions\//, 'preview/').replace(/\.pdf$/i, '.webp')), alt: 'Tranh của ' + e.qLabel.toLowerCase() }) : null;
    if (img) img.addEventListener('error', () => img.replaceWith(el('p', { class: 'alert alert-warn' }, 'Không tải được tranh. ', el('a', { href: url(dir + q.image), target: '_blank', rel: 'noopener' }, 'Mở bản PDF'))));
    const group = (d.conversations || d.talks || []).find((g) => g.questionIds.includes(id));
    const full = (k, src) => { const v = src && src[k]; return c.say(k) + (part < 3 && v ? '. ' + v : ''); };
    return { material: el('div', {}, img, a.box), work: c.node, get: c.get, set: c.set, empty: () => !c.get(), check: async () => (c.get() === q.correctAnswer ? 'correct' : 'wrong'),
      notes: d.answerStatus === 'verified' || part === 1 ? [] : ['Đáp án tham khảo từ audio, chưa phải đáp án đã xác minh.'],
      reveal: async (s) => {
        const tr = part < 3 ? q.transcript : null, ex = q.explanation;
        return [compare(raw.answers[id] ? full(raw.answers[id], tr) : '', c.get() ? full(c.get(), tr) : '', full(q.correctAnswer, tr), s),
          ex && ex.summary ? block('Giải thích', el('p', {}, ex.summary)) : null,
          tr ? block('Lời nghe', ...(tr.prompt ? lines(tr.prompt) : []), ...opts.map(([k]) => el('p', { lang: 'en' }, `${k}. ${tr[k] || ''}`))) : group ? block('Lời nghe', ...lines(group.transcript)) : null];
      }, destroy: a.destroy };
  }
  const d = await getJson(dir + 'questions.json');
  if (d.version !== raw.version) throw new StaleError();
  const q = d.questions.find((x) => x.id === id);
  if (!q) throw new StaleError();
  const order = (raw.optOrder && raw.optOrder[id]) || ['A', 'B', 'C', 'D'];
  const c = radios(order.map((k, i) => [k, 'ABCD'[i], q.options[k]]), q.question || `Chọn phương án cho chỗ trống ${q.number}`);
  const psg = (d.passages || []).find((p) => p.questionIds.includes(id));
  let material = null;
  if (psg && psg.blocks) {
    material = el('div', { class: 'st-doc', lang: 'en' }, psg.blocks.map((b) => (b.type === 'table' ? el('div', { class: 'st-tbl', tabindex: '0', role: 'region', 'aria-label': 'Bảng trong bài đọc' }, el('table', {}, el('tbody', {}, b.rows.map((r) => el('tr', {}, r.map((x) => el('td', {}, x)))))))
      : el('p', {}, b.text))));
  } else if (psg) {
    const nodes = String(psg.body).split(/(\{\{[^}]+\}\})/).map((s) => { const m = /^\{\{(.+)\}\}$/.exec(s); if (!m) return s; const n = Number((/Q(\d+)$/.exec(m[1]) || [])[1]); return m[1] === id ? el('mark', {}, `( ${n} ) ______`) : `( ${n} ) ______`; });
    material = el('div', { class: 'st-doc is-pre', lang: 'en' }, nodes);
  }
  const key = async () => { const k = await getJson(dir + 'answers.json'); if (k.version !== raw.version || !k.answers[id]) throw new StaleError(); return k.answers[id]; };
  return { material, work: c.node, get: c.get, set: c.set, empty: () => !c.get(), check: async () => (c.get() === (await key()).correctAnswer ? 'correct' : 'wrong'),
    reveal: async (s) => { const k = await key(); return [compare(raw.picks[id] ? c.say(raw.picks[id]) : '', c.get() ? c.say(c.get()) : '', c.say(k.correctAnswer), s), k.explanation ? block('Giải thích', el('p', {}, k.explanation)) : null, !k.needsReview && k.note ? block('Ghi chú', el('p', {}, k.note)) : null]; } };
}

// ---------------------------------------------------------------- IELTS Reading (bài lẻ và Full Test)
async function openReading(e) {
  const [{ loadLesson }, { renderGroups }, { PassageView }, { scoreLesson }] = await Promise.all([import('../../../ielts/js/catalog.js'), import('../../../ielts/js/renderers.js'), import('../../../ielts/js/passage-view.js'), import('../../../ielts/js/scoring-select.mjs'), style('ielts/css/ielts.css?v=20261222s')]);
  const raw = e.attempt.raw, full = e.course === 'ielts-reading-full';
  const pid = full ? 'passage-' + e.ref.lesson.passage : raw.passageId, lid = full ? e.ref.lesson.sourceId : e.lessonId;
  const { lesson } = await loadLesson(pid, lid);
  const rev = full ? e.ref.lesson.revision : raw.revision;
  if (rev != null && lesson.revision != null && Number(rev) !== Number(lesson.revision)) throw new StaleError();
  const ids = e.ref.ids, g = lesson.questionGroups.find((x) => ids.every((id) => x.questions.some((q) => q.id === id)));
  if (!g) throw new StaleError();
  const qs = g.questions.filter((q) => ids.includes(q.id)), answers = {}, orig = raw.answers || raw.responses || {};
  const host = el('div', {}), pass = el('div', { class: 'st-doc' });
  const draw = () => host.replaceChildren(...renderGroups(lesson, { answers, flags: {}, include: new Set(ids), locked: false, onFlag: () => {}, onAnswer: (id, v) => { if (txt(v)) answers[id] = v; else delete answers[id]; host.dispatchEvent(new Event('st-change', { bubbles: true })); } }));
  draw(); new PassageView(pass, lesson, { highlights: [], editable: false });
  const label = (q, v) => { const t = txt(v); if (!t) return ''; const l = g.type === 'matching_information' ? '' : (q.options && q.options[t]) || (g.optionLabels && g.optionLabels[t]) || ''; return l && l !== t ? `${t}. ${l}` : t; };
  const join = (src) => qs.map((q) => label(q, src[q.id])).filter(Boolean).join('; ');
  const keys = () => (g.type === 'choose_two' && g.unorderedAnswers && g.unorderedAnswers.length ? g.unorderedAnswers.map((v) => label(g, v)).join('; ') : qs.map((q) => (q.acceptedAnswers || []).map((v) => label(q, v)).join(' / ')).join('; '));
  return { material: pass, work: host, get: () => ({ ...answers }), set: (v) => { Object.assign(answers, v || {}); draw(); }, empty: () => !ids.some((id) => txt(answers[id])),
    check: async () => (scoreLesson({ ...lesson, questionGroups: [{ ...g, questions: qs }] }, answers).rows.every((r) => r.status === 'correct') ? 'correct' : 'wrong'),
    reveal: async (s) => [compare(join(orig), join(answers), keys(), s),
      ...qs.flatMap((q) => [q.explanationVi ? block(qs.length > 1 ? `Giải thích câu ${q.number}` : 'Giải thích', el('p', {}, q.explanationVi)) : null,
        q.evidence && q.evidence.quote ? block('Câu liên quan trong bài' + (q.evidence.verification === 'auto_selected' ? ' (máy chọn, chưa rà soát)' : ''), el('blockquote', { lang: 'en' }, q.evidence.quote)) : null])] };
}

// ---------------------------------------------------------------- IELTS Listening (Section lẻ và Full Test)
async function openListening(e) {
  const [D, { renderTest }, S] = await Promise.all([import('../../../ielts/listening/js/data-loader.js'), import('../../../ielts/listening/js/question-renderer.js'), import('../../../ielts/listening/js/scoring.js'), style('ielts/css/ielts.css?v=20261222s'), style('ielts/listening/css/listening.css?v=20261222s')]);
  const raw = e.attempt.raw, t = await D.loadTest('section-' + e.ref.section, e.ref.testId);
  if (raw.dbVersion && t.dbVersion !== raw.dbVersion) throw new StaleError();
  const nums = e.ref.ids, g = t.questions.groups.find((x) => nums.every((n) => x.questionNumbers.includes(n)));
  if (!g) throw new StaleError();
  const isSet = S.isSetGroup(g), responses = {}, orig = raw.responses || {};
  const keyOf = isSet ? g.id : g.questions.find((q) => q.number === nums[0]).id;
  const host = el('div', { class: 'il-exam-host' });
  const draw = () => {
    const r = renderTest({ ...t.questions, groups: [g] }, { mode: 'practice', baseUrl: t.meta.questionsUrl, responses, onFocusQuestion: () => {}, onInput: (k, v) => { responses[k] = v; host.dispatchEvent(new Event('st-change', { bubbles: true })); } });
    host.replaceChildren(r.el);
    // Các câu khác trong cùng bố cục (bảng, ghi chú, lưu đồ) chỉ để giữ ngữ cảnh, không nhập được.
    if (!isSet) for (const [n, node] of r.gaps) { if (nums.includes(n)) node.classList.add('st-target'); else lockAll(node); }
  };
  draw();
  const a = audioBox(String(t.audioUrl), { note: `Audio của cả Section ${e.ref.section}. Em trả lời riêng ${e.qLabel.toLowerCase()}, các câu khác chỉ để giữ ngữ cảnh.` });
  const optsOf = (q) => (q && q.options && q.options.length ? q.options : g.options) || [];
  const say = (v) => { const one = (x) => { const o = optsOf(isSet ? null : g.questions.find((q) => q.id === keyOf)).find((y) => y.id === x); return o && o.text && o.text !== x ? `${x}. ${o.text}` : txt(x); }; return (Array.isArray(v) ? v : [v]).filter(txt).map(one).join('; '); };
  return { material: a.box, work: host, get: () => responses[keyOf], set: (v) => { if (v != null) responses[keyOf] = v; draw(); }, empty: () => { const v = responses[keyOf]; return Array.isArray(v) ? !v.length : !txt(v); },
    check: async () => { const { result } = await S.gradeAttempt({ meta: t.meta, questions: t.questions, scorerUrl: t.scorerUrl, responses: { [keyOf]: responses[keyOf] } }); if (result.status !== 'scored') throw new Error('Chưa chấm được câu này.'); const st = S.questionStates(t.questions, result); return nums.every((n) => st.get(n) === 'correct') ? 'correct' : 'wrong'; },
    reveal: async (s) => { const m = S.keyMap(await D.loadAnswers(t.meta)); const k = isSet ? say(m.get(nums[0])) : (m.get(nums[0]) || []).map(say).join(' / '); return [compare(say(orig[keyOf]), say(responses[keyOf]), k, s), el('p', { class: 'vh-meta' }, 'Lời nghe nằm trong trang kết quả của lượt gốc.')]; }, destroy: a.destroy };
}

// ---------------------------------------------------------------- Luyện nghe A1–B2
async function openNghe(e) {
  const [D, L, Dom] = await Promise.all([import('../../../luyen-nghe/js/data.js?v=20261220u'), import('../../../luyen-nghe/js/lesson.js?v=20261222s'), import('../../../luyen-nghe/js/dom.js?v=20261222r'), style('luyen-nghe/css/luyen-nghe.css?v=20261222s')]);
  const raw = e.attempt.raw, man = await D.loadManifest(), level = man.levels.find((l) => l.id === e.course.slice(5));
  if (!level || !D.levelOpen(level)) throw new StaleError();
  const course = await D.loadCourse(level);
  if (course.version !== e.version) throw new StaleError();
  const [lesson, { grade }] = await Promise.all([D.loadLesson(course, e.lessonId), D.loadGrader(course.version)]);
  const id = e.ref.id;
  if (!lesson.answers[id]) throw new StaleError();
  const responses = { ...(raw.responses || {}) }; delete responses[id];
  const host = el('div', { class: 'ln-body' });
  const draw = () => host.replaceChildren(L.renderGroups(lesson, { mode: 'work', only: new Set([id]), responses, onInput: (k, v) => { responses[k] = v; host.dispatchEvent(new Event('st-change', { bubbles: true })); } }));
  draw();
  const q = lesson.groups.flatMap((g) => g.questions).find((x) => x.id === id), sg = (lesson.segments || []).find((x) => x.id === (q && q.segmentId));
  const a = audioBox(D.resolveAsset(course, lesson.audio), sg ? { start: sg.start, end: sg.end, note: sg.method === 'synthesis' ? '' : 'Mốc của đoạn do máy tìm, có thể lệch một chút.' } : {});
  const pages = lesson.requiresBookPage ? (lesson.bookPages || []).map((r) => Dom.pageThumb(D.resolveAsset(course, r), 'Trang sách')) : [];
  return { material: el('div', {}, a.box, pages), work: host, get: () => responses[id] || '', set: (v) => { responses[id] = v || ''; draw(); }, empty: () => !txt(responses[id]),
    check: async () => (grade(lesson, responses, [id]).wrong.length ? 'wrong' : 'correct'),
    reveal: async (s) => [compare(txt((raw.responses || {})[id]), txt(responses[id]), lesson.answers[id].join(' / '), s), sg && sg.text ? block('Trích đoạn lời nghe', ...lines(sg.text)) : null], destroy: a.destroy };
}

export async function open(e) {
  if (e.gone || !e.attempt) throw new StaleError();
  const f = e.me.src === 'lesson' ? openLesson : e.me.src === 'toeic' ? openToeic : e.me.src === 'nghe' ? openNghe : e.course.startsWith('ielts-listening') ? openListening : openReading;
  const u = await f(e);
  return { material: null, notes: [], destroy: () => {}, ...u, lock: () => lockAll(u.work) };
}
