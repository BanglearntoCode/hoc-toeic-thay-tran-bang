// Trang từ vựng IELTS Reading v3 (vocab.html). Một trang, nhiều chế độ theo tham số URL:
//   vocab.html                               Kho từ vựng của tôi
//   vocab.html?l=<lessonId>                  Tổng quan từ vựng của bài
//   vocab.html?l=<id>&mode=learn&kind=quick|full   Học nhanh 20 / Học đủ 50
//   vocab.html?l=<id>&mode=flash             Flashcard (không có l = mọi bài); thêm &scope=lesson|all, &status=all|due|hard|fav
//   vocab.html?l=<id>&mode=quiz              Quiz trước đọc (20 câu)
//   vocab.html?l=<id>&mode=review&a=<attemptId>   Ôn sau đọc (chỉ mở với lần nộp Reading của chính hồ sơ)
//   vocab.html?l=<id>&mode=history           Lịch sử
// Không bật đồng hồ làm bài. Không đưa wordId/answerId vào DOM. Trước khi nộp Reading chỉ hiện ví dụ tự biên soạn.
import { nextReview, rank, quiz20, checkSpelling, shuffle } from '../vocabulary.mjs';
import * as D from './data.js';
import * as DB from './db.js';
import * as L from './logic.js';
import * as SP from './speech.js?v=20261222q';
import * as VS from './vsync.js';
import * as S from '../store.js';
import * as C from '../catalog.js?v=20261222p1';
import { chooseProfile, profileBar } from '../profile.js';
import { el, $, $$, modal, toast, errorCard, param, fmtDate, fmtDuration } from '../ui.js';
const { loadCourse, findSkill, loadPassage, loadLesson } = C;
/** replaceChildren bỏ qua null/false (replaceChildren gốc in chữ "null" ra màn hình). */
const fill = (host, ...nodes) => host.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));
// catalog.js có ?v= để lấy bản mới sau mỗi lần sửa; import namespace để trang không trắng nếu trình duyệt còn giữ bản cũ trong cache.

const root = document.getElementById('ie-root');
const LID = param('l');
const MODE = param('mode') || (LID ? 'overview' : 'bank');
const href = (mode, extra = '', lid = LID) => 'vocab.html?' + (lid ? 'l=' + encodeURIComponent(lid) + '&' : '') + 'mode=' + mode + extra;
const overviewHref = (lid = LID) => 'vocab.html?l=' + encodeURIComponent(lid);
const MODE_LABEL = { quick: 'Học nhanh', full: 'Học đủ', quiz: 'Quiz trước đọc', quizRetry: 'Luyện lại câu sai (Quiz)', review: 'Ôn sau đọc', reviewRetry: 'Ôn lại từ sai', flash: 'Flashcard' };
const TYPE_TITLE = { en_vi: 'Chọn nghĩa tiếng Việt của từ', vi_en: 'Chọn từ tiếng Anh có nghĩa', paraphrase: 'Chọn cách diễn đạt gần nghĩa nhất với', context: 'Chọn từ phù hợp điền vào chỗ trống' };

let profile = null, dict = null, cfg = null, cards = new Map();
let cleanups = [];
const onCleanup = (f) => cleanups.push(f);
function setView(...nodes) {
  cleanups.forEach((f) => { try { f(); } catch (e) { /* bỏ qua */ } }); cleanups = [];
  SP.stop();
  document.body.classList.toggle('iv-session', !!LID && MODE !== 'overview' && MODE !== 'history' || MODE === 'flash');   // phiên học: thu gọn phần đầu trang
  fill(root, storageBar(), ...nodes, el('p', { class: 'ie-muted ie-small iv-device-note' },
    'Tiến độ từ vựng được lưu trên thiết bị này (theo hồ sơ học sinh), không tự đồng bộ sang máy khác.'));
}
function storageBar() {
  const bar = el('p', { class: 'ie-alert ie-alert-warn iv-storage-warn', role: 'alert', hidden: DB.storageState().mode !== 'memory' },
    'Trình duyệt không cho lưu tiến độ từ vựng (bộ nhớ bị chặn hoặc lỗi). Em vẫn học được, nhưng tải lại trang sẽ mất tiến độ của phiên này.');
  return bar;
}
DB.onStorageIssue(() => $$('.iv-storage-warn').forEach((b) => { b.hidden = false; }));

const setTitle = (t) => { const h = document.getElementById('ie-title'); if (h) h.textContent = t; document.title = t + ' – IELTS – Học TIẾNG ANH cùng thầy Trần Bằng'; };
const setCrumb = (t) => { const c = document.getElementById('ie-crumb-current'); if (c) c.textContent = t; };

// ---------- Thẻ ----------
const card = (w) => cards.get(w) || { profileId: profile.id, wordId: w };
async function saveCard(c, lessonId) {
  c.profileId = profile.id;
  if (lessonId && lessonId !== '*') { c.lessons = [...new Set([...(c.lessons || []), lessonId])]; }
  c.updatedAt = Date.now();
  cards.set(c.wordId, c);
  await DB.putCard(c);
}
async function markQuiz(w, ok, lessonId) {
  const c = card(w);
  if (ok) c.quizOkAt = Date.now();
  else { c.quizFails = (c.quizFails || 0) + 1; c.quizFailedAt = Date.now(); if (c.dueAt == null || c.dueAt > Date.now()) c.dueAt = Date.now(); } // ưu tiên ôn, không đổi level
  await saveCard(c, lessonId);
}
const statesOf = (ids) => Object.fromEntries(ids.filter((w) => cards.has(w)).map((w) => [w, cards.get(w)]));

// ---------- Tham chiếu Reading ----------
// Bảng lessonId → { passageId, passageTitle, meta, schemaVersion } của mọi Passage đang mở (tải một lần).
// Passage lỗi tải thì bỏ qua: phần từ vựng vẫn dùng được, chỉ thiếu liên kết sang Reading.
let refsP = null;
function readingRefs() {
  if (!refsP) {
    refsP = (async () => {
      const course = await loadCourse();
      const reading = findSkill(course, 'reading');
      const open = ((reading && reading.passages) || []).filter((p) => p.status === 'available' && p.index);
      const loaded = await Promise.allSettled(open.map((p) => loadPassage(p.id)));
      const map = new Map();
      loaded.forEach((r, i) => {
        if (r.status !== 'fulfilled') return;
        for (const meta of r.value.lessons) map.set(meta.id, { passageId: open[i].id, passageTitle: open[i].title, meta, schemaVersion: r.value.schemaVersion });
      });
      return map;
    })().catch((e) => { refsP = null; throw e; });
  }
  return refsP;
}
async function readingRef(lessonId) { return (await readingRefs()).get(lessonId) || null; }
// Mọi Passage (1, 2, 3) dùng chung lesson.html.
const lessonHref = (ref, lid, extra = '') => `lesson.html?p=${encodeURIComponent(ref.passageId)}&l=${encodeURIComponent(lid)}${extra}`;
// Mở ngữ cảnh: tô đúng từ trong đoạn theo paragraphId + offset + độ dài.
const contextHref = (ref, lid, attemptId, item) => lessonHref(ref, lid, `&view=review&a=${encodeURIComponent(attemptId)}&vp=${encodeURIComponent(item.paragraphId)}`
  + `&vo=${item.offset}&vn=${item.surfaceForm.length}`);

// ---------- Khởi động ----------
async function boot() {
  fill(root, el('div', { class: 'ie-card ie-loading', role: 'status' }, 'Đang tải từ vựng…'));
  try { [dict, cfg] = await Promise.all([D.loadDictionary(), D.loadConfig()]); }
  catch (e) {
    const back = LID ? el('p', {}, 'Phần Reading vẫn dùng bình thường: ', el('a', { href: 'reading.html' }, 'về IELTS Reading'), '.') : el('p', {}, el('a', { href: 'reading.html' }, 'Về IELTS Reading'));
    return fill(root, errorCard(e instanceof D.VocabError ? e.message : 'Lỗi không xác định khi tải từ vựng.', boot), back);
  }
  profile = S.activeProfile();
  if (!profile) profile = await chooseProfile({ reason: 'Em nhập họ tên và chọn lớp để lưu tiến độ từ vựng của riêng em trên máy này.' });
  if (!profile) {
    return fill(root, el('div', { class: 'ie-card' }, el('p', {}, 'Em cần nhập họ tên và lớp để lưu tiến độ học từ.'),
      el('div', { class: 'ie-btn-row' }, el('button', { class: 'btn', type: 'button', onclick: boot }, 'Nhập thông tin'), el('a', { class: 'btn btn-ghost', href: 'reading.html' }, 'Về Reading'))));
  }
  cards = await DB.cardsOf(profile.id);
  VS.start();
  try { await route(); }
  catch (e) {
    fill(root, errorCard(e instanceof D.VocabError ? e.message : 'Lỗi khi mở phần từ vựng: ' + (e && e.message), () => boot()),
      el('p', {}, el('a', { href: 'reading.html' }, 'Về IELTS Reading')));
    if (!(e instanceof D.VocabError)) console.warn(e);
  }
}
async function onProfileChange(p) { profile = p; cards = await DB.cardsOf(p.id); route(); }

function route() {
  if (!LID && MODE !== 'bank' && MODE !== 'flash') return viewBank();
  switch (MODE) {
    case 'bank': return viewBank();
    case 'learn': return viewLearn(param('kind') === 'full' ? 'full' : 'quick');
    case 'flash': return viewFlash();
    case 'quiz': return viewQuiz();
    case 'review': return viewReview(param('a'));
    case 'history': return viewHistory();
    default: return viewOverview();
  }
}

function crumbs(extra) {
  return el('nav', { class: 'ie-crumbs iv-crumbs', 'aria-label': 'Đường dẫn phụ' },
    el('a', { href: 'vocab.html' }, 'Kho từ vựng'), LID ? [' / ', el('a', { href: overviewHref() }, 'Từ vựng bài')] : null, extra ? [' / ', el('span', {}, extra)] : null);
}

// ---------- Hiển thị thông tin một mục từ ----------
function speakBtn(text, label = 'Phát âm') {
  if (!SP.speechSupported()) return null;
  return el('button', { type: 'button', class: 'btn btn-sm btn-outline iv-speak', onclick: () => say(text) }, '🔊 ', label);
}
/** Phát âm; thiết bị không có giọng đọc thì chỉ báo, việc học vẫn tiếp tục. */
const say = (text) => { const fail = () => toast('Thiết bị này chưa phát được giọng đọc tiếng Anh. Em vẫn học tiếp bình thường.'); if (!SP.speak(text, fail)) fail(); };
const wordAudio = (w) => (w.audio && w.audio.text) || w.lemma;
function wordHead(w) {
  return el('div', { class: 'iv-word-head' },
    el('span', { class: 'iv-lemma', lang: 'en' }, w.lemma),
    el('span', { class: 'iv-pos' }, (w.pos ? w.pos + ' · ' + L.posLabel(w.pos) : '')),
    w.ipaGB ? el('span', { class: 'iv-ipa', lang: 'en-GB' }, w.ipaGB) : null,
    w.levelEstimate ? el('span', { class: 'ie-badge iv-level', title: 'Mức CEFR gợi ý, chỉ để tham khảo' }, w.levelEstimate + ' (tham khảo)') : null);
}
function wordDetails(w, item, { lessons } = {}) {
  const row = (k, v) => v ? el('div', { class: 'iv-row' }, el('dt', {}, k), el('dd', {}, v)) : null;
  return el('dl', { class: 'iv-details' },
    row('Nghĩa', el('strong', {}, w.meaningVi)),
    row('Diễn giải', el('span', { lang: 'en' }, w.definitionEn)),
    row('Cụm từ', w.collocations && w.collocations.length ? w.collocations.map((c) => el('span', { class: 'ie-chip', lang: 'en' }, c)) : null),
    row('Họ từ', w.wordFamily && w.wordFamily.length ? el('span', { lang: 'en' }, w.wordFamily.join(', ')) : null),
    row('Trái nghĩa', w.antonyms && w.antonyms.length ? el('span', { lang: 'en' }, w.antonyms.join(', ')) : null),
    // exampleKind "phrase": ví dụ là cụm từ chứa từ đích (kèm nghĩa), không phải câu.
    item ? row(item.exampleKind === 'phrase' ? 'Cụm từ ví dụ' : 'Ví dụ', el('span', {}, el('span', { lang: 'en', class: 'iv-ex-en' }, item.exampleEn), el('br'), el('span', { class: 'ie-muted' }, item.exampleVi))) : null,
    lessons && lessons.length ? row('Có trong bài', lessons.join(' · ')) : null);
}
function favBtn(w, lessonId, onChange) {
  const c = card(w);
  const b = el('button', { type: 'button', class: 'btn btn-sm btn-ghost iv-fav' + (c.fav ? ' is-on' : ''), 'aria-pressed': c.fav ? 'true' : 'false',
    onclick: async () => { const x = card(w); x.fav = !x.fav; await saveCard(x, lessonId); b.classList.toggle('is-on', x.fav); b.setAttribute('aria-pressed', x.fav ? 'true' : 'false'); b.lastChild.textContent = x.fav ? ' Đã lưu sao' : ' Lưu sao'; onChange && onChange(x.fav); } },
    el('span', { 'aria-hidden': 'true' }, '★'), c.fav ? ' Đã lưu sao' : ' Lưu sao');
  return b;
}

// =================== Tổng quan bài ===================
async function viewOverview() {
  const { meta, items } = await D.loadLessonVocab(LID);
  const ref = await readingRef(LID).catch(() => null);
  setTitle('Từ vựng · ' + meta.title); setCrumb('Từ vựng');
  const ids = items.map((x) => x.wordId);
  const st = L.summarize(ids, cards);
  const sessions = await DB.sessionsOf(profile.id, LID);
  const quizzes = sessions.filter((s) => s.mode === 'quiz' && s.status === 'done' && !s.parentId);
  const lastQuiz = quizzes[quizzes.length - 1];
  const bestQuiz = quizzes.reduce((b, s) => (!b || s.result.correct > b.result.correct ? s : b), null);
  const atts = S.attemptsFor(profile, LID, 'full');
  const best = S.bestOf(atts), lastAtt = atts[atts.length - 1];
  const active = (m, test = () => true) => sessions.filter((s) => s.mode === m && s.status === 'active' && test(s)).pop();
  const done = (m, test = () => true) => sessions.filter((s) => s.mode === m && s.status === 'done' && test(s)).pop();
  const nQuick = L.learnGroups(items, 'quick').flat().length;
  const reviewQ = lastAtt ? '&a=' + encodeURIComponent(lastAtt.attemptId) : '';
  const draft = S.draftsFor(profile, LID).find((x) => x.d.mode !== 'retry');
  const stat = (k, v, note) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v)), note ? el('span', { class: 'ie-muted ie-small' }, note) : null);

  // ---------- Lộ trình 4 bước: mỗi bước một nút chính. Tiến độ lấy từ phiên và thẻ đã lưu, không ước lượng. ----------
  const learnAt = (x) => `đang ở nhóm ${x.gi + 1}/${x.groups.length}` + (x.phase === 'cards' ? `, thẻ ${x.ci + 1}/${x.groups[x.gi].length}` : ', mini quiz');
  const aq = active('quick'), af = active('full'), al = [aq, af].filter(Boolean).sort((x, y) => (x.updatedAt || '').localeCompare(y.updatedAt || '')).pop();
  const learnLabel = (k) => (k === 'quick' ? `Học nhanh ${nQuick} từ` : `Học đủ ${items.length} từ`);
  const kinds = nQuick && nQuick < items.length ? ['quick', 'full'] : ['full'];          // bộ ít từ: chỉ một lựa chọn, ghi đúng số từ
  const mainKind = al ? al.mode : kinds[0], learnHref = (k) => href('learn', '&kind=' + k);
  const az = active('quiz'), ar = lastAtt && active('review', (x) => x.attemptId === lastAtt.attemptId), dr = lastAtt && done('review', (x) => x.attemptId === lastAtt.attemptId && !x.parentId);
  const steps = [
    { id: 'learn', title: 'Học từ', done: !!done('quick') || !!done('full'), resume: al,
      info: `Đã xem ${st.seen}/${st.total} từ` + (al ? ` · ${learnAt(al)}` : ''),
      main: [al ? `Tiếp tục ${learnLabel(al.mode).toLowerCase()}` : learnLabel(mainKind), learnHref(mainKind)],
      more: [...kinds.filter((k) => k !== mainKind).map((k) => [active(k) ? `Tiếp tục ${learnLabel(k).toLowerCase()}` : learnLabel(k), learnHref(k)]), ['Flashcard', href('flash', '&scope=lesson&status=all')]] },
    { id: 'quiz', title: 'Quiz', done: !!lastQuiz, resume: az,
      info: az ? `Đang làm, đã chốt ${Object.keys(az.answers).length}/${az.frozen.length} câu` : lastQuiz ? `Lần gần nhất ${lastQuiz.result.correct}/${lastQuiz.result.total}` : `${Math.min(20, items.length)} câu, chưa làm`,
      main: [az ? 'Tiếp tục Quiz' : lastQuiz ? 'Làm Quiz mới' : 'Làm Quiz', href('quiz')], more: [] },
    ref ? { id: 'read', title: 'Làm Reading', done: !!lastAtt, resume: draft && { updatedAt: draft.d.updatedAt },
      info: draft ? `Đang làm dở, đã trả lời ${Object.keys(draft.d.answers || {}).length} câu` : best ? `Tốt nhất ${best.result.correct}/${best.result.total}, đã nộp ${atts.length} lần` : 'Chưa làm',
      main: [draft ? 'Tiếp tục bài đọc' : 'Vào bài đọc', lessonHref(ref, LID)],
      more: [['Thi thử có giờ', lessonHref(ref, LID, '&start=1&m=test')], lastAtt ? ['Xem kết quả gần nhất', lessonHref(ref, LID, '&view=review&a=' + encodeURIComponent(lastAtt.attemptId))] : null].filter(Boolean) } : null,
    { id: 'review', title: 'Ôn sau đọc', done: !!dr, resume: ar, locked: !lastAtt,
      info: !lastAtt ? 'Mở sau khi em nộp bài Reading này' : ar ? `Đang ôn, đã làm ${Object.keys(ar.answers).length}/${ar.steps.length} câu` : dr ? `Đúng ${dr.result.correct}/${dr.result.total}` : `Theo lần nộp ${lastAtt.attemptNo}, chưa ôn`,
      main: [ar ? 'Tiếp tục ôn' : dr ? 'Xem lại, ôn tiếp' : 'Ôn từ sau đọc', href('review', reviewQ)], more: [] },
  ].filter(Boolean);
  // Bước nổi bật: phiên dở mới nhất, không có thì bước đầu tiên chưa làm.
  const resumed = steps.filter((x) => x.resume).sort((x, y) => (x.resume.updatedAt || '').localeCompare(y.resume.updatedAt || '')).pop();
  const now = resumed || steps.find((x) => !x.done && !x.locked) || null;
  const path = el('ol', { class: 'iv-path' }, steps.map((x, i) => el('li', { class: 'iv-step' + (x === now ? ' is-now' : '') + (x.done ? ' is-done' : '') + (x.locked ? ' is-locked' : ''), 'data-step': x.id },
    el('span', { class: 'iv-step-n', 'aria-hidden': 'true' }, x.done ? '✓' : String(i + 1)),
    el('div', { class: 'iv-step-body' }, el('h3', {}, x.title, x.done ? el('span', { class: 'ie-sr' }, ' (đã làm)') : null), el('p', {}, x.info),
      x.more.length ? el('p', { class: 'iv-step-more' }, x.more.map(([t, h]) => el('a', { href: h }, t))) : null),
    x.locked ? el('button', { type: 'button', class: 'btn btn-outline', disabled: true }, 'Chưa mở') : el('a', { class: 'btn' + (x === now ? '' : ' btn-outline'), href: x.main[1] }, x.main[0]))));
  const chip = (label, n, status) => (n ? el('a', { class: 'iv-chip', href: href('flash', '&scope=lesson&status=' + status) }, label, el('b', {}, String(n))) : el('span', { class: 'iv-chip is-off' }, label, el('b', {}, '0')));
  setView(
    profileBar(onProfileChange),
    el('section', { class: 'ie-card iv-overview' },
      el('p', { class: 'ie-eyebrow' }, (ref ? 'Reading ' + ref.passageTitle + ' · ' : '') + (meta.topic || '')),
      el('div', { class: 'iv-ov-head' }, el('h2', { class: 'iv-h2' }, meta.title),
        ref ? el('a', { class: 'iv-go-read', href: lessonHref(ref, LID) }, 'Vào bài đọc ngay →') : null),
      el('p', { class: 'ie-muted ie-small' }, 'Các bước chỉ là gợi ý, em có thể vào bài đọc bất cứ lúc nào. Học từ không tính giờ và không cộng vào điểm Reading.'),
      path,
      el('h3', { class: 'ie-h3' }, `${items.length} từ của bài này`),
      el('div', { class: 'iv-chips' }, chip('Cần ôn', st.due, 'due'), chip('Chưa nhớ', st.unsure, 'hard'), chip('Đánh sao', st.fav, 'fav')),
      el('p', { class: 'ie-small iv-ov-links' }, el('a', { href: 'vocab.html' }, 'Kho từ của tôi (mọi bài)'), el('a', { href: href('history') }, 'Lịch sử học từ')),
      el('h3', { class: 'ie-h3' }, 'Tiến độ của ' + profile.name),
      el('dl', { class: 'ie-stat-grid iv-stats' },
        stat('Đã xem', `${st.seen}/${st.total}`, 'đã xem chưa chắc đã nhớ'),
        stat('Chưa chắc / khó', st.unsure),
        stat('Đã thuộc', st.mastered, 'theo lịch ôn, lần gần nhất chọn Nhớ hoặc Dễ'),
        stat('Tự nhận đã biết', st.known),
        stat('Đến hạn ôn', st.due),
        stat('Điểm Quiz', lastQuiz ? `${lastQuiz.result.correct}/${lastQuiz.result.total}` : '–', bestQuiz && quizzes.length > 1 ? `tốt nhất ${bestQuiz.result.correct}/${bestQuiz.result.total}` : 'lần gần nhất'),
        stat('Điểm Reading', best ? `${best.result.correct}/${best.result.total}` : '–', 'tốt nhất, tính riêng với từ vựng')),
      el('p', { class: 'ie-muted ie-small' }, 'Điểm Quiz và các phiên học từ được lưu riêng, không cộng vào điểm Reading.')),
    el('p', {}, el('a', { href: ref ? 'passage.html?p=' + encodeURIComponent(ref.passageId) : 'reading.html' }, '← Về danh sách bài'), ' · ', el('a', { href: 'vocab.html' }, 'Kho từ vựng của tôi')));
}

// =================== Câu hỏi trắc nghiệm dùng chung ===================
/** Một câu trắc nghiệm. Phương án chỉ mang chỉ số trong DOM; id phương án/đáp án nằm trong bộ nhớ. */
function mcq(q, { chosen, locked, pending, onPick, onLock, promptNode, title }) {
  const name = 'iv-opt-' + Math.random().toString(36).slice(2, 8);
  let pick = chosen || pending ? q.options.findIndex((o) => o.id === (chosen || pending)) : -1;
  const list = el('div', { class: 'iv-options', role: 'radiogroup', 'aria-label': 'Các phương án' }, q.options.map((o, i) => {
    const input = el('input', { type: 'radio', name, value: String(i), checked: i === pick, disabled: locked, onchange: () => { pick = i; lockBtn.disabled = false; if (onPick) onPick(o.id); } });
    const cls = ['iv-opt'];
    if (locked) { if (o.id === q.answerId) cls.push('is-correct'); else if (i === pick) cls.push('is-wrong'); }
    return el('label', { class: cls.join(' ') }, input, el('span', { class: 'iv-opt-key', 'aria-hidden': 'true' }, 'ABCD'[i]), el('span', { lang: /[ăâđêôơưáàảãạ]/i.test(o.text) ? 'vi' : 'en' }, o.text));
  }));
  const lockBtn = el('button', { type: 'button', class: 'btn', disabled: locked || pick < 0, onclick: () => { if (pick < 0 || lockBtn.dataset.done) return; lockBtn.dataset.done = '1'; lockBtn.disabled = true; onLock(q.options[pick].id); } }, 'Chốt đáp án');
  const ok = locked && L.isCorrect(q, chosen);
  const node = el('div', { class: 'iv-q' },
    el('p', { class: 'iv-q-title' }, title || TYPE_TITLE[q.type] || 'Chọn đáp án'),
    promptNode || el('p', { class: 'iv-q-prompt', lang: q.type === 'vi_en' ? 'vi' : 'en' }, q.prompt),
    list,
    locked ? el('p', { class: 'iv-feedback ' + (ok ? 'is-ok' : 'is-bad'), role: 'status' }, ok ? '✓ Đúng' : '✗ Chưa đúng. Đáp án: ', ok ? null : el('strong', {}, (q.options.find((o) => o.id === q.answerId) || {}).text || '')) : null,
  );
  return { node, lockBtn };
}

/** Chạy danh sách câu trắc nghiệm theo phiên (answers: qid → optionId), lưu sau mỗi lần chốt. */
function runMcq(host, qs, sess, { save, onDone, label }) {
  const draw = () => {
    const i = Math.min(sess.idx || 0, qs.length - 1), q = qs[i];
    const chosen = sess.answers[q.id];
    const locked = !!chosen;
    const go = async (j) => { sess.idx = j; await save(); draw(); focusQ(host); };
    const next = el('button', { type: 'button', class: 'btn', onclick: async () => {
      if (next.dataset.done) return; next.dataset.done = '1';                 // bấm liên tiếp chỉ tính một lần
      if (i >= qs.length - 1) { next.disabled = true; await onDone(); return; }
      await go(i + 1);
    } }, i >= qs.length - 1 ? 'Xem kết quả' : 'Câu tiếp →');
    const back = el('button', { type: 'button', class: 'btn btn-ghost', disabled: i === 0, onclick: () => go(i - 1) }, '← Câu trước');
    const q1 = mcq(q, { chosen, locked, pending: (sess.picks || {})[q.id],
      onPick: async (optId) => { (sess.picks || (sess.picks = {}))[q.id] = optId; await save(); },
      onLock: async (optId) => { sess.answers[q.id] = optId; if (sess.picks) delete sess.picks[q.id]; await save(); draw(); const n = $('.iv-thumb .btn:not(.btn-ghost)', host); if (n) n.focus({ preventScroll: true }); } });
    fill(host,
      el('p', { class: 'iv-progress' }, `${label || 'Câu'} ${i + 1}/${qs.length}`, el('span', { class: 'iv-bar', 'aria-hidden': 'true' }, el('span', { style: `width:${Math.round((Object.keys(sess.answers).length / qs.length) * 100)}%` }))),
      q1.node, el('div', { class: 'iv-thumb' }, back, locked ? next : q1.lockBtn));
  };
  draw();
}
const focusQ = (host) => { const t = $('.iv-q-title', host); if (t) { t.tabIndex = -1; t.focus({ preventScroll: false }); } };

// =================== Học nhanh / Học đủ ===================
async function viewLearn(kind) {
  const { meta, items } = await D.loadLessonVocab(LID);
  const byId = new Map(items.map((x) => [x.wordId, x]));
  const title = `${MODE_LABEL[kind]} ${L.learnGroups(items, kind, cfg.setSize || 10).flat().length} từ`;
  setTitle(title + ' · ' + meta.title); setCrumb(title);
  let sess = (await DB.sessionsOf(profile.id, LID)).filter((s) => s.mode === kind && s.status === 'active').pop();
  const fresh = () => ({ profileId: profile.id, lessonId: LID, sessionId: S.uid('vs-'), mode: kind, status: 'active', createdAt: new Date().toISOString(), startedAt: Date.now(),
    groups: L.learnGroups(items, kind, cfg.setSize || 10), gi: 0, ci: 0, phase: 'cards', mini: null, miniResults: [], rated: {} });
  if (!sess) { sess = fresh(); await DB.putSession(sess); }
  const save = () => DB.putSession(sess);
  const host = el('div', { class: 'iv-learn' });
  setView(crumbs(title), el('section', { class: 'ie-card' },
    el('div', { class: 'iv-learn-top' }, el('h2', { class: 'iv-h2' }, title),
      el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: async () => {
        const v = await modal({ title: 'Học lại từ đầu?', body: el('p', {}, 'Phiên đang học sẽ được đóng lại (tiến độ các thẻ vẫn giữ).'), buttons: [{ label: 'Học lại từ đầu', value: 'ok' }, { label: 'Không', value: null, cls: 'btn-ghost' }] });
        if (v !== 'ok') return; sess.status = 'abandoned'; await save(); sess = fresh(); await save(); draw();
      } }, 'Học lại từ đầu')),
    host));

  const keyHandler = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('dialog[open]')) return;
    if (sess.phase !== 'cards' || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'p') { const w = dict[sess.groups[sess.gi][sess.ci]]; say(wordAudio(w)); }
    else if (k === 's') { const b = $('.iv-fav', host); if (b) b.click(); }
    else if (k === 'arrowleft') { const b = $('[data-act="back"]', host); if (b && !b.disabled) b.click(); }
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', keyHandler); onCleanup(() => document.removeEventListener('keydown', keyHandler));

  async function draw() {
    SP.stop();
    if (sess.status === 'done') return drawDone();
    const group = sess.groups[sess.gi];
    if (sess.phase === 'mini') return drawMini(group);
    const w = dict[group[sess.ci]], item = byId.get(group[sess.ci]);
    const rate = async (known) => {
      if (host.dataset.busy) return; host.dataset.busy = '1';
      const c = card(w.id);
      if (known) { c.known = known; sess.rated[w.id] = known; }
      c.views = (c.views || 0) + 1; c.firstSeenAt = c.firstSeenAt || Date.now();
      await saveCard(c, LID);
      if (sess.ci < group.length - 1) sess.ci++;
      else { sess.phase = 'mini'; sess.mini = null; }
      await save(); delete host.dataset.busy; draw(); focusQ(host);
    };
    const c = card(w.id);
    fill(host,
      el('p', { class: 'iv-progress' }, `Nhóm ${sess.gi + 1}/${sess.groups.length} · Thẻ ${sess.ci + 1}/${group.length}`,
        el('span', { class: 'iv-bar', 'aria-hidden': 'true' }, el('span', { style: `width:${Math.round(((sess.ci) / group.length) * 100)}%` }))),
      el('article', { class: 'iv-card-full', 'aria-label': 'Thẻ từ' },
        el('p', { class: 'iv-q-title ie-sr' }, 'Thẻ ' + (sess.ci + 1)),
        wordHead(w), el('div', { class: 'ie-btn-row' }, speakBtn(wordAudio(w)), favBtn(w.id, LID)),
        wordDetails(w, item),
        c.known ? el('p', { class: 'ie-muted ie-small' }, 'Lần trước em chọn: ' + ({ known: 'Đã biết', unsure: 'Chưa chắc', unknown: 'Chưa biết' })[c.known]) : null),
      el('div', { class: 'iv-rate3 iv-thumb', role: 'group', 'aria-label': 'Em biết từ này chưa?' },
        el('button', { type: 'button', class: 'btn iv-known', onclick: () => rate('known') }, 'Đã biết'),
        el('button', { type: 'button', class: 'btn btn-outline iv-unsure', onclick: () => rate('unsure') }, 'Chưa chắc'),
        el('button', { type: 'button', class: 'btn btn-outline iv-unknown', onclick: () => rate('unknown') }, 'Chưa biết')),
      el('div', { class: 'ie-btn-row' },
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', 'data-act': 'back', disabled: sess.ci === 0, onclick: async () => { sess.ci = Math.max(0, sess.ci - 1); await save(); draw(); } }, '← Quay lại'),
        el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => rate(null) }, 'Tiếp tục →'),
        el('a', { class: 'btn btn-sm btn-ghost', href: overviewHref() }, 'Tạm dừng')),
      el('p', { class: 'ie-muted ie-small' }, 'Phím tắt: P phát âm · S lưu sao · ← quay lại. Tiến độ được lưu ngay, lần sau tiếp tục đúng thẻ này.'));
  }

  async function drawMini(group) {
    const bank = await D.loadQuiz(LID);
    if (!sess.mini) { sess.mini = { items: L.miniQuiz(group, bank, Math.min(5, group.length)), answers: {}, idx: 0 }; await save(); }
    const qs = L.thaw(sess.mini.items.map((x) => ({ qid: x.qid, order: x.order })), bank);
    const box = el('div');
    fill(host, el('h3', { class: 'ie-h3' }, `Mini quiz nhóm ${sess.gi + 1}`), el('p', { class: 'ie-muted ie-small' }, `${qs.length} từ khác nhau trong nhóm vừa học. Chỉ xem đáp án sau khi chốt.`), box);
    runMcq(box, qs, sess.mini, { save, label: 'Câu', onDone: async () => {
      const correct = qs.filter((q) => L.isCorrect(q, sess.mini.answers[q.id])).length;
      if (!sess.miniResults[sess.gi]) { // chỉ ghi một lần dù tải lại trang
        sess.miniResults[sess.gi] = { correct, total: qs.length }; await save();
        for (const q of qs) await markQuiz(q.wordId, L.isCorrect(q, sess.mini.answers[q.id]), LID);
      }
      const last = sess.gi >= sess.groups.length - 1;
      fill(host,
        el('div', { class: 'iv-result' }, el('span', { class: 'ie-score-big' }, `${correct}/${qs.length}`), el('span', {}, ' câu mini quiz đúng')),
        el('div', { class: 'ie-btn-row' }, el('button', { type: 'button', class: 'btn', onclick: async () => {
          if (last) await finishLearn(); else { sess.gi++; sess.ci = 0; sess.phase = 'cards'; sess.mini = null; await save(); }
          draw(); focusQ(host);
        } }, last ? 'Hoàn thành' : 'Sang nhóm ' + (sess.gi + 2))));
      await save();
    } });
  }
  async function finishLearn() {
    const all = sess.groups.flat();
    const vals = Object.values(sess.rated);
    const correct = sess.miniResults.reduce((s, r) => s + (r ? r.correct : 0), 0), total = sess.miniResults.reduce((s, r) => s + (r ? r.total : 0), 0);
    sess.status = 'done'; sess.finishedAt = new Date().toISOString();
    sess.result = { correct, total };
    sess.report = { studied: all.length, total: all.length, score: correct, remembered: vals.filter((v) => v === 'known').length, needReview: vals.filter((v) => v !== 'known').length, durationSec: (Date.now() - sess.startedAt) / 1000 };
    await save(); VS.enqueue(profile, sess);
  }
  async function drawDone() {
    const ref = await readingRef(LID).catch(() => null);
    const r = sess.report || {};
    fill(host,
      el('div', { class: 'ie-alert ie-alert-ok' }, `Em đã học xong ${r.studied} từ. Tự nhận đã biết ${r.remembered}, cần ôn ${r.needReview}. Mini quiz đúng ${sess.result.correct}/${sess.result.total}.`),
      el('p', { class: 'ie-muted ie-small' }, VS.label(VS.stateOf(sess.sessionId))),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: href('quiz') }, 'Làm Quiz trước đọc'), el('a', { class: 'btn btn-outline', href: href('flash', '&scope=lesson') }, 'Flashcard'),
        ref ? el('a', { class: 'btn btn-outline', href: lessonHref(ref, LID) }, 'Luyện đọc') : null,
        el('button', { type: 'button', class: 'btn btn-ghost', onclick: async () => { sess = fresh(); await save(); draw(); } }, 'Học lại'),
        el('a', { class: 'btn btn-ghost', href: overviewHref() }, 'Về tổng quan')));
  }
  draw();
}
const isTyping = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

// =================== Quiz trước đọc ===================
async function viewQuiz() {
  const { meta, items } = await D.loadLessonVocab(LID);
  const bank = await D.loadQuiz(LID);
  setTitle('Quiz từ vựng · ' + meta.title); setCrumb('Quiz');
  const all = await DB.sessionsOf(profile.id, LID);
  let sess = all.filter((s) => s.mode === 'quiz' && s.status === 'active').pop();
  const lastWrong = () => { const d = all.filter((s) => s.mode === 'quiz' && s.status === 'done' && !s.parentId).pop(); return d ? d.result.wrongWords : []; };
  const create = async (frozen, parentId) => {
    sess = { profileId: profile.id, lessonId: LID, sessionId: S.uid('vq-'), mode: 'quiz', parentId: parentId || null, status: 'active', createdAt: new Date().toISOString(), startedAt: Date.now(), frozen, answers: {}, idx: 0 };
    await DB.putSession(sess);
  };
  if (!sess) {
    const ids = items.map((x) => x.wordId);
    await create(L.freezeQuiz(quiz20(items, bank, { states: statesOf(ids), failed: lastWrong(), now: Date.now() })));
  }
  const host = el('div', { class: 'iv-quiz' });
  setView(crumbs('Quiz'), el('section', { class: 'ie-card' },
    el('h2', { class: 'iv-h2' }, 'Quiz trước đọc'),
    el('p', { class: 'ie-muted ie-small' }, 'Chốt từng câu để xem đúng sai. Điểm lưu riêng, không cộng vào Reading.'),
    host));
  const draw = () => {
    const qs = L.thaw(sess.frozen, bank);
    if (sess.status === 'done') return drawResult(qs);
    runMcq(host, qs, sess, { save: () => DB.putSession(sess), label: sess.parentId ? 'Luyện lại câu' : 'Câu', onDone: async () => {
      const wrong = qs.filter((q) => !L.isCorrect(q, sess.answers[q.id]));
      for (const q of qs) await markQuiz(q.wordId, L.isCorrect(q, sess.answers[q.id]), LID);
      sess.status = 'done'; sess.finishedAt = new Date().toISOString();
      sess.result = { correct: qs.length - wrong.length, total: qs.length, wrongWords: wrong.map((q) => q.wordId), wrongQids: wrong.map((q) => q.id) };
      sess.report = { studied: qs.length, total: qs.length, score: qs.length - wrong.length, remembered: qs.length - wrong.length, needReview: wrong.length, durationSec: (Date.now() - sess.startedAt) / 1000 };
      await DB.putSession(sess); VS.enqueue(profile, sess);
      draw(); focusQ(host);
    } });
  };
  const drawResult = async (qs) => {
    const r = sess.result, ref = await readingRef(LID).catch(() => null);
    const wrong = qs.filter((q) => r.wrongQids.includes(q.id));
    fill(host,
      el('div', { class: 'iv-result' }, el('span', { class: 'ie-score-big iv-q-title', tabindex: -1 }, `${r.correct}/${r.total}`), el('span', {}, sess.parentId ? ' câu luyện lại đúng' : ' câu đúng')),
      el('p', { class: 'ie-muted ie-small' }, VS.label(VS.stateOf(sess.sessionId))),
      el('div', { class: 'ie-btn-row' },
        wrong.length ? el('button', { type: 'button', class: 'btn', onclick: async () => {
          await create(wrong.map((q) => ({ qid: q.id, order: shuffle(q.options).map((o) => o.id) })), sess.sessionId); draw(); focusQ(host);
        } }, `Ôn từ sai (${wrong.length})`) : null,
        ref ? el('a', { class: 'btn' + (wrong.length ? ' btn-outline' : ''), href: lessonHref(ref, LID) }, 'Quay về bài đọc') : null,
        el('button', { type: 'button', class: 'btn btn-ghost', onclick: async () => { const ids = items.map((x) => x.wordId); await create(L.freezeQuiz(quiz20(items, bank, { states: statesOf(ids), failed: r.wrongWords, now: Date.now() }))); draw(); } }, 'Làm Quiz mới'),
        el('a', { class: 'btn btn-ghost', href: overviewHref() }, 'Về tổng quan')),
      ...(wrong.length ? [el('h3', { class: 'ie-h3' }, 'Câu chưa đúng'), el('ol', { class: 'iv-wrong-list' }, wrong.map((q) => el('li', {},
        el('span', { class: 'ie-muted ie-small' }, TYPE_TITLE[q.type] + ': '), el('span', {}, q.prompt), ' → ', el('strong', {}, (q.options.find((o) => o.id === q.answerId) || {}).text),
        ' · em chọn: ', (q.options.find((o) => o.id === sess.answers[q.id]) || {}).text || '(trống)')))] : [el('p', { class: 'ie-alert ie-alert-ok' }, 'Em đã trả lời đúng tất cả.')]));
  };
  draw();
}

// =================== Ôn sau đọc ===================
async function viewReview(attemptId) {
  const { meta, items } = await D.loadLessonVocab(LID);
  setTitle('Ôn từ sau khi đọc · ' + meta.title); setCrumb('Ôn sau đọc');
  const attempt = attemptId ? S.findAttempt(profile, LID, attemptId) : null;
  if (!attempt || attempt.kind !== 'full' || attempt.lessonId !== LID || attempt.profileId !== profile.id) {
    return setView(crumbs('Ôn sau đọc'), el('div', { class: 'ie-card' },
      el('p', {}, '🔒 Phần ôn sau đọc chỉ mở với một lần nộp bài Reading này của học sinh ', el('strong', {}, profile.name), ' trên máy này.'),
      el('p', { class: 'ie-muted ie-small' }, 'Phần này có câu gốc trong bài đọc nên chỉ hiện sau khi nộp. Đây là quy ước luyện tập, không phải cơ chế bảo mật đề.'),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: overviewHref() }, 'Về tổng quan từ vựng'))));
  }
  const bank = await D.loadQuiz(LID);
  const ref = await readingRef(LID).catch(() => null);
  let reading = null;
  if (ref) { try { reading = (await loadLesson(ref.passageId, LID)).lesson; } catch (e) { reading = null; } }
  const paraText = (pid) => reading ? ((reading.paragraphs.find((p) => p.id === pid) || {}).text || null) : null;
  const paraLabel = (pid) => reading ? ((reading.paragraphs.find((p) => p.id === pid) || {}).label || '') : '';
  const byId = new Map(items.map((x) => [x.wordId, x]));
  const all = await DB.sessionsOf(profile.id, LID);
  let sess = all.filter((s) => s.mode === 'review' && s.status === 'active' && s.attemptId === attempt.attemptId).pop();
  const optsOf = (w, type) => { const q = bank.find((x) => x.wordId === w && x.type === type); return q ? shuffle(q.options).map((o) => o.id) : null; };
  const create = async (steps, parentId) => {
    sess = { profileId: profile.id, lessonId: LID, sessionId: S.uid('vr-'), mode: 'review', attemptId: attempt.attemptId, parentId: parentId || null, status: 'active', createdAt: new Date().toISOString(), startedAt: Date.now(), steps, answers: {}, idx: 0 };
    await DB.putSession(sess);
  };
  if (!sess) {
    const missed = attempt.result.rows.filter((r) => r.status !== 'correct').map((r) => r.id);
    const q = all.filter((s) => s.mode === 'quiz' && s.status === 'done' && !s.parentId).pop();
    const ranked = rank(items, { states: statesOf(items.map((x) => x.wordId)), missed, failed: q ? q.result.wrongWords : [], now: Date.now() }).slice(0, cfg.reviewCount || 20);
    const per = Math.ceil(ranked.length / 4);
    await create(ranked.map((x, i) => { const kind = Math.min(4, Math.floor(i / per) + 1); return { wordId: x.wordId, kind, order: kind === 2 ? optsOf(x.wordId, 'en_vi') : kind === 3 ? optsOf(x.wordId, 'paraphrase') : null }; }));
  }
  const save = () => DB.putSession(sess);
  const host = el('div', { class: 'iv-review' });
  setView(crumbs('Ôn sau đọc'), el('section', { class: 'ie-card' },
    el('h2', { class: 'iv-h2' }, 'Ôn từ sau khi đọc'),
    el('p', { class: 'ie-muted ie-small' }, `Theo lần nộp ${attempt.attemptNo} (${attempt.result.correct}/${attempt.result.total}, ${fmtDate(attempt.submittedAt)}). Ưu tiên từ liên quan tới câu sai/bỏ trống và từ sai trong Quiz. Sai ở đây không có nghĩa là em không biết từ; kết quả lưu riêng.`),
    host));
  const PART = { 1: 'Điền đúng dạng từ xuất hiện trong bài', 2: 'Chọn nghĩa tiếng Việt của từ được đánh dấu', 3: 'Chọn cách diễn đạt gần nghĩa theo ngữ cảnh', 4: 'Gõ từ gốc theo nghĩa, từ loại và câu ví dụ' };
  const markSentence = (item) => { const [a, b, c] = L.splitSentence(item, paraText(item.paragraphId)); return el('p', { class: 'iv-source', lang: 'en' }, a, el('mark', { class: 'iv-mark' }, b), c); };
  const optionsQ = (step, type) => { const q = bank.find((x) => x.wordId === step.wordId && x.type === type); const opts = new Map(q.options.map((o) => [o.id, o])); return { ...q, options: (step.order || q.options.map((o) => o.id)).map((id) => opts.get(id)) }; };

  function reveal(step, ans) {
    const w = dict[step.wordId], item = byId.get(step.wordId);
    const diff = item.surfaceForm.toLowerCase() !== w.lemma.toLowerCase();
    return el('div', { class: 'iv-reveal' },
      el('p', { class: 'iv-feedback ' + (ans.correct ? 'is-ok' : 'is-bad'), role: 'status' }, ans.correct ? '✓ Đúng' : '✗ Chưa đúng',
        step.kind === 1 ? [' · Đáp án: ', el('strong', { lang: 'en' }, item.review.answer)] : step.kind === 4 ? [' · Đáp án: ', el('strong', { lang: 'en' }, w.lemma)] : null),
      wordHead(w),
      el('p', { class: 'ie-small' }, diff ? ['Từ gốc (lemma) là ', el('strong', { lang: 'en' }, w.lemma), '; trong bài từ xuất hiện ở dạng ', el('strong', { lang: 'en' }, item.surfaceForm), ' (dạng biến đổi theo ngữ pháp của câu). Khi tra từ điển hoặc ghi chép, dùng từ gốc; khi điền vào câu, dùng đúng dạng.']
        : ['Trong bài từ xuất hiện đúng ở dạng gốc ', el('strong', { lang: 'en' }, w.lemma), '.']),
      wordDetails(w, item),
      el('p', { class: 'ie-muted ie-small' }, 'Câu gốc trong bài' + (paraLabel(item.paragraphId) ? ' (đoạn ' + paraLabel(item.paragraphId) + ')' : '') + ':'), markSentence(item),
      ref ? el('a', { class: 'btn btn-sm btn-outline', href: contextHref(ref, LID, attempt.attemptId, item) }, 'Xem trong bài đọc') : null);
  }

  function draw() {
    SP.stop();
    if (sess.status === 'done') return drawDone();
    const i = sess.idx, step = sess.steps[i], ans = sess.answers[i];
    const w = dict[step.wordId], item = byId.get(step.wordId);
    const prevKind = i > 0 ? sess.steps[i - 1].kind : 0;
    const next = el('button', { type: 'button', class: 'btn', onclick: async () => { if (next.dataset.done) return; next.dataset.done = '1'; if (i >= sess.steps.length - 1) await finish(); else { sess.idx++; await save(); } draw(); focusQ(host); } }, i >= sess.steps.length - 1 ? 'Xem kết quả' : 'Tiếp →');
    const commit = async (value, correct) => { if (sess.answers[i]) return; sess.answers[i] = { value, correct }; await save(); draw(); };
    let body;
    if (step.kind === 1 || step.kind === 4) {
      const n = step.kind === 1 ? L.blanksIn(item.review.prompt) : 0;
      const input = el('input', { class: 'ie-input iv-type', type: 'text', id: 'iv-type', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', disabled: !!ans, value: ans ? ans.value : '' });
      const go = el('button', { type: 'button', class: 'btn', disabled: !!ans, onclick: () => { const v = input.value; if (!v.trim()) { toast('Em nhập câu trả lời trước khi chấm.'); return; } go.disabled = true; commit(v, checkSpelling(v, step.kind === 1 ? item.review.answer : w.lemma)); } }, 'Chấm');
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
      const ex = step.kind === 4 ? L.blankExample(item.exampleEn, w.lemma) : null;
      body = [
        step.kind === 1 ? el('p', { class: 'iv-source', lang: 'en' }, item.review.prompt.split('____').flatMap((part, k, arr) => k < arr.length - 1 ? [part, el('span', { class: 'iv-gap', 'aria-label': 'chỗ trống' }, '_____')] : [part])) : null,
        step.kind === 1 && n > 1 ? el('p', { class: 'ie-alert ie-alert-warn' }, `Câu này có ${n} chỗ trống cùng một từ. Em nhập một lần, đáp án áp dụng cho tất cả ${n} ô.`) : null,
        step.kind === 1 ? el('p', { class: 'ie-muted ie-small' }, 'Gợi ý nghĩa: ' + w.meaningVi) : null,
        step.kind === 4 ? el('dl', { class: 'iv-details' }, el('div', { class: 'iv-row' }, el('dt', {}, 'Nghĩa'), el('dd', {}, el('strong', {}, w.meaningVi))), el('div', { class: 'iv-row' }, el('dt', {}, 'Từ loại'), el('dd', {}, (w.pos ? w.pos + ' · ' + L.posLabel(w.pos) : ''))),
          ex ? el('div', { class: 'iv-row' }, el('dt', {}, 'Ví dụ'), el('dd', { lang: 'en' }, ex)) : null) : null,
        el('label', { for: 'iv-type', class: 'ie-label' }, step.kind === 1 ? 'Từ cần điền (đúng dạng trong câu)' : 'Từ gốc (lemma)'),
        el('div', { class: 'iv-type-row' }, input, go),
      ];
    } else {
      const q = optionsQ(step, step.kind === 2 ? 'en_vi' : 'paraphrase');
      const m = mcq(q, { chosen: ans && ans.value, locked: !!ans, title: ' ', promptNode: markSentence(item), onLock: (id) => commit(id, L.isCorrect(q, id)) });
      body = [m.node, ans ? null : el('div', { class: 'iv-thumb' }, m.lockBtn)];
    }
    fill(host,
      el('p', { class: 'iv-progress' }, `Phần ${step.kind}/4 · Câu ${i + 1}/${sess.steps.length}`),
      el('h3', { class: 'ie-h3 iv-q-title', tabindex: -1 }, PART[step.kind]),
      step.kind !== prevKind ? el('p', { class: 'ie-muted ie-small' }, 'Bắt đầu phần ' + step.kind + '.') : null,
      ...[].concat(body).filter(Boolean),
      ans ? reveal(step, ans) : null,
      ans ? el('div', { class: 'iv-thumb' }, next) : null);
    if (!ans) { const t = $('#iv-type', host); if (t) setTimeout(() => t.focus(), 0); }
  }
  async function finish() {
    const vals = sess.steps.map((_, i) => sess.answers[i] || { correct: false });
    const correct = vals.filter((x) => x.correct).length;
    sess.status = 'done'; sess.finishedAt = new Date().toISOString();
    sess.result = { correct, total: sess.steps.length, wrongWords: sess.steps.filter((_, i) => !vals[i].correct).map((s) => s.wordId),
      byPart: [1, 2, 3, 4].map((k) => ({ part: k, correct: sess.steps.filter((s, i) => s.kind === k && vals[i].correct).length, total: sess.steps.filter((s) => s.kind === k).length })) };
    sess.report = { studied: sess.steps.length, total: sess.steps.length, score: correct, remembered: correct, needReview: sess.steps.length - correct, durationSec: (Date.now() - sess.startedAt) / 1000 };
    await save(); VS.enqueue(profile, sess);
  }
  function drawDone() {
    const r = sess.result;
    fill(host,
      el('div', { class: 'iv-result' }, el('span', { class: 'ie-score-big iv-q-title', tabindex: -1 }, `${r.correct}/${r.total}`), el('span', {}, sess.parentId ? ' từ ôn lại đúng' : ' câu ôn đúng')),
      el('table', { class: 'ie-type-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Phần'), el('th', { scope: 'col' }, 'Đúng'))),
        el('tbody', {}, r.byPart.filter((p) => p.total).map((p) => el('tr', {}, el('th', { scope: 'row' }, p.part + '. ' + PART[p.part]), el('td', {}, `${p.correct}/${p.total}`))))),
      el('p', { class: 'ie-muted ie-small' }, VS.label(VS.stateOf(sess.sessionId))),
      r.wrongWords.length ? el('p', {}, 'Từ cần ôn thêm: ', r.wrongWords.map((w) => el('span', { class: 'ie-chip', lang: 'en' }, dict[w].lemma))) : el('p', { class: 'ie-alert ie-alert-ok' }, 'Em đã làm đúng tất cả.'),
      el('div', { class: 'ie-btn-row' },
        r.wrongWords.length ? el('button', { type: 'button', class: 'btn', onclick: async () => {
          const steps = sess.steps.filter((s) => r.wrongWords.includes(s.wordId)).map((s) => ({ ...s, order: s.order ? shuffle(s.order) : null }));
          await create(steps, sess.sessionId); draw(); focusQ(host);
        } }, 'Ôn lại từ sai') : null,
        ref ? el('a', { class: 'btn btn-outline', href: lessonHref(ref, LID, '&view=review&a=' + encodeURIComponent(attempt.attemptId)) }, 'Về kết quả Reading') : null,
        el('a', { class: 'btn btn-ghost', href: overviewHref() }, 'Về tổng quan từ vựng')));
  }
  draw();
}

// =================== Flashcard ===================
const DIRS = [['en_vi', 'Anh → Việt'], ['vi_en', 'Việt → Anh'], ['def', 'Giải nghĩa Anh → đoán từ'], ['listen', 'Nghe → đoán từ']];
async function viewFlash() {
  const lessonsAll = LID ? null : await D.loadAllLessons();
  const idx = await D.loadIndex();
  const titleOf = Object.fromEntries(idx.lessons.map((l) => [l.lessonId, l.title]));
  let thisLesson = LID ? await D.loadLessonVocab(LID) : null;
  setTitle('Flashcard' + (thisLesson ? ' · ' + thisLesson.meta.title : ' · mọi bài')); setCrumb('Flashcard');
  const saved = S.prefs().vocabFlash || {};
  const f = { scope: LID ? ((param('scope') || saved.scope) === 'all' ? 'all' : 'lesson') : 'all', status: param('status') || saved.status || 'all', topic: saved.topic || '', level: saved.level || '', pos: saved.pos || '', dir: saved.dir || 'en_vi', shuffle: saved.shuffle !== false };
  if (f.dir === 'listen' && !SP.speechSupported()) f.dir = 'en_vi';
  const topics = [...new Set(Object.values(dict).flatMap((w) => w.topics || []))].sort();
  const sel = (id, label, key, opts) => el('label', { class: 'iv-filter' }, el('span', {}, label),
    el('select', { class: 'ie-input ie-input-sm', id, onchange: (e) => { f[key] = e.target.value; } }, opts.map(([v, t]) => el('option', { value: v, selected: f[key] === v }, t))));
  const deckHost = el('div', { class: 'iv-deck' });
  const summary = el('summary', {}), box = el('details', { class: 'iv-filter-box' }, summary);
  const paintSummary = () => { summary.textContent = 'Bộ lọc: ' + [f.scope === 'lesson' ? 'từ của bài này' : 'kho từ mọi bài', { all: 'tất cả thẻ', due: 'cần ôn', hard: 'chưa nhớ', fav: 'đánh sao' }[f.status], DIRS.find((d) => d[0] === f.dir)[1]].join(' · '); };
  const form = el('form', { class: 'iv-filters', onsubmit: (e) => { e.preventDefault(); S.setPref('vocabFlash', f); box.open = false; start(); } },
    LID ? sel('iv-f-scope', 'Phạm vi', 'scope', [['lesson', 'Từ của bài này'], ['all', 'Kho từ mọi bài']]) : null,
    sel('iv-f-status', 'Thẻ', 'status', [['all', 'Tất cả'], ['due', 'Cần ôn'], ['hard', 'Chưa nhớ'], ['fav', 'Đánh sao']]),
    sel('iv-f-topic', 'Chủ đề', 'topic', [['', 'Mọi chủ đề'], ...topics.map((t) => [t, t])]),
    sel('iv-f-level', 'Mức tham khảo', 'level', [['', 'Mọi mức'], ['B1', 'B1'], ['B2', 'B2'], ['C1', 'C1']]),
    sel('iv-f-pos', 'Từ loại', 'pos', [['', 'Mọi từ loại'], ['N', 'Danh từ'], ['V', 'Động từ'], ['Adj', 'Tính từ']]),
    sel('iv-f-dir', 'Chiều thẻ', 'dir', DIRS.filter(([v]) => v !== 'listen' || SP.speechSupported())),
    el('label', { class: 'iv-filter iv-check' }, el('input', { type: 'checkbox', id: 'iv-f-shuffle', checked: f.shuffle, onchange: (e) => { f.shuffle = e.target.checked; } }), el('span', {}, 'Trộn thẻ')),
    el('button', { type: 'submit', class: 'btn btn-sm' }, 'Áp dụng'));
  setView(crumbs('Flashcard'), el('section', { class: 'ie-card' }, el('h2', { class: 'iv-h2 ie-sr' }, 'Flashcard'), box, deckHost));
  box.append(form);

  let queue = [], current = null, flipped = false, busy = false, sess = null, waitT = 0;
  onCleanup(() => clearInterval(waitT));
  async function entries() {
    if (f.scope === 'lesson' && thisLesson) return thisLesson.items.map((item) => ({ word: dict[item.wordId], item, lessons: [titleOf[LID]] }));
    const ls = lessonsAll || await D.loadAllLessons();
    const map = new Map();
    for (const l of ls) for (const item of l.items) {
      const e = map.get(item.wordId);
      if (e) e.lessons.push(titleOf[l.meta.lessonId]);
      else map.set(item.wordId, { word: dict[item.wordId], item, lessons: [titleOf[l.meta.lessonId]], lessonId: l.meta.lessonId });
    }
    return [...map.values()];
  }
  async function start() {
    clearInterval(waitT); paintSummary();
    const list = L.filterDeck(await entries(), cards, f);
    if (!list.length) {
      fill(deckHost, el('div', { class: 'ie-alert ie-alert-warn' }, ({ due: 'Chưa có thẻ nào đến hạn. Em có thể học tự do trong lúc chờ.', hard: 'Không có từ nào đang ở mục chưa nhớ.', fav: 'Em chưa đánh sao từ nào.' })[f.status] || 'Không có thẻ nào khớp bộ lọc.',
        el('div', { class: 'ie-btn-row' }, el('button', { type: 'button', class: 'btn btn-sm', onclick: () => { f.status = 'all'; $('#iv-f-status').value = 'all'; start(); } }, 'Học tự do (tất cả thẻ)'))));
      return;
    }
    queue = (f.shuffle ? shuffle(list) : list).map((e) => ({ e, notBefore: 0 }));
    sess = { profileId: profile.id, lessonId: f.scope === 'lesson' && LID ? LID : '*', sessionId: S.uid('vf-'), mode: 'flash', status: 'active', createdAt: new Date().toISOString(), startedAt: Date.now(),
      filters: { ...f }, total: queue.length, reviewed: {}, ratings: { again: 0, hard: 0, good: 0, easy: 0 } };
    await DB.putSession(sess);
    next();
  }
  function next() {
    SP.stop(); clearInterval(waitT);
    flipped = false; busy = false;
    if (!queue.length) return finish();
    const now = Date.now();
    const i = queue.findIndex((q) => q.notBefore <= now);
    if (i < 0) {
      const at = Math.min(...queue.map((q) => q.notBefore));
      const tick = () => { const s = Math.max(0, Math.ceil((at - Date.now()) / 1000)); const t = $('.iv-wait-count', deckHost); if (t) t.textContent = s + ' giây'; if (s <= 0) next(); };
      fill(deckHost, el('div', { class: 'ie-alert ie-alert-warn iv-wait' }, `Còn ${queue.length} thẻ “Quên” sẽ quay lại lúc ${new Date(at).toLocaleTimeString('vi-VN')} (sau `, el('span', { class: 'iv-wait-count' }, ''), ').',
        el('div', { class: 'ie-btn-row' }, el('button', { type: 'button', class: 'btn btn-sm', onclick: () => { queue.forEach((q) => { q.notBefore = 0; }); next(); } }, 'Học luôn (tự do)'), el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => finish() }, 'Kết thúc phiên'))));
      tick(); waitT = setInterval(tick, 1000);
      return;
    }
    current = queue.splice(i, 1)[0];
    draw();
  }
  function front(e) {
    const w = e.word;
    switch (f.dir) {
      case 'vi_en': return [el('p', { class: 'iv-front-label' }, 'Từ tiếng Anh nào có nghĩa:'), el('p', { class: 'iv-front-main' }, w.meaningVi), el('p', { class: 'iv-pos' }, L.posLabel(w.pos))];
      case 'def': return [el('p', { class: 'iv-front-label' }, 'Từ nào khớp với diễn giải:'), el('p', { class: 'iv-front-main', lang: 'en' }, w.definitionEn), el('p', { class: 'iv-pos' }, L.posLabel(w.pos))];
      case 'listen': return [el('p', { class: 'iv-front-label' }, 'Nghe và đoán từ:'), el('button', { type: 'button', class: 'btn iv-listen', onclick: (ev) => { ev.stopPropagation(); say(wordAudio(w)); } }, '🔊 Nghe'), el('p', { class: 'ie-muted ie-small' }, 'Không nghe được thì em lật thẻ để xem từ.'), el('p', { class: 'iv-pos' }, L.posLabel(w.pos))];
      default: return [el('p', { class: 'iv-front-label' }, 'Nghĩa của từ:'), el('p', { class: 'iv-front-main', lang: 'en' }, w.lemma), el('p', { class: 'iv-pos' }, [w.pos, w.ipaGB].filter(Boolean).join(' · ')),
        speakBtn(wordAudio(w))];
    }
  }
  function draw() {
    const e = current.e, w = e.word;
    const c = card(w.id);
    const done = Object.keys(sess.reviewed).length;
    const preview = (r) => { const n = nextReview(pick(c), r, cfg.intervalMinutes, Date.now()); return fmtIn(n.dueAt - Date.now()); };
    const rateBtns = el('div', { class: 'iv-rate4 iv-thumb', role: 'group', 'aria-label': 'Đánh giá mức nhớ' }, L.RATINGS.map((r, k) =>
      el('button', { type: 'button', class: 'btn btn-sm iv-r-' + r, 'data-rate': r, onclick: () => rate(r) }, el('span', {}, `${k + 1}. ${({ again: 'Quên', hard: 'Khó', good: 'Nhớ', easy: 'Dễ' })[r]}`), el('small', {}, preview(r)))));
    const cardEl = el('div', { class: 'iv-flash' + (flipped ? ' is-flipped' : ''), tabindex: 0, role: 'button', 'aria-label': flipped ? 'Mặt sau thẻ' : 'Mặt trước thẻ. Chạm hoặc nhấn Space để lật', 'aria-pressed': flipped ? 'true' : 'false',
      onclick: (ev) => { if (ev.target.closest('button,a')) return; flip(); } },
      el('div', { class: 'iv-face iv-front', hidden: flipped }, front(e)),
      flipped ? el('div', { class: 'iv-face iv-back', 'aria-live': 'polite' }, wordHead(w), el('div', { class: 'ie-btn-row' }, speakBtn(wordAudio(w))), wordDetails(w, e.item, { lessons: e.lessons })) : null);
    let sx = null;
    cardEl.addEventListener('pointerdown', (ev) => { sx = ev.clientX; });
    cardEl.addEventListener('pointerup', (ev) => { if (sx != null && Math.abs(ev.clientX - sx) > 60 && !String(getSelection())) { ev.preventDefault(); flip(); } sx = null; });
    fill(deckHost,
      el('p', { class: 'iv-progress' }, `Đã đánh giá ${done}/${sess.total} · còn ${queue.length + 1} thẻ trong hàng`, c.dueAt ? el('span', { class: 'ie-muted ie-small' }, ' · lịch cũ: ' + fmtDate(new Date(c.dueAt).toISOString())) : null),
      cardEl,
      el('div', { class: 'ie-btn-row iv-flash-tools' },
        flipped ? el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: flip }, 'Xem mặt trước') : null,
        favBtn(w.id, e.lessonId || LID), el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => finish() }, 'Kết thúc phiên')),
      flipped ? rateBtns : el('div', { class: 'iv-thumb' }, el('button', { type: 'button', class: 'btn iv-flip', onclick: flip }, 'Lật thẻ')),
      el('p', { class: 'ie-muted ie-small iv-keys' }, 'Phím: Space lật · S lưu sao · P phát âm · 1–4 đánh giá sau khi lật.'));
  }
  function flip() { SP.stop(); flipped = !flipped; draw(); const t = $('.iv-flash', deckHost); if (t) t.focus(); }
  async function rate(r) {
    if (busy || !flipped || !current) return; busy = true;
    $$('[data-rate]', deckHost).forEach((b) => { b.disabled = true; });
    const w = current.e.word, c = card(w.id);
    const n = nextReview(pick(c), r, cfg.intervalMinutes, Date.now());
    Object.assign(c, n);
    await saveCard(c, current.e.lessonId || (f.scope === 'lesson' ? LID : null));
    sess.reviewed[w.id] = r; sess.ratings[r]++; await DB.putSession(sess);
    toast('Lần ôn kế tiếp: ' + new Date(n.dueAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }));
    if (r === 'again') queue.push({ e: current.e, notBefore: n.dueAt });
    current = null;
    next();
  }
  async function finish() {
    clearInterval(waitT); SP.stop();
    if (sess && sess.status === 'active') {
      const vals = Object.values(sess.reviewed);
      sess.status = 'done'; sess.finishedAt = new Date().toISOString();
      sess.result = { reviewed: vals.length, ratings: sess.ratings };
      sess.report = { studied: vals.length, total: sess.total, score: null, remembered: vals.filter((v) => v === 'good' || v === 'easy').length, needReview: vals.filter((v) => v === 'again' || v === 'hard').length, durationSec: (Date.now() - sess.startedAt) / 1000 };
      await DB.putSession(sess);
      if (vals.length) VS.enqueue(profile, sess);
    }
    queue = []; current = null;
    const rt = sess ? sess.ratings : { again: 0, hard: 0, good: 0, easy: 0 };
    fill(deckHost, el('div', { class: 'ie-alert ie-alert-ok' }, `Kết thúc phiên: ${Object.keys(sess ? sess.reviewed : {}).length} thẻ đã đánh giá (Quên ${rt.again} · Khó ${rt.hard} · Nhớ ${rt.good} · Dễ ${rt.easy}).`),
      el('div', { class: 'ie-btn-row' }, el('button', { type: 'button', class: 'btn btn-sm', onclick: start }, 'Học phiên mới'), el('a', { class: 'btn btn-sm btn-ghost', href: LID ? overviewHref() : 'vocab.html' }, 'Về tổng quan')));
  }
  const keyHandler = (ev) => {
    if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || isTyping(ev.target) || ev.repeat || document.querySelector('dialog[open]') || !current) return;
    const k = ev.key.toLowerCase();
    // Space/Enter trên nút, liên kết, mục mở bộ lọc: để trình duyệt tự kích hoạt đúng một lần.
    const onCtl = ev.target.closest && ev.target.closest('button,a,summary');
    if (ev.key === ' ' || k === 'spacebar') { if (onCtl) return; flip(); }
    else if (ev.key === 'Enter' && ev.target.classList && ev.target.classList.contains('iv-flash')) flip();
    else if (k === 's') { const b = $('.iv-fav', deckHost); if (b) b.click(); }
    else if (k === 'p') { if (f.dir === 'en_vi' || f.dir === 'listen' || flipped) say(wordAudio(current.e.word)); }
    else if (/^[1-4]$/.test(k) && flipped) rate(L.RATINGS[Number(k) - 1]);
    else return;
    ev.preventDefault();
  };
  document.addEventListener('keydown', keyHandler); onCleanup(() => document.removeEventListener('keydown', keyHandler));
  start();
}
/** Chỉ các trường lịch ôn; không đặt level trước lần đánh giá đầu. */
const pick = (c) => { const o = {}; for (const k of ['level', 'lastRating', 'reviewedAt', 'dueAt', 'seen']) if (c[k] != null) o[k] = c[k]; return o; };
function fmtIn(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return m + ' phút';
  if (m < 1440) return Math.round(m / 60) + ' giờ';
  return Math.round(m / 1440) + ' ngày';
}

// =================== Kho từ vựng của tôi ===================
async function viewBank() {
  setTitle('Kho từ vựng của tôi'); setCrumb('Kho từ vựng');
  const idx = await D.loadIndex();
  const lessons = await D.loadAllLessons();
  const titleOf = Object.fromEntries(idx.lessons.map((l) => [l.lessonId, l.title]));
  const occ = new Map(); let total = 0;
  for (const l of lessons) for (const item of l.items) { total++; (occ.get(item.wordId) || occ.set(item.wordId, []).get(item.wordId)).push({ lessonId: l.meta.lessonId, item }); }
  const ids = [...occ.keys()]; // đếm từ dữ liệu bài thực tế đã tải (gộp theo wordId)
  const st = L.summarize(ids, cards);
  const refs = await readingRefs().catch(() => new Map()); // mỗi bài thuộc Passage riêng (dùng để mở ngữ cảnh)
  const lastAtt = (lid) => { const a = S.attemptsFor(profile, lid, 'full'); return a[a.length - 1] || null; };
  let filter = 'all', q = '';
  const list = el('div');
  const stat = (k, v) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v)));
  const drawList = () => {
    const now = Date.now(), qq = q.trim().toLowerCase();
    const rows = ids.filter((w) => {
      const c = cards.get(w), d = dict[w];
      if (qq && !(d.lemma.toLowerCase().includes(qq) || d.meaningVi.toLowerCase().includes(qq))) return false;
      return filter === 'all' || (filter === 'seen' ? L.isSeen(c) : filter === 'learning' ? L.isLearning(c) : filter === 'mastered' ? L.isMastered(c) : filter === 'due' ? L.isDue(c, now) : filter === 'fav' ? c && c.fav : filter === 'hard' ? L.isHard(c) : true);
    }).sort((a, b) => dict[a].lemma.localeCompare(dict[b].lemma) || a.localeCompare(b));
    fill(list, el('p', { class: 'ie-muted ie-small' }, `${rows.length} mục`),
      el('div', { class: 'ie-table-wrap', role: 'region', tabindex: 0, 'aria-label': 'Danh sách mục từ' }, el('table', { class: 'ie-type-table iv-bank' },
        el('thead', {}, el('tr', {}, ['Từ', 'Nghĩa', 'Trạng thái', 'Ôn kế tiếp', 'Bài liên quan'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, rows.slice(0, 400).map((w) => {
          const c = cards.get(w), d = dict[w];
          const status = L.isMastered(c) ? 'Thành thạo' : L.isDue(c, now) ? 'Cần ôn' : L.isLearning(c) ? 'Đang học' : L.isSeen(c) ? 'Đã gặp' : 'Chưa học';
          return el('tr', {},
            el('th', { scope: 'row' }, el('span', { lang: 'en' }, d.lemma), ' ', el('span', { class: 'ie-muted ie-small' }, d.pos), c && c.fav ? el('span', { class: 'iv-star', 'aria-label': 'yêu thích' }, ' ★') : null),
            el('td', {}, d.meaningVi), el('td', {}, status), el('td', {}, c && c.dueAt ? fmtDate(new Date(c.dueAt).toISOString()) : '–'),
            el('td', {}, (occ.get(w) || []).map(({ lessonId, item }) => {
              const ref = refs.get(lessonId), a = ref && lastAtt(lessonId);
              return el('span', { class: 'iv-rel' }, el('a', { href: overviewHref(lessonId) }, titleOf[lessonId]),
                a ? [' (', el('a', { href: contextHref(ref, lessonId, a.attemptId, item) }, 'ngữ cảnh'), ')'] : el('span', { class: 'ie-muted ie-small' }, ' (ngữ cảnh mở sau khi nộp)'));
            })));
        })))));
  };
  setView(
    profileBar(onProfileChange),
    el('section', { class: 'ie-card' },
      el('h2', { class: 'iv-h2' }, 'Kho từ vựng của ' + profile.name),
      el('p', { class: 'ie-muted' }, `${total} lượt từ trong ${lessons.length} bài, gộp thành ${ids.length} mục riêng theo nghĩa và từ loại (một từ nhiều nghĩa hoặc khác từ loại là các mục khác nhau).`),
      el('dl', { class: 'ie-stat-grid iv-stats' }, stat('Tổng mục riêng', ids.length), stat('Đã gặp', st.seen), stat('Đang học', st.learning), stat('Thành thạo', st.mastered), stat('Cần ôn hôm nay', st.dueToday), stat('Đánh sao', st.fav)),
      el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn', href: 'vocab.html?mode=flash&status=due' }, `Ôn thẻ đến hạn (${st.due})`), el('a', { class: 'btn btn-outline', href: 'vocab.html?mode=flash' }, 'Flashcard mọi bài')),
      el('h3', { class: 'ie-h3' }, 'Từ vựng theo bài'),
      el('ul', { class: 'iv-lesson-links' }, idx.lessons.map((l) => {
        const s2 = L.summarize((lessons.find((x) => x.meta.lessonId === l.lessonId) || { items: [] }).items.map((x) => x.wordId), cards);
        return el('li', {}, el('a', { href: overviewHref(l.lessonId) }, l.title), el('span', { class: 'ie-muted ie-small' }, ` · đã xem ${s2.seen}/${s2.total} · thành thạo ${s2.mastered}`));
      })),
      el('h3', { class: 'ie-h3' }, 'Tất cả mục từ'),
      el('div', { class: 'iv-bank-tools' },
        el('label', { class: 'iv-filter' }, el('span', {}, 'Tìm'), el('input', { class: 'ie-input ie-input-sm', type: 'search', id: 'iv-bank-q', placeholder: 'từ hoặc nghĩa', oninput: (e) => { q = e.target.value; drawList(); } })),
        el('label', { class: 'iv-filter' }, el('span', {}, 'Lọc'), el('select', { class: 'ie-input ie-input-sm', id: 'iv-bank-f', onchange: (e) => { filter = e.target.value; drawList(); } },
          [['all', 'Tất cả'], ['seen', 'Đã gặp'], ['learning', 'Đang học'], ['mastered', 'Thành thạo'], ['due', 'Cần ôn'], ['hard', 'Chưa nhớ'], ['fav', 'Đánh sao']].map(([v, t]) => el('option', { value: v }, t))))),
      list),
    el('p', {}, el('a', { href: 'reading.html' }, '← Về IELTS Reading')));
  drawList();
}

// =================== Lịch sử ===================
async function viewHistory() {
  const { meta } = await D.loadLessonVocab(LID);
  const ref = await readingRef(LID).catch(() => null);
  setTitle('Lịch sử · ' + meta.title); setCrumb('Lịch sử');
  const list = (await DB.sessionsOf(profile.id, LID)).filter((s) => s.status !== 'abandoned').reverse();
  const label = (s) => s.mode === 'quiz' ? (s.parentId ? MODE_LABEL.quizRetry : MODE_LABEL.quiz) : s.mode === 'review' ? (s.parentId ? MODE_LABEL.reviewRetry : MODE_LABEL.review) : MODE_LABEL[s.mode] || s.mode;
  const res = (s) => !s.result ? '–' : s.mode === 'flash' ? `${s.result.reviewed} thẻ` : `${s.result.correct}/${s.result.total}`;
  const atts = S.attemptsFor(profile, LID, 'full').slice().reverse();
  setView(crumbs('Lịch sử'), el('section', { class: 'ie-card' },
    el('h2', { class: 'iv-h2' }, 'Lịch sử học từ'),
    list.length ? el('div', { class: 'ie-table-wrap', role: 'region', tabindex: 0, 'aria-label': 'Lịch sử học từ' }, el('table', { class: 'ie-type-table' },
      el('thead', {}, el('tr', {}, ['Thời điểm', 'Hoạt động', 'Trạng thái', 'Kết quả', 'Thời lượng', 'Báo cáo'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, list.map((s) => el('tr', {}, el('td', {}, fmtDate(s.createdAt)), el('th', { scope: 'row' }, label(s)), el('td', {}, s.status === 'done' ? 'Hoàn thành' : 'Đang làm'),
        el('td', {}, res(s)), el('td', {}, s.report ? fmtDuration(s.report.durationSec) : '–'), el('td', { class: 'ie-small' }, s.status === 'done' ? VS.label(VS.stateOf(s.sessionId)) : '–'))))))
      : el('p', { class: 'ie-muted' }, 'Chưa có phiên học từ nào cho bài này.'),
    el('h3', { class: 'ie-h3' }, 'Các lần nộp Reading (tính riêng)'),
    atts.length && ref ? el('ul', {}, atts.map((a) => el('li', {}, el('a', { href: lessonHref(ref, LID, '&view=review&a=' + encodeURIComponent(a.attemptId)) }, `Lần ${a.attemptNo}: ${a.result.correct}/${a.result.total}`), ' · ' + fmtDate(a.submittedAt) + ' · ',
      el('a', { href: href('review', '&a=' + encodeURIComponent(a.attemptId)) }, 'Ôn từ theo lần này'))))
      : el('p', { class: 'ie-muted' }, 'Chưa có lần nộp nào.'),
    el('div', { class: 'ie-btn-row' }, el('a', { class: 'btn btn-ghost', href: overviewHref() }, 'Về tổng quan'))));
}

boot();
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
